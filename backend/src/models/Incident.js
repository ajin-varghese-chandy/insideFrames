'use strict';

const mongoose = require('mongoose');

const INCIDENT_TYPES = ['fall', 'accident', 'other'];
const REVIEW_STATUSES = ['new', 'acknowledged', 'investigating', 'resolved', 'dismissed'];
const SEVERITIES = ['low', 'medium', 'high', 'critical'];

const noteSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    authorEmail: { type: String, default: '' },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true }
);

const incidentSchema = new mongoose.Schema(
  {
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Video',
      required: true,
      index: true,
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
    },
    type: {
      type: String,
      enum: INCIDENT_TYPES,
      required: true,
      index: true,
    },
    timestamp: { type: Number, required: true },   // seconds from video start
    endTime:   { type: Number, default: null },   // seconds — incident window end
    involvedTrackIds: [{ type: String }],
    confidence: { type: Number, min: 0, max: 1, default: 0.5 },
    description: { type: String, default: '' },
    thumbnailPath: { type: String, default: null },

    // ── Review workflow ────────────────────────────────────────────────────
    reviewStatus: {
      type: String,
      enum: REVIEW_STATUSES,
      default: 'new',
      index: true,
    },
    severity: {
      type: String,
      enum: SEVERITIES,
      default: 'medium',
      index: true,
    },
    assignee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    notes: { type: [noteSchema], default: [] },
  },
  { timestamps: true }
);

incidentSchema.index({ videoId: 1, timestamp: 1 });
incidentSchema.index({ reviewStatus: 1, createdAt: -1 });
incidentSchema.index({ videoId: 1, reviewStatus: 1 });

module.exports = mongoose.model('Incident', incidentSchema);
module.exports.INCIDENT_TYPES = INCIDENT_TYPES;
module.exports.REVIEW_STATUSES = REVIEW_STATUSES;
module.exports.SEVERITIES = SEVERITIES;
