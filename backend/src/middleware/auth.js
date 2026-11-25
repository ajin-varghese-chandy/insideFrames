'use strict';

const jwt = require('jsonwebtoken');

/**
 * Verifies the Bearer access token from the Authorization header.
 * Attaches the decoded payload as req.user.
 */
async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization;

    // For media requests (video/stream) the browser cannot send an Authorization
    // header, so we also accept ?token= as a fallback.
    let token;
    if (header && header.startsWith('Bearer ')) {
      token = header.slice(7);
    } else if (req.query.token) {
      token = req.query.token;
    } else {
      return res.status(401).json({ success: false, message: 'Missing or malformed Authorization header' });
    }
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    let payload;
    try {
      payload = jwt.verify(token, secret);
    } catch (err) {
      const message =
        err.name === 'TokenExpiredError'
          ? 'Access token has expired'
          : 'Invalid access token';
      return res.status(401).json({ success: false, message });
    }

    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { authenticate };
