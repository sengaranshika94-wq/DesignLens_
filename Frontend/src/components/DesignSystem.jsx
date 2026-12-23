import { useState } from 'react';
import { Download, Palette } from 'lucide-react';
import { exportSystem, labels } from '@/lib/designTokens';

export default function DesignSystem({ system }) {
  const [expanded, setExpanded] = useState(false);
  if (!system?.sampled) return null;
  function download(format) {
    const [ext, data] = exportSystem(system, format);
    const url = URL.createObjectURL(new Blob([data], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'designlens.' + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section
      aria-label="Design system"
      className="min-w-0 space-y-5 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Palette size={18} className="text-primary" />
            Design system
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Most frequent computed styles across {system.sampled} visible elements. Counts show sampled uses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {['CSS variables', 'Tailwind config', 'Design tokens'].map((format) => (
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-secondary"
              onClick={() => download(format)}
              key={format}
            >
              <Download size={13} />
              {format}
            </button>
          ))}
        </div>
      </div>
      {Object.entries(labels).map(([group, label]) => {
        const items = system.tokens[group];
        if (!items?.length || (!expanded && !['colors', 'fontFamily', 'fontSize'].includes(group)))
          return null;
        return (
          <div key={group}>
            <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{label}</h3>
            <div className="flex flex-wrap gap-2">
              {items.slice(0, expanded ? items.length : 10).map(({ value, count }) => (
                <div
                  className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-xs"
                  key={JSON.stringify(value)}
                >
                  {group === 'colors' && (
                    <span
                      className="size-6 shrink-0 rounded border border-black/15"
                      style={{ backgroundColor: value }}
                    />
                  )}
                  {group === 'boxShadow' && (
                    <span className="m-1 size-5 shrink-0 rounded bg-white" style={{ boxShadow: value }} />
                  )}
                  {group === 'borderRadius' && (
                    <span className="size-6 shrink-0 bg-primary/50" style={{ borderRadius: value }} />
                  )}
                  {group === 'buttons' ? (
                    <div className="break-all">
                      <span
                        className="inline-block px-2 py-1"
                        style={{
                          color: value.color,
                          backgroundColor: value.backgroundColor,
                          borderRadius: value.borderRadius,
                        }}
                      >
                        Aa
                      </span>{' '}
                      {Object.values(value).filter(Boolean).join(' · ')}
                    </div>
                  ) : (
                    <span className="break-all font-mono">{value}</span>
                  )}
                  <span className="text-muted-foreground">×{count}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {expanded && (
        <p className="rounded-lg bg-secondary p-3 text-sm">
          {system.notes.join(' ') || 'No closely spaced style values flagged in this sample.'}
        </p>
      )}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="text-sm font-medium text-primary"
      >
        {expanded ? 'Show less' : 'Explore all styles and consistency checks'}
      </button>
    </section>
  );
}
