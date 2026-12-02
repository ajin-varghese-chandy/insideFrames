/**
 * Runtime API base URL.
 *
 * Priority:
 *   1. window.__RUNTIME_CONFIG__.API_URL  — written by /config.js, so a
 *      static build can target any environment.
 *   2. REACT_APP_API_URL — baked at build time (used for local dev, where
 *      .env sets http://localhost:5000).
 *   3. '' (same origin) — the production default: the server serves the
 *      SPA and the API under one domain, so relative URLs are correct.
 */
export const API_URL =
  (typeof window !== 'undefined' &&
    window.__RUNTIME_CONFIG__ &&
    window.__RUNTIME_CONFIG__.API_URL) ||
  process.env.REACT_APP_API_URL ||
  '';
