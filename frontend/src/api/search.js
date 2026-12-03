import apiClient from './axios';

export const searchApi = {
  search: (filters, page = 1, limit = 50) =>
    apiClient
      .post('/search', filters, { params: { page, limit } })
      .then((r) => r.data.data),

  searchTranscript: (payload, page = 1, limit = 25) =>
    apiClient
      .post('/search/transcript', payload, { params: { page, limit } })
      .then((r) => r.data.data),

  aiSearch: (query) =>
    apiClient.post('/search/ai', { query }).then((r) => r.data.data),

  getSearchHistory: (page = 1, limit = 20) =>
    apiClient
      .get('/search/history', { params: { page, limit } })
      .then((r) => r.data.data),

  deleteHistoryItem: (id) =>
    apiClient.delete(`/search/history/${id}`).then((r) => r.data.data),

  clearHistory: () =>
    apiClient.delete('/search/history').then((r) => r.data.data),
};
