'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const {
  search,
  getSearchHistory,
  deleteSearchHistoryItem,
  clearSearchHistory,
} = require('../controllers/searchController');

const router = Router();

router.use(authenticate);

router.post('/', search);
router.get('/history', getSearchHistory);
router.delete('/history/:id', deleteSearchHistoryItem);
router.delete('/history', clearSearchHistory);

module.exports = router;
