import { VerificationSummary } from '@/components/FixTracker';
import { comparisonPath } from '@/lib/compareReports';
import { designTitle } from '@/lib/designTitle';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, ArrowRight, Trash2, RefreshCw, Plus, ScanLine } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';

import Button from '@/components/ui/Button';

import { deleteDesign } from '@/services/designService';
import { getUserAnalyses, analyzeDesign, cancelRetry } from '@/services/analysisService';
import { getScoreColor, formatDate, cn } from '@/lib/utils';

const PAGE_SIZE = 12;
const categoryFilters = [
  'All',
  'Visual Design',
  'UX',
  'Accessibility',
  'Typography',
  'Layout',
  'Consistency',
];

export default function HistoryPage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [revision, setRevision] = useState(0);
  const [updating, setUpdating] = useState(false);
  const [analyses, setAnalyses] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setUpdating(true);
    async function fetchHistory() {
      try {
        setError('');

        const data = await getUserAnalyses(
          {
            page,
            limit: PAGE_SIZE,
            category: categoryFilter,
            q: search.trim(),
          },
          signal,
        );
        if (signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setTotal(data.total);
        const unfinished = (data.unfinished || []).map((design) => ({
          design,
          createdAt: design.updatedAt,
          unfinished: true,
        }));
        setAnalyses(
          [...unfinished, ...data.analyses].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
        );
      } catch (err) {
        if (signal.aborted) return;

        setError(err.response?.data?.message || 'Failed to load your analysis history.');
      } finally {
        if (!signal.aborted) {
          setLoading(false);
          setUpdating(false);
        }
      }
    }

    const timer = window.setTimeout(fetchHistory, search ? 250 : 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [page, search, categoryFilter, revision]);

  const hasWork = analyses.some(
    ({ unfinished, design }) => unfinished && ['queued', 'analyzing'].includes(design.status),
  );
  useEffect(() => {
    if (!hasWork || updating || busy) return;
    const timer = window.setTimeout(() => setRevision((n) => n + 1), 15000);
    return () => window.clearTimeout(timer);
  }, [hasWork, updating, busy]);

  async function runAction(item, remove) {
    if (
      remove &&
      !window.confirm(
        'Delete "' + item.name + '"? This permanently removes its screenshot, all reports and shared links.',
      )
    )
      return;
    setBusy({ id: item.id, remove });
    setActionError('');
    try {
      if (remove) {
        await deleteDesign(item.designId);
        setSelected((list) => list.filter((entry) => entry.designId !== item.designId));
        setRevision((value) => value + 1);
      } else {
        if (item.status === 'queued') {
          await cancelRetry(item.designId);
          setRevision((n) => n + 1);
          return;
        }
        const data = await analyzeDesign(item.designId);
        if (data.queued) {
          setPage(1);
          setCategoryFilter('All');
          setRevision((n) => n + 1);
          return;
        }
        navigate('/results/' + data.analysis._id);
      }
    } catch (error) {
      setActionError(
        error.response?.data?.message || 'Could not confirm the result. Refresh History before trying again.',
      );
      setLoading(true);
      setRevision((value) => value + 1);
    } finally {
      setBusy(null);
    }
  }

  /*
   * Convert backend analysis objects into a simple shape
   * that is easier for the UI to work with.
   */
  const filtered = useMemo(() => {
    return analyses.map((analysis) => ({
      id: analysis._id || analysis.design._id,
      designId: analysis.design._id,
      status: analysis.unfinished ? analysis.design.status : 'completed',

      retryAt: analysis.design.retryAt,
      locked: ['queued', 'analyzing'].includes(analysis.design.status),
      analysisId: analysis._id,

      name: designTitle(analysis.design),

      screenshotUrl: analysis.design?.screenshotUrl || '',

      score: Number(analysis.overallScore) || 0,

      date: analysis.createdAt || null,

      issues: Array.isArray(analysis.issues) ? analysis.issues : [],

      issueCount: analysis.issueCount || 0,
      tracked: Object.entries({
        verified: 'verified',
        resolved: 'resolved manually',
        ready: 'ready',
        in_progress: 'in progress',
        ignored: 'ignored',
      })
        .flatMap(([key, label]) => {
          const count = analysis.trackingStatuses?.filter((status) => status === key).length;
          return count ? [count + ' ' + label] : [];
        })
        .join(' · '),
    }));
  }, [analyses]);

  const hasActiveFilters = search.trim() !== '' || categoryFilter !== 'All';

  const clearFilters = () => {
    setPage(1);
    setSearch('');
    setCategoryFilter('All');
  };

  return (
    <DashboardLayout>
      <div className="ws-overview">
        <div className="ws-welcome">
          <h1>
            Analysis <em>history</em>
          </h1>
          <Link className="ws-new" to="/analyze">
            <Plus size={18} />
            New analysis
          </Link>
        </div>
        <VerificationSummary />
        {selected.length > 0 && (
          <div className="ws-card sticky top-20 z-10 flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1 basis-44">
              <p className="font-semibold" role="status">
                {selected.length} of 2 selected
              </p>
              <p className="truncate text-sm text-muted-foreground">
                {selected.map((item) => item.name).join(' / ')}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
              Clear
            </Button>
            <Button
              size="sm"
              disabled={selected.length !== 2}
              onClick={() => navigate(comparisonPath(selected))}
            >
              Compare reports
            </Button>
          </div>
        )}
        <section className="ws-card">
          <div className="flex flex-wrap items-center gap-3 border-b border-border p-4 sm:p-6">
            <h2 className="mr-auto w-full lg:w-auto">
              {hasActiveFilters ? 'Matching reports' : 'All reports'}{' '}
              <span className="ml-1 rounded-lg bg-accent px-2 py-1 text-sm text-primary">{total}</span>
            </h2>
            <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-border bg-background px-3 focus-within:border-primary sm:w-64">
              <Search size={18} className="shrink-0 text-muted-foreground" />
              <input
                type="search"
                aria-label="Search by design name"
                placeholder="Search by design name"
                maxLength={80}
                value={search}
                className="min-w-0 flex-1 bg-transparent text-sm"
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <select
              aria-label="Filter by category"
              className="h-11 flex-1 rounded-xl border border-border bg-background px-3 text-sm sm:flex-none"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
            >
              {categoryFilters.map((category) => (
                <option key={category} value={category}>
                  {category === 'All' ? 'All categories' : category}
                </option>
              ))}
            </select>
            <button
              type="button"
              title="Refresh history"
              aria-label="Refresh history"
              className="grid size-11 place-items-center rounded-xl border border-border hover:bg-accent"
              disabled={updating || Boolean(busy)}
              onClick={() => {
                setActionError('');
                setRevision((n) => n + 1);
              }}
            >
              <RefreshCw size={17} className={updating ? 'animate-spin' : ''} />
            </button>
            {hasActiveFilters && (
              <button type="button" className="text-sm font-medium text-primary" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
          {busy && (
            <span role="status" className="sr-only">
              {busy.remove ? 'Deleting design…' : 'Updating analysis…'}
            </span>
          )}
          {(actionError || error) && (
            <p className="p-5 text-destructive" role="alert">
              {actionError || error}
            </p>
          )}
          {loading ? (
            <p className="p-8 text-center" role="status">
              Loading your analysis history…
            </p>
          ) : !error && filtered.length === 0 ? (
            <div className="p-10 text-center">
              <ScanLine className="mx-auto mb-3 text-primary" size={32} />
              <h2>{hasActiveFilters ? 'No matching reports' : 'No analyses yet'}</h2>
              <p className="mt-2 text-muted-foreground">
                {hasActiveFilters
                  ? 'Try a different name or category.'
                  : 'Start a new analysis to save your first report here.'}
              </p>
            </div>
          ) : (
            !error && (
              <ul className="divide-y divide-border" aria-busy={updating}>
                {filtered.map((item) => {
                  const checked = selected.some((s) => s.id === item.id);
                  const report = '/results/' + item.analysisId;
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        'flex flex-wrap items-center gap-4 p-4 transition-colors last:rounded-b-[22px] sm:px-6 sm:py-5',
                        checked ? 'bg-accent' : 'hover:bg-secondary/50',
                      )}
                    >
                      <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:gap-5 lg:basis-72">
                        <div className="grid h-14 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-secondary text-primary sm:h-16 sm:w-24">
                          {item.screenshotUrl ? (
                            <img
                              src={item.screenshotUrl}
                              alt=""
                              loading="lazy"
                              className="size-full object-cover object-top"
                            />
                          ) : (
                            <ScanLine />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-semibold" title={item.name}>
                            {item.analysisId ? (
                              <Link className="hover:text-primary" to={report}>
                                {item.name}
                              </Link>
                            ) : (
                              item.name
                            )}
                          </h3>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {item.date ? formatDate(item.date) : 'Unknown date'} ·{' '}
                            {item.analysisId
                              ? item.issueCount + (item.issueCount === 1 ? ' issue' : ' issues')
                              : {
                                  pending: 'Awaiting analysis',
                                  failed: 'Failed',
                                  analyzing: 'Analyzing',
                                  queued: 'Retry scheduled',
                                  deleting: 'Deletion pending',
                                }[item.status]}
                          </p>
                          {item.tracked && <p className="text-sm text-primary">{item.tracked}</p>}
                          {item.issues.length > 0 && (
                            <p className="truncate text-sm text-muted-foreground">
                              {getIssueCategories(item.issues).map(formatCategory).join(' · ')}
                            </p>
                          )}
                          {item.status === 'queued' && (
                            <p className="text-sm">
                              Automatic retry scheduled for {new Date(item.retryAt).toLocaleString()}.
                            </p>
                          )}
                          {item.status === 'failed' && (
                            <p className="text-sm">Retry using the saved image.</p>
                          )}
                        </div>
                        {item.analysisId && (
                          <span
                            className={cn('text-xl font-semibold tabular-nums', getScoreColor(item.score))}
                          >
                            {item.score}
                            <small className="text-xs font-normal text-muted-foreground">/100</small>
                          </span>
                        )}
                      </div>
                      <div className="flex w-full flex-wrap items-center gap-2 text-sm font-medium sm:gap-4 lg:ml-5 lg:w-auto">
                        {item.analysisId && (
                          <>
                            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
                              <input
                                type="checkbox"
                                className="size-4 accent-[#304fe3]"
                                aria-label={'Compare ' + item.name + ' ' + formatDate(item.date)}
                                checked={checked}
                                disabled={selected.length >= 2 && !checked}
                                onChange={() =>
                                  setSelected((list) =>
                                    checked
                                      ? list.filter((s) => s.id !== item.id)
                                      : [...list, item].slice(0, 2),
                                  )
                                }
                              />
                              Compare
                            </label>
                            <Link
                              to={report}
                              className="flex items-center gap-1 rounded-xl bg-accent px-3 py-2.5 text-primary hover:underline"
                            >
                              View report <ArrowRight size={15} />
                            </Link>
                          </>
                        )}
                        {item.status !== 'deleting' &&
                          item.status !== 'analyzing' &&
                          (!item.analysisId || !item.locked) && (
                            <button
                              type="button"
                              title={item.analysisId ? 'Re-analyze' : undefined}
                              aria-label={item.analysisId ? 'Re-analyze ' + item.name : undefined}
                              disabled={Boolean(busy) || updating}
                              className="rounded-lg p-2 hover:bg-secondary disabled:opacity-50"
                              onClick={() => runAction(item, false)}
                            >
                              {busy?.id === item.id && !busy.remove ? (
                                'Working…'
                              ) : item.status === 'queued' ? (
                                'Cancel retry'
                              ) : item.analysisId ? (
                                <RefreshCw size={17} />
                              ) : item.status === 'pending' ? (
                                'Analyze'
                              ) : (
                                'Retry analysis'
                              )}
                            </button>
                          )}
                        <button
                          type="button"
                          title="Delete design"
                          aria-label={
                            item.status === 'deleting' ? 'Retry deletion' : 'Delete design ' + item.name
                          }
                          className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                          disabled={Boolean(busy) || updating}
                          onClick={() => runAction(item, true)}
                        >
                          {busy?.id === item.id && busy.remove ? (
                            'Deleting…'
                          ) : item.status === 'deleting' ? (
                            'Retry deletion'
                          ) : (
                            <Trash2 size={17} />
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          )}
        </section>
        {total > PAGE_SIZE && (
          <nav aria-label="History pages" className="mt-6 flex items-center justify-center gap-3">
            <Button
              size="sm"
              variant="outline"
              disabled={page === 1 || updating || Boolean(busy)}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span className="text-sm">
              Page {page} of {Math.ceil(total / PAGE_SIZE)}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page * PAGE_SIZE >= total || updating || Boolean(busy)}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </nav>
        )}
      </div>
    </DashboardLayout>
  );
}

function formatCategory(category) {
  if (!category) {
    return 'Other';
  }

  return String(category)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getIssueCategories(issues) {
  return [
    ...new Set(
      issues
        .map((issue) => issue.category)
        .filter(Boolean)
        .map((category) => String(category)),
    ),
  ];
}
