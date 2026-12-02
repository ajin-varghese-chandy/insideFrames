'use strict';

const mongoose = require('mongoose');

const PERSON_STATUSES = ['pending', 'ready', 'failed'];

/**
 * A person registered from a photo for face recognition.
 *
 * `embedding` is a 128-float SFace vector (L2-normalised) produced by the
 * worker. It is never sent to the client: the browser only needs the name and
 * the portrait.
 */
const personSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: 120,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    status: {
      type: String,
      enum: PERSON_STATUSES,
      default: 'pending',
      index: true,
    },
    embedding: {
      type: [Number],
      default: undefined,
      select: false, // large; only the worker reads it (via raw pymongo)
    },
    faceScore: {
      type: Number,
      default: null,
    },
    // Cropped portrait saved by the worker, e.g. uploads/faces/people/<id>.jpg
    thumbnailPath: {
      type: String,
      default: null,
    },
    // Original uploaded photo (kept so the person can be re-enrolled)
    sourceImagePath: {
      type: String,
      default: null,
    },
    error: {
      type: String,
      default: null,
    },
    tags: { type: [String], default: [], index: true },
  },
  { timestamps: true }
);

personSchema.index({ userId: 1, createdAt: -1 });
personSchema.index({ userId: 1, name: 1 });

module.exports = mongoose.model('Person', personSchema);
