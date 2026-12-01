'use strict';

const express = require('express');
const cors = require('cors');
const path = require('path');

const errorHandler = require('./middleware/errorHandler');
const { securityHeaders, rateLimit } = require('./middleware/security');
const { authenticate } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const videoRoutes = require('./routes/videos');
const processingRoutes = require('./routes/processing');
const detectionRoutes = require('./routes/detections');
const searchRoutes = require('./routes/search');
const playbackRoutes = require('./routes/playback');
const incidentRoutes = require('./routes/incidents');
const faceRoutes = require('./routes/faces');

const app = express();

// ─── Security headers + rate limiting ─────────────────────────────────────────
app.use(securityHeaders);

const AUTH_RATE_MAX  = parseInt(process.env.RATE_LIMIT_AUTH_MAX || '50', 10);
const API_RATE_MAX   = parseInt(process.env.RATE_LIMIT_API_MAX || '1200', 10);

app.use(
  '/api/v1/auth',
  rateLimit({ name: 'auth', windowMs: 15 * 60 * 1000, max: AUTH_RATE_MAX })
);
app.use(
  '/api/v1',
  rateLimit({ name: 'api', windowMs: 60 * 1000, max: API_RATE_MAX })
);


// ─── CORS ─────────────────────────────────────────────────────────────────────
const ALLOWED_ORIGINS = [
  process.env.FRONTEND_URL || 'http://localhost:3000',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:3001',
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (curl, Postman, same-origin)
      if (!origin || ALLOWED_ORIGINS.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin ${origin} not allowed`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Worker-Secret'],
  })
);

// ─── Body parsers ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ─── Static files — uploads (thumbnails, clip thumbs) ────────────────────────
// Thumbnails are served at /uploads/thumbnails/<jobId>/<filename>.
// Videos are served via the /stream endpoint (range requests), not statically.
//
// These are private video stills, so the mount requires a valid access token.
// <img> tags cannot send an Authorization header, hence ?token= is accepted
// by the auth middleware for media requests.
app.use(
  '/uploads',
  authenticate,
  express.static(path.join(__dirname, '..', 'uploads'), {
    fallthrough: false,        // return a proper error instead of the SPA 404
    index: false,
    setHeaders: (res) => res.setHeader('Cache-Control', 'private, max-age=3600'),
  })
);

// ─── Health check (no auth) ───────────────────────────────────────────────────
app.get('/health', (req, res) =>
  res.json({ success: true, data: { status: 'ok', timestamp: new Date().toISOString() } })
);

// ─── API routes ───────────────────────────────────────────────────────────────
const API = '/api/v1';

app.use(`${API}/auth`, authRoutes);
app.use(`${API}/videos`, videoRoutes);
app.use(`${API}/videos`, playbackRoutes);     // stream/clip are video-scoped
app.use(`${API}`, processingRoutes);           // mounts both /videos/:id/process and /jobs/*
app.use(`${API}`, detectionRoutes);            // mounts /videos/:id/detections|events and /events/:id
app.use(`${API}/search`, searchRoutes);
app.use(`${API}/faces`, faceRoutes);            // people, photo search, appearances
app.use(`${API}`, incidentRoutes);               // incidents + clips

// ─── 404 catch-all ────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.path} not found` });
});

// ─── Central error handler ────────────────────────────────────────────────────
app.use(errorHandler);

module.exports = app;
