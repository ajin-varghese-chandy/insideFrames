'use strict';

const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not defined in environment variables');
  }

  mongoose.connection.on('connected', () =>
    console.log('[db] MongoDB connected:', uri.replace(/\/\/.*@/, '//<credentials>@'))
  );
  mongoose.connection.on('error', (err) => console.error('[db] MongoDB error:', err));
  mongoose.connection.on('disconnected', () => console.warn('[db] MongoDB disconnected'));

  await mongoose.connect(uri, {
    // Mongoose 8 handles these defaults internally; listed for explicitness
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });
}

module.exports = connectDB;
