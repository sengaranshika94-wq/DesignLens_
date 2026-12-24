import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import Logo from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useAuth } from '@/context/AuthContext';

const links = [
  ['product', 'Interactive demo'],
  ['how-it-works', 'How it works'],
  ['features', 'Inside your report'],
  ['plans', 'Free audit'],
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const menuButton = useRef(null);
  const { user } = useAuth();
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [open]);
  return (
    <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
      <div className="dl-container flex h-[72px] items-center justify-between gap-1 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <Logo size="lg" />
        <nav aria-label="Main navigation" className="hidden gap-5 xl:gap-8 lg:flex">
          {links.map(([id, label]) => (
            <a className="dl-link" key={id} href={'#' + id}>
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center justify-self-end gap-2 sm:gap-4">
          <ThemeToggle className="border-transparent" />
          {!user && (
            <Link className="dl-link hidden sm:block" to="/login">
              Log in
            </Link>
          )}
          <Link
            onClick={close}
            className="rounded-lg bg-foreground px-3 py-2 text-[15px] font-semibold text-background hover:opacity-80 sm:px-4"
            to={user ? '/dashboard' : '/register'}
          >
            {user ? 'Dashboard' : 'Get started'}
          </Link>
          <button
            type="button"
            ref={menuButton}
            className="-mr-1.5 p-1.5 lg:hidden"
            aria-expanded={open}
            aria-label="Navigation menu"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>
      {open && (
        <nav aria-label="Mobile navigation" className="dl-container grid border-t py-3 lg:hidden">
          {links.map(([id, label]) => (
            <a className="dl-link py-3" key={id} onClick={close} href={'#' + id}>
              {label}
            </a>
          ))}
          {!user && (
            <Link className="dl-link py-3 sm:hidden" to="/login">
              Log in
            </Link>
          )}
        </nav>
      )}
    </header>
  );
}
