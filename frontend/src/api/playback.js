import { API_URL } from '../utils/apiConfig';
const BASE = API_URL;
const API = `${BASE}/api/v1`;

/**
 * Media URLs are consumed by <video> tags, which cannot send an
 * Authorization header. The backend accepts ?token= instead.
 */
function mediaToken() {
  return localStorage.getItem('access_token') ?? '';
}

export const playbackApi = {
  streamUrl: (videoId) =>
    `${API}/videos/${videoId}/stream?token=${mediaToken()}`,

  clipUrl: (videoId, startTime, endTime) =>
    `${API}/videos/${videoId}/clip?startTime=${startTime}&endTime=${endTime}&token=${mediaToken()}`,

  seekUrl: (videoId, seconds) =>
    `${API}/videos/${videoId}/stream?t=${seconds}&token=${mediaToken()}`,
};
