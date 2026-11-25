'use strict';

/**
 * Central error-handling middleware.
 * Must be the last app.use() call in app.js.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Multer file size error
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      success: false,
      message: `File exceeds the maximum allowed size of ${process.env.MAX_FILE_SIZE || 2147483648} bytes`,
    });
  }

  // Multer unexpected field
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ success: false, message: `Unexpected field: ${err.field}` });
  }

  // Validation errors from Mongoose
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ success: false, message: messages.join('; ') });
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({
      success: false,
      message: `Duplicate value for ${field}`,
    });
  }

  // CastError (bad ObjectId)
  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Invalid value for ${err.path}` });
  }

  // Explicit status set on the error (e.g. from multer fileFilter)
  const status = err.status || err.statusCode || 500;
  const isDev = process.env.NODE_ENV !== 'production';

  const body = {
    success: false,
    message: err.message || 'Internal server error',
  };

  if (isDev && status === 500) {
    body.stack = err.stack;
  }

  if (status === 500) {
    console.error('[error]', err);
  }

  res.status(status).json(body);
}

module.exports = errorHandler;
