import FixTracker, { VerificationSummary } from '@/components/FixTracker';
import FixWorkbench from '@/components/FixWorkbench';
import DesignSystem from '@/components/DesignSystem';
import RedesignPreview from '@/components/RedesignPreview';
import SiteAudit from '@/components/SiteAudit';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';

import {
  ArrowLeft,
  Download,
  Share2,
  RotateCcw,
  AlertTriangle,
  Lightbulb,
  CheckCircle2,
  Calendar,
  Layers,
  Palette,
  Accessibility,
  Type,
  Eye,
  Ruler,
} from 'lucide-react';

import DashboardLayout from '@/components/layout/DashboardLayout';
import ScoreRing from '@/components/ScoreRing';
import ScoreCard from '@/components/ScoreCard';
import InsightCard from '@/components/InsightCard';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import MarkerViewer from '@/components/MarkerViewer';
import WebsitePreview from '@/components/WebsitePreview';

import ReportSharing from '@/components/ReportSharing';
import { getAnalysis, getSharedAnalysis, analyzeDesign } from '@/services/analysisService';
import { formatDate } from '@/lib/utils';
import { analysisResult } from '@/data/mockData';

/* =========================================================
   ICON MAP
========================================================= */

const iconMap = {
  Layers,
  Palette,
  Accessibility,
  Type,
  Eye,
  Ruler,
};

/* =========================================================
   REAL FINDING SECTIONS
========================================================= */

const realSectionConfig = {
  measured: {
    title: 'Measured findings',
    icon: AlertTriangle,
    color: 'text-primary',
    bg: 'bg-primary/10',
  },
  needsAttention: {
    title: 'Needs Attention',
    icon: AlertTriangle,
    color: 'text-destructive',
    bg: 'bg-destructive/10',
  },

  improvements: {
    title: 'Improvements',
    icon: Lightbulb,
    color: 'text-warning',
    bg: 'bg-warning/10',
  },

  minorIssues: {
    title: 'Minor Issues',
    icon: Lightbulb,
    color: 'text-muted-foreground',
    bg: 'bg-secondary',
  },
};

/* =========================================================
   DEMO FINDING SECTIONS
========================================================= */

const demoSectionConfig = {
  needsAttention: {
    title: 'Needs Attention',
    icon: AlertTriangle,
    color: 'text-destructive',
    bg: 'bg-destructive/10',
  },

  improvements: {
    title: 'Improvements',
    icon: Lightbulb,
    color: 'text-warning',
    bg: 'bg-warning/10',
  },

  lookingGood: {
    title: 'Looking Good',
    icon: CheckCircle2,
    color: 'text-success',
    bg: 'bg-success/10',
  },
};

/* =========================================================
   PAGE
========================================================= */

export default function ResultsPage() {
  const { id, token } = useParams();
  const navigate = useNavigate();

  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(Boolean(id || token));
  const [error, setError] = useState('');

  /*
   * Real analysis:
   * /results/:id
   *
   * Demo:
   * /results
   */
  useEffect(() => {
    if (!id && !token) {
      setAnalysis(null);
      setLoading(false);
      return;
    }

    let active = true;
    async function fetchAnalysis() {
      try {
        setLoading(true);
        setError('');

        const data = token ? await getSharedAnalysis(token) : await getAnalysis(id);

        if (!data?.analysis) {
          throw new Error('Analysis data was not returned.');
        }

        if (active) setAnalysis(data.analysis);
      } catch (err) {
        if (active) setError(err.response?.data?.message || err.message || 'Failed to load this analysis.');
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchAnalysis();
    return () => { active = false; };
  }, [id, token]);

  if (token) {
    return (
      <main className="mx-auto min-h-screen max-w-7xl px-4 py-8 sm:px-8">
        <Link to="/" className="mb-6 inline-block font-semibold text-primary">
          DesignLens
        </Link>
        {loading ? (
          <p role="status">Loading shared report...</p>
        ) : error || !analysis ? (
          <div className="rounded-xl border border-border p-6">
            <h1 className="text-xl font-semibold">Shared report unavailable</h1>
            <p role="alert" className="my-3">
              {error}
            </p>
            <Button onClick={() => window.location.reload()}>Try again</Button>
          </div>
        ) : (
          <RealResultsPage analysis={analysis} shared />
        )}
      </main>
    );
  }

  /* =======================================================
     DEMO REPORT
  ======================================================= */

  if (!id && !token) {
    return (
      <DashboardLayout>
        <DemoResultsPage demo={analysisResult} navigate={navigate} />
      </DashboardLayout>
    );
  }

  /* =======================================================
     LOADING
  ======================================================= */

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />

            <p className="text-sm text-muted-foreground">Loading your analysis...</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  /* =======================================================
     ERROR
  ======================================================= */

  if (error || !analysis) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center px-4">
          <div className="w-full max-w-md rounded-2xl border border-destructive/20 bg-destructive/10 p-6 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10">
              <AlertTriangle className="h-6 w-6 text-destructive" />
            </div>

            <h2 className="text-lg font-semibold text-foreground">Unable to load analysis</h2>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {error || 'This analysis could not be found.'}
            </p>

            <div className="mt-5 flex justify-center gap-2">
              <Button variant="outline" onClick={() => navigate('/history')}>
                Back to History
              </Button>

              <Button variant="gradient" onClick={() => navigate('/analyze')}>
                New Analysis
              </Button>
            </div>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  /* =======================================================
     REAL REPORT
  ======================================================= */

  return (
    <DashboardLayout>
      <RealResultsPage analysis={analysis} navigate={navigate} />
    </DashboardLayout>
  );
}

/* =========================================================
   REAL RESULTS
========================================================= */

export function RealResultsPage({ analysis, navigate, shared = false }) {
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  async function rerun() {
    setBusy(true);
    setActionError('');
    try {
      const data = await analyzeDesign(analysis.design._id);
      navigate(data.queued ? '/history' : '/results/' + data.analysis._id);
    } catch (error) {
      setActionError(error.response?.data?.message || 'Analysis failed. Try again from History.');
      setBusy(false);
    }
  }

  const websiteName = analysis.design?.title || 'Untitled Design';

  const focusMarker = useRef(null);
  const studioRef = useRef(null);

  const createdDate = analysis.createdAt || analysis.design?.createdAt || null;

  const score = Math.max(0, Math.min(100, Number(analysis.overallScore) || 0));

  const totalIssues = Array.isArray(analysis.issues) ? analysis.issues.length : 0;

  const strengths = Array.isArray(analysis.strengths) ? analysis.strengths : [];

  const scoreLabel =
    score >= 90
      ? 'Excellent'
      : score >= 80
        ? 'Very Good'
        : score >= 70
          ? 'Good'
          : score >= 50
            ? 'Needs Work'
            : 'Needs Attention';

  /* =======================================================
     CATEGORY SCORES
  ======================================================= */

  const categories = useMemo(() => {
    const scores = analysis.categoryScores || {};

    return [
      {
        name: 'Visual Design',
        score: Number(scores.visualDesign) || 0,
        icon: 'Palette',
      },
      {
        name: 'UX',
        score: Number(scores.ux) || 0,
        icon: 'Layers',
      },
      {
        name: 'Accessibility',
        score: Number(scores.accessibility) || 0,
        icon: 'Accessibility',
      },
      {
        name: 'Typography',
        score: Number(scores.typography) || 0,
        icon: 'Type',
      },
      {
        name: 'Layout',
        score: Number(scores.layout) || 0,
        icon: 'Ruler',
      },
      {
        name: 'Consistency',
        score: Number(scores.consistency) || 0,
        icon: 'Eye',
      },
    ];
  }, [analysis.categoryScores]);

  /* =======================================================
     GROUP ISSUES BY SEVERITY
  ======================================================= */

  const insights = useMemo(() => {
    const all = Array.isArray(analysis.issues) ? analysis.issues : [];
    const measured = all.filter(item=>item.rule);
    const issues = all.filter(item=>!item.rule);

    return {
      measured,
      needsAttention: issues.filter((issue) => issue?.severity?.toLowerCase() === 'high'),

      improvements: issues.filter((issue) => issue?.severity?.toLowerCase() === 'medium'),

      minorIssues: issues.filter((issue) => issue?.severity?.toLowerCase() === 'low'),
    };
  }, [analysis.issues]);

  /* =======================================================
     REAL SCREENSHOT MARKERS
  ======================================================= */

  const analysisMarkers = useMemo(() => {
    if (!Array.isArray(analysis.issues)) {
      return [];
    }

    return analysis.issues
      .filter((issue) => {
        if (issue?.pageWide) return false;
        const x = Number(issue?.position?.x);
        const y = Number(issue?.position?.y);

        return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 100 && y >= 0 && y <= 100;
      })
      .map((issue, index) => ({
        ...issue,
        original: issue,
        number: index + 1,
        title: issue.title || 'Issue ' + (index + 1),
        severity: issue.severity?.toLowerCase() || 'medium',
        position: { x: Number(issue.position.x), y: Number(issue.position.y) },
      }));
  }, [analysis.issues]);

  /* =======================================================
     EXPORT
  ======================================================= */

  const handleExport = () => {
    window.print();
  };

  return (
    <>
      {/* ===================================================
          HEADER
      ==================================================== */}

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div className="flex min-w-0 items-start gap-3">
          {!shared && (
            <Link to="/history">
              <Button variant="outline" size="icon" aria-label="Back to history">
                <ArrowLeft className="h-4.5 w-4.5" />
              </Button>
            </Link>
          )}

          <div className="min-w-0">
            <div className="mb-1 inline-flex rounded-md bg-primary/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
              AI Design Audit
            </div>

            <h1 className="truncate text-xl font-bold text-foreground sm:text-2xl">{websiteName}</h1>

            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              {createdDate && (
                <span className="flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {formatDate(createdDate)}
                </span>
              )}

              <span className="flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" />
                {totalIssues} {totalIssues === 1 ? 'issue' : 'issues'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!shared && (
            <>
              <Button variant="outline" size="sm" onClick={rerun} disabled={busy}>
                <RotateCcw className="h-3.5 w-3.5" />
                {busy ? 'Analyzing...' : 'Re-analyze'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-expanded={sharing}
                onClick={() => setSharing((value) => !value)}
              >
                <Share2 className="h-3.5 w-3.5" /> Share
              </Button>
            </>
          )}

          <Button variant="gradient" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>
        </div>
      </div>

      <h1 className="hidden print:block text-xl font-bold">{websiteName}</h1>
      {actionError && (
        <p role="alert" className="mb-4 text-destructive">
          {actionError}
        </p>
      )}
      {!shared && (
        <div hidden={!sharing}>
          <ReportSharing analysis={analysis} />
        </div>
      )}

      {/* ===================================================
          MAIN CONTENT
      ==================================================== */}

      <div className="space-y-7">
        {/* =================================================
            SCREENSHOT
        ================================================== */}

        {!shared && analysis.companion && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 print:hidden">
            <span className="text-sm font-semibold">Device reports</span>
            <div className="flex gap-2">
              {['desktop', 'mobile'].map(device => {
                const current = device === analysis.design.device;
                return (
                  <Button key={device} size="sm" variant={current ? 'default' : 'outline'}
                    aria-pressed={current} disabled={current}
                    onClick={() => navigate('/results/' + analysis.companion.id)}>
                    {device === 'desktop' ? 'Desktop' : 'Mobile'}
                  </Button>
                );
              })}
            </div>
          </div>
        )}
        {!shared&&<VerificationSummary/>}
        <MarkerViewer key={analysis._id} design={analysis.design} markers={analysisMarkers} focusMarker={focusMarker} studioRef={!shared?studioRef:null} />
        {!shared&&<FixTracker key={'tracking-'+analysis._id} analysis={analysis} markers={analysisMarkers} focusMarker={focusMarker}/>}
        {!shared&&<FixWorkbench key={'fix-'+analysis._id} analysis={analysis} studioRef={studioRef}/>}
        {!shared&&analysis.design?.system&&<DesignSystem key={'system-'+analysis._id} system={analysis.design.system}/>}
        {!shared&&analysis.design?.sourceHost&&!analysis.design.system&&<p className="text-sm text-muted-foreground">Capture this URL again to extract its design system and check for interactive fixes.</p>}
        {!shared && <RedesignPreview key={'preview-'+analysis._id} analysis={analysis} />}
        <SiteAudit design={analysis.design} />

        {/* =================================================
            SUMMARY
        ================================================== */}

        {analysis.summary && (
          <motion.section
            initial={{
              opacity: 0,
              y: 12,
            }}
            animate={{
              opacity: 1,
              y: 0,
            }}
            className="rounded-2xl border border-border bg-card p-5 sm:p-6"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Lightbulb className="h-4 w-4" />
              </div>

              <div>
                <h2 className="text-sm font-semibold text-foreground">AI Summary</h2>

                <p className="mt-1.5 text-sm leading-7 text-muted-foreground">{analysis.summary}</p>
              </div>
            </div>
          </motion.section>
        )}

        {/* =================================================
            SCORE + CATEGORY SCORES
        ================================================== */}

        <section className="grid gap-6 lg:grid-cols-3">
          {/* Overall Score */}
          <motion.div
            initial={{
              opacity: 0,
              y: 16,
            }}
            animate={{
              opacity: 1,
              y: 0,
            }}
            transition={{
              duration: 0.4,
            }}
            className="flex min-h-[300px] items-center justify-center rounded-2xl border border-border bg-card p-6"
          >
            <div className="flex flex-col items-center text-center">
              <p className="mb-4 text-sm font-medium text-muted-foreground">Overall Score</p>

              <ScoreRing score={score} size={150} strokeWidth={12} />

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Badge variant={score >= 70 ? 'success' : 'warning'}>{scoreLabel}</Badge>

                <span className="text-xs text-muted-foreground">
                  {analysis.scoreMethod === 'measured-v1'
                      ? insights.measured.length + ' measured · ' + (totalIssues - insights.measured.length) + ' AI suggestions'
                      : totalIssues + (totalIssues === 1 ? ' issue found' : ' issues found')}
                </span>
              </div>
            </div>
          </motion.div>

          {/* Category Scores */}
          <div className="lg:col-span-2">
            <div className="mb-3">
              <h2 className="text-sm font-semibold text-foreground">Category Scores</h2>

              <p className="mt-1 text-xs text-muted-foreground">{analysis.scoreMethod === 'measured-v1'
                ? 'The score averages six categories. Fixed deductions cover contrast, small text, control spacing and alignment, plus available viewport and accessibility checks. A 100 means no deductions on the checks run.'
                : analysis.scoreMethod === 'visual-v1'
                  ? 'Each category starts at 100. High, medium and low severity visual findings deduct 30, 18 and 9 points respectively. The score averages the six categories.'
                  : 'This older report uses scores assigned by Gemini.'}</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {categories.map((category, index) => (
                <ScoreCard
                  key={category.name}
                  title={category.name}
                  score={category.score}
                  icon={iconMap[category.icon]}
                  delay={index * 0.08}
                />
              ))}
            </div>
          </div>
        </section>

        {/* =================================================
            STRENGTHS
        ================================================== */}

        {strengths.length > 0 && (
          <section>
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-foreground">What&apos;s Working</h2>

              <p className="mt-1 text-sm text-muted-foreground">
                Areas where your design is already performing well.
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {strengths.map((strength, index) => (
                <motion.div
                  key={strength._id || JSON.stringify(strength)}
                  initial={{
                    opacity: 0,
                    y: 10,
                  }}
                  animate={{
                    opacity: 1,
                    y: 0,
                  }}
                  transition={{
                    duration: 0.3,
                    delay: index * 0.05,
                  }}
                  className="rounded-xl border border-success/20 bg-success/5 p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success/10">
                      <CheckCircle2 className="h-4 w-4 text-success" />
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {strength.title || 'Strong design choice'}
                      </h3>

                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {strength.description || ''}
                      </p>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </section>
        )}

        {/* =================================================
            AI FINDINGS
        ================================================== */}

        <section>
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-foreground">Findings</h2>

            <p className="mt-1 text-sm text-muted-foreground">{analysis.scoreMethod === 'measured-v1' ? 'AI suggestions are separate from the measured score.' : 'Review visual suggestions before applying changes.'}
              {analysis.reusedFeedback && ' Visual feedback was reused for an identical capture.'}</p>
          </div>

          {totalIssues === 0 ? (
            <div className="rounded-2xl border border-success/20 bg-success/5 p-8 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-success/10">
                <CheckCircle2 className="h-5.5 w-5.5 text-success" />
              </div>

              <h3 className="font-semibold text-foreground">No issues reported</h3>

              <p className="mt-1 text-sm text-muted-foreground">
                The AI analysis did not identify any issues in this design.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(realSectionConfig).map(([key, config]) => {
                const items = insights[key];

                if (!items || items.length === 0) {
                  return null;
                }

                const Icon = config.icon;

                return (
                  <div key={key}>
                    <div className="mb-3 flex items-center gap-2.5">
                      <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${config.bg}`}>
                        <Icon className={`h-4.5 w-4.5 ${config.color}`} size={18} />
                      </div>

                      <h3 className="text-base font-semibold text-foreground">{config.title}</h3>

                      <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {items.length}
                      </span>
                    </div>

                    <div className="grid gap-3">
                      {items.map((item, index) => {
                        const markerIndex = analysisMarkers.findIndex((marker) => marker.original === item);
                        return (
                          <div key={item._id || JSON.stringify(item)}>
                            {item.pageWide && <p className="mb-2 text-xs text-muted-foreground">Page-wide finding</p>}
                            {markerIndex >= 0 && (
                              <Button
                                size="sm"
                                variant="link"
                                className="px-0 print:hidden"
                                onClick={() => focusMarker.current?.(markerIndex, true)}
                              >
                                Show marker {markerIndex + 1}
                              </Button>
                            )}
                            <InsightCard
                              issue={item}
                              title={item.title || 'Design issue'}
                              explanation={
                                item.description ||
                                item.explanation ||
                                item.whyItMatters ||
                                'No additional explanation was provided.'
                              }
                              recommendation={
                                item.recommendation ||
                                'Review this part of the design and consider improving it.'
                              }
                              severity={item.severity || 'medium'}
                              delay={index * 0.05}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/* =========================================================
   DEMO RESULTS
========================================================= */

function DemoResultsPage({ demo, navigate }) {
  const websiteName = demo?.websiteName || 'Demo Website';

  const date = demo?.date || new Date().toISOString();

  const overallScore = Number(demo?.overallScore) || 0;

  const categories = Array.isArray(demo?.categories) ? demo.categories : [];

  const insights = demo?.insights || {};

  return (
    <>
      {/* Demo Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div className="flex min-w-0 items-start gap-3">
          <Link to="/analyze">
            <Button variant="outline" size="icon" aria-label="Back to analyze">
              <ArrowLeft className="h-4.5 w-4.5" />
            </Button>
          </Link>

          <div className="min-w-0">
            <div className="mb-1 inline-flex rounded-md bg-primary/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
              Demo Report
            </div>

            <h1 className="truncate text-xl font-bold text-foreground sm:text-2xl">{websiteName}</h1>

            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatDate(date)}
              </span>
            </div>
          </div>
        </div>

        <Button variant="gradient" size="sm" onClick={() => navigate('/analyze')}>
          <RotateCcw className="h-3.5 w-3.5" />
          Run Your Own Analysis
        </Button>
      </div>

      <div className="space-y-7">
        {/* Demo Screenshot */}
        <section>
          <div className="mb-3">
            <p className="text-sm font-semibold text-foreground">Screenshot Preview</p>

            <p className="mt-1 text-xs text-muted-foreground">Example DesignLens analysis.</p>
          </div>

          <WebsitePreview showMarkers className="w-full" />
        </section>

        {/* Demo Score + Categories */}
        <section className="grid gap-6 lg:grid-cols-3">
          <motion.div
            initial={{
              opacity: 0,
              y: 16,
            }}
            animate={{
              opacity: 1,
              y: 0,
            }}
            transition={{
              duration: 0.4,
            }}
            className="flex min-h-[300px] items-center justify-center rounded-2xl border border-border bg-card p-6"
          >
            <div className="flex flex-col items-center text-center">
              <p className="mb-4 text-sm font-medium text-muted-foreground">Overall Score</p>

              <ScoreRing score={overallScore} size={150} strokeWidth={12} />

              <div className="mt-5 flex items-center gap-2">
                <Badge variant="success">Good</Badge>

                <span className="text-xs text-muted-foreground">Demo analysis</span>
              </div>
            </div>
          </motion.div>

          <div className="lg:col-span-2">
            <div className="mb-3">
              <h2 className="text-sm font-semibold text-foreground">Category Scores</h2>

              <p className="mt-1 text-xs text-muted-foreground">Example breakdown of the audit.</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {categories.map((category, index) => (
                <ScoreCard
                  key={category.name}
                  title={category.name}
                  score={category.score}
                  icon={iconMap[category.icon]}
                  delay={index * 0.08}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Demo Findings */}
        <section>
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-foreground">AI Findings</h2>

            <p className="mt-1 text-sm text-muted-foreground">Example findings from a DesignLens audit.</p>
          </div>

          <div className="space-y-6">
            {Object.entries(demoSectionConfig).map(([key, config]) => {
              const items = Array.isArray(insights[key]) ? insights[key] : [];

              if (items.length === 0) {
                return null;
              }

              const Icon = config.icon;

              return (
                <div key={key}>
                  <div className="mb-3 flex items-center gap-2.5">
                    <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${config.bg}`}>
                      <Icon className={`h-4.5 w-4.5 ${config.color}`} size={18} />
                    </div>

                    <h3 className="text-base font-semibold text-foreground">{config.title}</h3>

                    <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {items.length}
                    </span>
                  </div>

                  <div className="grid gap-3">
                    {items.map((item, index) => (
                      <InsightCard
                        key={`${key}-${item.title || index}`}
                        title={item.title || 'Design insight'}
                        explanation={item.explanation || item.description || ''}
                        recommendation={item.recommendation || ''}
                        severity={item.severity || getDemoSeverity(key)}
                        delay={index * 0.05}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}

/* =========================================================
   DEMO HELPERS
========================================================= */

function getDemoSeverity(key) {
  if (key === 'needsAttention') {
    return 'high';
  }

  if (key === 'lookingGood') {
    return 'low';
  }

  return 'medium';
}
