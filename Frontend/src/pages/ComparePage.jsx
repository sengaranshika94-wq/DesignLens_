import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRightLeft } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { getAnalysis } from '@/services/analysisService';
import {
  categories,
  compareIssues,
  comparisonNote,
  differentContexts,
  findingRows,
} from '@/lib/compareReports';
import { designTitle } from '@/lib/designTitle';

function Change({ before, after, lower = false }) {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return <span>—</span>;
  const delta = after - before;
  const tone =
    delta === 0
      ? 'text-muted-foreground'
      : (lower ? delta < 0 : delta > 0)
        ? 'text-emerald-700 dark:text-emerald-400'
        : 'text-amber-700 dark:text-amber-400';
  return (
    <span className={'font-semibold tabular-nums ' + tone}>
      {delta > 0 ? '+' : ''}
      {delta}
    </span>
  );
}

function Snapshot({ report, label }) {
  const [failed, setFailed] = useState(false);
  const design = report.design;
  return (
    <article className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">{label}</p>
          <h2 className="truncate font-semibold">{designTitle(design)}</h2>
          <p className="text-xs text-muted-foreground">
            {design.sourceHost && design.sourceHost + ' · '}
            {new Date(report.createdAt).toLocaleString()}
          </p>
        </div>
        <Link className="text-sm font-medium text-primary underline" to={'/results/' + report._id}>
          View report
        </Link>
      </div>
      <div className="h-56 overflow-auto border-t border-border bg-secondary/60 sm:h-80">
        {failed || !design.screenshotUrl ? (
          <p className="p-4 text-sm">Screenshot unavailable</p>
        ) : (
          <img
            alt={label + ' screenshot'}
            onError={() => setFailed(true)}
            src={design.screenshotUrl}
            className="mx-auto block h-auto w-full"
            style={{ maxWidth: design.device === 'mobile' ? 390 : undefined }}
          />
        )}
      </div>
    </article>
  );
}

function Findings({ title, items }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-4">
      <h3 className="flex items-center justify-between gap-2 font-semibold">
        {title}
        <span className="rounded-lg bg-secondary px-2 text-sm">{items.length}</span>
      </h3>
      {!items.length && <p className="mt-3 text-sm text-muted-foreground">None</p>}
      {items.map((entry, i) => {
        const issue = entry.after || entry;
        const old = entry.before;
        return (
          <div
            key={issue.title + i}
            className="mt-3 space-y-1 break-words border-t border-border pt-3 text-sm"
          >
            <p className="text-xs capitalize text-muted-foreground">
              {issue.category} · {old && old.severity !== issue.severity && old.severity + ' → '}
              {issue.severity}
              {issue.source && (issue.source === 'ai' ? ' · AI suggestion' : ' · Measured')}
            </p>
            <h4 className="font-medium">{issue.title}</h4>
            {old?.element?.label && old.element.label !== issue.element?.label && (
              <p className="text-xs text-muted-foreground">Earlier example · {old.element.label}</p>
            )}
            {issue.element?.label && <p className="text-xs text-muted-foreground">{issue.element.label}</p>}
            {old?.measurement && old.measurement !== issue.measurement && (
              <p className="text-xs text-muted-foreground">Before · {old.measurement}</p>
            )}
            {issue.measurement && <p className="text-xs">{issue.measurement}</p>}
            {issue.recommendation && <p className="text-muted-foreground">{issue.recommendation}</p>}
          </div>
        );
      })}
    </section>
  );
}

export function ReportComparison({ before, after }) {
  const a = before.issues || [];
  const b = after.issues || [];
  const measured = before.scoreMethod === 'measured-v1' && after.scoreMethod === 'measured-v1';
  const [includeAI, setIncludeAI] = useState(false);
  const filter = (items) => (measured && !includeAI ? items.filter((item) => item.source !== 'ai') : items);
  const changes = compareIssues(filter(a), filter(b));
  const mixed = differentContexts(before.design, after.design);
  const labA = before.design.audit?.lab?.scores;
  const labB = after.design.audit?.lab?.scores;
  const rows = [
    ['Design score', before.overallScore, after.overallScore],
    ...(measured ? [] : [['Issues', a.length, b.length, true]]),
    ...findingRows(a, b),
    ...Object.entries(categories).map(([key, label]) => [
      label,
      before.categoryScores?.[key],
      after.categoryScores?.[key],
    ]),
    ...Object.keys(labA || {})
      .filter((k) => Number.isFinite(labB?.[k]))
      .map((k) => ['Lab · ' + (k === 'seo' ? 'SEO' : k.replaceAll('-', ' ')), labA[k], labB[k]]),
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Compare reports</h1>
        <Link
          className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium"
          to={'/compare/' + after._id + '/' + before._id}
        >
          <ArrowRightLeft size={16} />
          Swap order
        </Link>
      </div>
      <p className="rounded-lg bg-secondary p-3 text-sm">
        {comparisonNote(before.design, after.design)}{' '}
        {before.scoreMethod !== after.scoreMethod
          ? 'These reports use different scoring methods. Score changes may reflect the method alone.'
          : before.scoreMethod === 'measured-v1'
            ? 'Both scores use fixed checks. AI suggestions can vary on changed captures without affecting the scores.'
            : 'Check the visual findings against both screenshots.'}
        {(before.reusedFeedback || after.reusedFeedback) &&
          ' Visual feedback was reused for an identical capture.'}
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <Snapshot report={before} label="Before" />
        <Snapshot report={after} label="After" />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-right text-xs tabular-nums sm:text-sm">
          <thead className="bg-secondary/60">
            <tr>
              {['Metric', 'Before', 'After', 'Change'].map((label, i) => (
                <th key={label} className={'p-3 ' + (!i ? 'text-left' : '')}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, x, y, lower], i) => (
              <tr key={label} className={'border-t border-border ' + (i < 2 ? 'font-semibold' : '')}>
                <th className="p-3 text-left font-medium">{label}</th>
                <td className="p-3">{x ?? '—'}</td>
                <td className="p-3">{y ?? '—'}</td>
                <td className="p-3">
                  {measured && label === 'AI suggestions' ? (
                    y - x
                  ) : (
                    <Change before={x} after={y} lower={lower} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h2 className="font-semibold">{measured && !includeAI ? 'Measured changes' : 'What changed'}</h2>
        {measured && [...a, ...b].some((item) => item.source === 'ai') && (
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeAI}
              onChange={(event) => setIncludeAI(event.target.checked)}
            />
            Include AI suggestions
          </label>
        )}
        <p className="mt-1 text-sm text-muted-foreground">
          Measured findings match by rule. The example element can change. Visual suggestions match by title,
          category and target label.{' '}
          {mixed
            ? 'Differences between sites or devices do not establish that a problem was fixed.'
            : 'An issue missing from the second report may be resolved, renamed or outside the capture.'}{' '}
          Verify it in the screenshots.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Findings title={mixed ? 'Before only' : 'No longer detected'} items={changes.removed} />
        <Findings title={mixed ? 'Similar findings' : 'Still detected'} items={changes.remaining} />
        <Findings title={mixed ? 'After only' : 'Newly detected'} items={changes.added} />
      </div>
    </div>
  );
}

export default function ComparePage() {
  const { first, second } = useParams();
  const [reports, setReports] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (first === second || ![first, second].every((id) => /^[a-f0-9]{24}$/i.test(id))) {
      setError('Choose two different reports from History.');
      return;
    }
    const controller = new AbortController();
    Promise.all([first, second].map((id) => getAnalysis(id, controller.signal)))
      .then((data) => {
        if (!controller.signal.aborted) setReports(data.map((item) => item.analysis));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Unable to open both reports. Check that they still exist in your History.');
      });
    return () => controller.abort();
  }, [first, second]);
  return (
    <DashboardLayout>
      <Link
        className="mb-5 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"
        to="/history"
      >
        <ArrowLeft size={15} />
        History
      </Link>
      {error ? (
        <p role="alert">{error}</p>
      ) : reports ? (
        <ReportComparison before={reports[0]} after={reports[1]} />
      ) : (
        <p role="status">Loading comparison…</p>
      )}
    </DashboardLayout>
  );
}
