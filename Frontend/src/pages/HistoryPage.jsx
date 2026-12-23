import {VerificationSummary} from '@/components/FixTracker';
import { comparisonPath } from '@/lib/compareReports';
import { designTitle } from '@/lib/designTitle';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, ArrowRight, Calendar, AlertCircle, Eye, ScanLine, SlidersHorizontal, X } from 'lucide-react';

import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';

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

  const hasWork = analyses.some(({ unfinished, design }) =>
    unfinished && ['queued', 'analyzing'].includes(design.status));
  useEffect(() => {
    if (!hasWork || updating || busy) return;
    const timer = window.setTimeout(() => setRevision(n => n + 1), 15000);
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
        setSelected(list=>list.filter(entry=>entry.designId!==item.designId));
        setRevision((value) => value + 1);
      } else {
        if (item.status === 'queued') {
          await cancelRetry(item.designId);
          setRevision(n => n + 1);
          return;
        }
        const data = await analyzeDesign(item.designId);
        if (data.queued) {
          setPage(1);
          setCategoryFilter('All');
          setRevision(n => n + 1);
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
        verified: 'verified', resolved:'resolved manually', ready:'ready', in_progress:'in progress', ignored:'ignored',
      }).flatMap(([key,label])=>{
        const count=analysis.trackingStatuses?.filter(status=>status===key).length;
        return count?[count+' '+label]:[];
      }).join(' · '),
    }));
  }, [analyses]);

  const hasActiveFilters = search.trim() !== '' || categoryFilter !== 'All';

  const clearFilters = () => {
    setPage(1);
    setSearch('');
    setCategoryFilter('All');
  };

  /*
   * Loading state
   */
  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="h-9 w-9 animate-spin rounded-full border-2 border-primary border-t-transparent" />

            <p className="text-sm text-muted-foreground">Loading your analysis history...</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  /*
   * Error state
   */
  if (error) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center px-4">
          <Card className="w-full max-w-md p-6 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10">
              <AlertCircle className="h-6 w-6 text-destructive" />
            </div>

            <h2 className="text-lg font-semibold text-foreground">Unable to load history</h2>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">{error}</p>

            <Button className="mt-5" variant="gradient" onClick={() => window.location.reload()}>
              Try Again
            </Button>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      {/* Page heading */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
              <ScanLine className="h-3.5 w-3.5" />
              Audit History
            </div>

            <VerificationSummary/>
            <h1 className="text-2xl font-bold text-foreground sm:text-3xl">History</h1>

            <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
              Select two completed reports to compare scores, screenshots and findings.
            </p>
          </div>

          <Link to="/analyze">
            <Button variant="gradient">
              <ScanLine className="h-4 w-4" />
              New Analysis
            </Button>
          </Link>
        </div>
      </motion.div>

      {selected.length > 0 && (
        <div className="sticky top-16 z-20 mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-card p-3 shadow-sm">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold" role="status">{selected.length} of 2 selected</p>
            <p className="truncate text-xs text-muted-foreground">{selected.map(item=>item.name).join(' / ')}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={()=>setSelected([])}>Clear</Button>
          <Button size="sm" disabled={selected.length!==2} onClick={()=>navigate(comparisonPath(selected))}>Compare reports</Button>
        </div>
      )}
      {actionError && (
        <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {actionError}
        </p>
      )}
      <div className="mb-4 flex items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          disabled={Boolean(busy) || updating}
          onClick={() => {
            setActionError('');
            setLoading(true);
            setRevision((value) => value + 1);
          }}
        >
          Refresh history
        </Button>
        {busy && (
          <span role="status" className="text-sm">
            {busy.remove ? 'Deleting design...' : 'Analyzing saved screenshot...'}
          </span>
        )}
      </div>
      {/* Search */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="mb-5"
      >
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

          <Input
            placeholder="Search by design name..."
            value={search}
            maxLength={80}
            onChange={(event) => {
              setPage(1);
              setSearch(event.target.value);
            }}
            className="pl-9 pr-10"
          />

          {search && (
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setSearch('');
              }}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </motion.div>

      {/* Category filters */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="mb-6 rounded-xl border border-border bg-card p-4"
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />

          <span className="text-sm font-semibold text-foreground">Category</span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto text-xs font-medium text-primary transition-colors hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {categoryFilters.map((category) => {
            const active = categoryFilter === category;

            return (
              <button
                key={category}
                type="button"
                onClick={() => {
                  setPage(1);
                  setCategoryFilter(category);
                }}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground',
                )}
              >
                {category}
              </button>
            );
          })}
        </div>
      </motion.div>

      {updating && (
        <p role="status" className="mb-3 text-sm">
          Updating results...
        </p>
      )}
      {/* Result count */}
      {filtered.length > 0 && (
        <div className="mb-4 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Showing <span className="font-medium text-foreground">{filtered.length}</span> of{' '}
            <span className="font-medium text-foreground">{total}</span> entries
          </p>
        </div>
      )}

      {/* No analyses */}
      {filtered.length === 0 && !hasActiveFilters ? (
        <Card className="flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-secondary">
            <ScanLine className="h-7 w-7 text-muted-foreground" />
          </div>

          <h3 className="text-base font-semibold text-foreground">No analyses yet</h3>

          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
            Your completed design audits will appear here after you analyze a screenshot.
          </p>

          <Link to="/analyze" className="mt-5">
            <Button variant="gradient">
              Start Your First Analysis
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </Card>
      ) : filtered.length === 0 ? (
        /* No matching analyses */
        <Card className="flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-secondary">
            <Search className="h-7 w-7 text-muted-foreground" />
          </div>

          <h3 className="text-base font-semibold text-foreground">No matching analyses</h3>

          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
            No saved analysis matches your current search or category filter.
          </p>

          <Button variant="outline" size="sm" className="mt-4" onClick={clearFilters}>
            Clear Filters
          </Button>
        </Card>
      ) : (
        /* Analysis cards */
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {filtered.map((item, index) => (
              <motion.div
                key={item.id}
                layout
                initial={{
                  opacity: 0,
                  y: 12,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                  scale: 0.97,
                }}
                transition={{
                  duration: 0.3,
                  delay: index * 0.05,
                }}
                whileHover={{ y: -3 }}
              >
                <Card className="group overflow-hidden transition-shadow hover:shadow-lg">
                  {/* Screenshot */}
                  <div className="relative h-40 overflow-hidden border-b border-border bg-secondary/30">
                    {item.screenshotUrl ? (
                      <img
                        src={item.screenshotUrl}
                        alt={`${item.name} screenshot`}
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center">
                        <ScanLine className="h-8 w-8 text-muted-foreground" />
                      </div>
                    )}

                    {/* Bottom readability overlay */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 to-transparent" />

                    {/* Status */}
                    <div className="absolute left-3 top-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm backdrop-blur-md">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            item.analysisId ? 'bg-emerald-400' : 'bg-amber-400',
                          )}
                        />
                        {
                          {
                            completed: 'Completed',
                            pending: 'Awaiting analysis',
                            failed: 'Failed',
                            analyzing: 'Analyzing',
                            queued: 'Retry scheduled',
                            deleting: 'Deletion pending',
                          }[item.status]
                        }
                      </span>
                    </div>

                    {item.analysisId && (
                      <>
                        {/* Score */}
                        <div className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-lg border border-white/20 bg-card/90 shadow-sm backdrop-blur">
                          <span className={cn('text-sm font-bold tabular-nums', getScoreColor(item.score))}>
                            {item.score}
                          </span>
                        </div>

                        {/* Issue count */}
                        <div className="absolute bottom-3 left-3 text-xs font-medium text-white">
                          {item.issueCount} {item.issueCount === 1 ? 'issue' : 'issues'}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Content */}
                  <div className="p-5">
                    <h3 className="truncate font-semibold text-foreground">{item.name}</h3>

                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.analysisId ? 'Design audit' : 'Saved screenshot'}
                        {item.tracked && <span className="mt-1 block text-primary">{item.tracked}</span>}
                    </p>

                    {item.status === 'queued' && (
                      <p role="status" className="mt-3 rounded-lg bg-primary/5 p-3 text-xs leading-5">
                        AI is busy. Automatic retry scheduled for {new Date(item.retryAt).toLocaleString()}.
                        You can close this page.
                      </p>
                    )}
                    {item.status === 'failed' && (
                      <p className="mt-2 text-xs text-muted-foreground">Analysis stopped. Retry using the saved image.</p>
                    )}
                    {/* Metadata */}
                    <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />

                        <span className="truncate">{item.date ? formatDate(item.date) : 'Unknown date'}</span>
                      </span>

                      {item.analysisId && (
                        <span className="flex shrink-0 items-center gap-1.5">
                          <AlertCircle className="h-3.5 w-3.5" />

                          <span>{item.issueCount}</span>
                        </span>
                      )}
                    </div>

                    {/* Issue categories */}
                    {item.issues.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {getIssueCategories(item.issues)
                          .slice(0, 3)
                          .map((category) => (
                            <span
                              key={category}
                              className="rounded-md bg-secondary px-2 py-1 text-[10px] font-medium text-muted-foreground"
                            >
                              {formatCategory(category)}
                            </span>
                          ))}

                        {getIssueCategories(item.issues).length > 3 && (
                          <span className="rounded-md bg-secondary px-2 py-1 text-[10px] font-medium text-muted-foreground">
                            +{getIssueCategories(item.issues).length - 3}
                          </span>
                        )}
                      </div>
                    )}

                    {item.analysisId && (
                      <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm font-medium">
                        <input type="checkbox" className="size-4 accent-primary"
                          aria-label={'Compare ' + item.name + ' ' + formatDate(item.date)}
                          checked={selected.some(s=>s.id===item.id)}
                          disabled={selected.length>=2 && !selected.some(s=>s.id===item.id)}
                          onChange={e=>{
                            const checked=e.target.checked;
                            setSelected(list=>checked?[...list,item].slice(0,2):list.filter(s=>s.id!==item.id));
                          }}/>
                        Compare
                      </label>
                    )}
                    {/* Report button */}
                    {item.analysisId && (
                      <Link to={`/results/${item.analysisId}`} className="mt-4 block">
                        <Button variant="outline" size="sm" className="w-full">
                          <Eye className="h-3.5 w-3.5" />
                          View Report
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {item.status !== 'deleting' && item.status !== 'analyzing' && (!item.analysisId || !item.locked) && (
                        <Button
                          size="sm"
                          className="grow"
                          variant="outline"
                          disabled={Boolean(busy) || updating}
                          onClick={() => runAction(item, false)}
                        >
                          {item.status === 'queued' ? 'Cancel retry' : busy?.id === item.id && !busy.remove
                            ? 'Analyzing...'
                            : item.analysisId
                              ? 'Re-analyze'
                              : item.status === 'pending'
                                ? 'Analyze'
                                : 'Retry analysis'}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        className="grow text-destructive"
                        variant="ghost"
                        disabled={Boolean(busy) || updating}
                        onClick={() => runAction(item, true)}
                      >
                        {item.status === 'deleting' ? 'Retry deletion' : 'Delete design'}
                      </Button>
                    </div>
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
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
