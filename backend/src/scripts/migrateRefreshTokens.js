'use strict';

/**
 * One-off migration: move refresh tokens from the legacy
 * `users.refreshTokens` string array (plaintext JWTs) to hashed records in
 * the `refreshtokens` collection.
 *
 * Safe to run repeatedly. Expired/invalid legacy tokens are dropped.
 *
 *   cd backend && node src/scripts/migrateRefreshTokens.js
 */

require('dotenv').config();
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { hashToken } = require('../services/tokenService');

async function migrate() {
  await connectDB();

  const users = await User.find({ 'refreshTokens.0': { $exists: true } })
    .select('+refreshTokens')
    .lean();

  console.log(`[migrate] users with legacy tokens: ${users.length}`);

  let migrated = 0;
  let dropped = 0;

  for (const user of users) {
    for (const token of user.refreshTokens || []) {
      let decoded;
      try {
        decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
      } catch {
        dropped += 1;
        continue;
      }

      const expiresAt = decoded.exp ? new Date(decoded.exp * 1000) : null;
      if (!expiresAt || expiresAt <= new Date()) {
        dropped += 1;
        continue;
      }

      await RefreshToken.updateOne(
        { tokenHash: hashToken(token) },
        {
          $setOnInsert: {
            userId: user._id,
            tokenHash: hashToken(token),
            expiresAt,
            userAgent: 'migrated',
            ip: '',
          },
        },
        { upsert: true }
      );
      migrated += 1;
    }

    await User.updateOne({ _id: user._id }, { $set: { refreshTokens: [] } });
  }

  console.log(`[migrate] hashed ${migrated} token(s), dropped ${dropped} expired/invalid`);
  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error('[migrate] failed:', err);
  process.exit(1);
});
