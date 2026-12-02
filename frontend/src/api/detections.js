import apiClient from './axios';

export const detectionsApi = {
  getDetections: (videoId, filters = {}) =>
    apiClient
      .get(`/videos/${videoId}/detections`, { params: filters })
      .then((r) => r.data.data),

  getEvents: (videoId, params = {}) =>
    apiClient
      .get(`/videos/${videoId}/events`, { params: { limit: 2000, ...params } })
      .then((r) => r.data.data),

  getEvent: (videoId, trackId, params = {}) =>
    apiClient
      .get(`/videos/${videoId}/events/${trackId}`, { params })
      .then((r) => r.data.data),

  tagDetection: (id, tags, mode = 'replace') =>
    apiClient
      .patch(`/detections/${id}/tags`, { tags, mode })
      .then((r) => r.data.data),

  tagDetections: (ids, tags, mode = 'replace') =>
    apiClient
      .patch('/detections/tags', { ids, tags, mode })
      .then((r) => r.data.data),
};
