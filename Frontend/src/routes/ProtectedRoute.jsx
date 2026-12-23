import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

export default function ProtectedRoute({ children }) {
  const location = useLocation();
  const { user, loading, sessionError, retrySession } = useAuth();

  // While checking the current user, don't redirect yet
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user && sessionError) {
    return (
      <main className="grid min-h-screen place-content-center gap-4 text-center">
        <p role="alert">Unable to check your session.</p>
        <button type="button" className="text-primary" onClick={retrySession}>
          Try again
        </button>
      </main>
    );
  }

  // User is not logged in → send them to login
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // User is logged in → show the requested page
  return children;
}
