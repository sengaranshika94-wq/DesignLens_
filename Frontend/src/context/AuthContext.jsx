import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import { getUser, logoutUser } from '../services/authService';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);

  useEffect(() => {
    const listener = api.interceptors.response.use(undefined, (error) => {
      const path = error.config?.url || '';
      if (
        error.response?.status === 401 &&
        !path.startsWith('/analysis/shared/') &&
        !['/auth/login', '/auth/getUser'].includes(path)
      ) {
        setUser(null);
        setSessionError(false);
      }
      return Promise.reject(error);
    });
    return () => api.interceptors.response.eject(listener);
  }, []);

  function loadSession() {
    let active = true;
    getUser()
      .then((data) => {
        if (active) setUser(data.user);
      })
      .catch((error) => {
        if (active && error.response?.status !== 401) setSessionError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }

  useEffect(loadSession, []);

  function retrySession() {
    setSessionError(false);
    setLoading(true);
    loadSession();
  }

  async function logout() {
    await logoutUser();
    setSessionError(false);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, setUser, loading, logout, sessionError, retrySession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
