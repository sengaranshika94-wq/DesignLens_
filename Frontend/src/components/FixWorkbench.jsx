import { useEffect, useState, useRef } from 'react';
import { Code2, Copy, Download, Sparkles, TrendingUp } from 'lucide-react';
import FixStudio from './FixStudio';
import { choices, formats, project, snippet } from '@/lib/fixCode';
import { categories } from '@/lib/compareReports';
import api from '@/services/api';

const button =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-secondary disabled:opacity-50';

function Simulator({ analysis, selected }) {
  const { simulator, overallScore, categoryScores } = analysis;
  if (!simulator)
    return (
      <p className="text-sm text-muted-foreground">
        Run a new analysis to simulate a score with the current scoring rules.
      </p>
    );
  const { total, scores } = project(simulator, new Set(selected.map((t) => t.index)));
  const changes = Object.keys(scores).filter((k) => scores[k] !== categoryScores[k]);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {[
          ['Current', overallScore],
          ['Projected', total],
        ].map(([title, value], i) => (
          <div key={title} className="min-w-0 rounded-xl border border-border p-3">
            <div className="text-xs text-muted-foreground">{title}</div>
            <div className="my-1 flex flex-wrap items-center gap-2">
              <output aria-label={title + ' score'} className="text-2xl font-bold tabular-nums">
                {value}
              </output>
              {i === 1 && <span className="text-sm font-semibold text-primary">+{total - overallScore}</span>}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className={i ? 'h-full bg-primary' : 'h-full bg-muted-foreground'}
                style={{ width: value + '%' }}
              />
            </div>
          </div>
        ))}
      </div>
      <div aria-live="polite" className="text-sm">
        {changes.map((k) => (
          <div key={k} className="flex justify-between gap-2 border-b border-border py-1.5">
            <span>{categories[k]}</span>
            <span className="tabular-nums">
              {categoryScores[k]} → {scores[k]}
            </span>
          </div>
        ))}
        {!changes.length && selected.length > 0 && <p>No change to the scored checks.</p>}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        {analysis.scoreMethod === 'measured-v1'
          ? 'Estimate assumes each selected rule passes everywhere on the page. The preview changes one example. AI suggestions and experiments carry no points.'
          : 'Estimate assumes the selected visual findings are resolved.'}{' '}
        Your saved score stays unchanged. Rescan to verify.
      </p>
    </div>
  );
}

function CodePanel({ id, selected }) {
  const [format, setFormat] = useState(formats[0]);
  const [generated, setGenerated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function generate() {
    controller.current = new AbortController();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(
        '/analysis/' + id + '/code',
        { targets: selected.map((t) => t.key) },
        { signal: controller.current.signal },
      );
      setGenerated(data.fixes);
    } catch (err) {
      setError(err.response?.data?.message || 'Generation failed. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  const fixes = selected.map((item) => {
    const ai = generated?.find((f) => f.key === item.key);
    return ai ? { ...item, ...ai } : item;
  });
  const code = snippet(fixes, format);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setNotice('Copied');
    } catch {
      setNotice('Select the snippet to copy it manually.');
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'designlens-fixes.' + ['html', 'js', 'txt', 'ts'][formats.indexOf(format)];
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section aria-label="Code generator" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <Code2 className="text-primary" size={17} />
          Code generator
        </h3>
        <button
          type="button"
          className={button + ' bg-primary text-primary-foreground hover:bg-primary/90'}
          disabled={!selected.length || busy || selected.length > 12}
          onClick={generate}
        >
          <Sparkles size={14} />
          {busy ? 'Generating…' : generated ? 'Regenerate AI code' : 'Generate AI code'}
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {formats.map((f) => (
          <button
            type="button"
            className={button + ' aria-pressed:border-primary aria-pressed:text-primary'}
            aria-pressed={f === format}
            key={f}
            onClick={() => {
              setFormat(f);
              setNotice('');
            }}
          >
            {f}
          </button>
        ))}
      </div>
      {!selected.length ? (
        <p className="rounded-xl bg-secondary p-4 text-sm">
          Select a change to see its code and projected impact.
        </p>
      ) : (
        <>
          <p className="text-xs leading-5 text-muted-foreground">
            {generated
              ? 'AI implementation guidance · Review and test before shipping.'
              : 'Preview CSS is available immediately. Generate AI code for visual suggestions and placement guidance.'}{' '}
            {selected.length > 12 && 'Choose at most 12 fixes for AI generation.'}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {fixes.map((f) => (
            <div key={f.key} className="break-words rounded-lg bg-secondary/60 p-3 text-xs leading-5">
              <strong>
                {f.key.replace(':', '-')} · {f.title}
              </strong>{' '}
              {f.label && <span> · {f.label}</span>}
              <p>
                {f.parent ? 'Apply to the parent flex row. ' : ''}
                {f.placement}
              </p>
              {f.check && <p>Check · {f.check}</p>}
              {!Object.keys(f.styles).length && (
                <p>
                  {generated
                    ? 'Manual change required. No supported CSS generated.'
                    : 'Generate AI code to include this suggestion.'}
                </p>
              )}
            </div>
          ))}
          {code && (
            <>
              <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-slate-100">
                <code>{code}</code>
              </pre>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={button} onClick={copy}>
                  <Copy size={14} />
                  Copy code
                </button>
                <button type="button" className={button} onClick={download}>
                  <Download size={14} />
                  Download code
                </button>
                <span role="status" className="text-xs">
                  {notice}
                </span>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

export default function FixWorkbench({ analysis, studioRef }) {
  const [mask, setMask] = useState(0);
  const [extras, setExtras] = useState([]);
  const { plans, extra } = choices(analysis);
  if (!plans.length && !extra.length) return null;
  const impact = (item) =>
    analysis.simulator
      ? project(analysis.simulator, new Set([item.index])).total - analysis.overallScore
      : null;
  const selected = [
    ...plans.filter((_, i) => mask & (1 << i)),
    ...extra.filter((t) => extras.includes(t.key)),
  ];
  return (
    <>
      {plans.length > 0 && (
        <FixStudio
          analysis={analysis}
          studioRef={studioRef}
          gains={plans.map(impact)}
          mask={mask}
          setMask={setMask}
          onReset={() => setExtras([])}
        />
      )}
      <section
        aria-label="Improvement simulator"
        className="grid min-w-0 gap-6 rounded-2xl border border-border bg-card p-4 print:hidden sm:p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
      >
        <div className="min-w-0 space-y-4">
          <h2 className="flex items-center gap-2 font-semibold">
            <TrendingUp className="text-primary" size={18} />
            Improvement simulator
          </h2>
          <Simulator analysis={analysis} selected={selected} />
          {plans.length > 0 && (
            <p className="text-sm">Choose fixes in the preview above. {selected.length} selected.</p>
          )}
          {extra.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground">
                {plans.length
                  ? 'Additional findings · No image preview'
                  : 'Select findings to simulate and generate code'}
              </h3>
              {extra.map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-start gap-2 rounded-lg border border-border p-2 text-sm"
                >
                  <input
                    className="mt-1 accent-primary"
                    type="checkbox"
                    checked={extras.includes(item.key)}
                    onChange={(e) =>
                      setExtras(
                        e.target.checked ? [...extras, item.key] : extras.filter((k) => k !== item.key),
                      )
                    }
                  />
                  <span className="min-w-0 break-words">
                    {item.title}
                    {impact(item) > 0 && (
                      <span className="ml-2 text-xs font-semibold text-primary">+{impact(item)} alone</span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
        <CodePanel key={selected.map((t) => t.key).join()} selected={selected} id={analysis._id} />
      </section>
    </>
  );
}
