'use strict';

const mongoose = require('mongoose');
const Detection = require('../models/Detection');
const Video = require('../models/Video');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(2000, Math.max(1, parseInt(query.limit, 10) || 50));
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

module.exports = { getDetections, getEvents, getEvent };
