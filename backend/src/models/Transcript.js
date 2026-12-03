'use strict';

const mongoose = require('mongoose');

// One document per video. The worker replaces it on every successful run, so
// a reprocess never leaves two competing transcripts behind.
const segmentSchema = new mongoose.Schema(
  {
    id:    { type: Number, required: true },
    start: { type: Number, required: true, min: 0 }, // seconds from video start
    end:   { type: Number, required: true, min: 0 },
    text:  { type: String, required: true, trim: true },
  },
  { _id: false }
);

const transcriptSchema = new mongoose.Schema(
  {
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Video',
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      default: null,
      index: true,
    },
    language: {
      type: String,
      default: null,
    },
    languageProbability: {
      type: Number,
      default: null,
    },
    duration: {
      type: Number,
      default: null,
    },
    model: {
      type: String,
      default: null,
    },
    text: {
      type: String,
      default: '',
    },
    segments: {
      type: [segmentSchema],
      default: [],
    },
    segmentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    wordCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

// Transcript search scans segment text, usually narrowed to one user's videos.
transcriptSchema.index({ userId: 1, createdAt: -1 });
transcriptSchema.index({ 'segments.text': 1 });

module.exports = mongoose.model('Transcript', transcriptSchema);
