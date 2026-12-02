'use strict';

const mongoose = require('mongoose');

// `objectType` stores the COCO class reported by the worker (person, car,
// dog, pizza, …) or the aggregate `animal`/`other` labels from older runs.

const detectionSchema = new mongoose.Schema(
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
      required: true,
      index: true,
    },
    trackId: {
      type: String,
      required: true,
      index: true,
    },
    frameNumber: {
      type: Number,
      required: true,
      min: 0,
    },
    timestamp: {
      type: Number, // seconds from start of video
      required: true,
      min: 0,
    },
    objectType: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    boundingBox: {
      x:      { type: Number, required: true },
      y:      { type: Number, required: true },
      width:  { type: Number, required: true },
      height: { type: Number, required: true },
    },
    frameSize: {
      width:  { type: Number, default: null },
      height: { type: Number, default: null },
    },
    confidence: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    attributes: {
      // Person attributes
      shirtColor: { type: String, default: null },
      pantColor:  { type: String, default: null },
      skinColor:  { type: String, default: null },
      hairColor:  { type: String, default: null },
      hairType:   { type: String, default: null }, // straight | wavy | curly | bald
      // Vehicle attribute
      vehicleColor: { type: String, default: null },
    },
    // Populated when a face was found for this person detection and matched
    // against a registered person.
    face: {
      personId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Person', default: null },
      personName:    { type: String, default: null },
      similarity:    { type: Number, default: null },
      thumbnailPath: { type: String, default: null },
    },
    thumbnailPath: {
      type: String,
      default: null,
    },
    tags: { type: [String], default: [], index: true },
  },
  { timestamps: true }
);

// ── Composite indexes for the main query patterns ─────────────────────────────
detectionSchema.index({ videoId: 1, timestamp: 1 });
detectionSchema.index({ videoId: 1, objectType: 1 });
detectionSchema.index({ videoId: 1, trackId: 1 });
detectionSchema.index({ videoId: 1, confidence: 1 });
// Cross-video attribute search
detectionSchema.index({ objectType: 1, confidence: 1 });
detectionSchema.index({ 'attributes.shirtColor': 1 });
detectionSchema.index({ 'attributes.pantColor': 1 });
detectionSchema.index({ 'attributes.skinColor': 1 });
detectionSchema.index({ 'attributes.hairColor': 1 });
detectionSchema.index({ 'attributes.hairType': 1 });
detectionSchema.index({ 'attributes.vehicleColor': 1 });
detectionSchema.index({ 'face.personId': 1 });

module.exports = mongoose.model('Detection', detectionSchema);
