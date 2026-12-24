import { Link, Routes, Route, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Suspense, lazy } from 'react';
import ProtectedRoute from './ProtectedRoute';
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const SampleReport = lazy(() => import('@/pages/SampleReport'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const AnalyzePage = lazy(() => import('@/pages/AnalyzePage'));
const ResultsPage = lazy(() => import('@/pages/ResultsPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const HistoryPage = lazy(() => import('@/pages/HistoryPage'));
const ComparePage = lazy(() => import('@/pages/ComparePage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <motion.div
        animate={{ rotate: 360 }}
        transition={{
          duration: 1,
          repeat: Infinity,
          ease: 'linear',
        }}
        className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent"
      />
    </div>
  );
}

export default function AppRoutes() {
  const location = useLocation();

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes location={location} key={location.pathname}>
        <Route path="/compare/:first/:second" element={<ProtectedRoute><ComparePage /></ProtectedRoute>} />
        <Route path="/" element={<LandingPage />} />
        <Route path="/sample-report" element={<SampleReport />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/analyze"
          element={
            <ProtectedRoute>
              <AnalyzePage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/results"
          element={
            <ProtectedRoute>
              <ResultsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/results/:id"
          element={
            <ProtectedRoute>
              <ResultsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/history"
          element={
            <ProtectedRoute>
              <HistoryPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/shared/:token" element={<ResultsPage />} />
        <Route
          path="*"
          element={
            <main className="grid min-h-screen place-content-center gap-4 bg-background px-6 text-center">
              <p className="font-semibold text-primary">404</p>
              <h1 className="text-3xl font-bold">Page not found</h1>
              <p className="text-muted-foreground">This page may have moved or the link may be incomplete.</p>
              <Link className="text-primary underline" to="/">
                Return to DesignLens
              </Link>
            </main>
          }
        />
      </Routes>
    </Suspense>
  );
}
