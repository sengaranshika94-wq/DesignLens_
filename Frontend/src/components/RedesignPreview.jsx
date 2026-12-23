import { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import api from '@/services/api';

function Layout({ preview }) {
  const { layout, palette, width, height } = preview;
  const narrow = height > width * 1.2;
  const list = layout.format === 'list';
  const radius = palette.radius + 'px';
  return (
    <div
      className="absolute inset-0 overflow-hidden bg-white"
      style={{ containerType: 'inline-size', color: palette.ink, fontFamily: palette.font }}
    >
      <div style={{ fontSize: narrow ? '3.5cqw' : '1.65cqw', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
        <div
          className="flex items-center justify-between border-b border-slate-200"
          style={{ padding: '1.25em 6%' }}
        >
          <strong style={{ color: palette.accent, fontSize: '1.3em' }}>{layout.brand}</strong>
          <div className="flex gap-3">
            {layout.nav.slice(0, narrow ? 2 : 4).map((text, i) => (
              <span key={i}>{text}</span>
            ))}
          </div>
        </div>
        <div
          style={{
            padding: list ? '3% 6%' : '8% 7%',
            textAlign: list ? 'left' : 'center',
            background: palette.accent + '0D',
          }}
        >
          <strong
            className="block text-balance"
            style={{
              fontSize: list ? '1.7em' : narrow ? '2.15em' : '3em',
              lineHeight: 1.08,
              letterSpacing: '-0.04em',
            }}
          >
            {layout.headline}
          </strong>
          {layout.description && (
            <div
              className="mx-auto text-pretty"
              style={{ marginTop: '1em', maxWidth: list ? '100%' : '40em' }}
            >
              {layout.description}
            </div>
          )}
          {layout.cta && (
            <span
              className="inline-block font-semibold text-white"
              style={{
                marginTop: '1.5em',
                padding: '.8em 1.5em',
                background: palette.accent,
                borderRadius: radius,
              }}
            >
              {layout.cta}
            </span>
          )}
        </div>
        <div
          className="grid"
          style={{
            padding: '4% 6%',
            gap: '.8em',
            gridTemplateColumns: narrow || list ? '1fr' : 'repeat(3,1fr)',
          }}
        >
          {layout.items.map((text, i) => (
            <div
              key={i}
              className="flex items-start gap-2 border border-slate-200 font-medium"
              style={{ padding: '1em', borderRadius: radius }}
            >
              <span style={{ color: palette.accent }}>0{i + 1}</span>
              {text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function RedesignPreview({ analysis }) {
  const [style, setStyle] = useState(analysis.previewStyle || 'balanced');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [split, setSplit] = useState(45);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  async function generate() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/analysis/' + analysis._id + '/preview', { style });
      setPreview(data.preview);
      setCopied(false);
      setSplit(45);
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to load the preview. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  if (!analysis.design?.screenshotUrl) return null;
  return (
    <section
      className="min-w-0 rounded-2xl border border-primary/25 bg-card p-5 sm:p-6 print:hidden"
      aria-label="AI redesign preview"
    >
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Sparkles size={19} className="text-primary" />
        AI redesign preview
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Explore changes to the top of your page. Only you can see this concept. Generating a new direction
        uses AI quota and replaces the previous preview.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select
          aria-label="Design direction"
          disabled={loading}
          value={style}
          onChange={(e) => setStyle(e.target.value)}
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="balanced">Balanced</option>
          <option value="editorial">Editorial</option>
          <option value="bold">Bold</option>
        </select>
        <Button onClick={generate} disabled={loading || preview?.style === style} variant="gradient">
          {loading && <Loader2 size={16} className="animate-spin" />}
          {loading
            ? 'Preparing preview…'
            : preview?.style === style
              ? 'Preview ready'
              : !preview && analysis.previewStyle === style
                ? 'Open saved preview'
                : 'Generate preview'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {preview && (
        <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="min-w-0">
            <div className="mx-auto" style={{ maxWidth: preview.height > preview.width ? 420 : 960 }}>
              <div className="mb-2 flex justify-between text-xs font-medium">
                <span>Original</span>
                <span>{preview.layout ? 'AI layout concept' : 'AI image concept'}</span>
              </div>
              <div
                className="relative overflow-hidden rounded-xl border border-border bg-white"
                style={{ aspectRatio: preview.width + '/' + preview.height }}
              >
                {preview.layout ? (
                  <Layout preview={preview} />
                ) : (
                  <img
                    className="absolute inset-0 h-full w-full"
                    src={'data:image/jpeg;base64,' + preview.image}
                    alt="AI redesign"
                  />
                )}
                <div
                  className="absolute inset-0 bg-white"
                  style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
                >
                  <img
                    className="block h-auto w-full"
                    src={analysis.design.screenshotUrl}
                    alt="Original screenshot"
                    onError={() => setFailed(true)}
                  />
                </div>
                <div
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary shadow"
                  style={{ left: split + '%' }}
                />
                <input
                  className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
                  type="range"
                  value={split}
                  onChange={(e) => setSplit(Number(e.target.value))}
                  aria-label="Drag comparison divider"
                  tabIndex={-1}
                />
              </div>
              <input
                className="mt-2 w-full accent-primary"
                type="range"
                min="0"
                max="100"
                value={split}
                onChange={(e) => setSplit(Number(e.target.value))}
                aria-label="Original percentage"
                aria-valuetext={split + '% original'}
              />
              <div className="flex justify-between text-xs font-medium text-primary">
                <button type="button" onClick={() => setSplit(0)}>Show redesign</button>
                <button type="button" onClick={() => setSplit(50)}>Compare</button>
                <button type="button" onClick={() => setSplit(100)}>Show original</button>
              </div>
              {failed && <p role="alert">Original screenshot unavailable.</p>}
            </div>
          </div>
          <div className="min-w-0 space-y-3 text-sm">
            <h3 className="font-semibold capitalize">{preview.style} direction</h3>
            <p className="text-xs leading-5 text-muted-foreground">
              {preview.layout?.reason} {preview.cropped ? 'Top section only. ' : ''}Review generated copy and
              layout before use.
            </p>
            <div className="flex flex-wrap gap-2">
              {[preview.palette.ink, preview.palette.accent, '#FFFFFF'].map((color) => (
                <div key={color} className="text-xs">
                  <div
                    className="mb-1 h-8 rounded-lg border border-border"
                    style={{ backgroundColor: color }}
                  />
                  {color}
                </div>
              ))}
            </div>
            <p className="text-xs">
              {preview.palette.font} · {preview.palette.size}px · 1.5 line height
            </p>
            <pre className="overflow-auto rounded-lg bg-secondary p-3 text-xs">{preview.css}</pre>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(preview.css);
                  setCopied(true);
                } catch {
                  setError('Select the CSS to copy it manually.');
                }
              }}
            >
              {copied ? 'Copied' : 'Copy starter CSS'}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
