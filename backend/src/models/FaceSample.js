'use strict';

const mongoose = require('mongoose');

/**
 * One detected face in a processed video.
 *
 * A sample is written for every person track that produced a usable face,
 * whether or not it matched a registered person — unmatched samples still let
 * the user search the library by photo later.
 */
const faceSampleSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    personId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Person',
      default: null,
      index: true,
    },
    personName: {
      type: String,
      default: null,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Video',
      required: true,
      index: true,
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      default: null,
      index: true,
    },
    trackId: {
      type: String,
      default: null,
      index: true,
    },
    frameNumber: {
      type: Number,
      default: null,
    },
    timestamp: {
      type: Number, // seconds from start of video
      default: null,
    },
    embedding: {
      type: [Number],
      default: undefined,
      select: false,
    },
    thumbnailPath: {
      type: String,
      default: null,
    },
    score: {
      type: Number, // face-detection confidence
      default: null,
    },
    similarity: {
      type: Number, // similarity to the matched person, null when unmatched
      default: null,
    },
    source: {
      type: String,
      enum: ['video', 'search'],
      default: 'video',
    },
    tags: { type: [String], default: [], index: true },
  },
  { timestamps: true }
);

faceSampleSchema.index({ userId: 1, videoId: 1 });
faceSampleSchema.index({ userId: 1, personId: 1 });
faceSampleSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('FaceSample', faceSampleSchema);
