import apiClient from './axios';

// All endpoints return { success, data: <payload> }.
// Unwrap to <payload> here so callers get the data directly.

export const jobsApi = {
  getJobs: (params = {}) =>
    apiClient.get('/jobs', { params }).then((r) => r.data.data),

  getJob: (id) =>
    apiClient.get(`/jobs/${id}`).then((r) => r.data.data),

  cancelJob: (id) =>
    apiClient.post(`/jobs/${id}/cancel`).then((r) => r.data.data),

  retryJob: (id) =>
    apiClient.post(`/jobs/${id}/retry`).then((r) => r.data.data),
};
