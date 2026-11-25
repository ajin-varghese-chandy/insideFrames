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

  getVideos: (page = 1, limit = 20) =>
    apiClient.get('/videos', { params: { page, limit } }).then((r) => r.data.data),

  getVideo: (id) =>
    apiClient.get(`/videos/${id}`).then((r) => r.data.data),

  deleteVideo: (id) =>
    apiClient.delete(`/videos/${id}`).then((r) => r.data.data),

  processVideo: (id) =>
    apiClient.post(`/videos/${id}/process`).then((r) => r.data.data),

  extractFaces: (id) =>
    apiClient.post(`/videos/${id}/extract-faces`).then((r) => r.data.data),
};
