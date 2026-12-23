import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ListChecks, RefreshCw } from 'lucide-react';
import api from '@/services/api';

const labels = {
  open: 'Open',
  in_progress: 'In progress',
  ready: 'Ready for verification',
  verified: 'Verified fixed',
  resolved: 'Resolved manually',
  ignored: 'Ignored',
};
const supported = new Set(['contrast', 'font', 'gap', 'alignment']);

export function VerificationSummary() {
  const scans = useLocation().state?.verification || [];
  if (!scans.length) return null;
  const count = (key) => scans.reduce((sum, item) => sum + (item[key] || 0), 0);
  if (!count('passed') && !count('failed') && !count('uncertain') && !count('unavailable')) return null;
  return (
    <div role="status" className="mb-4 rounded-xl border border-border bg-secondary p-4 text-sm">
      <strong>Earlier reports rechecked</strong>
      <p>
        {count('passed')} verified · {count('failed')} still detected · {count('uncertain')} need review
      </p>
      {count('unavailable') > 0 && (
        <p>Some checks could not be saved. Verify again from the original report.</p>
      )}
      <Link to="/history" className="text-primary underline">
        View history
      </Link>
    </div>
  );
}
export default function FixTracker({ analysis, markers, focusMarker }) {
  const [tracking, setTracking] = useState(analysis.tracking || {});
  const [version, setVersion] = useState(analysis.trackingVersion || 0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [url, setUrl] = useState(
    analysis.design?.sourceHost ? 'https://' + analysis.design.sourceHost + '/' : '',
  );
  const issues = analysis.issues || [];
  if (!issues.length) return null;
  const status = (i) => tracking[i]?.status || 'open';
  const canCheck = (issue) => analysis.canRescan && supported.has(issue.rule);
  const eligible = issues.filter(
    (issue, i) => canCheck(issue) && ['ready', 'verified'].includes(status(i)),
  ).length;
  const count = (name) => issues.filter((_, i) => status(i) === name).length;
  const active = issues.length - count('ignored');
  const done = count('resolved') + count('verified');
  async function save(index, next) {
    const verify = index === undefined;
    setBusy(verify ? 'scan' : 'save');
    setError('');
    setNotice('');
    const path = '/analysis/' + analysis._id;
    try {
      const { data } = verify
        ? await api.post(path + '/verify', { url, version })
        : await api.patch(path + '/tracking', { index, status: next, version });
      setTracking(data.tracking);
      setVersion(data.trackingVersion);
      setNotice(verify ? 'Verification complete. See the measurements below.' : 'Status saved.');
    } catch (e) {
      setError(e.response?.data?.message || 'Could not save tracking. Try again.');
    } finally {
      setBusy('');
    }
  }
  return (
    <section
      aria-label="Fix tracker"
      className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5 print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <ListChecks size={18} className="text-primary" />
          Fix tracker
        </h2>
        <span className="text-sm font-medium">
          {done} of {active} resolved · {count('verified')} verified · {count('ignored')} ignored
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full bg-primary" style={{ width: (active ? (100 * done) / active : 0) + '%' }} />
      </div>
      <p className="text-sm leading-6 text-muted-foreground">
        {issues.some(canCheck)
          ? 'Mark measured fixes ready. Each new capture of this exact URL and device rechecks ready and verified rules. Failed checks reopen. You can also verify now without generating another report.'
          : 'Track progress here and review these findings manually. Automatic checks require a new URL capture with measured findings.'}{' '}
        Manual resolutions are separate from verified fixes. The original report stays unchanged.
      </p>
      {issues.map((issue, i) => {
        const check = tracking[i]?.verification;
        const marker = markers.findIndex((m) => m.original === issue);
        return (
          <div
            className="flex flex-wrap items-start justify-between gap-3 border-t border-border pt-4"
            key={i}
          >
            <div className="min-w-0 flex-1 basis-60 break-words">
              <div className="text-xs font-medium text-muted-foreground">
                {canCheck(issue) ? 'Automatic check' : 'Manual review'} · {issue.category}
              </div>
              <h3 className="mt-1 text-sm font-semibold">{issue.title}</h3>
              {issue.measurement && (
                <p className="mt-1 text-xs text-muted-foreground">Original · {issue.measurement}</p>
              )}
              {marker >= 0 && (
                <button
                  type="button"
                  className="mt-1 text-xs font-medium text-primary underline"
                  onClick={() => focusMarker.current?.(marker, true)}
                >
                  Show original marker {marker + 1}
                </button>
              )}
              {check && (
                <div className="mt-2 rounded-lg bg-secondary p-2 text-xs leading-5">
                  <strong>
                    {check.regression
                      ? 'Reopened after regression'
                      : { passed: 'Passed', failed: 'Still detected', uncertain: 'Needs review' }[
                          check.outcome
                        ]}
                  </strong>{' '}
                  · {new Date(check.checkedAt).toLocaleString()}
                  <p>{check.message}</p>
                </div>
              )}
            </div>
            <select
              className="max-w-full rounded-lg border border-border bg-card px-3 py-2 text-sm"
              aria-label={'Status for ' + issue.title}
              value={status(i)}
              disabled={Boolean(busy)}
              onChange={(e) => save(i, e.target.value)}
            >
              {Object.entries(labels)
                .filter(([key]) => key !== 'verified' || status(i) === 'verified')
                .map(([key, label]) => (
                  <option key={key} value={key} disabled={key === 'verified'}>
                    {label}
                  </option>
                ))}
            </select>
          </div>
        );
      })}
      {eligible > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="space-y-2 rounded-xl bg-secondary/60 p-3"
        >
          <label className="block text-sm font-medium" htmlFor="verification-url">
            Original URL · {analysis.design.device} · {eligible} checks
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="verification-url"
              className="min-w-0 flex-1 basis-56 rounded-lg border border-border bg-card px-3 py-2 text-sm"
              required
              maxLength={2048}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={Boolean(busy)}
            />
            <button
              disabled={Boolean(busy)}
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              <RefreshCw size={15} className={busy === 'scan' ? 'animate-spin' : ''} />
              {busy === 'scan' ? 'Checking…' : 'Verify now'}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Add the original path and query if needed. Only the domain and a fingerprint are saved.
          </p>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}{' '}
          <button className="underline" onClick={() => window.location.reload()} type="button">
            Refresh report
          </button>
        </p>
      )}
      <p role="status" className="text-xs text-muted-foreground">
        {busy === 'save' ? 'Saving…' : notice}
      </p>
    </section>
  );
}
