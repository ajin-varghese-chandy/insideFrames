'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { streamVideo } = require('../controllers/playbackController');

const router = Router();

router.use(authenticate);

// NOTE: /:id/clip is handled by routes/incidents.js (FFmpeg-based clip
// generation) — do not re-add it here or it will shadow that route.

router.get('/:id/stream', streamVideo);

module.exports = router;
