'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { rateLimit } = require('../middleware/security');
const {
  search,
  searchTranscript,
  aiSearch,
  getSearchHistory,
  deleteSearchHistoryItem,
  clearSearchHistory,
} = require('../controllers/searchController');

const router = Router();

router.use(authenticate);

// Natural-language searches call an external model, so give them their own
// tighter per-IP budget on top of the global API limiter.
router.post(
  '/ai',
  rateLimit({ name: 'ai-search', windowMs: 60 * 1000, max: 20 }),
  aiSearch
);
router.post('/transcript', searchTranscript);
router.post('/', search);
router.get('/history', getSearchHistory);
router.delete('/history/:id', deleteSearchHistoryItem);
router.delete('/history', clearSearchHistory);

module.exports = router;
