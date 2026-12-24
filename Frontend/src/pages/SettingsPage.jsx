import { useEffect, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import BrandWave from '@/components/BrandWave';
import { ThemeSelector } from '@/components/ThemeToggle';

import { updateProfile } from '@/services/authService';
import { useAuth } from '@/context/AuthContext';

export default function SettingsPage() {
  const { user, setUser } = useAuth();

  const [username, setUsername] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!user) return;

    setUsername(user.username || '');
  }, [user]);

  const initials = (user?.username || '').trim().slice(0, 2).toUpperCase() || 'U';

  const hasChanges = username.trim() !== (user?.username || '');

  const handleSaveProfile = async () => {
    const cleanUsername = username.trim();

    setError('');
    setSuccess('');

    if (!cleanUsername) {
      setError('Enter an account name.');
      return;
    }

    try {
      setSaving(true);

      const data = await updateProfile({
        username: cleanUsername,
      });

      if (!data?.user) {
        throw new Error('Updated user data was not returned.');
      }

      // Update global auth state
      setUser(data.user);

      // Keep local form state in sync
      setUsername(data.user.username);

      setSuccess('Profile updated successfully.');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to update your profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="ws-overview">
        <div className="ws-welcome">
          <h1>
            Account <em>settings</em>
          </h1>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="ws-card relative overflow-hidden p-5 sm:p-8">
            <BrandWave className="w-[28%] opacity-70" />
            <h2>Profile</h2>
            {!user ? (
              <p role="alert">Unable to load your account information.</p>
            ) : (
              <form
                className="mt-6 space-y-6"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!saving && hasChanges) handleSaveProfile();
                }}
              >
                <div className="flex items-center gap-4">
                  <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#304fe3] text-xl font-semibold text-white">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">Signed in as</p>
                    <p className="truncate text-lg font-semibold">{user.username}</p>
                  </div>
                </div>
                <div>
                  <label className="font-medium" htmlFor="settings-username">
                    Account name
                  </label>
                  <input
                    id="settings-username"
                    autoComplete="username"
                    className="mt-2 h-12 w-full rounded-xl border border-border bg-background px-4"
                    value={username}
                    disabled={saving}
                    onChange={(event) => {
                      setUsername(event.target.value);
                      setError('');
                      setSuccess('');
                    }}
                  />
                  <p className="mt-2 text-sm text-muted-foreground">
                    Use this name the next time you sign in.
                  </p>
                </div>
                {error && (
                  <p role="alert" className="text-destructive">
                    {error}
                  </p>
                )}
                {success && (
                  <p role="status" className="text-success">
                    {success}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-4 border-t border-border pt-5">
                  <button
                    type="submit"
                    className="ws-new disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={saving || !hasChanges}
                  >
                    <Check size={18} />
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                  {hasChanges && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setUsername(user.username);
                        setError('');
                      }}
                      className="text-sm font-medium text-muted-foreground hover:text-foreground"
                    >
                      Discard changes
                    </button>
                  )}
                </div>
              </form>
            )}
          </section>
          <section className="ws-card p-5 sm:p-8">
            <h2 className="flex items-center gap-3">
              <Palette size={22} className="text-primary" />
              Appearance
            </h2>
            <p className="mt-2 text-muted-foreground">Choose a theme for this device.</p>
            <ThemeSelector className="my-7" />
            <p className="border-t border-border pt-5 text-sm leading-6 text-muted-foreground">
              System follows your device's light or dark mode. Changes apply immediately.
            </p>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
