import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  CircleAlert,
  Files,
  Gauge,
  Globe,
  ImageIcon,
  Monitor,
  Plus,
  Smartphone,
  TrendingUp,
} from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import BrandWave from '@/components/BrandWave';
import { getDashboard } from '@/services/analysisService';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';

function OverviewStats({ data, reports }) {
  const delta = reports.length > 1 ? reports[0].overallScore - reports[1].overallScore : null;
  const stats = [
    [Files, 'Completed audits', data.total],
    [Gauge, 'Average score', data.total ? data.averageScore : '—'],
    [CircleAlert, 'Issues found', data.totalIssues],
    [TrendingUp, 'Latest change', delta === null ? '—' : (delta > 0 ? '+' : '') + delta],
  ];
  return (
    <dl className="ws-metrics ws-card">
      {stats.map(([Icon, label, value], i) => (
        <div key={label}>
          <dt>
            <Icon size={18} />
            {label}
          </dt>
          <dd>
            {value}
            {i === 1 && data.total > 0 && <small> / 100</small>}
            {i === 3 && delta !== null && <small> pts</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ScoreTrend({ reports }) {
  const [active, setActive] = useState(null);
  const samples = [...reports].reverse();
  const current = samples[active] || reports[0];
  const points = samples.map((report, i) => ({
    x: samples.length === 1 ? 50 : (100 * i) / (samples.length - 1),
    y: 100 - report.overallScore,
  }));
  const line = points.map(({ x, y }) => x + ',' + y).join(' ');
  return (
    <section className="ws-card min-w-0 p-5 sm:p-6">
      <h2>Score trend</h2>
      <p className="mt-1 text-muted-foreground">
        {reports.length === 1
          ? 'Your first completed audit'
          : 'Last ' + samples.length + ' audits, oldest first'}
      </p>
      <div className="ws-chart">
        {[100, 75, 50, 25, 0].map((n) => (
          <div className="ws-gridline" key={n} style={{ top: 100 - n + '%' }}>
            <span>{n}</span>
          </div>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full text-primary"
        >
          <defs>
            <linearGradient id="score-fill" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".2" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <polygon points={'0,100 ' + line + ' 100,100'} fill="url(#score-fill)" />
          <polyline
            points={line}
            stroke="currentColor"
            vectorEffect="non-scaling-stroke"
            strokeWidth="3"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
        {samples.map((report, i) => (
          <button
            type="button"
            key={report._id}
            className="ws-point"
            style={{ top: points[i].y + '%', left: points[i].x + '%' }}
            onClick={() => setActive(i)}
            onFocus={() => setActive(i)}
            onMouseEnter={() => setActive(i)}
            aria-label={`${report.design.title}, ${formatDate(report.createdAt)}, score ${report.overallScore}`}
            aria-pressed={report === current}
          />
        ))}
      </div>
      <Link className="ws-selected" to={'/results/' + current._id}>
        <span className="min-w-0">
          <strong className="block truncate">{current.design.title}</strong>
          <span className="text-sm text-muted-foreground">{formatDate(current.createdAt)}</span>
        </span>
        <strong className="ml-auto text-xl text-primary">{current.overallScore}</strong>
        <ArrowUpRight size={17} />
      </Link>
      {reports.length > 1 && (
        <Link className="ws-link mt-5" to={'/compare/' + reports[1]._id + '/' + reports[0]._id}>
          Compare latest two <ArrowRight size={16} />
        </Link>
      )}
    </section>
  );
}

function Recent({ reports }) {
  return (
    <section className="ws-card min-w-0">
      <div className="flex items-center justify-between gap-2 px-5 pb-4 pt-5 sm:px-6">
        <h2>Recent audits</h2>
        <Link to="/history" className="ws-link">
          View all <ArrowRight size={16} />
        </Link>
      </div>
      {reports.slice(0, 6).map(({ design, _id, overallScore, issueCount, createdAt }) => {
        const device = !design.sourceHost ? 'Screenshot' : design.device === 'mobile' ? 'Mobile' : 'Desktop';
        const Icon = device === 'Screenshot' ? ImageIcon : device === 'Mobile' ? Smartphone : Monitor;
        return (
          <Link key={_id} to={'/results/' + _id} className="ws-row">
            <span className="ws-thumb">
              <Icon size={19} />
              {design.screenshotUrl && (
                <img
                  alt=""
                  src={design.screenshotUrl}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.hidden = true;
                  }}
                />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <strong className="block truncate">
                {design.title || design.sourceHost || 'Untitled design'}
              </strong>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                <Icon size={14} />
                {device} · {formatDate(createdAt)}
              </div>
            </div>
            <span className="hidden text-sm text-muted-foreground xl:block">
              {issueCount} {issueCount === 1 ? 'issue' : 'issues'}
            </span>
            <span
              className="ws-score"
              data-rating={overallScore >= 85 ? 'high' : overallScore >= 70 ? 'medium' : 'low'}
            >
              <span className="sr-only">Score </span>{overallScore}
            </span>
            <ArrowUpRight className="hidden text-muted-foreground sm:block" size={18} />
          </Link>
        );
      })}
    </section>
  );
}

function StartAudit() {
  return (
    <section className="ws-card relative overflow-hidden p-6 sm:p-10">
      <BrandWave className="w-[34%] max-w-xs opacity-80" />
      <div className="relative">
        <h2>Start your first audit</h2>
        <p className="mt-2 max-w-md text-muted-foreground">
          Choose a website or a screenshot to get your first design score and see which changes to make.
        </p>
        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          {[
            [Globe, 'Website URL', 'Check a live page on desktop or mobile.', 'url'],
            [ImageIcon, 'Upload screenshot', 'Review a PNG, JPG or WebP image.', 'screenshot'],
          ].map(([Icon, label, copy, input]) => (
            <Link to="/analyze" state={{ input }} key={input} className="ws-source">
              <Icon className="text-primary" size={25} />
              <ArrowUpRight className="absolute right-5 top-5 text-muted-foreground" size={20} />
              <strong className="mb-1 mt-4 block text-lg">{label}</strong>
              <span className="text-muted-foreground">{copy}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    getDashboard()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Your dashboard could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  // The API returns the seven most recent completed reports in descending order.
  const reports = data?.analyses || [];
  return (
    <DashboardLayout>
      <div className="ws-overview">
        <div className="ws-welcome">
          <h1>
            Welcome back, <em>{user?.username || 'there'}</em>
          </h1>
          <Link className="ws-new" to="/analyze">
            <Plus size={20} />
            New analysis
          </Link>
        </div>
        {error ? (
          <div className="ws-card p-7" role="alert">
            {error}{' '}
            <button
              type="button"
              className="ws-link"
              onClick={() => {
                setError('');
                retry((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : !data ? (
          <div role="status" className="ws-card flex items-center justify-center gap-3 p-16">
            <ChartNoAxesCombined className="text-primary motion-safe:animate-pulse" />
            Loading your dashboard…
          </div>
        ) : (
          <>
            <OverviewStats data={data} reports={reports} />
            {reports.length ? (
              <div className="ws-panels">
                <Recent reports={reports} />
                <ScoreTrend reports={reports} />
              </div>
            ) : (
              <StartAudit />
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
