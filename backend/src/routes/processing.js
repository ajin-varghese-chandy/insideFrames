'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const {
  createJob,
  listJobs,
  getJob,
  cancelJob,
  retryJob,
  claimJob,
  extractFaces,
} = require('../controllers/processingController');

const router = Router();

// Worker claim endpoint — authenticated by X-Worker-Secret, not JWT
router.get('/jobs/claim', claimJob);

// All other job routes require JWT
router.post('/videos/:id/process', authenticate, createJob);
router.post('/videos/:id/extract-faces', authenticate, extractFaces);
router.get('/jobs', authenticate, listJobs);
router.get('/jobs/:id', authenticate, getJob);
router.post('/jobs/:id/cancel', authenticate, cancelJob);
router.post('/jobs/:id/retry', authenticate, retryJob);

module.exports = router;
