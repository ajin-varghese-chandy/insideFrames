import apiClient from './axios';

// Backend envelope: { success: true, data: <payload> }
// All functions unwrap to <payload> directly.

export const authApi = {
  // payload: { accessToken, refreshToken, user }
  login: (credentials) =>
    apiClient.post('/auth/login', credentials).then((r) => r.data.data),

  // payload: { accessToken, refreshToken, user }
  register: (userData) =>
    apiClient.post('/auth/register', userData).then((r) => r.data.data),

  refreshToken: (refreshToken) =>
    apiClient.post('/auth/refresh', { refreshToken }).then((r) => r.data.data),

  // Revoke this session's refresh token (fire-and-forget friendly).
  logout: (refreshToken) =>
    apiClient.post('/auth/logout', { refreshToken }).then((r) => r.data.data),

  // Revoke every refresh token for the current user.
  logoutAll: () =>
    apiClient.post('/auth/logout-all').then((r) => r.data.data),
};
