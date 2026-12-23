import { useState } from 'react';
import Button from '@/components/ui/Button';
import { changeSharing } from '@/services/analysisService';

export default function ReportSharing({ analysis }) {
  const [token, setToken] = useState(analysis.shareToken);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const url = token ? new URL('/shared/' + token, window.location.origin).href : '';

  async function toggle() {
    setBusy(true);
    setMessage('');
    try {
      const next = await changeSharing(analysis._id, !token);
      setToken(next);
      setMessage(next ? 'Link created.' : 'Link revoked.');
    } catch {
      setMessage('Could not confirm the change. Reload to check link access.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link copied.');
    } catch {
      setMessage('Select the link and copy it manually.');
    }
  }

  return (
    <section className="mb-6 rounded-xl border border-border bg-card p-5 text-sm print:hidden">
      <h2 className="font-semibold">{token ? 'Anyone with the link can view' : 'Private report'}</h2>
      <p className="mt-1 text-muted-foreground">
        A link gives anyone read-only access to this report and its screenshot. Revoking it stops future
        report access. Saved copies and direct image URLs may remain accessible.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {token && (
          <>
            <input
              aria-label="Report link"
              readOnly
              value={url}
              onFocus={(event) => event.target.select()}
              className="min-w-0 grow rounded-lg border border-border bg-background px-3 py-2"
            />
            <Button disabled={busy} size="sm" onClick={copy}>
              Copy link
            </Button>
          </>
        )}
        <Button disabled={busy} size="sm" variant={token ? 'destructive' : 'gradient'} onClick={toggle}>
          {busy ? 'Updating...' : token ? 'Revoke link' : 'Create public link'}
        </Button>
      </div>
      <p role="status" className="mt-2 text-muted-foreground">
        {message}
      </p>
    </section>
  );
}
