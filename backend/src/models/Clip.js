'use strict';

const mongoose = require('mongoose');

const clipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Video',
      required: true,
      index: true,
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
    },
    title: { type: String, default: '' },
    startTime: { type: Number, required: true, min: 0 },  // seconds
    endTime:   { type: Number, required: true, min: 0 },   // seconds
    clipPath:  { type: String, default: null },            // absolute file path
    thumbnailPath: { type: String, default: null },        // clip frame thumbnail
    fileSize:  { type: Number, default: 0 },
    createdAtLabel: { type: String, default: '' },
    tags: { type: [String], default: [], index: true },
  },
  { timestamps: true }
);

clipSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Clip', clipSchema);
