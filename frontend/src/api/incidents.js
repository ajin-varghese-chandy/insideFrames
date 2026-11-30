import apiClient from './axios';

const BASE = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';
const API = `${BASE}/api/v1`;

/**
 * Media URLs are loaded by <video>/<a> tags which cannot send the
 * Authorization header — the backend accepts ?token= instead.
 */
function mediaToken() {
  return localStorage.getItem('access_token') ?? '';
}

export const incidentsApi = {
  getIncidents: (videoId) =>
    apiClient.get(`/videos/${videoId}/incidents`).then((r) => r.data.data),

  getIncident: (id) =>
    apiClient.get(`/incidents/${id}`).then((r) => r.data.data),

  /**
   * Cross-video review queue.
   * Params: status (new|acknowledged|investigating|resolved|dismissed|open|all),
   *         type, severity, videoId, assignee (me|unassigned|<userId>),
   *         sort, page, limit
   */
  listIncidentQueue: (params = {}) =>
    apiClient.get('/incidents', { params }).then((r) => r.data.data),

  updateIncident: (id, patch) =>
    apiClient.patch(`/incidents/${id}`, patch).then((r) => r.data.data),

  addNote: (id, text) =>
    apiClient.post(`/incidents/${id}/notes`, { text }).then((r) => r.data.data),
};

export const clipsApi = {
  saveClip: ({ videoId, incidentId, title, startTime, endTime }) =>
    apiClient.post('/clips', { videoId, incidentId, title, startTime, endTime })
      .then((r) => r.data.data),

  listClips: (params = {}) =>
    apiClient.get('/clips', { params }).then((r) => r.data.data),

  updateClip: (id, payload) =>
    apiClient.patch(`/clips/${id}`, payload).then((r) => r.data.data),

  deleteClip: (id) =>
    apiClient.delete(`/clips/${id}`).then((r) => r.data.data),

  onDemandClipUrl: (videoId, startTime, endTime, download = false) =>
    `${API}/videos/${videoId}/clip?startTime=${startTime}&endTime=${endTime}` +
    `${download ? '&download=1' : ''}&token=${mediaToken()}`,

  savedClipUrl: (clipId, download = false) =>
    `${API}/clips/${clipId}${download ? '?download=1' : ''}` +
    `${download ? '&' : '?'}token=${mediaToken()}`,

  /**
   * Thumbnail URL for a saved clip (clip.thumbnailPath is a filesystem path
   * under uploads/clips/thumbs/ — extract just the filename).
   */
  clipThumbnailUrl: (clip) => {
    if (!clip?.thumbnailPath) return null;
    const filename = clip.thumbnailPath.replace(/\\/g, '/').split('/').pop();
    return `${BASE}/uploads/clips/thumbs/${filename}?token=${mediaToken()}`;
  },
};
