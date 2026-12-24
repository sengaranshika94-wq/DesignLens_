import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Info,
  Monitor,
  Smartphone,
  MonitorSmartphone,
  Globe,
  ImageIcon,
  ScanLine,
  ArrowUpRight,
  MapPin,
  Gauge,
  Sparkles,
} from 'lucide-react';

import DashboardLayout from '@/components/layout/DashboardLayout';
import BrandWave from '@/components/BrandWave';
import UploadZone from '@/components/UploadZone';
import Button from '@/components/ui/Button';

import { createDesign, captureDesign } from '@/services/designService';
import { analyzeDesign } from '@/services/analysisService';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export default function AnalyzePage() {
  const navigate = useNavigate();

  const [device, setDevice] = useState('desktop');
  const [stage, setStage] = useState('loading');
  const [runningDevice, setRunningDevice] = useState('desktop');
  const [pair, setPair] = useState(null);
  const { state } = useLocation();
  const [isUrl, setIsUrl] = useState(state?.input !== 'screenshot');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [savedDesignId, setSavedDesignId] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState('');

  const errorPanel = useRef(null);
  useEffect(() => {
    if (error && !isAnalyzing) {
      errorPanel.current?.focus({ preventScroll: true });
      errorPanel.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [error, isAnalyzing]);

  const switchInput = (next) => {
    if (next === isUrl) return;
    setIsUrl(next);
    setPair(null);
    setSelectedFile(null);
    setSavedDesignId(null);
    setError('');
  };

  const useScreenshot = () => {
    if (!title.trim()) {
      try {
        const address = url.trim();
        const host = new URL(/^https?:\/\//i.test(address) ? address : 'https://' + address).hostname;
        setTitle(host.slice(0, 80));
      } catch {
        // The screenshot can still be named manually.
      }
    }
    switchInput(false);
    requestAnimationFrame(() => document.getElementById('designTitle')?.focus());
  };

  const handleFile = (file, invalid = false) => {
    setSavedDesignId(null);
    setError(invalid ? 'This image could not be opened. Choose a different screenshot.' : '');

    if (!file) {
      setSelectedFile(null);
      return false;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      setSelectedFile(null);
      setError('Please upload a PNG, JPG, or WEBP image.');
      return false;
    }

    if (file.size > MAX_FILE_SIZE) {
      setSelectedFile(null);
      setError('The screenshot must be smaller than 10MB.');
      return false;
    }

    setSelectedFile(file);
    return true;
  };

  useEffect(() => {
    if (!isAnalyzing) return;

    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isAnalyzing]);

  const handleAnalyze = async () => {
    const trimmedTitle = title.trim();

    if (isUrl && !savedDesignId && !url.trim()) {
      setError('Enter a website address.');
      return;
    }
    if (!isUrl && !trimmedTitle) {
      setError('Please enter a name for your design.');
      return;
    }

    if (trimmedTitle.length > 80) {
      setError('Design name must be 80 characters or less.');
      return;
    }

    if (!isUrl && !selectedFile) {
      setError('Please select a screenshot first.');
      return;
    }

    let capturing = false;
    try {
      setError('');
      setIsAnalyzing(true);

      const both = isUrl && device === 'both';
      const batch = both ? pair || { group: crypto.randomUUID() } : null;
      const queue = both ? (batch.desktop ? ['mobile'] : ['desktop', 'mobile']) : [device];
      const verification = [...(batch?.verification || [])];
      let queued = Boolean(batch?.queued);
      let desktopTask = batch?.desktopTask;
      let designId = savedDesignId;
      if (both) setPair(batch);
      for (const current of queue) {
        setRunningDevice(current);
        setStage('loading');
        if (!designId) {
          capturing = isUrl;
          const uploaded = isUrl
            ? await captureDesign(url.trim(), trimmedTitle, current, batch?.group, setStage)
            : await createDesign(selectedFile, trimmedTitle);
          if (uploaded.verification) verification.push(uploaded.verification);
          designId = uploaded?.design?._id;
          if (!designId) throw new Error('Missing design ID after upload.');
          capturing = false;
          setSavedDesignId(designId);
        }
        // Start the second browser capture while Gemini reviews the first image.
        // Keep the desktop outcome across a mobile retry without submitting twice.
        if (both && current === 'desktop') {
          desktopTask = analyzeDesign(designId).then(
            (result) => {
              const id = result?.analysis?._id;
              const pending = Boolean(result?.queued || !id);
              setPair((previous) =>
                previous?.group === batch.group
                  ? { ...previous, desktop: id || true, queued: pending }
                  : previous,
              );
              return pending;
            },
            () => true, // History exposes failed or interrupted desktop jobs for retry.
          );
          setPair({ ...batch, desktop: true, queued: true, desktopTask, verification: [...verification] });
          setSavedDesignId(null);
          designId = null;
          continue;
        }
        const response = await analyzeDesign(designId);
        if (desktopTask) queued = await desktopTask;
        const id = response?.analysis?._id;
        queued ||= Boolean(response?.queued);
        if (!id && !response?.queued) throw new Error('Analysis completed but no analysis ID was returned.');
        navigate(queued ? '/history' : '/results/' + id, { state: { verification } });
      }
    } catch (err) {
      if (err.response?.status === 404) setSavedDesignId(null);
      const message =
        err.response?.data?.error ||
        err.response?.data?.message ||
        ([502, 503, 504].includes(err.response?.status)
          ? 'The analysis service is temporarily unavailable. Check History before retrying in a few minutes.'
          : err.response?.status === 429
            ? 'Too many requests. Please wait a few minutes before trying again.'
            : err.message) ||
        'Something went wrong while analyzing your design.';
      setError(
        capturing && ![400, 401, 403].includes(err.response?.status) ? { capture: true, message } : message,
      );

      setIsAnalyzing(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="ws-overview">
        <div className="ws-welcome">
          <h1>
            New <em>analysis</em>
          </h1>
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.85fr)_minmax(310px,1fr)]">
          <section className="ws-card min-w-0 p-4 sm:p-8" aria-label="Design analysis">
            {/* Error */}
            {error && (
              <motion.div
                ref={errorPanel}
                tabIndex={-1}
                role="alert"
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-5 scroll-mt-24 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {error.capture ? (
                  <div className="space-y-3 text-foreground">
                    <div>
                      <p className="font-semibold">Could not capture the {runningDevice} page</p>
                      <p className="mt-1 break-words">{error.message}</p>
                    </div>
                    <p>
                      Open the page in your browser, scroll until the content appears, then take a screenshot.
                      {pair?.desktop && ' Your desktop capture is saved in History.'}
                    </p>
                    <button
                      type="button"
                      className="ws-new !h-auto min-h-12 justify-center !px-3 py-2"
                      onClick={useScreenshot}
                    >
                      <ImageIcon size={18} /> Upload a screenshot instead
                    </button>
                  </div>
                ) : (
                  error
                )}
              </motion.div>
            )}

            <div hidden={isAnalyzing}>
              <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1">
                {['Website URL', 'Upload screenshot'].map((label, i) => (
                  <button
                    type="button"
                    key={label}
                    aria-label={label}
                    aria-pressed={isUrl === (i === 0)}
                    onClick={() => switchInput(i === 0)}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-lg px-2 py-3 text-sm font-semibold sm:text-base',
                      isUrl === (i === 0)
                        ? 'bg-card text-primary shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {i === 0 ? <Globe size={16} /> : <ImageIcon size={16} />}
                    {i === 0 ? (
                      label
                    ) : (
                      <span>
                        <span className="hidden sm:inline">Upload </span>
                        <span className="sm:lowercase">Screenshot</span>
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {isUrl && (
                <div className="mb-6">
                  <label htmlFor="websiteUrl" className="mb-2 block text-sm font-semibold">
                    Website URL
                  </label>
                  <input
                    id="websiteUrl"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    spellCheck={false}
                    value={url}
                    readOnly={Boolean(savedDesignId || pair?.desktop)}
                    maxLength={2048}
                    placeholder="https://example.com"
                    onChange={(event) => {
                      setUrl(event.target.value);
                      setError('');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') handleAnalyze();
                    }}
                    className="w-full rounded-lg border border-border bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <fieldset className="mt-5" disabled={Boolean(savedDesignId || pair?.desktop)}>
                    <legend className="mb-2 text-sm font-semibold">Capture device</legend>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        ['desktop', 'Desktop', '1440 px', Monitor],
                        ['mobile', 'Mobile', '390 px', Smartphone],
                        ['both', 'Both', '2 reports', MonitorSmartphone],
                      ].map(([value, label, hint, Icon]) => (
                        <label
                          key={value}
                          className={cn(
                            'flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl border px-1 py-3 text-xs sm:text-sm transition focus-within:ring-2 focus-within:ring-primary',
                            device === value
                              ? 'border-primary bg-primary/5 text-primary'
                              : 'border-border hover:bg-secondary',
                          )}
                        >
                          <input
                            type="radio"
                            className="sr-only"
                            name="device"
                            value={value}
                            checked={device === value}
                            onChange={() => {
                              setDevice(value);
                              setPair(null);
                              setError('');
                            }}
                          />
                          <Icon size={18} />
                          <span className="font-semibold">{label}</span>
                          <span className="text-muted-foreground">{hint}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="mt-4 flex items-start gap-2 rounded-xl bg-secondary p-3 text-sm leading-5">
                    <Info size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                    <p>
                      Pages with heavy animations or content that appears on scroll may take longer or leave
                      gaps in the capture. For a specific frame,{' '}
                      <button
                        type="button"
                        className="font-semibold text-primary underline underline-offset-2"
                        onClick={useScreenshot}
                      >
                        upload a screenshot
                      </button>
                      .
                    </p>
                  </div>
                  <p className="mt-3 text-sm leading-5 text-muted-foreground">
                    {device === 'both'
                      ? 'Runs two analyses and saves a separate report for each device. '
                      : ''}
                    Captures up to 7,200 px of one public page. Use a screenshot for private pages. Avoid
                    links with tokens or personal data. The capture is stored on ImageKit and analyzed by
                    Gemini.
                  </p>
                </div>
              )}
              {/* Design name */}
              <div className="mb-6">
                <label htmlFor="designTitle" className="mb-2 block text-sm font-semibold text-foreground">
                  Design name {isUrl && '(optional)'}
                </label>

                <input
                  id="designTitle"
                  type="text"
                  value={title}
                  readOnly={Boolean(savedDesignId || pair?.desktop)}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setError('');
                  }}
                  maxLength={80}
                  placeholder={isUrl ? 'Defaults to the website domain' : 'e.g. Portfolio Homepage'}
                  className="w-full rounded-lg border border-border bg-background px-4 py-3 text-base text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/10"
                />

                <div className="mt-2 flex items-center justify-between gap-4">
                  <p className="text-xs text-muted-foreground">
                    {savedDesignId
                      ? 'Screenshot saved. Retry analysis without uploading again.'
                      : 'Use a name you will recognize later in History.'}
                  </p>

                  <span className="shrink-0 text-xs text-muted-foreground">{title.length}/80</span>
                </div>
              </div>

              {/* Upload */}
              {isUrl ? (
                <div className="flex flex-wrap gap-3">
                  <Button className="ws-new grow" size="lg" onClick={handleAnalyze}>
                    <ScanLine size={18} />
                    {pair?.desktop
                      ? 'Retry mobile'
                      : savedDesignId
                        ? 'Retry analysis'
                        : device === 'both'
                          ? 'Analyze both devices'
                          : 'Analyze website'}
                  </Button>
                  {pair?.desktop && (
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => navigate(pair.queued ? '/history' : '/results/' + pair.desktop)}
                    >
                      {pair.queued ? 'View queued desktop in History' : 'View desktop report'}
                    </Button>
                  )}
                  {(savedDesignId || pair?.desktop) && (
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={() => {
                        setPair(null);
                        setSavedDesignId(null);
                        setError('');
                      }}
                    >
                      New capture
                    </Button>
                  )}
                </div>
              ) : (
                <UploadZone
                  onFileSelected={handleFile}
                  retry={Boolean(savedDesignId)}
                  onAnalyze={handleAnalyze}
                />
              )}
            </div>

            {/* Real analysis loading state */}
            {isAnalyzing && (
              <AnalyzingState
                stage={stage}
                device={runningDevice}
                both={device === 'both'}
                isUrl={isUrl}
                title={title.trim()}
                uploaded={Boolean(savedDesignId)}
              />
            )}
          </section>
          <aside className="ws-card relative overflow-hidden p-6 sm:p-8">
            <BrandWave className="w-[36%]" />
            <h2 className="relative max-w-[75%]">Inside your report</h2>
            <ul className="my-7 grid gap-6">
              {[
                [Gauge, 'Design score', 'See how typography, color and layout affect your score.'],
                [MapPin, 'Issue markers', 'Select a marker to inspect the problem on your screenshot.'],
                [Sparkles, 'Suggested fixes', 'Review practical changes and decide what to fix first.'],
              ].map(([Icon, label, description]) => (
                <li key={label} className="flex gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-primary">
                    <Icon size={20} />
                  </span>
                  <div>
                    <h3 className="font-semibold">{label}</h3>
                    <p className="mt-1 text-[15px] leading-6 text-muted-foreground">{description}</p>
                  </div>
                </li>
              ))}
            </ul>
            {!isAnalyzing && (
              <div className="border-t pt-5">
                <Link className="ws-link" to="/sample-report">
                  View sample report <ArrowUpRight size={17} />
                </Link>
              </div>
            )}
          </aside>
        </div>
      </div>
    </DashboardLayout>
  );
}

const captureStages = {
  loading: 'Connecting to the website',
  rendering: 'Loading page content and fonts',
  measuring: 'Locating visible elements',
  screenshot: 'Checking the screenshot',
  retry: 'Retrying with fewer visual effects',
  previews: 'Preparing fix previews',
  audit: 'Checking accessibility and layout',
  saving: 'Saving the capture',
  reconnecting: 'Reconnecting to your capture',
};

function AnalyzingState({ title, uploaded, isUrl, device, both, stage }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const activeStep = uploaded ? 1 : 0;
  const steps = [
    isUrl
      ? {
          label: 'Capture ' + device + ' page',
          description: 'Capture the visible design and check accessibility',
        }
      : { label: 'Upload screenshot', description: 'Save your screenshot and design name' },
    { label: 'Analyze design', description: 'Evaluate your screenshot and save recommendations' },
  ];

  return (
    <div className="rounded-2xl py-6 sm:py-10">
      <div className="flex flex-col items-center text-center">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{
            duration: 2,
            repeat: Infinity,
            ease: 'linear',
          }}
          className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10"
        >
          <ScanLine className="h-8 w-8 text-primary" />
        </motion.div>

        <h2 className="text-lg font-semibold text-foreground">
          {isUrl && (
            <span className="mb-2 block text-sm font-semibold capitalize text-primary">
              {device}
              {both && (device === 'desktop' ? ' · 1 of 2' : ' · 2 of 2')}
            </span>
          )}
          <span role="status">
            {uploaded
              ? 'Analyzing your design...'
              : isUrl
                ? stage?.position
                  ? `Waiting for the browser · Queue position ${stage.position}`
                  : captureStages[stage] || 'Capturing website...'
                : 'Uploading screenshot...'}
          </span>
        </h2>

        <p className="mt-2 text-sm tabular-nums text-muted-foreground">{seconds}s elapsed</p>
        {title && <p className="mt-1 max-w-md truncate text-sm font-medium text-primary">{title}</p>}

        <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
          DesignLens is working through your screenshot step by step. We&apos;re evaluating the visual design,
          UX, accessibility, typography, layout, and consistency before creating your report.
        </p>

        <div className="mt-4 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-xs text-muted-foreground">
          DesignLens automatically selects an available AI model. If the primary model is busy, another model
          may be used to complete your audit.
        </div>

        <div className="mt-8 w-full max-w-md space-y-3">
          {steps.map((step, index) => {
            const isComplete = index < activeStep;
            const isActive = index === activeStep;
            const isPending = index > activeStep;

            return (
              <motion.div
                key={step.label}
                initial={{ opacity: 0, y: 8 }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                transition={{
                  delay: index * 0.12,
                }}
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-3 text-left transition-all',
                  isActive
                    ? 'border-primary/30 bg-primary/10'
                    : isComplete
                      ? 'border-success/20 bg-success/5'
                      : 'border-border/70 bg-card/70',
                )}
              >
                <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center">
                  {isComplete ? (
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-success/15">
                      <span className="text-xs font-bold text-success">✓</span>
                    </div>
                  ) : isActive ? (
                    <motion.div
                      animate={{
                        scale: [1, 1.15, 1],
                        opacity: [0.6, 1, 0.6],
                      }}
                      transition={{
                        duration: 1.2,
                        repeat: Infinity,
                      }}
                      className="h-2.5 w-2.5 rounded-full bg-primary"
                    />
                  ) : (
                    <div className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p
                      className={cn(
                        'text-sm font-medium',
                        isPending ? 'text-muted-foreground' : 'text-foreground',
                      )}
                    >
                      {step.label}
                    </p>

                    {isActive && (
                      <span className="text-[10px] font-medium uppercase tracking-wider text-primary">
                        Working
                      </span>
                    )}
                  </div>

                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{step.description}</p>
                </div>
              </motion.div>
            );
          })}
        </div>

        <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
          Busy servers retry automatically. Analysis can take a few minutes.
        </div>
      </div>
    </div>
  );
}
