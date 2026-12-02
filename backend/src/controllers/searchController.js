'use strict';

const mongoose = require('mongoose');
const Detection = require('../models/Detection');
const Video = require('../models/Video');
const Person = require('../models/Person');
const SearchHistory = require('../models/SearchHistory');
const { AiSearchError, isConfigured, interpretQuery } = require('../services/aiSearchService');
const { ANIMAL_CLASSES, VEHICLE_CLASSES } = require('../services/objectClasses');

// ─── POST /api/v1/search ──────────────────────────────────────────────────────

async function search(req, res, next) {
  try {
    const {
      videoIds,
      dateRange,       // { start, end } — video recordingDate range
      timeRange,       // { start, end } — HH:MM wall-clock within day
      objectType,
      // Person attribute filters
      shirtColor,
      pantColor,
      skinColor,
      hairColor,
      hairType,        // straight | wavy | curly | bald
      // Vehicle attribute filter (kept for backwards compat)
      vehicleColor,
      // Legacy alias kept so existing clients don't break
      clothingColor,
      minConfidence,
      cameraLocation,
      personId,
      tags,
    } = req.body;

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;

    // ── 1. Resolve which videos to search across ──────────────────────────────
    const videoFilter = { userId: req.user.id };

    if (Array.isArray(videoIds) && videoIds.length > 0) {
      const validIds = videoIds.filter((id) => mongoose.isValidObjectId(id));
      videoFilter._id = { $in: validIds.map((id) => new mongoose.Types.ObjectId(id)) };
    }

    if (personId && !mongoose.isValidObjectId(personId)) {
      return res.status(400).json({ success: false, message: 'Invalid personId' });
    }

    if (dateRange) {
      videoFilter.recordingDate = {};
      if (dateRange.start) videoFilter.recordingDate.$gte = new Date(dateRange.start);
      if (dateRange.end) videoFilter.recordingDate.$lte = new Date(dateRange.end);
      if (Object.keys(videoFilter.recordingDate).length === 0) delete videoFilter.recordingDate;
    }

    if (typeof cameraLocation === 'string' && cameraLocation.trim()) {
      const term = cameraLocation.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = { $regex: term, $options: 'i' };
      videoFilter.$or = [{ cameraName: match }, { location: match }];
    }

    const matchingVideos = await Video.find(videoFilter).select('_id').lean();

    let filteredMatchingVideos = matchingVideos;
    const normalizedTags = Array.isArray(tags)
      ? tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : typeof tags === 'string'
      ? tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
      : [];
    if (normalizedTags.length > 0) {
      const taggedVideos = await Video.find({ userId: req.user.id, tags: { $in: normalizedTags } }).select('_id').lean();
      const taggedDetectionVideoIds = await Detection.distinct('videoId', { tags: { $in: normalizedTags } });
      const allowed = new Set([
        ...taggedVideos.map((v) => String(v._id)),
        ...taggedDetectionVideoIds.map((id) => String(id)),
      ]);
      filteredMatchingVideos = matchingVideos.filter((v) => allowed.has(String(v._id)));
    }

    const matchingVideoIds = filteredMatchingVideos.map((v) => v._id);

    if (matchingVideoIds.length === 0) {
      if (page === 1) await saveHistory(req.user.id, req.body, 0);
      return res.json({
        success: true,
        data: { results: [], pagination: { page, limit, total: 0, pages: 0 } },
      });
    }

    // ── 2. Build detection match stage ───────────────────────────────────────
    const detectionMatch = { videoId: { $in: matchingVideoIds } };

    if (objectType) {
      const type = String(objectType).trim().toLowerCase();
      if (type === 'vehicle' || type === 'any vehicle') {
        detectionMatch.objectType = { $in: VEHICLE_CLASSES };
      } else if (type === 'animal' || type === 'any animal') {
        // "animal" is the aggregate label older runs stored; keep it searchable.
        detectionMatch.objectType = { $in: ['animal', ...ANIMAL_CLASSES] };
      } else {
        detectionMatch.objectType = type;
      }
    }

    if (personId) {
      detectionMatch['face.personId'] = new mongoose.Types.ObjectId(personId);
    }

    if (minConfidence != null) {
      detectionMatch.confidence = { $gte: parseFloat(minConfidence) };
    }

    const esc = (s) => String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // ── Person attribute filters ───────────────────────────────────────────
    if (shirtColor) {
      detectionMatch['attributes.shirtColor'] = { $regex: esc(shirtColor), $options: 'i' };
    }
    if (pantColor) {
      detectionMatch['attributes.pantColor'] = { $regex: esc(pantColor), $options: 'i' };
    }
    if (skinColor) {
      detectionMatch['attributes.skinColor'] = { $regex: esc(skinColor), $options: 'i' };
    }
    if (hairColor) {
      detectionMatch['attributes.hairColor'] = { $regex: esc(hairColor), $options: 'i' };
    }
    if (hairType) {
      detectionMatch['attributes.hairType'] = { $regex: esc(hairType), $options: 'i' };
    }

    // ── Vehicle attribute filter ───────────────────────────────────────────
    if (vehicleColor) {
      detectionMatch['attributes.vehicleColor'] = { $regex: esc(vehicleColor), $options: 'i' };
    }

    // Legacy alias: clothingColor → shirtColor (for existing clients)
    if (clothingColor && !shirtColor) {
      detectionMatch['attributes.shirtColor'] = { $regex: esc(clothingColor), $options: 'i' };
    }

    // timeRange: filter by the fractional-of-day portion of timestamp.
    // We store timestamp as seconds-from-start-of-video, so we need the video's
    // recordingDate to compute absolute time. This is an approximation using
    // an $expr with modular arithmetic on timestamp assuming recordings start near midnight.
    // A proper implementation would use the video startTime; this provides a reasonable filter.
    if (timeRange && (timeRange.start || timeRange.end)) {
      const toSeconds = (hhmm) => {
        const [h, m] = (hhmm || '00:00').split(':').map(Number);
        return h * 3600 + m * 60;
      };
      const startSec = toSeconds(timeRange.start);
      const endSec = toSeconds(timeRange.end || '23:59') + 60;

      // Filter detections whose timestamp-within-day falls in [startSec, endSec]
      detectionMatch.$expr = {
        $and: [
          { $gte: [{ $mod: ['$timestamp', 86400] }, startSec] },
          { $lt: [{ $mod: ['$timestamp', 86400] }, endSec] },
        ],
      };
    }

    // ── 3. Run aggregation ────────────────────────────────────────────────────
    const pipeline = [
      { $match: detectionMatch },
      { $sort: { videoId: 1, timestamp: 1, _id: 1 } },
      {
        $lookup: {
          from: 'videos',
          localField: 'videoId',
          foreignField: '_id',
          as: 'video',
        },
      },
      { $unwind: '$video' },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: limit }],
          total: [{ $count: 'count' }],
        },
      },
    ];

    const [result] = await Detection.aggregate(pipeline);
    const results = result.data;
    const total = result.total[0]?.count || 0;

    if (page === 1) await saveHistory(req.user.id, req.body, total);

    return res.json({
      success: true,
      data: {
        results,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function saveHistory(userId, queryBody, resultCount) {
  try {
    await SearchHistory.create({
      userId,
      query: {
        videoIds:      queryBody.videoIds || [],
        dateRange:     queryBody.dateRange || {},
        timeRange:     queryBody.timeRange || {},
        objectType:    queryBody.objectType || null,
        // Person attributes
        shirtColor:    queryBody.shirtColor    || null,
        pantColor:     queryBody.pantColor     || null,
        skinColor:     queryBody.skinColor     || null,
        hairColor:     queryBody.hairColor     || null,
        hairType:      queryBody.hairType      || null,
        // Vehicle
        vehicleColor:  queryBody.vehicleColor  || null,
        // Legacy
        clothingColor: queryBody.clothingColor || null,
        minConfidence: queryBody.minConfidence != null ? Number(queryBody.minConfidence) : null,
        cameraLocation: queryBody.cameraLocation || null,
        personId: queryBody.personId || null,
      },
      resultCount,
      prompt: queryBody.prompt || null,
      source: queryBody.source || 'manual',
      summary: queryBody.summary || null,
      unsupported: Array.isArray(queryBody.unsupported) ? queryBody.unsupported.slice(0, 5) : [],
      tokenUsage: queryBody.tokenUsage
        ? {
            promptTokens: Number(queryBody.tokenUsage.prompt_tokens ?? queryBody.tokenUsage.promptTokens) || null,
            completionTokens: Number(queryBody.tokenUsage.completion_tokens ?? queryBody.tokenUsage.completionTokens) || null,
            totalTokens: Number(queryBody.tokenUsage.total_tokens ?? queryBody.tokenUsage.totalTokens) || null,
          }
        : undefined,
    });
  } catch (e) {
    console.error('[search] Failed to save search history:', e.message);
  }
}

// ─── POST /api/v1/search/ai ───────────────────────────────────────────────────
// Translate a natural-language request into the filter body used by POST /search.
// The client then runs the normal search so pagination, history and result
// rendering stay identical to a manually built search.

async function aiSearch(req, res, next) {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';

    if (!query) {
      return res.status(400).json({ success: false, message: 'Describe what you are looking for.' });
    }

    if (!isConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'AI search is not configured. Set GROQ_API_KEY on the server.',
      });
    }

    const [videos, people] = await Promise.all([
      Video.find({ userId: req.user.id })
        .select('_id originalName cameraName location recordingDate')
        .sort({ recordingDate: -1, createdAt: -1 })
        .limit(200)
        .lean(),
      Person.find({ userId: req.user.id, status: 'ready' })
        .select('_id name')
        .sort({ name: 1 })
        .limit(200)
        .lean(),
    ]);

    const result = await interpretQuery({ query, videos, people, now: new Date() });

    return res.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof AiSearchError) {
      return res.status(err.statusCode || 502).json({ success: false, message: err.message });
    }
    next(err);
  }
}

// ─── GET /api/v1/search/history ───────────────────────────────────────────────

async function getSearchHistory(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = { userId: req.user.id };

    const [history, total] = await Promise.all([
      SearchHistory.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SearchHistory.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: {
        history,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── DELETE /api/v1/search/history/:id ────────────────────────────────────────

async function deleteSearchHistoryItem(req, res, next) {
  try {
    const item = await SearchHistory.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!item) {
      return res.status(404).json({ success: false, message: 'Search history item not found' });
    }
    return res.json({ success: true, data: { message: 'Search history item removed' } });
  } catch (err) {
    next(err);
  }
}

// ─── DELETE /api/v1/search/history ────────────────────────────────────────────

async function clearSearchHistory(req, res, next) {
  try {
    await SearchHistory.deleteMany({ userId: req.user.id });
    return res.json({ success: true, data: { message: 'Search history cleared' } });
  } catch (err) {
    next(err);
  }
}

module.exports = { search, aiSearch, getSearchHistory, deleteSearchHistoryItem, clearSearchHistory };
