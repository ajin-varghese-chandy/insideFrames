'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { search, getSearchHistory } = require('../controllers/searchController');

const router = Router();

router.use(authenticate);

router.post('/', search);
router.get('/history', getSearchHistory);

module.exports = router;
