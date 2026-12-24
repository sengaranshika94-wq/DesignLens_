import { Moon, Sun, Monitor } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle theme"
      className={cn(
        'relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground/70 transition-colors hover:text-foreground',
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {theme === 'dark' ? (
          <motion.span
            key="moon"
            initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 90, scale: 0.5 }}
            transition={{ duration: 0.2 }}
          >
            <Moon className="h-4 w-4" />
          </motion.span>
        ) : (
          <motion.span
            key="sun"
            initial={{ opacity: 0, rotate: 90, scale: 0.5 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: -90, scale: 0.5 }}
            transition={{ duration: 0.2 }}
          >
            <Sun className="h-4 w-4" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export function ThemeSelector({ className }) {
  const { preference: theme, setTheme } = useTheme();
  const options = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ];

  return (
    <fieldset aria-label="Theme" className={cn('grid grid-cols-3 gap-2 sm:gap-4', className)}>
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => setTheme(value)}
          className={cn(
            'rounded-xl border p-1.5 transition-colors hover:border-primary sm:p-2',
            theme === value ? 'border-primary bg-accent text-primary ring-1 ring-primary' : 'border-border',
          )}
        >
          <span
            className="relative block h-20 overflow-hidden rounded-lg border border-border sm:h-28"
            aria-hidden="true"
          >
            {['light', 'dark'].map((mode) => (
              <span
                key={mode}
                className={cn(
                  'absolute inset-0 p-2 sm:p-3',
                  mode === 'dark' ? 'bg-[#141724] text-white' : 'bg-[#eef1fa] text-[#1a2034]',
                )}
                style={{
                  clipPath:
                    value === 'system'
                      ? mode === 'dark'
                        ? 'inset(0 0 0 50%)'
                        : 'inset(0 50% 0 0)'
                      : value === mode
                        ? 'none'
                        : 'inset(100%)',
                }}
              >
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-[#5069ff]" />
                  <span className="h-1 w-2/5 rounded bg-current opacity-60" />
                </span>
                <span className="mt-3 block h-1.5 w-2/3 rounded bg-current" />
                <span className="mt-2 grid h-1/3 grid-cols-2 gap-1">
                  <span className="rounded bg-[#607aff]" />
                  <span className="rounded bg-current opacity-15" />
                </span>
              </span>
            ))}
          </span>
          <span className="flex flex-col items-center justify-center gap-1.5 py-2 text-sm font-medium sm:flex-row">
            <Icon size={16} />
            {label}
          </span>
        </button>
      ))}
    </fieldset>
  );
}
