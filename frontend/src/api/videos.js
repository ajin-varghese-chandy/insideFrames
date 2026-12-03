import apiClient from './axios';

export const videosApi = {
  uploadVideo: (formData, onProgress) =>
    apiClient
      .post('/videos/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          if (onProgress && progressEvent.total) {
            onProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total));
          }
        },
      })
      .then((r) => r.data.data),

  getVideos: (pageOrParams = 1, limit = 20) => {
    const params = typeof pageOrParams === 'object' && pageOrParams !== null
      ? pageOrParams
      : { page: pageOrParams, limit };
    return apiClient.get('/videos', { params }).then((r) => r.data.data);
  },

  getVideo: (id) =>
    apiClient.get(`/videos/${id}`).then((r) => r.data.data),

  getTranscript: (id) =>
    apiClient.get(`/videos/${id}/transcript`).then((r) => r.data.data),

  updateVideo: (id, payload) =>
    apiClient.patch(`/videos/${id}`, payload).then((r) => r.data.data),

  deleteVideo: (id) =>
    apiClient.delete(`/videos/${id}`).then((r) => r.data.data),

  processVideo: (id, settings) =>
    apiClient.post(`/videos/${id}/process`, settings || undefined).then((r) => r.data.data),

  extractFaces: (id) =>
    apiClient.post(`/videos/${id}/extract-faces`).then((r) => r.data.data),
};
