import { createContext, useContext, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { getUser, logoutUser } from '../services/authService';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, updateUser] = useState(null);
  const generation = useRef(0);
  const channel = useRef(null);
  function setUser(next) {
    generation.current += 1;
    updateUser(next);
    setLoading(false);
    setSessionError(false);
    channel.current?.postMessage('session changed');
  }

  useEffect(() => {
    if (!window.BroadcastChannel) return;
    const events = new BroadcastChannel('designlens-session');
    channel.current = events;
    events.onmessage = () => window.location.reload();
    return () => {
      channel.current = null;
      events.close();
    };
  }, []);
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
        updateUser(null);
        setSessionError(false);
      }
      return Promise.reject(error);
    });
    return () => api.interceptors.response.eject(listener);
  }, []);

  function loadSession() {
    const request = ++generation.current;
    getUser()
      .then((data) => {
        if (generation.current === request) updateUser(data.user);
      })
      .catch((error) => {
        if (generation.current === request && error.response?.status !== 401) setSessionError(true);
      })
      .finally(() => {
        if (generation.current === request) setLoading(false);
      });
    return () => {
      generation.current += 1;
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
