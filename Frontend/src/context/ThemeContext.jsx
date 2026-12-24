import { createContext, useContext, useEffect, useState, useCallback } from 'react';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [preference, setTheme] = useState(() => {
    const stored = typeof window !== 'undefined' && localStorage.getItem('designlens-theme');
    return stored === 'dark' || stored === 'light' ? stored : 'system';
  });
  const [systemDark, setSystemDark] = useState(
    () => typeof window === 'undefined' || window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const theme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark', 'system');
    root.classList.add(theme);
    localStorage.setItem('designlens-theme', preference);
  }, [theme, preference]);

  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme]);

  return (
    <ThemeContext.Provider value={{ theme, preference, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return { preference: 'dark', theme: 'dark', toggleTheme: () => {}, setTheme: () => {} };
  }
  return ctx;
}
