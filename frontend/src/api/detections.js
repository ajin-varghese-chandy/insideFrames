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
};
