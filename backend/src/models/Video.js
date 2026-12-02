'use strict';

const mongoose = require('mongoose');

const PROCESSING_STATUSES = ['pending', 'queued', 'processing', 'completed', 'failed', 'cancelled'];

const videoSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
    },
    storedFilename: {
      type: String,
      required: true,
      unique: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    size: {
      type: Number,
      required: true,
      min: 0,
    },
    duration: {
      type: Number, // seconds
      default: null,
    },
    fps: {
      type: Number,
      default: null,
    },
    resolution: {
      width: { type: Number, default: null },
      height: { type: Number, default: null },
    },
    location: {
      type: String,
      trim: true,
      default: '',
    },
    cameraName: {
      type: String,
      trim: true,
      default: '',
    },
    recordingDate: {
      type: Date,
      default: null,
    },
    processingStatus: {
      type: String,
      enum: PROCESSING_STATUSES,
      default: 'pending',
      index: true,
    },
    thumbnailPath: {
      type: String,
      default: null,
    },
    tags: {
      type: [String],
      default: [],
      index: true,
    },
  },
  { timestamps: true }
);

videoSchema.index({ userId: 1, createdAt: -1 });
videoSchema.index({ location: 1 });
videoSchema.index({ recordingDate: 1 });

module.exports = mongoose.model('Video', videoSchema);
