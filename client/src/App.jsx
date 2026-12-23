import { lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import PageBoundary from './components/common/PageBoundary';
import ProtectedRoute from './components/common/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';

// One retry rides out a dropped connection; a second failure is shown by PageBoundary
const lazyPage = (load) =>
  lazy(() =>
    load().catch(() => new Promise((resolve) => setTimeout(resolve, 1000)).then(load))
  );

const LandingPage = lazyPage(() => import('./pages/LandingPage'));
const LoginPage = lazyPage(() => import('./pages/LoginPage'));
const RegisterPage = lazyPage(() => import('./pages/RegisterPage'));
const DashboardPage = lazyPage(() => import('./pages/DashboardPage'));
const ProjectsPage = lazyPage(() => import('./pages/ProjectsPage'));
const ProjectDetailsPage = lazyPage(() => import('./pages/ProjectDetailsPage'));
const MonitoringPage = lazyPage(() => import('./pages/MonitoringPage'));
const IncidentsPage = lazyPage(() => import('./pages/IncidentsPage'));
const StatusPagesPage = lazyPage(() => import('./pages/StatusPagesPage'));
const PublicStatusPage = lazyPage(() => import('./pages/PublicStatusPage'));
const AnalyticsPage = lazyPage(() => import('./pages/AnalyticsPage'));
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'));
const NotFoundPage = lazyPage(() => import('./pages/NotFoundPage'));

const RouteFallback = () => (
  <div className="flex min-h-screen items-center justify-center bg-[#0a101d] text-xs text-slate-400">
    Loading...
  </div>
);

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <PageBoundary fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/status/:slug" element={<PublicStatusPage />} />

                <Route element={<ProtectedRoute />}>
                  <Route element={<AppLayout />}>
                    <Route path="/dashboard" element={<DashboardPage />} />
                    <Route path="/projects" element={<ProjectsPage />} />
                    <Route path="/projects/:id" element={<ProjectDetailsPage />} />
                    <Route path="/monitoring" element={<MonitoringPage />} />
                    <Route path="/incidents" element={<IncidentsPage />} />
                    <Route path="/status-pages" element={<StatusPagesPage />} />
                    <Route path="/analytics" element={<AnalyticsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>

                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </PageBoundary>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
