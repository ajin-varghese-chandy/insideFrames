import apiClient from './axios';

// Backend envelope: { success: true, data: <payload> }
// All functions unwrap to <payload> directly.

export const facesApi = {
  // ── Registered people ───────────────────────────────────────────────────
  listPeople: (params = {}) =>
    apiClient.get('/faces/people', { params }).then((r) => r.data.data),

  getPerson: (id) =>
    apiClient.get(`/faces/people/${id}`).then((r) => r.data.data),

  createPerson: (formData) =>
    apiClient
      .post('/faces/people', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.data),

  createPersonFromSample: (sampleId, payload) =>
    apiClient
      .post('/faces/people/from-sample', { sampleId, ...payload })
      .then((r) => r.data.data),

  updatePerson: (id, payload) =>
    apiClient.patch(`/faces/people/${id}`, payload).then((r) => r.data.data),

  replacePhoto: (id, formData) =>
    apiClient
      .post(`/faces/people/${id}/photo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.data),

  deletePerson: (id) =>
    apiClient.delete(`/faces/people/${id}`).then((r) => r.data.data),

  // ── Search footage by photo ─────────────────────────────────────────────
  search: (formData) =>
    apiClient
      .post('/faces/search', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.data),

  getSearch: (jobId) =>
    apiClient.get(`/faces/search/${jobId}`).then((r) => r.data.data),

  // ── Faces found in processed videos ─────────────────────────────────────
  appearances: (params = {}) =>
    apiClient.get('/faces/appearances', { params }).then((r) => r.data.data),

  stats: () =>
    apiClient.get('/faces/stats').then((r) => r.data.data),
};
