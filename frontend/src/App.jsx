import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { useAuth } from './hooks/useAuth';
import { FullPageSpinner } from './components/common/Spinner';
import Layout from './components/layout/Layout';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import VideoDetailPage from './pages/VideoDetailPage';
import SearchPage from './pages/SearchPage';
import AiSearchPage from './pages/AiSearchPage';
import JobsPage from './pages/JobsPage';
import SavedClipsPage from './pages/SavedClipsPage';
import IncidentsPage from './pages/IncidentsPage';
import FacesPage from './pages/FacesPage';
import NotFoundPage from './pages/NotFoundPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * Layout + auth guard for all protected pages.
 * Renders <Outlet /> so nested top-level routes (e.g. /incidents, /videos/:id)
 * share the Layout shell.
 */
function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <FullPageSpinner message="Checking authentication…" />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

/**
 * Redirect authenticated users away from login/register.
 */
function PublicRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <FullPageSpinner />;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Landing page */}
      <Route path="/" element={<LandingPage />} />

      {/* Public routes */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <LoginPage />
          </PublicRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicRoute>
            <RegisterPage />
          </PublicRoute>
        }
      />

      {/* Protected routes — all rendered inside the Layout shell.
          Top-level paths (/incidents, /search, …) match the Sidebar and
          in-page navigate() calls. */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/videos/:id" element={<VideoDetailPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/faces" element={<FacesPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/ai-search" element={<AiSearchPage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/clips" element={<SavedClipsPage />} />
        </Route>
      </Route>

      {/* Legacy /dashboard/<page> URLs → top-level equivalents */}
      <Route path="/dashboard/incidents" element={<Navigate to="/incidents" replace />} />
      <Route path="/dashboard/faces" element={<Navigate to="/faces" replace />} />
      <Route path="/dashboard/search" element={<Navigate to="/search" replace />} />
      <Route path="/dashboard/ai-search" element={<Navigate to="/ai-search" replace />} />
      <Route path="/dashboard/jobs" element={<Navigate to="/jobs" replace />} />
      <Route path="/dashboard/clips" element={<Navigate to="/clips" replace />} />
      <Route path="/dashboard/videos/:id" element={<Navigate to="/videos/:id" replace />} />

      {/* 404 */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ThemeProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
