'use strict';

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const Video    = require('../models/Video');
const User     = require('../models/User');
const Incident = require('../models/Incident');
const Clip     = require('../models/Clip');
const { createClip, createClipThumbnail, normalizeClipWindow } = require('../services/clipService');

const REVIEW_STATUSES = Incident.REVIEW_STATUSES || ['new', 'acknowledged', 'investigating', 'resolved', 'dismissed'];
const SEVERITIES = Incident.SEVERITIES || ['low', 'medium', 'high', 'critical'];
const SORTS = {
  newest:          { createdAt: -1 },
  oldest:          { createdAt: 1 },
  'time-asc':      { timestamp: 1 },
  'time-desc':     { timestamp: -1 },
  'confidence-desc': { confidence: -1 },
};

// ─── GET /api/v1/videos/:id/incidents ───────────────────────────────────────

async function listIncidents(req, res, next) {
  try {
    const video = await Video.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });

    const incidents = await Incident.find({ videoId: video._id })
      .sort({ timestamp: 1 })
      .lean();

    return res.json({ success: true, data: { incidents } });
  } catch (err) { next(err); }
}

// ─── GET /api/v1/incidents — cross-video review queue ──────────────────────
// Filters: status, type, severity, videoId, assignee, minConfidence, sort,
//          page, limit. `status=open` returns everything not dismissed.

async function listIncidentQueue(req, res, next) {
  try {
    const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip  = (page - 1) * limit;

    const videos = await Video.find({ userId: req.user.id })
      .select('_id originalName cameraName location')
      .lean();
    if (videos.length === 0) {
      return res.json({
        success: true,
        data: {
          incidents: [],
          counts: { total: 0, byStatus: {}, byType: {} },
          pagination: { page, limit, total: 0, pages: 0 },
        },
      });
    }

    const baseFilter = { videoId: { $in: videos.map((v) => v._id) } };

    if (req.query.type && req.query.type !== 'all') baseFilter.type = req.query.type;
    if (req.query.severity && req.query.severity !== 'all') baseFilter.severity = req.query.severity;

    if (req.query.videoId && mongoose.isValidObjectId(req.query.videoId)) {
      baseFilter.videoId = new mongoose.Types.ObjectId(req.query.videoId);
    }

    if (req.query.assignee === 'me') {
      baseFilter.assignee = new mongoose.Types.ObjectId(req.user.id);
    } else if (req.query.assignee === 'unassigned') {
      baseFilter.assignee = null;
    } else if (req.query.assignee && mongoose.isValidObjectId(req.query.assignee)) {
      baseFilter.assignee = new mongoose.Types.ObjectId(req.query.assignee);
    }

    if (req.query.minConfidence != null) {
      const c = parseFloat(req.query.minConfidence);
      if (Number.isFinite(c)) baseFilter.confidence = { $gte: c };
    }

    const listFilter = { ...baseFilter };
    const status = req.query.status;
    if (status && status !== 'all') {
      if (status === 'open') {
        listFilter.reviewStatus = { $ne: 'dismissed' };
      } else if (status === 'new') {
        // Incidents created by older worker versions have no reviewStatus yet
        listFilter.$or = [
          { reviewStatus: 'new' },
          { reviewStatus: { $exists: false } },
          { reviewStatus: null },
        ];
      } else if (REVIEW_STATUSES.includes(status)) {
        listFilter.reviewStatus = status;
      }
    }

    const sort = SORTS[req.query.sort] || SORTS.newest;

    const [incidents, total, grouped] = await Promise.all([
      Incident.find(listFilter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .populate('videoId', 'originalName cameraName location recordingDate duration')
        .populate('assignee', 'email')
        .populate('reviewedBy', 'email')
        .lean(),
      Incident.countDocuments(listFilter),
      Incident.aggregate([
        { $match: baseFilter },
        {
          $group: {
            _id: {
              status: { $ifNull: ['$reviewStatus', 'new'] },
              type: { $ifNull: ['$type', 'other'] },
            },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const counts = { total: 0, byStatus: {}, byType: {} };
    REVIEW_STATUSES.forEach((s) => { counts.byStatus[s] = 0; });
    grouped.forEach(({ _id, count }) => {
      counts.total += count;
      counts.byStatus[_id.status] = (counts.byStatus[_id.status] || 0) + count;
      counts.byType[_id.type] = (counts.byType[_id.type] || 0) + count;
    });

    // Normalise legacy documents that predate the review workflow.
    const normalised = incidents.map((inc) => ({
      ...inc,
      reviewStatus: inc.reviewStatus || 'new',
      severity: inc.severity || 'medium',
      notes: inc.notes || [],
    }));

    return res.json({
      success: true,
      data: {
        incidents: normalised,
        counts,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) { next(err); }
}

// ─── PATCH /api/v1/incidents/:id — triage (status / severity / assignee) ───

async function updateIncident(req, res, next) {
  try {
    const incident = await Incident.findById(req.params.id);
    if (!incident) return res.status(404).json({ success: false, message: 'Incident not found' });

    const video = await Video.findOne({ _id: incident.videoId, userId: req.user.id })
      .select('_id')
      .lean();
    if (!video) return res.status(403).json({ success: false, message: 'Access denied' });

    const { reviewStatus, severity, assigneeId, note } = req.body;

    if (reviewStatus !== undefined) {
      if (!REVIEW_STATUSES.includes(reviewStatus)) {
        return res.status(400).json({
          success: false,
          message: `reviewStatus must be one of: ${REVIEW_STATUSES.join(', ')}`,
        });
      }
      incident.reviewStatus = reviewStatus;
      incident.reviewedBy = req.user.id;
      incident.reviewedAt = new Date();
    }

    if (severity !== undefined) {
      if (!SEVERITIES.includes(severity)) {
        return res.status(400).json({
          success: false,
          message: `severity must be one of: ${SEVERITIES.join(', ')}`,
        });
      }
      incident.severity = severity;
    }

    if (assigneeId !== undefined) {
      if (assigneeId === null || assigneeId === '' || assigneeId === 'unassigned') {
        incident.assignee = null;
      } else {
        const targetId = assigneeId === 'me' ? req.user.id : assigneeId;
        if (!mongoose.isValidObjectId(targetId)) {
          return res.status(400).json({ success: false, message: 'Invalid assignee id' });
        }
        const assignee = await User.findById(targetId).select('_id').lean();
        if (!assignee) {
          return res.status(400).json({ success: false, message: 'Assignee user not found' });
        }
        incident.assignee = assignee._id;
      }
    }

    if (note && String(note).trim()) {
      incident.notes.push({
        authorId: req.user.id,
        authorEmail: req.user.email || '',
        text: String(note).trim().slice(0, 2000),
      });
    }

    await incident.save();

    const updated = await Incident.findById(incident._id)
      .populate('videoId', 'originalName cameraName location recordingDate duration')
      .populate('assignee', 'email')
      .populate('reviewedBy', 'email')
      .lean();

    return res.json({ success: true, data: { incident: updated } });
  } catch (err) { next(err); }
}

// ─── POST /api/v1/incidents/:id/notes ──────────────────────────────────────

async function addIncidentNote(req, res, next) {
  try {
    const incident = await Incident.findById(req.params.id);
    if (!incident) return res.status(404).json({ success: false, message: 'Incident not found' });

    const video = await Video.findOne({ _id: incident.videoId, userId: req.user.id })
      .select('_id')
      .lean();
    if (!video) return res.status(403).json({ success: false, message: 'Access denied' });

    const text = String(req.body.text || '').trim();
    if (!text) {
      return res.status(400).json({ success: false, message: 'Note text is required' });
    }

    incident.notes.push({
      authorId: req.user.id,
      authorEmail: req.user.email || '',
      text: text.slice(0, 2000),
    });
    await incident.save();

    return res.status(201).json({ success: true, data: { notes: incident.notes } });
  } catch (err) { next(err); }
}

// ─── GET /api/v1/incidents/:id ──────────────────────────────────────────────

async function getIncident(req, res, next) {
  try {
    const incident = await Incident.findById(req.params.id)
      .populate('videoId', 'originalName cameraName location recordingDate duration')
      .populate('assignee', 'email')
      .populate('reviewedBy', 'email')
      .lean();
    if (!incident) return res.status(404).json({ success: false, message: 'Incident not found' });

    const video = await Video.findOne({ _id: incident.videoId?._id ?? incident.videoId, userId: req.user.id })
      .select('_id')
      .lean();
    if (!video) return res.status(403).json({ success: false, message: 'Access denied' });

    return res.json({
      success: true,
      data: {
        incident: {
          ...incident,
          reviewStatus: incident.reviewStatus || 'new',
          severity: incident.severity || 'medium',
          notes: incident.notes || [],
        },
      },
    });
  } catch (err) { next(err); }
}

// ─── GET /api/v1/videos/:id/clip?startTime=&endTime=&download=1 ────────────
// On-the-fly clip (not persisted as a saved clip)

async function streamClip(req, res, next) {
  try {
    const video = await Video.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });
    if (!video.filePath || !fs.existsSync(video.filePath)) {
      return res.status(404).json({ success: false, message: 'Video file not found on disk' });
    }

    const startTime = parseFloat(req.query.startTime);
    const endTime   = parseFloat(req.query.endTime);
    if (isNaN(startTime) || isNaN(endTime) || endTime <= startTime) {
      return res.status(400).json({ success: false, message: 'startTime and endTime required; endTime must exceed startTime' });
    }

    // Clamp to the source duration and round to the exact window FFmpeg cuts,
    // so the player and the download always show the same frames.
    let window;
    try {
      window = normalizeClipWindow(startTime, endTime, video.duration);
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message });
    }

    const clipPath = await createClip(
      video.filePath, video._id, window.start, window.end, video.duration
    );

    // sendFile handles Range requests, so the <video> element can scrub the clip.
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition',
        `attachment; filename="clip_${video._id}_${Math.floor(window.start)}s.mp4"`);
    }
    return res.sendFile(path.resolve(clipPath));
  } catch (err) { next(err); }
}

// ─── POST /api/v1/clips  — save a clip for later ────────────────────────────

async function saveClip(req, res, next) {
  try {
    const { videoId, incidentId, title, startTime, endTime } = req.body;

    const video = await Video.findOne({ _id: videoId, userId: req.user.id }).lean();
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });
    if (!video.filePath || !fs.existsSync(video.filePath)) {
      return res.status(404).json({ success: false, message: 'Video file not found on disk' });
    }

    const s = parseFloat(startTime);
    const e = parseFloat(endTime);
    if (isNaN(s) || isNaN(e) || e <= s) {
      return res.status(400).json({ success: false, message: 'Valid startTime and endTime required' });
    }

    // Clamp the requested window to the source video before cutting/storing.
    let window;
    try {
      window = normalizeClipWindow(s, e, video.duration);
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
    const finalStart = window.start;
    const finalEnd   = window.end;

    // An incident-linked clip must belong to the same video, otherwise the
    // saved clip points at an unrelated event.
    if (incidentId) {
      const incident = await Incident.findOne({
        _id: incidentId,
        videoId: video._id,
      }).select('_id').lean();
      if (!incident) {
        return res.status(400).json({ success: false, message: 'Incident does not belong to this video' });
      }
    }

    const clipPath = await createClip(
      video.filePath, video._id, finalStart, finalEnd, video.duration
    );

    // Create the Clip doc first so we have an _id for the thumbnail name,
    // then attach the generated thumbnail.
    const clip = await Clip.create({
      userId: req.user.id,
      videoId: video._id,
      incidentId: incidentId || null,
      title: title || `Clip @ ${Math.floor(finalStart)}s`,
      startTime: finalStart,
      endTime:   finalEnd,
      clipPath,
      fileSize: fs.statSync(clipPath).size,
    });

    const thumbPath = await createClipThumbnail(
      clipPath, clip._id, Math.max(0, finalEnd - finalStart)
    );
    if (thumbPath) {
      clip.thumbnailPath = thumbPath;
      await clip.save();
    }

    return res.status(201).json({ success: true, data: { clip } });
  } catch (err) { next(err); }
}

// ─── GET /api/v1/clips — user's saved clips ─────────────────────────────────

async function listClips(req, res, next) {
  try {
    const filter = { userId: req.user.id };
    if (req.query.videoId && mongoose.isValidObjectId(req.query.videoId)) {
      filter.videoId = req.query.videoId;
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const term = req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.title = { $regex: term, $options: 'i' };
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;

    const [clips, total] = await Promise.all([
      Clip.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('videoId', 'originalName location cameraName')
        .lean(),
      Clip.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: {
        clips,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) { next(err); }
}

// ─── PATCH /api/v1/clips/:id ────────────────────────────────────────────────

function normalizeTags(input) {
  if (!Array.isArray(input)) {
    if (typeof input === 'string') input = input.split(',');
    else return [];
  }
  return [...new Set(input.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 50);
}

async function updateClip(req, res, next) {
  try {
    const updates = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title || '').trim();
      if (!title) {
        return res.status(400).json({ success: false, message: 'Clip title is required' });
      }
      updates.title = title.slice(0, 200);
    }
    if (req.body?.tags !== undefined) {
      updates.tags = normalizeTags(req.body.tags);
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, message: 'title or tags is required' });
    }

    const clip = await Clip.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: updates },
      { new: true }
    )
      .populate('videoId', 'originalName location cameraName')
      .lean();

    if (!clip) return res.status(404).json({ success: false, message: 'Clip not found' });

    return res.json({ success: true, data: { clip } });
  } catch (err) { next(err); }
}

// ─── GET /api/v1/clips/:id — stream a saved clip ────────────────────────────

async function streamSavedClip(req, res, next) {
  try {
    const clip = await Clip.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!clip) return res.status(404).json({ success: false, message: 'Clip not found' });
    if (!clip.clipPath || !fs.existsSync(clip.clipPath)) {
      return res.status(404).json({ success: false, message: 'Clip file missing on disk' });
    }

    // sendFile adds Content-Length + Range support, so the player can seek.
    if (req.query.download === '1') {
      const safe = (clip.title || 'clip').replace(/[^a-z0-9_-]+/gi, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${safe}.mp4"`);
    }
    return res.sendFile(path.resolve(clip.clipPath));
  } catch (err) { next(err); }
}

// ─── DELETE /api/v1/clips/:id ───────────────────────────────────────────────

async function deleteClip(req, res, next) {
  try {
    const clip = await Clip.findOne({ _id: req.params.id, userId: req.user.id });
    if (!clip) return res.status(404).json({ success: false, message: 'Clip not found' });

    // Only delete the file if no other clip references it
    const shared = await Clip.countDocuments({ clipPath: clip.clipPath, _id: { $ne: clip._id } });
    if (!shared && clip.clipPath && fs.existsSync(clip.clipPath)) {
      fs.unlink(clip.clipPath, () => {});
    }
    if (clip.thumbnailPath && fs.existsSync(clip.thumbnailPath)) {
      fs.unlink(clip.thumbnailPath, () => {});
    }

    await clip.deleteOne();
    return res.json({ success: true, data: { message: 'Clip deleted' } });
  } catch (err) { next(err); }
}

module.exports = {
  listIncidents, getIncident, streamClip,
  saveClip, listClips, updateClip, streamSavedClip, deleteClip,
  listIncidentQueue, updateIncident, addIncidentNote,
};
