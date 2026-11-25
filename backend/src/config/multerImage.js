'use strict';

const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

/**
 * Image upload for face registration / search.
 *
 * Two destinations:
 *   uploads/faces/people/src/<uuid>.<ext>   — enrolment photos (kept)
 *   uploads/faces/queries/src/<uuid>.<ext>  — search photos (temporary)
 */

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/bmp',
]);

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp']);

const MAX_BYTES = parseInt(process.env.FACE_UPLOAD_MAX_BYTES || String(15 * 1024 * 1024), 10);

function makeStorage(subdir) {
  return multer.diskStorage({
    destination(req, file, cb) {
      const uploadDir = path.resolve(process.env.UPLOAD_DIR || 'uploads', 'faces', subdir);
      fs.mkdirSync(uploadDir, { recursive: true });
      cb(null, uploadDir);
    },
    filename(req, file, cb) {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${uuidv4()}${ext || '.jpg'}`);
    },
  });
}

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_MIME_TYPES.has(file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) {
    return cb(null, true);
  }
  return cb(
    Object.assign(new Error(`Unsupported image type: ${file.mimetype} (${ext})`), {
      status: 400,
    })
  );
}

function createImageUpload(subdir) {
  return multer({
    storage: makeStorage(subdir),
    limits: { fileSize: MAX_BYTES, files: 1 },
    fileFilter,
  }).single('image');
}

module.exports = {
  uploadPersonPhoto: createImageUpload(path.join('people', 'src')),
  uploadSearchPhoto: createImageUpload(path.join('queries', 'src')),
  ALLOWED_MIME_TYPES,
  ALLOWED_EXTENSIONS,
  MAX_BYTES,
};
