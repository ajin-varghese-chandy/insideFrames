'use strict';

const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const ALLOWED_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',       // .mov
  'video/x-msvideo',       // .avi
  'video/x-matroska',      // .mkv
  'video/matroska',        // .mkv (browser MIME alias)
  'video/webm',
]);

const ALLOWED_EXTENSIONS = new Set(['.mp4', '.mov', '.avi', '.mkv', '.webm']);

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const uploadDir = path.resolve(process.env.UPLOAD_DIR || 'uploads');
    cb(null, uploadDir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const unique = `${uuidv4()}${ext}`;
    cb(null, unique);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_MIME_TYPES.has(file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) {
    cb(null, true);
  } else {
    cb(
      Object.assign(new Error(`Unsupported file type: ${file.mimetype} (${ext})`), {
        status: 400,
      }),
      false
    );
  }
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE || '2147483648', 10), // 2 GB default
  },
});

module.exports = upload;
