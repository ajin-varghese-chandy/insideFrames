'use strict';

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const Person = require('../models/Person');

function normalizeTags(input) {
  if (!Array.isArray(input)) {
    if (typeof input === 'string') input = input.split(',');
    else return [];
  }
  return [...new Set(input.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 50);
}
const FaceSample = require('../models/FaceSample');
const Job = require('../models/Job');
const Detection = require('../models/Detection');

const FACE_ROOT = path.join(__dirname, '..', '..', 'uploads', 'faces');

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.warn('[faces] Could not delete file', filePath, err.message);
  }
}

function isObjectId(value) {
  return mongoose.isValidObjectId(value);
}

/**
 * Resolve a stored thumbnail path (e.g. "../backend/uploads/faces/samples/…")
 * to an absolute path under the uploads directory.
 */
function resolveUploadPath(storedPath) {
  if (!storedPath) return null;
  const normalized = String(storedPath).replace(/\\/g, '/');
  const marker = normalized.includes('faces/') ? 'faces/' : 'thumbnails/';
  const idx = normalized.indexOf(marker);
  if (idx === -1) return null;
  return path.join(__dirname, '..', '..', 'uploads', normalized.slice(idx));
}

function uploadFileExists(storedPath) {
  const abs = resolveUploadPath(storedPath);
  if (!abs) return false;
  try {
    return fs.existsSync(abs);
  } catch {
    return false;
  }
}

function publicPerson(person) {
  const obj = person.toObject ? person.toObject() : { ...person };
  delete obj.embedding;
  return obj;
}

/**
 * Remove the source photo and saved samples for a person.
 * Called on delete and when a photo is replaced.
 */
async function purgePersonSamples(userId, personId) {
  const samples = await FaceSample.find({ userId, personId }).select('thumbnailPath').lean();
  samples.forEach((s) => safeUnlink(s.thumbnailPath));
  await FaceSample.deleteMany({ userId, personId });
  // Drop stale face tags from detections so the UI does not show a deleted
  // person. Detection has no userId field, but personId is already unique to
  // this user, so the filter is still ownership-safe.
  await Detection.updateMany(
    { 'face.personId': personId },
    { $unset: { face: '' } }
  ).catch(() => {});
}

async function enqueueFaceJob({ userId, kind, personId, imagePath, sourceSampleId }) {
  const payload = personId ? { imagePath, personId } : { imagePath };
  if (sourceSampleId) payload.sourceSampleId = sourceSampleId;

  return Job.create({
    userId,
    kind,
    personId: personId || null,
    status: 'queued',
    payload,
    settings: {},
  });
}

// ─── POST /api/v1/faces/people ────────────────────────────────────────────────

async function createPerson(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'An image file ("image") is required' });
    }

    const name = String(req.body.name || '').trim();
    if (!name) {
      safeUnlink(req.file.path);
      return res.status(400).json({ success: false, message: 'name is required' });
    }

    const person = await Person.create({
      userId: req.user.id,
      name,
      notes: String(req.body.notes || '').trim(),
      status: 'pending',
      sourceImagePath: req.file.path,
    });

    const job = await enqueueFaceJob({
      userId: req.user.id,
      kind: 'face_enroll',
      personId: person._id,
      imagePath: req.file.path,
    });

    return res.status(201).json({
      success: true,
      data: { person: publicPerson(person), job },
    });
  } catch (err) {
    if (req.file) safeUnlink(req.file.path);
    next(err);
  }
}

// ─── POST /api/v1/faces/people/from-sample ────────────────────────────────────
// Register a new person from an already-detected face sample. The sample's
// thumbnail is copied to a stable source image and enrolled like a normal photo.

async function createPersonFromSample(req, res, next) {
  try {
    const sampleId = String(req.body?.sampleId || '').trim();
    const name = String(req.body?.name || '').trim();
    const notes = String(req.body?.notes || '').trim();

    if (!sampleId || !mongoose.isValidObjectId(sampleId)) {
      return res.status(400).json({ success: false, message: 'A valid sampleId is required' });
    }
    if (!name) {
      return res.status(400).json({ success: false, message: 'name is required' });
    }

    const sample = await FaceSample.findOne({ _id: sampleId, userId: req.user.id }).lean();
    if (!sample) {
      return res.status(404).json({ success: false, message: 'Face sample not found' });
    }
    if (!sample.thumbnailPath) {
      return res.status(400).json({ success: false, message: 'This sample has no saved face image' });
    }

    // Resolve the sample thumbnail to an absolute path on disk.
    const normalized = String(sample.thumbnailPath).replace(/\\/g, '/');
    const idx = normalized.indexOf('faces/');
    if (idx === -1) {
      return res.status(400).json({ success: false, message: 'Could not resolve the sample image path' });
    }
    const sourceAbs = path.join(__dirname, '..', '..', 'uploads', normalized.slice(idx));

    if (!fs.existsSync(sourceAbs)) {
      return res.status(400).json({ success: false, message: 'The sample image file is missing on disk' });
    }

    const person = await Person.create({
      userId: req.user.id,
      name,
      notes,
      status: 'pending',
      sourceImagePath: sourceAbs,
    });

    // Copy into a stable location owned by this person so reprocessing a video
    // (which may delete the sample dir) does not invalidate the enrolment.
    const stableDir = path.join(__dirname, '..', '..', 'uploads', 'faces', 'people');
    fs.mkdirSync(stableDir, { recursive: true });
    const stablePath = path.join(stableDir, `${person._id}_source.jpg`);
    try {
      fs.copyFileSync(sourceAbs, stablePath);
      person.sourceImagePath = stablePath;
      await person.save();
    } catch (err) {
      // Fall back to the original path; enrolment may still work.
      console.warn('[faces] Could not copy sample image:', err.message);
    }

    const job = await enqueueFaceJob({
      userId: req.user.id,
      kind: 'face_enroll',
      personId: person._id,
      imagePath: person.sourceImagePath,
      sourceSampleId: sample._id,
    });

    return res.status(201).json({
      success: true,
      data: { person: publicPerson(person), job },
    });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/faces/people ─────────────────────────────────────────────────

async function listPeople(req, res, next) {
  try {
    const filter = { userId: req.user.id };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.q) {
      filter.name = { $regex: String(req.query.q).trim(), $options: 'i' };
    }

    const people = await Person.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({ success: true, data: { people } });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/faces/people/:id ─────────────────────────────────────────────

async function getPerson(req, res, next) {
  try {
    const person = await Person.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!person) {
      return res.status(404).json({ success: false, message: 'Person not found' });
    }

    const sampleCount = await FaceSample.countDocuments({
      userId: req.user.id,
      personId: person._id,
    });

    return res.json({ success: true, data: { person: { ...person, sampleCount } } });
  } catch (err) {
    next(err);
  }
}

// ─── PATCH /api/v1/faces/people/:id ───────────────────────────────────────────

async function updatePerson(req, res, next) {
  try {
    const updates = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) {
        return res.status(400).json({ success: false, message: 'name cannot be empty' });
      }
      updates.name = name;
    }
    if (req.body.notes !== undefined) {
      updates.notes = String(req.body.notes).trim();
    }
    if (req.body.tags !== undefined) {
      updates.tags = normalizeTags(req.body.tags);
    }

    const person = await Person.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!person) {
      return res.status(404).json({ success: false, message: 'Person not found' });
    }

    // Keep the denormalised name on samples in sync.
    if (updates.name) {
      await FaceSample.updateMany(
        { userId: req.user.id, personId: person._id },
        { $set: { personName: updates.name } }
      );
      await Detection.updateMany(
        { 'face.personId': person._id },
        { $set: { 'face.personName': updates.name } }
      ).catch(() => {});
    }

    return res.json({ success: true, data: { person } });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/faces/people/:id/photo ──────────────────────────────────────
// Replace the enrolment photo and re-run face extraction.

async function replacePersonPhoto(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'An image file ("image") is required' });
    }

    const person = await Person.findOne({ _id: req.params.id, userId: req.user.id });
    if (!person) {
      safeUnlink(req.file.path);
      return res.status(404).json({ success: false, message: 'Person not found' });
    }

    await purgePersonSamples(person.userId, person._id);
    safeUnlink(person.sourceImagePath);
    safeUnlink(person.thumbnailPath);

    person.sourceImagePath = req.file.path;
    person.thumbnailPath = null;
    person.status = 'pending';
    person.error = null;
    person.faceScore = null;
    await person.save();

    const job = await enqueueFaceJob({
      userId: req.user.id,
      kind: 'face_enroll',
      personId: person._id,
      imagePath: req.file.path,
    });

    return res.json({ success: true, data: { person: publicPerson(person), job } });
  } catch (err) {
    if (req.file) safeUnlink(req.file.path);
    next(err);
  }
}

// ─── DELETE /api/v1/faces/people/:id ──────────────────────────────────────────

async function deletePerson(req, res, next) {
  try {
    const person = await Person.findOne({ _id: req.params.id, userId: req.user.id });
    if (!person) {
      return res.status(404).json({ success: false, message: 'Person not found' });
    }

    await purgePersonSamples(person.userId, person._id);
    safeUnlink(person.thumbnailPath);
    safeUnlink(person.sourceImagePath);

    // Cancel any enrolment job still queued for this person.
    await Job.updateMany(
      { userId: req.user.id, personId: person._id, status: 'queued' },
      { $set: { status: 'cancelled', stage: 'Person deleted' } }
    );

    await person.deleteOne();

    return res.json({ success: true, data: { message: 'Person deleted' } });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/faces/search ────────────────────────────────────────────────

async function searchByPhoto(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'An image file ("image") is required' });
    }

    const job = await enqueueFaceJob({
      userId: req.user.id,
      kind: 'face_search',
      imagePath: req.file.path,
    });

    return res.status(202).json({ success: true, data: { job } });
  } catch (err) {
    if (req.file) safeUnlink(req.file.path);
    next(err);
  }
}

// ─── GET /api/v1/faces/search/:jobId ──────────────────────────────────────────

async function getSearchJob(req, res, next) {
  try {
    const job = await Job.findOne({
      _id: req.params.jobId,
      userId: req.user.id,
      kind: 'face_search',
    }).lean();

    if (!job) {
      return res.status(404).json({ success: false, message: 'Face search job not found' });
    }

    return res.json({ success: true, data: { job } });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/faces/appearances ────────────────────────────────────────────

async function listAppearances(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 24));
    const skip = (page - 1) * limit;

    const filter = { userId: req.user.id };

    if (req.query.personId) {
      if (!isObjectId(req.query.personId)) {
        return res.status(400).json({ success: false, message: 'Invalid personId' });
      }
      filter.personId = req.query.personId;
    }
    if (req.query.videoId) {
      if (!isObjectId(req.query.videoId)) {
        return res.status(400).json({ success: false, message: 'Invalid videoId' });
      }
      filter.videoId = req.query.videoId;
    }
    if (req.query.matched === 'true' && !filter.personId) filter.personId = { $ne: null };
    if (req.query.matched === 'false') {
      if (filter.personId) filter.$and = [{ personId: null }];
      else filter.personId = null;
    }

    const [samples, total] = await Promise.all([
      FaceSample.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('videoId', 'originalName cameraName location duration thumbnailPath')
        .lean(),
      FaceSample.countDocuments(filter),
    ]);

    // Face crops can go missing while their database rows survive (for example
    // when a samples directory is cleaned up by hand). Fall back to the person
    // crop for the same track so the grid shows a usable image, not a broken
    // card, and the user can still open the right moment in the video.
    const missingThumbs = samples.filter((sample) => !uploadFileExists(sample.thumbnailPath));
    if (missingThumbs.length) {
      const pairs = missingThumbs
        .map((sample) => ({
          videoId: sample.videoId?._id ?? sample.videoId,
          trackId: sample.trackId,
        }))
        .filter((pair) => pair.videoId && pair.trackId);

      if (pairs.length) {
        const detections = await Detection.find({
          $or: pairs.map(({ videoId, trackId }) => ({ videoId, trackId })),
        })
          .select('videoId trackId thumbnailPath timestamp')
          .sort({ timestamp: 1 })
          .lean();

        const fallbackByTrack = new Map();
        for (const det of detections) {
          const key = `${det.videoId}:${det.trackId}`;
          if (det.thumbnailPath && !fallbackByTrack.has(key)) {
            fallbackByTrack.set(key, det.thumbnailPath);
          }
        }

        for (const sample of missingThumbs) {
          const videoId = sample.videoId?._id ?? sample.videoId;
          sample.fallbackThumbnailPath =
            fallbackByTrack.get(`${videoId}:${sample.trackId}`) ?? null;
        }
      }
    }

    return res.json({
      success: true,
      data: {
        samples,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/v1/faces/stats ──────────────────────────────────────────────────

async function getStats(req, res, next) {
  try {
    const userId = req.user.id;
    const [people, ready, pending, failed, samples, matched] = await Promise.all([
      Person.countDocuments({ userId }),
      Person.countDocuments({ userId, status: 'ready' }),
      Person.countDocuments({ userId, status: 'pending' }),
      Person.countDocuments({ userId, status: 'failed' }),
      FaceSample.countDocuments({ userId }),
      FaceSample.countDocuments({ userId, personId: { $ne: null } }),
    ]);

    return res.json({
      success: true,
      data: { people, ready, pending, failed, samples, matched },
    });
  } catch (err) {
    next(err);
  }
}

async function updateFaceSampleTags(req, res, next) {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids
      : req.params?.id
      ? [req.params.id]
      : [];
    const validIds = ids.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid face sample ids provided' });
    }

    const tags = normalizeTags(req.body?.tags ?? []);
    const mode = req.body?.mode || 'replace';

    const filter = {
      _id: { $in: validIds.map((id) => new mongoose.Types.ObjectId(id)) },
      userId: new mongoose.Types.ObjectId(req.user.id),
    };

    if (mode === 'add') {
      await FaceSample.updateMany(filter, { $addToSet: { tags: { $each: tags } } });
    } else if (mode === 'remove') {
      await FaceSample.updateMany(filter, { $pull: { tags: { $in: tags } } });
    } else {
      await FaceSample.updateMany(filter, { $set: { tags } });
    }

    const updated = await FaceSample.find(filter).select('_id tags').lean();
    return res.json({ success: true, data: { updated } });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createPerson,
  createPersonFromSample,
  listPeople,
  getPerson,
  updatePerson,
  replacePersonPhoto,
  deletePerson,
  searchByPhoto,
  getSearchJob,
  listAppearances,
  getStats,
  updateFaceSampleTags,
  FACE_ROOT, // exported for tests / diagnostics
};
