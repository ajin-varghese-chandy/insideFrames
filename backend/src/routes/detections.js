'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { getDetections, getEvents, getEvent, updateDetectionTags } = require('../controllers/detectionController');

const router = Router();

router.use(authenticate);

// Video-scoped detection endpoints
router.get('/videos/:id/detections', getDetections);
router.get('/videos/:id/events', getEvents);

// Single event (track) by trackId — scoped to one video (preferred)
router.get('/videos/:id/events/:trackId', getEvent);

// Legacy, unscoped route. Only searches the caller's own videos; pass
// ?videoId= to disambiguate. Kept so older clients keep working.
router.get('/events/:id', getEvent);

// Tag detections (single or bulk)
router.patch('/detections/tags', updateDetectionTags);
router.patch('/detections/:id/tags', (req, res, next) => {
  req.body = { ...(req.body || {}), ids: [req.params.id] };
  return updateDetectionTags(req, res, next);
});

module.exports = router;
