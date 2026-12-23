import { useRef, useState, useImperativeHandle, useEffect } from 'react';
import { SlidersHorizontal, ZoomIn } from 'lucide-react';
import api from '@/services/api';

export default function FixStudio({ analysis, studioRef, mask, setMask, onReset, gains }) {
  const { actions, variants } = analysis.design.fixStudio;

  const [before, setBefore] = useState(true);
  const [focus, setFocus] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [image, setImage] = useState(null);
  const cache = useRef(new Map());
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const panel = useRef(null);
  const frame = useRef(null);
  const first = Number(Object.keys(variants)[0]);
  const shown = before ? 0 : mask;
  const action = actions[focus];
  const point = variants[shown]?.[focus] || action.position;
  const src = shown && image?.mask === shown ? image.url : analysis.design.screenshotUrl;
  const pending = shown !== 0 && image?.mask !== shown;
  function select(i, next) {
    setFocus(i);
    setMask(next);
    setBefore(!next);
    if (error && next === mask) setRetry((n) => n + 1);
    setError(false);
  }
  useImperativeHandle(studioRef, () => (rule) => {
    const i = actions.findIndex((item) => item.rule === rule);
    if (i < 0) return;
    const next = mask | (1 << i);
    select(i, variants[next] ? next : Number(Object.keys(variants).find((k) => k & (1 << i))));
    panel.current.scrollIntoView({ block: 'center' });
  });
  useEffect(() => {
    const urls = cache.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);
  useEffect(() => {
    if (!mask) return;
    if (cache.current.has(mask)) {
      setImage({ mask, url: cache.current.get(mask) });
      return;
    }
    const controller = new AbortController();

    setError(false);
    api
      .get('/analysis/' + analysis._id + '/fixes/' + mask, {
        responseType: 'blob',
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(data);
        cache.current.set(mask, url);
        setImage({ mask, url });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => {
      controller.abort();
    };
  }, [analysis._id, mask, retry]);
  function center() {
    const container = frame.current;
    if (!container) return;
    container.scrollTop = (container.scrollHeight * point.y) / 100 - container.clientHeight / 2;
    container.scrollLeft = (container.scrollWidth * point.x) / 100 - container.clientWidth / 2;
  }
  useEffect(() => {
    const box = frame.current;
    if (box) {
      box.scrollTop = (box.scrollHeight * point.y) / 100 - box.clientHeight / 2;
      box.scrollLeft = (box.scrollWidth * point.x) / 100 - box.clientWidth / 2;
    }
  }, [point.x, point.y, zoom]);
  const button =
    'rounded-lg px-3 py-2 text-xs font-medium hover:bg-secondary aria-pressed:bg-primary aria-pressed:text-primary-foreground';
  return (
    <section
      aria-label="Interactive fix preview"
      ref={panel}
      className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <SlidersHorizontal size={17} className="text-primary" />
            Interactive fix preview
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Rendered during capture. Your site and report score stay unchanged.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl border border-border p-1">
          <button type="button" className={button} aria-pressed={before} onClick={() => setBefore(true)}>
            Original
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={!before}
            onClick={() => {
              if (!mask) setMask(first);
              setBefore(false);
            }}
          >
            Preview
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={zoom}
            aria-label="Actual size"
            onClick={() => setZoom(!zoom)}
          >
            <ZoomIn size={15} />
          </button>
        </div>
      </div>
      <div className="grid border-t border-border lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="relative min-w-0 bg-secondary/50">
          <div ref={frame} className="h-80 overflow-auto lg:h-[28rem]">
            <div
              className={
                'relative mx-auto ' +
                (zoom ? 'w-max' : analysis.design.device === 'mobile' ? 'max-w-[390px]' : 'w-full')
              }
            >
              <img
                alt="Fix comparison"
                src={src}
                onLoad={center}
                onError={() => {
                  if (shown && !pending) {
                    URL.revokeObjectURL(src);
                    cache.current.delete(shown);
                    setImage(null);
                    setError(true);
                  }
                }}
                className={zoom ? 'block max-w-none' : 'block w-full'}
              />
              {!pending && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute size-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-500 ring-2 ring-white"
                  style={{ left: point.x + '%', top: point.y + '%' }}
                />
              )}
            </div>
          </div>
          {pending && (
            <div role="status" className="absolute inset-0 grid place-items-center bg-card/90 text-sm">
              {error ? (
                <button type="button" onClick={() => setRetry((n) => n + 1)}>
                  Preview unavailable · Retry
                </button>
              ) : (
                'Loading preview…'
              )}
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-3 border-border p-4 lg:border-l">
          <div className="flex justify-between text-sm">
            <strong>Choose changes</strong>
            <button
              type="button"
              className="text-primary"
              onClick={() => {
                select(0, 0);
                onReset();
              }}
            >
              Reset
            </button>
          </div>
          {actions.map((item, i) => {
            const bit = 1 << i;
            const next = mask ^ bit;
            return (
              <label
                key={item.rule}
                className={
                  'flex items-start gap-2 rounded-xl border p-3 text-sm ' +
                  (mask & bit ? 'border-primary bg-primary/5' : 'border-border')
                }
              >
                <input
                  type="checkbox"
                  className="mt-1 accent-primary"
                  disabled={Boolean(next && !variants[next])}
                  checked={Boolean(mask & bit)}
                  onChange={() => select(i, next)}
                />
                <span className="min-w-0 break-words">
                  <strong>{item.title}</strong>
                  {gains[i] > 0 && (
                    <span className="ml-2 text-xs font-semibold text-primary">+{gains[i]} alone</span>
                  )}
                  <span className="mt-1 block text-xs text-muted-foreground">{item.label}</span>
                  <span className="mt-2 block text-xs">{item.measurement}</span>
                  <code className="mt-1 block text-xs text-primary">{item.css}</code>
                </span>
              </label>
            );
          })}
          {Object.keys(variants).length < (1 << actions.length) - 1 && (
            <p className="text-xs">
              Some combinations could not be rendered. Reset to try another selection.
            </p>
          )}
          <p className="text-xs leading-5 text-muted-foreground">{action.tip}</p>
        </div>
      </div>
    </section>
  );
}
