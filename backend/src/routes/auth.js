'use strict';

const { Router } = require('express');
const { register, login, refresh, logout, logoutAll } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/refresh', refresh);
router.post('/logout', logout);          // revoke one session (refresh token)
router.post('/logout-all', authenticate, logoutAll);  // revoke every session

module.exports = router;
