'use strict';

/**
 * Lightweight security middleware with no external dependencies.
 *
 * - `securityHeaders` sets the standard hardening headers.
 * - `rateLimit` is a small in-memory fixed-window limiter. It is intentionally
 *   simple: for a multi-instance deployment put a shared store (Redis) behind
 *   the same interface.
 */

const buckets = new Map();

// Prune expired buckets periodically so memory stays bounded.
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60_000);
if (sweeper.unref) sweeper.unref();

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // The SPA runs on a different origin/port than the API, and thumbnails are
  // loaded by <img> tags, so resources must be embeddable cross-origin.
  // /uploads is token-protected, so this does not expose them publicly.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}

/**
 * @param {object} opts
 * @param {number} opts.windowMs  window length in ms
 * @param {number} opts.max       max requests per window per key
 * @param {string} opts.name      prefix for the bucket key
 */
function rateLimit({ windowMs = 60_000, max = 300, name = 'default' } = {}) {
  return function rateLimitMiddleware(req, res, next) {
    const key = `${name}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const now = Date.now();

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(0, max - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        message: `Too many requests. Try again in ${retryAfter}s.`,
      });
    }

    next();
  };
}

module.exports = { securityHeaders, rateLimit };
