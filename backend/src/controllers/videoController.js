'use strict';

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Video = require('../models/Video');

const Job = require('../models/Job');
const Detection = require('../models/Detection');
const Incident = require('../models/Incident');
const Clip = require('../models/Clip');
const SearchHistory = require('../models/SearchHistory');
const FaceSample = require('../models/FaceSample');
const Transcript = require('../models/Transcript');
const { CLIPS_DIR } = require('../services/clipService');

const THUMBNAILS_DIR = path.join(__dirname, '..', '..', 'uploads', 'thumbnails');
const FACE_SAMPLES_DIR = path.join(__dirname, '..', '..', 'uploads', 'faces', 'samples');

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.warn('[videos] Could not delete file', filePath, err.message);
  }
}

function safeRemoveDir(dirPath) {
  if (!dirPath) return;
  try {
    if (fs.existsSync(dirPath)) fs.rmSync(dirPath, { recursive: true, force: true });
  } catch (err) {
    console.warn('[videos] Could not remove directory', dirPath, err.message);
  }
}

// ─── POST /api/v1/videos/upload ───────────────────────────────────────────────

async function uploadVideo(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No video file provided' });
    }

    const { name, location, cameraName, recordingDate } = req.body;

    const video = await Video.create({
      userId: req.user.id,
      originalName: name || req.file.originalname,
      storedFilename: req.file.filename,
      filePath: req.file.path,
      mimeType: req.file.mimetype,
      size: req.file.size,
      location: location || '',
      cameraName: cameraName || '',
      recordingDate: recordingDate ? new Date(recordingDate) : null,
      processingStatus: 'pending',
    });

    return res.status(201).json({ success: true, data: { video } });
  } catch (err) {
    // If Mongoose fails after the file landed, clean up the orphan file
    if (req.file) {
      fs.unlink(req.file.path, () => {});
    }
    next(err);
  }
}

// ─── GET /api/v1/videos ───────────────────────────────────────────────────────

async function listVideos(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const baseFilter = { userId: new mongoose.Types.ObjectId(req.user.id) };
    const filter = { userId: req.user.id };
    if (req.query.status && req.query.status !== 'all') {
      filter.processingStatus = req.query.status;
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const term = req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = { $regex: term, $options: 'i' };
      filter.$or = [{ originalName: match }, { cameraName: match }, { location: match }];
    }

    const [videos, total, grouped] = await Promise.all([
      Video.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Video.countDocuments(filter),
      Video.aggregate([
        { $match: baseFilter },
        { $group: { _id: '$processingStatus', count: { $sum: 1 } } },
      ]),
    ]);

    const counts = {
      total: 0,
      pending: 0,
      queued: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    };
    for (const row of grouped) {
      counts.total += row.count;
      if (row._id && counts[row._id] !== undefined) {
        counts[row._id] = row.count;
      }
    }

    return res.json({
      success: true,
      data: {
        videos,
        counts,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── PATCH /api/v1/videos/:id ─────────────────────────────────────────────────

async function updateVideo(req, res, next) {
  try {
    const updates = {};
    const { name, originalName, location, cameraName, recordingDate } = req.body || {};

    const nextName = name !== undefined ? name : originalName;
    if (nextName !== undefined) {
      const trimmed = String(nextName).trim();
      if (!trimmed) {
        return res.status(400).json({ success: false, message: 'Video name cannot be empty' });
      }
      updates.originalName = trimmed.slice(0, 200);
    }

    if (location !== undefined) {
      updates.location = String(location).trim().slice(0, 200);
    }
    if (cameraName !== undefined) {
      updates.cameraName = String(cameraName).trim().slice(0, 200);
    }
    if (recordingDate !== undefined) {
      if (!recordingDate) {
        updates.recordingDate = null;
      } else {
        const parsed = new Date(recordingDate);
        if (Number.isNaN(parsed.getTime())) {
          return res.status(400).json({ success: false, message: 'Invalid recordingDate' });
        }
        updates.recordingDate = parsed;
      }
    }

    const video = await Video.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    return res.json({ success: true, data: { video } });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/videos/:id ───────────────────────────────────────────────────

async function getVideo(req, res, next) {
  try {
    const video = await Video.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }
    return res.json({ success: true, data: { video } });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/videos/:id/transcript ────────────────────────────────────────

async function getTranscript(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid video id' });
    }

    const video = await Video.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).select('_id transcriptStatus transcriptLanguage transcriptSegmentCount hasTranscript transcriptError').lean();

    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    const transcript = await Transcript.findOne({
      videoId: video._id,
      userId: req.user.id,
    }).lean();

    return res.json({
      success: true,
      data: {
        video: {
          _id: video._id,
          transcriptStatus: video.transcriptStatus ?? 'none',
          transcriptLanguage: video.transcriptLanguage ?? null,
          transcriptSegmentCount: video.transcriptSegmentCount ?? 0,
          hasTranscript: Boolean(video.hasTranscript),
          transcriptError: video.transcriptError ?? null,
        },
        transcript: transcript ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── DELETE /api/v1/videos/:id ────────────────────────────────────────────────

async function deleteVideo(req, res, next) {
  try {
    const video = await Video.findOne({ _id: req.params.id, userId: req.user.id });
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    // ── Gather everything that belongs to this video before deleting docs ──
    const [jobs, clips] = await Promise.all([
      Job.find({ videoId: video._id }).select('_id').lean(),
      Clip.find({ videoId: video._id }).lean(),
    ]);

    // ── Delete files on disk ──────────────────────────────────────────────
    safeUnlink(video.filePath);
    safeUnlink(video.thumbnailPath);

    // Worker scratch thumbnails live in uploads/thumbnails/<jobId>/
    const jobIds = jobs.map((j) => String(j._id));
    jobIds.forEach((jobId) => {
      safeRemoveDir(path.join(THUMBNAILS_DIR, jobId));
      safeRemoveDir(path.join(FACE_SAMPLES_DIR, jobId));
    });

    // Cached ffmpeg clips are named <videoId>_<start>_<end>.mp4
    try {
      if (fs.existsSync(CLIPS_DIR)) {
        const prefix = `${String(video._id)}_`;
        fs.readdirSync(CLIPS_DIR)
          .filter((name) => name.startsWith(prefix) && name.endsWith('.mp4'))
          .forEach((name) => safeUnlink(path.join(CLIPS_DIR, name)));
      }
    } catch (err) {
      console.warn('[videos] Could not purge cached clips:', err.message);
    }

    // Saved clip files + their thumbnails (only if not shared with another clip)
    for (const clip of clips) {
      const shared = await Clip.countDocuments({
        clipPath: clip.clipPath,
        _id: { $ne: clip._id },
      });
      if (!shared) safeUnlink(clip.clipPath);
      safeUnlink(clip.thumbnailPath);
    }

    // ── Cascade DB deletes ────────────────────────────────────────────────
    await Promise.all([
      Detection.deleteMany({ videoId: video._id }),
      Incident.deleteMany({ videoId: video._id }),
      Clip.deleteMany({ videoId: video._id }),
      Job.deleteMany({ videoId: video._id }),
      FaceSample.deleteMany({ videoId: video._id }),
      Transcript.deleteMany({ videoId: video._id }),
      // Drop stale references from saved searches
      SearchHistory.updateMany(
        { userId: req.user.id },
        { $pull: { 'query.videoIds': video._id } }
      ),
      video.deleteOne(),
    ]);

    return res.json({ success: true, data: { message: 'Video and associated data deleted' } });
  } catch (err) {
    next(err);
  }
}

module.exports = { uploadVideo, listVideos, getVideo, getTranscript, updateVideo, deleteVideo };
