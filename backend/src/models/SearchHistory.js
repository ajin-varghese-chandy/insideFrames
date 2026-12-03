'use strict';

const mongoose = require('mongoose');

const searchHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    query: {
      videoIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Video' }],
      dateRange: {
        start: { type: Date, default: null },
        end: { type: Date, default: null },
      },
      timeRange: {
        start: { type: String, default: null }, // "HH:MM" wall-clock time
        end: { type: String, default: null },
      },
      objectType: { type: String, default: null },
      // Person attributes
      shirtColor: { type: String, default: null },
      pantColor: { type: String, default: null },
      skinColor: { type: String, default: null },
      hairColor: { type: String, default: null },
      hairType: { type: String, default: null },
      // Vehicle attribute
      vehicleColor: { type: String, default: null },
      // Legacy alias kept for old clients
      clothingColor: { type: String, default: null },
      minConfidence: { type: Number, default: null },
      cameraLocation: { type: String, default: null },
      personId: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', default: null },
      // Speech transcript search term (source: 'transcript').
      transcript: { type: String, default: null },
    },
    resultCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Natural-language prompt that produced this search (AI search only).
    prompt: { type: String, default: null },
    source: { type: String, enum: ['manual', 'ai', 'transcript'], default: 'manual' },
    summary: { type: String, default: null },
    unsupported: { type: [String], default: [] },
    tokenUsage: {
      promptTokens: { type: Number, default: null },
      completionTokens: { type: Number, default: null },
      totalTokens: { type: Number, default: null },
    },
  },
  { timestamps: true }
);

searchHistorySchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('SearchHistory', searchHistorySchema);
