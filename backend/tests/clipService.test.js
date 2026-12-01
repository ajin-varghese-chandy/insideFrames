'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const {
  normalizeClipWindow,
  buildClipArgs,
  clipPathFor,
} = require('../src/services/clipService');

const execFileAsync = promisify(execFile);

test('normalizeClipWindow rejects non-numeric input', () => {
  assert.throws(() => normalizeClipWindow('abc', 5), /must be numbers/);
  assert.throws(() => normalizeClipWindow(1, NaN), /must be numbers/);
});

test('normalizeClipWindow clamps to the source and keeps a minimum length', () => {
  assert.deepEqual(normalizeClipWindow(-3, 4.25, 10), { start: 0, end: 4.25 });
  assert.deepEqual(normalizeClipWindow(7, 12, 10), { start: 7, end: 10 });
  assert.deepEqual(normalizeClipWindow(4, 4, 10), { start: 4, end: 4.1 });
  // Milliseconds, not centiseconds: nearby windows must not share a cache key.
  assert.deepEqual(normalizeClipWindow(1.2345, 2.3456), { start: 1.235, end: 2.346 });
});

test('buildClipArgs cuts exactly the requested window', () => {
  const args = buildClipArgs({
    sourceVideoPath: 'source.mp4',
    outPath: 'out.mp4',
    start: 12.5,
    end: 17.75,
  });

  assert.equal(args[args.indexOf('-ss') + 1], '12.500');
  assert.equal(args[args.indexOf('-t') + 1], '5.250');
  assert.equal(args[args.indexOf('-i') + 1], 'source.mp4');
  assert.ok(args.includes('yuv420p'), 'browser-compatible pixel format');
  assert.ok(args.includes('scale=trunc(iw/2)*2:trunc(ih/2)*2'), 'even dimensions for H.264');
  assert.equal(args[args.length - 1], 'out.mp4');
});

test('clipPathFor keeps distinct nearby windows on distinct files', () => {
  const videoId = '64b000000000000000000000';
  const a = clipPathFor(videoId, 10.0, 11.0);
  const b = clipPathFor(videoId, 10.001, 11.0);

  assert.notEqual(a, b);
  assert.ok(path.basename(a).startsWith(`${videoId}_10.000_11.000`));
  assert.ok(path.basename(b).startsWith(`${videoId}_10.001_11.000`));
});

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

test('FFmpeg output starts and ends on the requested boundaries', async (t) => {
  if (!hasFfmpeg()) {
    t.skip('ffmpeg/ffprobe not available');
    return;
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'insideframes-clip-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const source = path.join(tmp, 'source.mp4');
  const output = path.join(tmp, 'clip.mp4');

  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi',
    '-i', 'testsrc2=duration=6:size=320x240:rate=10',
    '-pix_fmt', 'yuv420p',
    source,
  ], { timeout: 60000 });

  await execFileAsync('ffmpeg', buildClipArgs({
    sourceVideoPath: source,
    outPath: output,
    start: 1.25,
    end: 3.0,
  }), { timeout: 60000 });

  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    output,
  ], { timeout: 30000 });

  const duration = parseFloat(stdout.trim());
  assert.ok(
    Math.abs(duration - 1.75) <= 0.12,
    `clip should be ~1.75s, got ${duration}s`
  );
});
