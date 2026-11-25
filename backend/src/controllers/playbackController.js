'use strict';

const fs = require('fs');
const path = require('path');
const Video = require('../models/Video');

// ─── GET /api/v1/videos/:id/stream ───────────────────────────────────────────
// Full HTTP range-request streaming.

async function streamVideo(req, res, next) {
  try {
    const video = await Video.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    const filePath = video.filePath;
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Video file not found on disk' });
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const rangeHeader = req.headers.range;

    if (!rangeHeader) {
      // No range header — stream the whole file
      res.writeHead(200, {
        'Content-Type': video.mimeType || 'video/mp4',
        'Content-Length': fileSize,
        'Accept-Ranges': 'bytes',
      });
      return fs.createReadStream(filePath).pipe(res);
    }

    // Parse "bytes=start-end"
    const parts = rangeHeader.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (start > end || start >= fileSize) {
      return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
    }

    const chunkSize = end - start + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': video.mimeType || 'video/mp4',
    });

    const stream = fs.createReadStream(filePath, { start, end });
    stream.pipe(res);

    stream.on('error', (streamErr) => {
      console.error('[playback] Stream error:', streamErr);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: 'Error streaming video' });
      }
    });
  } catch (err) {
    next(err);
  }
}

// Clip extraction lives in controllers/incidentController.js (FFmpeg-based,
// frame-accurate). The old byte-range approximation was removed because it
// cannot seek to keyframes and silently shadowed the real implementation.

module.exports = { streamVideo };
