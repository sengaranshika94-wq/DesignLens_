import FindingEvidence from '@/components/FindingEvidence';
import { markerLayout } from '@/lib/markerLayout';
import { useEffect, useRef, useState, useImperativeHandle } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Monitor, Smartphone, ZoomIn, ZoomOut } from 'lucide-react';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils';

const colors = {
  high: 'bg-red-600',
  medium: 'bg-amber-500 text-slate-950',
  low: 'bg-blue-600',
};

export default function MarkerViewer({ design, markers, focusMarker, studioRef }) {
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(true);
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState(false);
  const buttons = useRef([]);
  const canvas = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!canvas.current) return;
    const resize = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    resize.observe(canvas.current);
    return () => resize.disconnect();
  }, []);
  const points = markerLayout(markers, size.width, size.height);
  const current = markers[active];
  const target = current?.element;
  const mobile = design?.device === 'mobile';
  const DeviceIcon = mobile ? Smartphone : Monitor;
  const captured = Boolean(design?.sourceHost);

  function choose(index, scroll = false) {
    if (!markers.length) return;
    const next = (index + markers.length) % markers.length;
    setActive(next);
    setVisible(true);
    if (scroll) {
      requestAnimationFrame(() => {
        const button = buttons.current[next];
        button?.focus({ preventScroll: true });
        button?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      });
    }
  }

  useImperativeHandle(focusMarker, () => choose);

  return (
    <section
      aria-label="Screenshot findings"
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <DeviceIcon size={16} className="shrink-0 text-primary" />
            <span className="truncate">{captured ? design.sourceHost : 'Uploaded screenshot'}</span>
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {captured ? (mobile ? 'Mobile · 390 px wide' : 'Desktop · 1440 px wide') : 'Original image'}
            {design?.truncated && ' · First 7,200 px shown'}
            {markers.length > 0 && ' · Select a number to review a finding'}
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          {!!markers.length && (
            <Button variant="outline" size="sm" aria-pressed={visible} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={14} /> : <Eye size={14} />}
              {visible ? 'Hide markers' : 'Show markers'}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            aria-pressed={zoom}
            onClick={() => {
              setZoom(!zoom);
              if (visible) choose(active, true);
            }}
          >
            {zoom ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
            {zoom ? 'Fit width' : 'Zoom in'}
          </Button>
        </div>
      </div>
      <div className={cn('grid min-w-0', current && 'lg:grid-cols-[minmax(0,1fr)_19rem]')}>
        <div className="min-w-0 bg-secondary/40 p-2 sm:p-3">
          {failed || !design?.screenshotUrl ? (
            <p role="alert" className="p-6 text-sm">
              This screenshot is unavailable. You can still read the findings.
            </p>
          ) : (
            <div className="max-h-[65vh] overflow-auto rounded-lg border border-border print:max-h-none print:overflow-visible">
              <div
                ref={canvas}
                className={cn(
                  'relative',
                  zoom ? 'w-[180%] print:w-full' : 'w-full',
                  mobile && (zoom ? 'mx-auto max-w-[702px]' : 'mx-auto max-w-[390px]'),
                )}
              >
                <img
                  src={design.screenshotUrl}
                  alt="Design under review"
                  onError={() => setFailed(true)}
                  className="block h-auto w-full print:max-h-none"
                />
                {visible && target?.w && target?.h && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute rounded-sm border-2 border-sky-500 bg-sky-400/15 ring-1 ring-white"
                    style={{
                      left: current.position.x - target.w / 2 + '%',
                      top: current.position.y - target.h / 2 + '%',
                      width: target.w + '%',
                      height: target.h + '%',
                    }}
                  />
                )}
                {visible && points.length > 0 && (
                  <svg
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    viewBox={'0 0 ' + size.width + ' ' + size.height}
                    preserveAspectRatio="none"
                  >
                    {points.map((point, i) => (
                      <g key={markers[i].number}>
                        <line
                          x1={point.x}
                          y1={point.y}
                          x2={point.left}
                          y2={point.top}
                          stroke="#0284c7"
                          strokeWidth="1.5"
                        />
                        <circle cx={point.x} cy={point.y} r={3} fill="#0284c7" stroke="white" />
                      </g>
                    ))}
                  </svg>
                )}
                {visible &&
                  markers.map((marker, i) => (
                    <button
                      key={marker.number}
                      type="button"
                      ref={(node) => {
                        buttons.current[i] = node;
                      }}
                      onClick={() => choose(i)}
                      aria-pressed={active === i}
                      aria-label={'Finding ' + marker.number + ': ' + marker.title}
                      title={marker.title}
                      className={cn(
                        'absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow-lg hover:z-20 focus-visible:z-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500',
                        colors[marker.severity] || colors.medium,
                        active === i && 'z-10 ring-4 ring-sky-400/70',
                      )}
                      style={{
                        left: (points[i] ? (100 * points[i].left) / size.width : marker.position.x) + '%',
                        top: (points[i] ? (100 * points[i].top) / size.height : marker.position.y) + '%',
                      }}
                    >
                      {marker.number}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
        {current && (
          <aside
            aria-label="Selected finding"
            className="min-w-0 border-t border-border p-4 lg:border-l lg:border-t-0 print:hidden"
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Finding {current.number} of {markers.length}
              </span>
              <div className="flex gap-1">
                <Button
                  size="icon-sm"
                  variant="outline"
                  aria-label="Previous finding"
                  disabled={markers.length < 2}
                  onClick={() => choose(active - 1, true)}
                >
                  <ChevronLeft size={15} />
                </Button>
                <Button
                  size="icon-sm"
                  variant="outline"
                  aria-label="Next finding"
                  disabled={markers.length < 2}
                  onClick={() => choose(active + 1, true)}
                >
                  <ChevronRight size={15} />
                </Button>
              </div>
            </div>
            <div aria-live="polite" className="space-y-3 break-words text-sm leading-6">
              <div className="flex items-center gap-2 text-xs capitalize">
                <span className={cn('h-2 w-2 rounded-full', colors[current.severity] || colors.medium)} />
                {current.severity} priority · {current.category}
              </div>
              <h3 className="font-semibold">{current.title}</h3>
              {!target?.tag && <p className="text-xs text-muted-foreground">Approximate location</p>}
              {target?.tag && (
                <p className="rounded-md bg-secondary px-2 py-1 text-xs">
                  {target.tag} · {target.label || 'Matched element'}
                </p>
              )}
              <p className="text-muted-foreground">{current.description || current.whyItMatters}</p>
              <FindingEvidence key={current.number} issue={current} />
              {studioRef && design?.fixStudio?.actions.some((a,i)=>a.rule===current.rule && Object.keys(design.fixStudio.variants).some(mask=>mask & (1<<i))) &&
                <Button size="sm" onClick={()=>studioRef.current?.(current.rule)}>Preview this fix</Button>}
              {current.recommendation && (
                <div className="rounded-lg bg-primary/5 p-3">
                  <h4 className="mb-1 font-semibold text-primary">Suggested change</h4>
                  <p>{current.recommendation}</p>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
