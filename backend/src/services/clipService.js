'use strict';

/**
 * FFmpeg-based clip extraction.
 *
 * Cuts an accurate clip (re-encoded H.264 so any browser can play it)
 * and caches it on disk: uploads/clips/<videoId>_<start>_<end>.mp4
 */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const CLIPS_DIR = path.join(__dirname, '..', '..', 'uploads', 'clips');

function ensureClipsDir() {
  fs.mkdirSync(CLIPS_DIR, { recursive: true });
  return CLIPS_DIR;
}

function clipPathFor(videoId, startTime, endTime) {
  const dir = ensureClipsDir();
  // Keep 2 decimals so nearby windows (10.1–10.8 vs 10.0–11.0) never collide
  // on the same cache file. Floor/ceil used to merge different clips.
  const s = startTime.toFixed(2);
  const e = endTime.toFixed(2);
  return path.join(dir, `${videoId}_${s}_${e}.mp4`);
}

/**
 * Extract a thumbnail frame from a generated clip (at ~1s in).
 * Returns the absolute path of the JPEG, or null on failure.
 */
async function createClipThumbnail(clipPath, clipId) {
  const thumbsDir = path.join(CLIPS_DIR, 'thumbs');
  fs.mkdirSync(thumbsDir, { recursive: true });
  const outPath = path.join(thumbsDir, `${clipId}.jpg`);

  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
    return outPath;
  }

  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-ss', '1',
      '-i', clipPath,
      '-frames:v', '1',
      '-q:v', '3',
      outPath,
    ], { timeout: 30000 });
    return fs.existsSync(outPath) ? outPath : null;
  } catch (err) {
    return null;
  }
}

/**
 * Cut a clip from sourceVideo between startTime and endTime (seconds).
 * Returns the absolute path of the generated (or cached) MP4.
 */
async function createClip(sourceVideoPath, videoId, startTime, endTime) {
  const outPath = clipPathFor(videoId, startTime, endTime);

  // Serve from cache if it already exists
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
    return outPath;
  }

  const duration = Math.max(1, endTime - startTime);

  // -ss before -i for a fast seek, then re-encode for frame accuracy
  const args = [
    '-y',
    '-ss', String(Math.max(0, startTime - 1)),   // 1s pre-roll for context
    '-i', sourceVideoPath,
    '-t', String(duration + 1),                   // include pre-roll
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-c:a', 'aac',
    '-movflags', '+faststart',
    outPath,
  ];

  const { stderr } = await execFileAsync('ffmpeg', args, { timeout: 120000 });
  if (!fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
    throw new Error(`FFmpeg produced no output. stderr: ${stderr?.slice(-400)}`);
  }
  return outPath;
}

module.exports = { createClip, createClipThumbnail, clipPathFor, CLIPS_DIR };
