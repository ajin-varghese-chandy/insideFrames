'use strict';

/**
 * FFmpeg-based clip extraction.
 *
 * Cuts an accurate clip (re-encoded H.264 so any browser can play it) and
 * caches it on disk: uploads/clips/<videoId>_<start>_<end>.mp4
 *
 * Accuracy notes:
 *   - The requested window is honoured exactly; there is no hidden pre-roll
 *     that shifts the start or stretches the end of the clip.
 *   - -ss before -i seeks quickly, and because the output is re-encoded,
 *     FFmpeg decodes and discards up to the exact requested frame.
 *   - The window is clamped to the source duration and rounded to milliseconds
 *     so the cache key always matches the window that was actually cut.
 *   - Clips are written to a temporary file and moved into place, so readers
 *     never see a half-written MP4.
 */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const CLIPS_DIR = path.join(__dirname, '..', '..', 'uploads', 'clips');
const MIN_CLIP_SECONDS = 0.1;

// One FFmpeg job per output file — concurrent requests for the same window
// share the result instead of racing to write the same MP4.
const inFlight = new Map();

function ensureClipsDir() {
  fs.mkdirSync(CLIPS_DIR, { recursive: true });
  return CLIPS_DIR;
}

function roundMillis(value) {
  return Math.round(value * 1000) / 1000;
}

function hasUsableFile(filePath) {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).size > 0;
  } catch {
    return false;
  }
}

/**
 * Validate and clamp a clip window.
 *
 * Returns { start, end } in seconds, rounded to milliseconds. Throws when the
 * inputs are not finite numbers so controllers can answer with 400 instead of
 * handing bad values to FFmpeg.
 */
function normalizeClipWindow(startTime, endTime, duration = null) {
  let start = Number(startTime);
  let end = Number(endTime);

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error('startTime and endTime must be numbers');
  }

  start = Math.max(0, start);
  end = Math.max(start + MIN_CLIP_SECONDS, end);

  const sourceDuration = Number(duration);
  if (Number.isFinite(sourceDuration) && sourceDuration > 0) {
    start = Math.min(start, Math.max(0, sourceDuration - MIN_CLIP_SECONDS));
    end = Math.min(Math.max(start + MIN_CLIP_SECONDS, end), sourceDuration);
  }

  return {
    start: roundMillis(start),
    end: roundMillis(Math.max(start + MIN_CLIP_SECONDS, end)),
  };
}

function clipPathFor(videoId, startTime, endTime) {
  const dir = ensureClipsDir();
  const safeVideoId = String(videoId).replace(/[^a-z0-9_-]+/gi, '_');
  const s = roundMillis(Number(startTime)).toFixed(3);
  const e = roundMillis(Number(endTime)).toFixed(3);
  return path.join(dir, `${safeVideoId}_${s}_${e}.mp4`);
}

function buildClipArgs({ sourceVideoPath, outPath, start, end }) {
  const duration = Math.max(MIN_CLIP_SECONDS, end - start);

  return [
    '-y',
    '-ss', start.toFixed(3),
    '-i', sourceVideoPath,
    '-t', duration.toFixed(3),
    '-sn', '-dn',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    // Browsers require 4:2:0; also keep H.264 dimensions even.
    '-pix_fmt', 'yuv420p',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    '-avoid_negative_ts', 'make_zero',
    outPath,
  ];
}

/**
 * Extract a thumbnail frame from a generated clip (near the start, but not
 * past the end of short clips).
 * Returns the absolute path of the JPEG, or null on failure.
 */
async function createClipThumbnail(clipPath, clipId, duration = null) {
  const thumbsDir = path.join(CLIPS_DIR, 'thumbs');
  fs.mkdirSync(thumbsDir, { recursive: true });
  const outPath = path.join(thumbsDir, `${clipId}.jpg`);

  if (hasUsableFile(outPath)) {
    return outPath;
  }

  const clipDuration = Number(duration);
  const seek = Number.isFinite(clipDuration) && clipDuration > 0
    ? Math.min(1, Math.max(0.1, clipDuration * 0.25))
    : 0.5;

  // Fall back to the first frame if the seek lands past the end.
  for (const at of [seek, 0]) {
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-ss', at.toFixed(3),
        '-i', clipPath,
        '-frames:v', '1',
        '-q:v', '3',
        outPath,
      ], { timeout: 30000 });
      if (hasUsableFile(outPath)) {
        return outPath;
      }
    } catch {
      // Try the next seek position.
    }
  }
  return null;
}

/**
 * Cut a clip from sourceVideo between startTime and endTime (seconds).
 * Returns the absolute path of the generated (or cached) MP4.
 *
 * Pass *duration* (the source video length) to clamp the window and avoid
 * cutting past the end of the file.
 */
async function createClip(sourceVideoPath, videoId, startTime, endTime, duration = null) {
  const { start, end } = normalizeClipWindow(startTime, endTime, duration);
  const outPath = clipPathFor(videoId, start, end);

  // Serve from cache if it already exists.
  if (hasUsableFile(outPath)) {
    return outPath;
  }
  if (inFlight.has(outPath)) {
    return inFlight.get(outPath);
  }

  const job = (async () => {
    const tmpPath = `${outPath}.${process.pid}.${Date.now()}.part.mp4`;
    const args = buildClipArgs({
      sourceVideoPath,
      outPath: tmpPath,
      start,
      end,
    });

    try {
      const { stderr } = await execFileAsync('ffmpeg', args, {
        timeout: Math.max(120000, Math.ceil((end - start + 30) * 2000)),
      });
      if (!hasUsableFile(tmpPath)) {
        throw new Error(`FFmpeg produced no output. stderr: ${stderr?.slice(-400)}`);
      }

      // Another process may have completed the same window while this one ran.
      if (hasUsableFile(outPath)) {
        fs.unlinkSync(tmpPath);
      } else {
        fs.renameSync(tmpPath, outPath);
      }
      return outPath;
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Best effort cleanup only.
      }
      throw err;
    }
  })();

  inFlight.set(outPath, job);
  try {
    return await job;
  } finally {
    inFlight.delete(outPath);
  }
}

module.exports = {
  createClip,
  createClipThumbnail,
  normalizeClipWindow,
  buildClipArgs,
  clipPathFor,
  CLIPS_DIR,
};
