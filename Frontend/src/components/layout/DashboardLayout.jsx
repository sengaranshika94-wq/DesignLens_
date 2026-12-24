import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings, ChevronDown } from 'lucide-react';

import { ThemeToggle } from '@/components/ThemeToggle';
import './workspace.css';
import Logo from '@/components/Logo';
import { useAuth } from '@/context/AuthContext';

import { DashboardSidebarMobile, MobileMenuButton, navItems } from '@/components/layout/DashboardSidebar';

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const location = useLocation();
  const navigate = useNavigate();

  const accountRef = useRef(null);

  const { user, logout } = useAuth();

  const username = user?.username || 'User';

  const initials = username.trim().slice(0, 2).toUpperCase() || 'U';

  // Close dropdowns when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setAccountOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  return (
    <div className="dashboard-shell flex min-h-screen bg-background">
      {/* Mobile sidebar */}
      <DashboardSidebarMobile open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
          <div className="mx-auto flex h-[72px] max-w-[1232px] items-center justify-between gap-2 px-4 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr]">
            <div className="flex items-center gap-2">
              <MobileMenuButton onClick={() => setSidebarOpen(true)} />
              <Logo size="lg" className="text-lg sm:text-2xl" to="/dashboard" />
            </div>
            <nav aria-label="Workspace" className="hidden gap-1 lg:flex">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    'flex items-center gap-2 rounded-xl px-4 py-2.5 text-[15px] font-medium transition-colors ' +
                    (isActive
                      ? 'bg-accent text-primary'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground')
                  }
                >
                  <Icon size={18} />
                  {label}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-2 justify-self-end">
              <ThemeToggle className="border-transparent bg-transparent" />
              <div ref={accountRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((previous) => !previous)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className="flex items-center gap-2 rounded-lg border border-border bg-card py-1 pl-1 pr-2 transition-colors hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-primary/30 sm:gap-2.5 sm:pr-3"
                >
                  {/* Avatar */}
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#3456ed] text-xs font-semibold text-white">
                    {initials}
                  </div>

                  {/* Username */}
                  <span className="hidden max-w-[112px] truncate text-sm font-medium text-foreground sm:block">
                    {username}
                  </span>

                  <ChevronDown
                    className={`hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform sm:block ${
                      accountOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* Account dropdown */}
                <AnimatePresence>
                  {accountOpen && (
                    <motion.div
                      initial={{
                        opacity: 0,
                        y: -5,
                        scale: 0.98,
                      }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        scale: 1,
                      }}
                      exit={{
                        opacity: 0,
                        y: -5,
                        scale: 0.98,
                      }}
                      transition={{ duration: 0.15 }}
                      role="menu"
                      className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
                    >
                      {/* User info */}
                      <div className="border-b border-border px-4 py-3">
                        <p className="truncate text-sm font-semibold text-foreground">{username}</p>
                      </div>

                      {/* Menu */}
                      <div className="p-1.5">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            navigate('/settings');
                          }}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                        >
                          <Settings className="h-4 w-4" />
                          Settings
                        </button>
                      </div>
                      {logoutError && (
                        <p role="alert" className="p-3 text-sm text-destructive">
                          {logoutError}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={async () => {
                          setLoggingOut(true);
                          setLogoutError('');
                          try {
                            await logout();
                          } catch {
                            setLogoutError('Sign out failed. Check your connection and try again.');
                            setLoggingOut(false);
                          }
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10"
                      >
                        {loggingOut ? 'Signing out...' : 'Logout'}
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto scrollbar-thin">
          <motion.div
            key={location.pathname}
            initial={{
              opacity: 0,
              y: 8,
            }}
            animate={{
              opacity: 1,
              y: 0,
            }}
            transition={{
              duration: 0.3,
            }}
            className="mx-auto w-full max-w-[1232px] px-4 py-7 sm:px-8 sm:py-10"
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
