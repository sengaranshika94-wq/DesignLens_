import { useState } from 'react';
import { Scan, Palette, Code2, History, ChevronRight, Copy, Check } from 'lucide-react';

const colors = ['#F3F0E9', '#FF561B', '#BA2D07', '#464239', '#211E1B'];
const css = '.description {\n  color: #464239;\n  font-size: 16px;\n}';

function Checks() {
  return (
    <div className="grid gap-5">
      {[
        ['Typography', 86],
        ['Accessibility', 72],
        ['Layout', 88],
      ].map(([name, value]) => (
        <div key={name}>
          <div className="mb-2 flex justify-between font-medium">
            {name}
            <span>{value}/100</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-background">
            <div className="dl-bar h-full rounded-full bg-primary" style={{ width: value + '%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Tokens() {
  const [color, setColor] = useState(colors[1]);
  return (
    <div>
      <div className="mb-5 flex gap-2">
        {colors.map((value) => (
          <button
            type="button"
            key={value}
            className="flex h-20 flex-1 items-center justify-center rounded-xl border border-black/10"
            style={{ backgroundColor: value }}
            aria-label={'Select ' + value}
            aria-pressed={value === color}
            onClick={() => setColor(value)}
          >
            {value === color && <Check className="rounded-full bg-white p-1 text-black" />}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="flex justify-between">
        Selected color <code>{color}</code>
      </div>
    </div>
  );
}

function Snippet() {
  const [label, setLabel] = useState('Copy CSS');
  async function copy() {
    try {
      await navigator.clipboard.writeText(css);
      setLabel('Copied');
    } catch {
      setLabel('Select the code to copy manually');
    }
  }
  return (
    <div>
      <pre className="mb-4 select-all rounded-xl border bg-background p-4 text-sm sm:text-base">{css}</pre>
      <button
        type="button"
        className="flex items-center gap-2 font-semibold text-primary hover:underline"
        onClick={copy}
      >
        <Copy size={16} />
        <span aria-live="polite">{label}</span>
      </button>
    </div>
  );
}

function Comparison() {
  return (
    <div className="flex items-center justify-around gap-3">
      {[78, 96].map((score) => (
        <div key={score} className="grid justify-items-center gap-3 font-medium">
          <div className="dl-meter" style={{ '--dl-score': score + '%' }}>
            <strong>{score}</strong>
          </div>
          {score === 78 ? 'Original' : 'Updated'}
        </div>
      ))}
      <span className="font-semibold text-primary">+18 pts</span>
    </div>
  );
}

const features = [
  [
    Scan,
    'Visual and accessibility checks',
    'Review text contrast, typography, and layout with findings pinned to the page.',
    Checks,
  ],
  [
    Palette,
    'Design system',
    'Select a swatch to inspect its color. Full reports also include type styles and design token exports.',
    Tokens,
  ],
  [
    Code2,
    'Fix previews and code',
    'Copy the sample CSS to try a darker, larger description in your own project.',
    Snippet,
  ],
  [
    History,
    'Report comparison',
    'Compare two audits side by side to see how the score changed after a redesign.',
    Comparison,
  ],
];

export default function Features() {
  const [active, setActive] = useState(0);
  const [, title, copy, Preview] = features[active];
  return (
    <section id="features" className="dl-section">
      <h2>Inside your report</h2>
      <div className="dl-explorer">
        <div className="grid content-start gap-3">
          {features.map(([Icon, label], i) => (
            <button
              type="button"
              className="dl-report-option"
              key={label}
              onClick={() => setActive(i)}
              aria-pressed={active === i}
              aria-controls="report-example"
            >
              <Icon className="shrink-0 text-primary" size={22} />
              {label}
              <ChevronRight size={18} className="ml-auto shrink-0" />
            </button>
          ))}
        </div>
        <div id="report-example" className="dl-report-example">
          <div key={title}>
            <span className="text-sm font-semibold uppercase tracking-widest text-primary">
              Sample report
            </span>
            <h3 className="mb-2 mt-3 text-2xl font-semibold tracking-tight" aria-live="polite">
              {title}
            </h3>
            <p className="mb-6">{copy}</p>
            <Preview />
          </div>
        </div>
      </div>
    </section>
  );
}
