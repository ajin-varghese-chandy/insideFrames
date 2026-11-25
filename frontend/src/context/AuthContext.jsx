import React, { createContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/auth';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Rehydrate user from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('user');
    const token = localStorage.getItem('access_token');

    if (stored && token) {
      try {
        setUser(JSON.parse(stored));
      } catch {
        // malformed JSON — start fresh
        localStorage.removeItem('user');
      }
    }

    setIsLoading(false);
  }, []);

  const login = useCallback(async (credentials) => {
    // authApi.login now returns the payload directly: { accessToken, refreshToken, user }
    const { accessToken, refreshToken, user: userData } = await authApi.login(credentials);

    localStorage.setItem('access_token', accessToken);
    localStorage.setItem('refresh_token', refreshToken);
    localStorage.setItem('user', JSON.stringify(userData));

    setUser(userData);
    return userData;
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    setUser(null);
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem('refresh_token');
    // Clear local state first so the UI responds immediately.
    clearSession();
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch {
        // Best effort — the token may already be expired/revoked.
      }
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    try {
      // Must run before clearing storage — it needs the access token.
      await authApi.logoutAll();
    } catch {
      // Still sign out locally even if the request fails.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const value = {
    user,
    isLoading,
    login,
    logout,
    logoutAll,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
