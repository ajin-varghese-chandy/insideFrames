'use strict';

const { Router } = require('express');
const upload = require('../config/multer');
const { authenticate } = require('../middleware/auth');
const {
  uploadVideo,
  listVideos,
  getVideo,
  getTranscript,
  updateVideo,
  deleteVideo,
} = require('../controllers/videoController');

const router = Router();

// All video routes require authentication
router.use(authenticate);

router.post('/upload', upload.single('video'), uploadVideo);
router.get('/', listVideos);
router.get('/:id/transcript', getTranscript);
router.get('/:id', getVideo);
router.patch('/:id', updateVideo);
router.delete('/:id', deleteVideo);

module.exports = router;
