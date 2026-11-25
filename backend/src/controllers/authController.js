'use strict';

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const {
  signRefreshToken,
  storeRefreshToken,
  consumeRefreshToken,
  revokeRefreshToken,
  revokeAllRefreshTokens,
} = require('../services/tokenService');

// ─── Token helpers ────────────────────────────────────────────────────────────

function signAccessToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '15m' }
  );
}

/**
 * Issue an access/refresh pair and persist only the refresh token's hash.
 */
async function issueSession(user, req) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  await storeRefreshToken(user._id, refreshToken, req);
  return { accessToken, refreshToken };
}

// ─── POST /api/v1/auth/register ───────────────────────────────────────────────

async function register(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'email and password are required' });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email is already registered' });
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ email, passwordHash });

    const { accessToken, refreshToken } = await issueSession(user, req);

    return res.status(201).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: { id: user._id, email: user.email },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/auth/login ──────────────────────────────────────────────────

async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'email and password are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const match = await user.comparePassword(password);
    if (!match) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const { accessToken, refreshToken } = await issueSession(user, req);

    return res.json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: { id: user._id, email: user.email },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/auth/refresh ────────────────────────────────────────────────

async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ success: false, message: 'refreshToken is required' });
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch (err) {
      const message = err.name === 'TokenExpiredError' ? 'Refresh token has expired' : 'Invalid refresh token';
      return res.status(401).json({ success: false, message });
    }

    // Atomically consume the one-time token (rotation).
    let result = await consumeRefreshToken(refreshToken);

    // ── Backwards compatibility: tokens issued before hashing was introduced
    // were stored raw on the user document. Migrate on first use instead of
    // forcing every existing session to log in again.
    if (result.status === 'unknown') {
      const legacyUser = await User.findById(payload.sub).select('+refreshTokens');
      const isLegacy =
        legacyUser && Array.isArray(legacyUser.refreshTokens) &&
        legacyUser.refreshTokens.includes(refreshToken);

      if (isLegacy) {
        await storeRefreshToken(legacyUser._id, refreshToken, req);
        legacyUser.refreshTokens = legacyUser.refreshTokens.filter((t) => t !== refreshToken);
        await legacyUser.save();
        result = await consumeRefreshToken(refreshToken);
      }
    }

    if (result.status !== 'ok') {
      // A consumed token being presented again means it was stolen and
      // replayed — revoke every session for the account.
      if (result.status === 'replay') {
        await revokeAllRefreshTokens(payload.sub);
        await User.updateOne({ _id: payload.sub }, { $set: { refreshTokens: [] } });
        return res.status(401).json({
          success: false,
          message: 'Refresh token reuse detected; all sessions revoked',
        });
      }
      if (result.status === 'revoked') {
        return res.status(401).json({ success: false, message: 'Session has been signed out' });
      }
      return res.status(401).json({ success: false, message: 'Refresh token not recognised' });
    }

    const record = result.record;

    const user = await User.findById(record.userId);
    if (!user) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }

    const { accessToken, refreshToken: newRefreshToken } = await issueSession(user, req);

    return res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: newRefreshToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/auth/logout ─────────────────────────────────────────────────
// Revokes a single session. The refresh token itself is the credential, so no
// access token is required (it may already have expired).

async function logout(req, res, next) {
  try {
    const { refreshToken } = req.body || {};
    if (refreshToken) {
      await revokeRefreshToken(refreshToken);
    }
    return res.json({ success: true, data: { message: 'Signed out' } });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/v1/auth/logout-all ─────────────────────────────────────────────
// Revokes every refresh token for the authenticated user ("sign out everywhere").

async function logoutAll(req, res, next) {
  try {
    await revokeAllRefreshTokens(req.user.id);
    // Clear legacy raw tokens too, so no pre-migration session survives.
    await User.updateOne({ _id: req.user.id }, { $set: { refreshTokens: [] } });
    return res.json({ success: true, data: { message: 'All sessions revoked' } });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, refresh, logout, logoutAll };
