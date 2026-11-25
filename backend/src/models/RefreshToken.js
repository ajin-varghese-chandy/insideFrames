'use strict';

const mongoose = require('mongoose');

/**
 * One document per issued refresh token (single-use, rotated on refresh).
 * Only a SHA-256 hash of the token is stored.
 */
const refreshTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    userAgent: {
      type: String,
      default: '',
    },
    ip: {
      type: String,
      default: '',
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
    // Set when the token is exchanged for a new one. The record is kept until
    // expiry so a replay of a consumed token can be detected as theft.
    rotatedAt: {
      type: Date,
      default: null,
    },
    // Set when the user signs this session out.
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Expired tokens are removed by MongoDB; no cron job required.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('RefreshToken', refreshTokenSchema);
