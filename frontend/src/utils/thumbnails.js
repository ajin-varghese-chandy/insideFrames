/**
 * Build a URL to serve a detection or video thumbnail.
 *
 * The worker stores thumbnailPath like:
 *   ../backend/uploads/thumbnails/<jobId>/<filename>.jpg
 *   C:\Projects\videoAI\backend\uploads\thumbnails\<jobId>\<filename>.jpg
 *
 * The backend serves /uploads/* as static files rooted at the uploads dir,
 * so we extract everything after "thumbnails/" and build:
 *   http://127.0.0.1:5000/uploads/thumbnails/<jobId>/<filename>.jpg
 */

const BASE = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

/**
 * /uploads is token-protected, and <img> tags cannot send an Authorization
 * header — so append the access token to the query string.
 */
function withMediaToken(url) {
  const token = localStorage.getItem('access_token');
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

export function detectionThumbnailUrl(thumbnailPath) {
  if (!thumbnailPath) return null;

  // Normalise backslashes → forward slashes
  const p = thumbnailPath.replace(/\\/g, '/');

  // Find everything after "thumbnails/"
  const idx = p.indexOf('thumbnails/');
  if (idx !== -1) {
    return withMediaToken(`${BASE}/uploads/${p.slice(idx)}`);
  }

  // Fallback: just the filename
  const filename = p.split('/').pop();
  return withMediaToken(`${BASE}/uploads/thumbnails/${filename}`);
}

export function videoThumbnailUrl(thumbnailPath) {
  return detectionThumbnailUrl(thumbnailPath);
}

/**
 * Build a URL for a face image (person portrait, search query, video sample).
 *
 * Worker paths look like:
 *   ../backend/uploads/faces/people/<id>.jpg
 *   C:\Projects\videoAI\backend\uploads\faces\samples\<jobId>\<track>.jpg
 */
export function faceImageUrl(facePath) {
  if (!facePath) return null;

  const p = facePath.replace(/\\/g, '/');
  const idx = p.indexOf('faces/');
  if (idx !== -1) {
    return withMediaToken(`${BASE}/uploads/${p.slice(idx)}`);
  }

  const filename = p.split('/').pop();
  return withMediaToken(`${BASE}/uploads/faces/${filename}`);
}

export const personThumbnailUrl = faceImageUrl;
