import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import Logo from '@/components/Logo';
import Input from '@/components/ui/Input';

export default function AuthCard({
  mode,
  account,
  password,
  onChange,
  onSubmit,
  loading,
  error,
  registered,
  disabled,
  requirements,
  children,
}) {
  const signup = mode === 'register';
  const accountId = signup ? 'username' : 'identifier';
  const [showPassword, setShowPassword] = useState(false);
  const fieldStyle =
    'h-12 rounded-xl border-slate-300 bg-white text-base placeholder:text-slate-500 focus-visible:border-blue-500 focus-visible:ring-blue-500/20 focus-visible:ring-offset-0 dark:border-white/15 dark:bg-black/20 dark:placeholder:text-slate-400';
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f5f6fa] px-3 py-6 text-[#151824] dark:bg-[#0e1016] dark:text-white sm:px-6">
      <section
        aria-labelledby="auth-title"
        className="relative w-full max-w-[476px] overflow-hidden rounded-3xl border border-slate-200 bg-white px-5 py-7 shadow-[0_18px_70px_-28px_#14215630] dark:border-white/10 dark:bg-[#171a23] dark:shadow-black/30 sm:p-10"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 180 106"
          fill="none"
          className="pointer-events-none absolute right-0 top-0 w-[34%] text-[#4963f1]"
        >
          {Array.from({ length: 19 }, (_, i) => (
            <path
              key={i}
              stroke="currentColor"
              strokeOpacity={0.2 + i * 0.028}
              d={`M ${4 + i * 5} -5 C ${100 + i * 3} 18, ${50 + i * 6} ${108 - i * 3}, 185 ${97 - i * 4}`}
            />
          ))}
        </svg>
        <Logo size="lg" className="relative text-[22px]" />
        <h1
          id="auth-title"
          className="mt-7 text-[26px] font-semibold leading-tight tracking-[-.045em] sm:text-[32px]"
        >
          {signup ? 'Create your account' : 'Welcome back'}
        </h1>
        <p className="mt-2 text-base leading-6 text-slate-600 dark:text-slate-300">
          {signup ? (
            'Save your audits and track design fixes.'
          ) : registered ? (
            <span role="status" className="text-emerald-700 dark:text-emerald-400">
              Account created. Sign in with your password.
            </span>
          ) : (
            'Sign in to review your audits and track fixes.'
          )}
        </p>
        <form onSubmit={onSubmit} className="mt-7" aria-busy={loading}>
          {error && (
            <p
              role="alert"
              className="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-400/10 dark:text-red-200"
            >
              {error}
            </p>
          )}
          <label htmlFor={accountId} className="mb-2 block text-[15px] font-semibold">
            Account name
          </label>
          <Input
            id={accountId}
            name={accountId}
            type="text"
            placeholder={signup ? 'Choose an account name' : 'Enter your account name'}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={account}
            onChange={onChange}
            disabled={loading}
            required
            className={fieldStyle}
          />
          <label htmlFor="password" className="mb-2 mt-5 block text-[15px] font-semibold">
            Password
          </label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              placeholder={signup ? 'Create a password' : 'Enter your password'}
              value={password}
              onChange={onChange}
              autoComplete={signup ? 'new-password' : 'current-password'}
              aria-describedby={signup ? 'password-checks' : undefined}
              disabled={loading}
              required
              className={fieldStyle + ' pr-12'}
            />
            <button
              type="button"
              onClick={() => setShowPassword((previous) => !previous)}
              disabled={loading}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-xl text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-white"
            >
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          {requirements}
          <button
            type="submit"
            disabled={loading || disabled}
            className="group mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#304fe3] text-base font-semibold text-white transition-colors hover:bg-[#233ac1] disabled:cursor-not-allowed disabled:bg-[#5366b7] dark:disabled:bg-[#414e91]"
          >
            {loading ? (
              <>
                <LoaderCircle className="motion-safe:animate-spin" size={18} />
                {signup ? 'Creating account…' : 'Signing in…'}
              </>
            ) : (
              <>
                {signup ? 'Create account' : 'Sign in'}
                <ArrowRight
                  size={18}
                  className="motion-safe:transition-transform motion-safe:group-enabled:group-hover:translate-x-1"
                />
              </>
            )}
          </button>
        </form>
        {children}
        <p className="mt-5 border-t border-slate-200 pt-5 text-center text-[15px] text-slate-600 dark:border-white/10 dark:text-slate-300">
          {signup ? 'Already have an account?' : 'New to DesignLens?'}{' '}
          <Link
            to={signup ? '/login' : '/register'}
            className="font-semibold text-[#304fe3] hover:underline dark:text-[#99afff]"
          >
            {signup ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </main>
  );
}
