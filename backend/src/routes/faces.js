'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { uploadPersonPhoto, uploadSearchPhoto } = require('../config/multerImage');
const {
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
} = require('../controllers/faceController');

const router = Router();

router.use(authenticate);

// Registered people
router.get('/people', listPeople);
router.post('/people', uploadPersonPhoto, createPerson);
router.post('/people/from-sample', createPersonFromSample);
router.get('/people/:id', getPerson);
router.patch('/people/:id', updatePerson);
router.post('/people/:id/photo', uploadPersonPhoto, replacePersonPhoto);
router.delete('/people/:id', deletePerson);

// Search footage by photo
router.post('/search', uploadSearchPhoto, searchByPhoto);
router.get('/search/:jobId', getSearchJob);

// Faces found in processed videos
router.get('/appearances', listAppearances);

// Counters for the Faces page header
router.get('/stats', getStats);

module.exports = router;
