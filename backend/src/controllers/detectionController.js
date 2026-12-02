'use strict';

const mongoose = require('mongoose');
const Detection = require('../models/Detection');
const Video = require('../models/Video');

function normalizeTags(input) {
  if (!Array.isArray(input)) {
    if (typeof input === 'string') input = input.split(',');
    else return [];
  }
  return [...new Set(input.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 50);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(5000, Math.max(1, parseInt(query.limit, 10) || 50));
  return { page, limit, skip: (page - 1) * limit };
}

async function requireVideoOwnership(videoId, userId) {
  const video = await Video.findOne({ _id: videoId, userId }).lean();
  return video;
}

// ─── GET /api/v1/videos/:id/detections ───────────────────────────────────────

async function getDetections(req, res, next) {
  try {
    const video = await requireVideoOwnership(req.params.id, req.user.id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    const { objectType, minConfidence, startTime, endTime } = req.query;
    const { page, limit, skip } = parsePagination(req.query);

    const filter = { videoId: video._id };
    if (objectType) filter.objectType = objectType;
    if (minConfidence != null) filter.confidence = { $gte: parseFloat(minConfidence) };
    if (startTime != null || endTime != null) {
      filter.timestamp = {};
      if (startTime != null) filter.timestamp.$gte = parseFloat(startTime);
      if (endTime != null) filter.timestamp.$lte = parseFloat(endTime);
    }

    const [detections, total] = await Promise.all([
      Detection.find(filter).sort({ timestamp: 1, frameNumber: 1 }).skip(skip).limit(limit).lean(),
      Detection.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: {
        detections,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/videos/:id/events ───────────────────────────────────────────
// Groups detections by trackId to form "events" (object tracks across frames)

async function getEvents(req, res, next) {
  try {
    const video = await requireVideoOwnership(req.params.id, req.user.id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    const { page, limit, skip } = parsePagination(req.query);

    const pipeline = [
      { $match: { videoId: new mongoose.Types.ObjectId(video._id) } },
      { $sort: { timestamp: 1 } },
      {
        $group: {
          _id: '$trackId',
          objectType: { $first: '$objectType' },
          firstSeen: { $min: '$timestamp' },
          lastSeen: { $max: '$timestamp' },
          frameCount: { $sum: 1 },
          avgConfidence: { $avg: '$confidence' },
          attributes: { $first: '$attributes' },
          face: { $first: '$face' },
          thumbnailPath: { $first: '$thumbnailPath' },
          videoId: { $first: '$videoId' },
          jobId: { $first: '$jobId' },
        },
      },
      { $sort: { firstSeen: 1 } },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: limit }],
          total: [{ $count: 'count' }],
        },
      },
    ];

    const [result] = await Detection.aggregate(pipeline);
    const events = result.data;
    const total = result.total[0]?.count || 0;

    return res.json({
      success: true,
      data: {
        events,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/videos/:id/events/:trackId ───────────────────────────────────
// Returns all detections belonging to a single trackId **within one video**.
//
// ByteTrack restarts track IDs at 1 for every video, so a trackId is only
// unique per video. The legacy /events/:id route (no video scope) is also
// handled here but is restricted to the caller's own videos.

async function getEvent(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query);

    // Scoped route → /videos/:id/events/:trackId
    // Legacy route → /events/:id (?videoId= optional)
    const trackId = req.params.trackId ?? req.params.id;
    const videoIdParam = req.params.id && req.params.trackId
      ? req.params.id
      : req.query.videoId;

    if (!trackId) {
      return res.status(400).json({ success: false, message: 'trackId is required' });
    }

    // Resolve which of the caller's videos this request may read.
    const videoFilter = { userId: req.user.id };
    if (videoIdParam) {
      if (!mongoose.isValidObjectId(videoIdParam)) {
        return res.status(400).json({ success: false, message: 'Invalid video id' });
      }
      videoFilter._id = videoIdParam;
    }

    const ownedVideos = await Video.find(videoFilter).select('_id').lean();
    if (ownedVideos.length === 0) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    const ownedVideoIds = ownedVideos.map((v) => v._id);

    const filter = { trackId, videoId: { $in: ownedVideoIds } };
    const [detections, total] = await Promise.all([
      Detection.find(filter).sort({ timestamp: 1 }).skip(skip).limit(limit).lean(),
      Detection.countDocuments(filter),
    ]);

    if (total === 0) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    return res.json({
      success: true,
      data: {
        trackId,
        videoId: videoIdParam ?? detections[0].videoId,
        detections,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateDetectionTags(req, res, next) {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids
      : req.params?.id
      ? [req.params.id]
      : [];
    const validIds = ids.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid detection ids provided' });
    }

    const tags = normalizeTags(req.body?.tags ?? []);
    const mode = req.body?.mode || 'replace';

    const ownedVideos = await Video.find({ userId: req.user.id }).select('_id').lean();
    const ownedVideoIds = ownedVideos.map((v) => v._id);
    if (ownedVideoIds.length === 0) {
      return res.status(404).json({ success: false, message: 'No videos found' });
    }

    const filter = {
      _id: { $in: validIds.map((id) => new mongoose.Types.ObjectId(id)) },
      videoId: { $in: ownedVideoIds },
    };

    if (mode === 'add') {
      await Detection.updateMany(filter, { $addToSet: { tags: { $each: tags } } });
    } else if (mode === 'remove') {
      await Detection.updateMany(filter, { $pull: { tags: { $in: tags } } });
    } else {
      await Detection.updateMany(filter, { $set: { tags } });
    }

    const updated = await Detection.find(filter).select('_id tags').lean();
    return res.json({ success: true, data: { updated } });
  } catch (err) {
    next(err);
  }
}

module.exports = { getDetections, getEvents, getEvent, updateDetectionTags };
