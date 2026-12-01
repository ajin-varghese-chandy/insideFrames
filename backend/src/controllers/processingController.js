'use strict';

const mongoose = require('mongoose');
const Job = require('../models/Job');
const Video = require('../models/Video');
const Detection = require('../models/Detection');
const { normalizeObjectClasses } = require('../services/objectClasses');

const ACTIVE_STATUSES = ['queued', 'processing'];

// Guard rails: a tiny frame interval on a long recording can queue tens of
// thousands of YOLO inferences, so clamp user-supplied settings server-side.
const FRAME_INTERVAL_MIN = 0.5;
const FRAME_INTERVAL_MAX = 60;
const CONFIDENCE_MIN = 0.05;
const CONFIDENCE_MAX = 0.95;

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}


// ─── POST /api/v1/videos/:id/process ─────────────────────────────────────────

async function createJob(req, res, next) {
  try {
    const video = await Video.findOne({ _id: req.params.id, userId: req.user.id });
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    // Prevent duplicate active job
    const existing = await Job.findOne({ videoId: video._id, status: { $in: ACTIVE_STATUSES } });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `A job is already ${existing.status} for this video`,
        data: { job: existing },
      });
    }

    const { frameInterval, confidenceThreshold, objectClasses } = req.body || {};

    // Reprocessing: reuse the settings of the last completed run unless the
    // caller explicitly passes new ones.
    let previousSettings = null;
    if (frameInterval == null && confidenceThreshold == null && objectClasses == null) {
      const previous = await Job.findOne({
        videoId: video._id,
        status: 'completed',
      }).sort({ createdAt: -1 }).lean();
      previousSettings = previous?.settings ?? null;
    }

    const classes = normalizeObjectClasses(objectClasses ?? previousSettings?.objectClasses);

    const settings = {
      frameInterval: clampNumber(
        frameInterval ?? previousSettings?.frameInterval,
        FRAME_INTERVAL_MIN, FRAME_INTERVAL_MAX, 2
      ),
      confidenceThreshold: clampNumber(
        confidenceThreshold ?? previousSettings?.confidenceThreshold,
        CONFIDENCE_MIN, CONFIDENCE_MAX, 0.25
      ),
    };
    // An empty/missing selection means "use the worker default profile".
    if (classes.length > 0) settings.objectClasses = classes;

    const job = await Job.create({
      kind: 'video',
      videoId: video._id,
      userId: req.user.id,
      status: 'queued',
      settings,
    });

    // Update the video status to queued
    await Video.findByIdAndUpdate(video._id, { processingStatus: 'queued' });

    return res.status(201).json({ success: true, data: { job } });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/jobs/:id ─────────────────────────────────────────────────────

async function getJob(req, res, next) {
  try {
    const job = await Job.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!job) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }
    return res.json({ success: true, data: { job } });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/jobs/:id/cancel ────────────────────────────────────────────

async function cancelJob(req, res, next) {
  try {
    const job = await Job.findOne({ _id: req.params.id, userId: req.user.id });
    if (!job) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    if (!ACTIVE_STATUSES.includes(job.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel a job with status "${job.status}"`,
      });
    }

    job.status = 'cancelled';
    job.completedAt = new Date();
    await job.save();

    // Mirror the cancelled state on the video. It can still be re-queued
    // because "cancelled" is not in the active statuses.
    if (job.videoId) {
      await Video.findByIdAndUpdate(job.videoId, { processingStatus: 'cancelled' });
    }

    // An enrolment that is cancelled would otherwise leave the person stuck
    // in "pending" forever.
    if (job.kind === 'face_enroll' && job.personId) {
      const Person = require('../models/Person');
      await Person.updateOne(
        { _id: job.personId },
        { $set: { status: 'failed', error: 'Enrolment cancelled' } }
      );
    }

    return res.json({ success: true, data: { job } });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/jobs/:id/retry ─────────────────────────────────────────────

async function retryJob(req, res, next) {
  try {
    const original = await Job.findOne({ _id: req.params.id, userId: req.user.id });
    if (!original) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    if (!['failed', 'cancelled'].includes(original.status)) {
      return res.status(400).json({
        success: false,
        message: `Only failed or cancelled jobs can be retried (current status: "${original.status}")`,
      });
    }

    // Ensure no active job already exists for this video (face jobs have no
    // video and are retried on their own).
    if (original.videoId) {
      const active = await Job.findOne({ videoId: original.videoId, status: { $in: ACTIVE_STATUSES } });
      if (active) {
        return res.status(409).json({
          success: false,
          message: `A job is already ${active.status} for this video`,
          data: { job: active },
        });
      }
    }

    const retried = await Job.create({
      kind: original.kind || 'video',
      videoId: original.videoId || null,
      personId: original.personId || null,
      payload: original.payload,
      userId: original.userId,
      status: 'queued',
      settings: original.settings,
    });

    if (original.videoId) {
      await Video.findByIdAndUpdate(original.videoId, { processingStatus: 'queued' });
    }

    if (original.kind === 'face_enroll' && original.personId) {
      const Person = require('../models/Person');
      await Person.updateOne(
        { _id: original.personId },
        { $set: { status: 'pending', error: null } }
      );
    }

    return res.status(201).json({ success: true, data: { job: retried } });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/jobs ─────────────────────────────────────────────────────────

async function listJobs(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const baseFilter = { userId: new mongoose.Types.ObjectId(req.user.id) };
    const filter = { userId: req.user.id };
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    if (req.query.kind && req.query.kind !== 'all') filter.kind = req.query.kind;
    if (req.query.videoId) {
      if (!mongoose.isValidObjectId(req.query.videoId)) {
        return res.status(400).json({ success: false, message: 'Invalid videoId' });
      }
      filter.videoId = req.query.videoId;
    }

    const [jobs, total, grouped] = await Promise.all([
      Job.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('videoId', 'originalName location cameraName')
        .populate('personId', 'name status thumbnailPath')
        .lean(),
      Job.countDocuments(filter),
      Job.aggregate([
        { $match: baseFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const counts = { total: 0, queued: 0, processing: 0, completed: 0, failed: 0, cancelled: 0 };
    for (const row of grouped) {
      counts.total += row.count;
      if (row._id && counts[row._id] !== undefined) counts[row._id] = row.count;
    }

    return res.json({
      success: true,
      data: {
        jobs,
        counts,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/jobs/claim (worker-only, no JWT) ────────────────────────────

async function claimJob(req, res, next) {
  try {
    const secret = req.headers['x-worker-secret'];
    if (!secret || secret !== process.env.WORKER_SECRET) {
      return res.status(401).json({ success: false, message: 'Invalid or missing X-Worker-Secret' });
    }

    // Atomically find the oldest queued job and flip it to processing
    const job = await Job.findOneAndUpdate(
      { status: 'queued' },
      { $set: { status: 'processing', claimedAt: new Date(), workerPid: req.body?.pid || null } },
      { sort: { createdAt: 1 }, new: true }
    );

    if (!job) {
      return res.status(204).send(); // No content — queue is empty
    }

    // Mirror status on the video document (face jobs have no video)
    if (job.videoId) {
      await Video.findByIdAndUpdate(job.videoId, { processingStatus: 'processing' });
    }

    return res.json({ success: true, data: { job } });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/videos/:id/extract-faces ───────────────────────────────────
// Lightweight pass: reads the detections already produced for this video and
// runs face detection + matching only. Does not re-run YOLO or replace results.

async function extractFaces(req, res, next) {
  try {
    const video = await Video.findOne({ _id: req.params.id, userId: req.user.id });
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    const detectionCount = await Detection.countDocuments({ videoId: video._id });
    if (!detectionCount) {
      return res.status(400).json({
        success: false,
        message: 'This video has no detections yet — process it first.',
      });
    }

    const existing = await Job.findOne({
      videoId: video._id,
      kind: 'face_extract',
      status: { $in: ACTIVE_STATUSES },
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `A face extraction is already ${existing.status} for this video`,
        data: { job: existing },
      });
    }

    const job = await Job.create({
      kind: 'face_extract',
      videoId: video._id,
      userId: req.user.id,
      status: 'queued',
    });

    return res.status(201).json({ success: true, data: { job } });
  } catch (err) {
    next(err);
  }
}

module.exports = { createJob, listJobs, getJob, cancelJob, retryJob, claimJob, extractFaces };
