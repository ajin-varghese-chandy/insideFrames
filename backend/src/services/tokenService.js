'use strict';

/**
 * Refresh tokens are never stored in plaintext.
 *
 * Each issued refresh JWT is written to the `refreshtokens` collection as a
 * SHA-256 hash. A database leak therefore cannot be replayed against the API:
 * the server hashes the presented token before looking it up.
 *
 * Tokens are single-use: `/auth/refresh` atomically consumes the record and
 * issues a new one (rotation). A TTL index removes expired rows automatically.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const RefreshToken = require('../models/RefreshToken');

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function signRefreshToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      // Without a unique id, two logins in the same second would produce
      // byte-identical tokens (same sub/iat/exp) and collide on tokenHash.
      jti: crypto.randomUUID(),
    },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );
}

/**
 * Persist the hash of a freshly issued refresh token.
 * `expiresAt` is taken from the token itself so the TTL index always matches.
 */
async function storeRefreshToken(userId, token, req) {
  const decoded = jwt.decode(token) || {};
  const expiresAt = decoded.exp
    ? new Date(decoded.exp * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await RefreshToken.updateOne(
    { tokenHash: hashToken(token) },
    {
      $setOnInsert: {
        userId,
        tokenHash: hashToken(token),
        expiresAt,
        userAgent: String(req?.get?.('user-agent') || '').slice(0, 250),
        ip: req?.ip || '',
      },
    },
    { upsert: true }
  );
}

/**
 * Consume a token for rotation.
 *
 * Returns { status, record } where status is:
 *   ok      — consumed; `record` is the stored session
 *   replay  — the token was already exchanged (possible theft)
 *   revoked — the user signed this session out
 *   unknown — no such token
 *
 * Logging out must not be mistaken for token theft, otherwise a stale client
 * retrying a refresh after logout would revoke every other device.
 */
async function consumeRefreshToken(token) {
  const hash = hashToken(token);
  const existing = await RefreshToken.findOne({ tokenHash: hash }).lean();

  if (!existing) return { status: 'unknown' };
  if (existing.revokedAt) return { status: 'revoked' };
  if (existing.rotatedAt) return { status: 'replay' };

  const now = new Date();
  const record = await RefreshToken.findOneAndUpdate(
    { _id: existing._id, rotatedAt: null, revokedAt: null },
    { $set: { rotatedAt: now, lastUsedAt: now } },
    { new: true }
  ).lean();

  // Lost an atomic race with another refresh of the same token.
  if (!record) return { status: 'replay' };
  return { status: 'ok', record };
}

/** Revoke one session (logout). Idempotent. */
async function revokeRefreshToken(token) {
  return RefreshToken.updateOne(
    { tokenHash: hashToken(token) },
    { $set: { revokedAt: new Date() } }
  );
}

async function revokeAllRefreshTokens(userId) {
  return RefreshToken.deleteMany({ userId });
}

module.exports = {
  hashToken,
  signRefreshToken,
  storeRefreshToken,
  consumeRefreshToken,
  revokeRefreshToken,
  revokeAllRefreshTokens,
};
