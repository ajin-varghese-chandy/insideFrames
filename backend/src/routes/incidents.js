'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const {
  listIncidents, getIncident, streamClip,
  saveClip, listClips, updateClip, streamSavedClip, deleteClip,
  listIncidentQueue, updateIncident, addIncidentNote,
} = require('../controllers/incidentController');

const router = Router();

// ── Incident review queue (must precede /incidents/:id) ────────────────────
router.get('/incidents',            authenticate, listIncidentQueue);
router.patch('/incidents/:id',      authenticate, updateIncident);
router.post('/incidents/:id/notes', authenticate, addIncidentNote);

// ── Incident + on-the-fly clip routes (mounted at /api/v1) ──────────────────
router.get('/videos/:id/incidents', authenticate, listIncidents);
router.get('/incidents/:id',        authenticate, getIncident);
router.get('/videos/:id/clip',      authenticate, streamClip);

// ── Saved clips ──────────────────────────────────────────────────────────────
router.post('/clips',          authenticate, saveClip);
router.get('/clips',            authenticate, listClips);
router.patch('/clips/:id',      authenticate, updateClip);
router.get('/clips/:id',        authenticate, streamSavedClip);
router.delete('/clips/:id',     authenticate, deleteClip);

module.exports = router;
