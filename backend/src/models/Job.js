'use strict';

const mongoose = require('mongoose');

const JOB_STATUSES = ['queued', 'processing', 'completed', 'failed', 'cancelled'];

// A job either analyses a video, enrols a person from a photo, or searches
// processed footage for a face. Face jobs have no videoId.
const JOB_KINDS = ['video', 'face_enroll', 'face_search', 'face_extract'];

const jobSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: JOB_KINDS,
      default: 'video',
      index: true,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Video',
      required: function requiredWhenVideoJob() {
        return (this.kind || 'video') === 'video' ||
               (this.kind || 'video') === 'face_extract';
      },
      index: true,
    },
    personId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Person',
      default: null,
      index: true,
    },
    // Kind-specific input. Face jobs use { imagePath }.
    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: JOB_STATUSES,
      default: 'queued',
      index: true,
    },
    progress: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    settings: {
      frameInterval: {
        type: Number,
        default: 2,
        min: 0.1,
      },
      confidenceThreshold: {
        type: Number,
        default: 0.25,
        min: 0,
        max: 1,
      },
      // COCO classes to detect. Omitted means "use the worker default".
      objectClasses: {
        type: [String],
        default: undefined,
      },
    },
    // Face search output: { queryThumbnailPath, threshold, people, appearances, … }
    results: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    workerPid: {
      type: Number,
      default: null,
    },
    errorLog: {
      type: String,
      default: null,
    },
    stage: {
      type: String,
      default: null,   // human-readable label: "Extracting frames", "Detecting objects · 12/48", etc.
    },
    claimedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Compound index to efficiently find the next queued job for the worker
jobSchema.index({ status: 1, createdAt: 1 });
jobSchema.index({ userId: 1, kind: 1, createdAt: -1 });

module.exports = mongoose.model('Job', jobSchema);
