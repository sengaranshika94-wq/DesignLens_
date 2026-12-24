import { useId, useState } from 'react';
import { Check, ChevronDown, Globe, Menu, Monitor, RotateCcw, Smartphone, ArrowUpRight } from 'lucide-react';

const issues = [
  {
    title: 'Low text contrast',
    reason: 'The pale text blends into the background, making the studio description easy to miss.',
    tip: 'Darken the description so it stands out against the cream background.',
    points: 8,
  },
  {
    title: 'Unclear button label',
    reason: 'The label gives visitors little idea of what they will see after clicking.',
    tip: 'Replace “More” with “Explore work” so readers know where the button leads.',
    points: 6,
  },
  {
    title: 'Small navigation text',
    reason: 'Tiny navigation labels are hard to read, especially on a phone.',
    tip: 'Increase the navigation text size to make the links easier to scan.',
    points: 4,
  },
];

// One curved, folded form drawn from successive sections of the same ellipse.
const folds = Array.from({ length: 85 }, (_, i) => {
  const t = i / 84;
  const angle = 2 * Math.PI * t;
  return {
    angle: (i * 360) / 84,
    x: 124 + 17 * Math.sin(3 * angle),
    radius: 76 + 26 * Math.cos(3 * angle),
    tilt: 26 + 28 * Math.sin(2 * angle),
  };
});

export function Sculpture() {
  const gradient = useId();
  return (
    <svg aria-hidden="true" className="dl-sculpture" viewBox="-250 -250 500 500">
      <defs>
        <linearGradient id={gradient} x1="0" y1="1" x2="0.95" y2="0">
          <stop stopColor="#641805" />
          <stop offset=".27" stopColor="#ba2d07" />
          <stop offset=".62" stopColor="#ff561b" />
          <stop offset="1" stopColor="#ffb076" />
        </linearGradient>
      </defs>
      <g transform="rotate(-30)">
        {folds.map((f) => (
          <ellipse
            key={f.angle}
            transform={`rotate(${f.angle}) translate(${f.x} 0) rotate(${f.tilt})`}
            rx={f.radius}
            ry="49"
            fill={`url(#${gradient})`}
            stroke="#872900"
            strokeOpacity=".18"
          />
        ))}
      </g>
    </svg>
  );
}

export default function ProductPreview({ report = false }) {
  const [mobile, setMobile] = useState(false);
  const [selected, setSelected] = useState(0);
  const [fixed, setFixed] = useState([false, false, false]);
  const score = issues.reduce((total, issue, i) => total + (fixed[i] ? issue.points : 0), 78);
  function marker(i) {
    return (
      <button
        type="button"
        className="dl-marker"
        data-fixed={fixed[i]}
        aria-pressed={selected === i}
        aria-label={`Marker ${i + 1}, ${issues[i].title}`}
        onClick={() => setSelected(i)}
      >
        {fixed[i] ? <Check size={15} /> : i + 1}
      </button>
    );
  }

  return (
    <section id="product" aria-label="Interactive sample audit" className="dl-demo">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-3 sm:px-6">
        <div className="flex items-center gap-2 text-base font-semibold">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          {report ? 'Sample audit' : 'Interactive demo'}
        </div>
        <div className="hidden items-center gap-2 font-mono text-sm text-muted-foreground sm:flex">
          <Globe size={14} />
          forma.studio
        </div>
        <div className="flex gap-1 rounded-lg bg-secondary p-1">
          {[Monitor, Smartphone].map((Icon, i) => {
            const label = i ? 'Mobile' : 'Desktop';
            return (
              <button
                type="button"
                key={label}
                className="dl-device"
                aria-label={label}
                aria-pressed={mobile === Boolean(i)}
                onClick={() => setMobile(Boolean(i))}
              >
                <Icon size={16} />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="dl-workspace">
        <div className="dl-canvas">
          <div key={String(mobile)} className="dl-site" data-mobile={mobile}>
            <div className="dl-site-head">
              <strong>Forma®</strong>
              <div className="relative">
                <span className="dl-nav-sample" data-fixed={fixed[2]}>
                  {mobile ? 'Menu' : 'Work　Contact'}
                </span>
                {mobile && <Menu size={14} className="ml-1 inline" />}
                {marker(2)}
              </div>
            </div>
            <Sculpture />
            <div className="dl-copy">
              <div className="dl-title">
                Objects
                <br />
                in motion.
              </div>
              <div className="dl-description" data-fixed={fixed[0]}>
                An independent studio exploring form, material and movement.{marker(0)}
              </div>
              <div className="dl-sample-link">
                {fixed[1] ? 'Explore work' : 'More'} <ArrowUpRight size={14} />
                {marker(1)}
              </div>
            </div>
          </div>
        </div>
        <div className="dl-inspector">
          <div className="flex items-center gap-4">
            <div className="dl-meter" style={{ '--dl-score': score + '%' }}>
              <strong key={score}>{score}</strong>
            </div>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">
                {score === 78 ? 'Design score' : 'Projected score'}
              </h2>
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Sample audit · {score}/100
              </p>
            </div>
            <button
              type="button"
              aria-label="Reset demo"
              title="Reset demo"
              className="ml-auto rounded-lg p-2 hover:bg-secondary"
              onClick={() => {
                setFixed([false, false, false]);
                setSelected(0);
                setMobile(false);
              }}
            >
              <RotateCcw size={17} />
            </button>
          </div>
          <p className="mb-3 mt-6 text-sm font-semibold uppercase tracking-[.12em] text-muted-foreground">
            Findings · 03
          </p>
          {issues.map((issue, i) => (
            <div key={issue.title} className="dl-issue" data-selected={i === selected}>
              <button
                type="button"
                className="flex w-full items-center gap-3 p-3 text-left text-base font-semibold"
                aria-expanded={i === selected}
                onClick={() => setSelected(i === selected ? -1 : i)}
              >
                <span className="dl-number" data-fixed={fixed[i]}>
                  {fixed[i] ? <Check size={14} /> : i + 1}
                </span>
                {issue.title}
                <ChevronDown className={i === selected ? 'ml-auto rotate-180' : 'ml-auto'} size={15} />
              </button>
              {i === selected && (
                <div className="px-4 pb-4 pl-12">
                  {report && <p className="mb-2 text-[15px] leading-6">{issue.reason}</p>}
                  <p className="text-[15px] leading-6 text-muted-foreground">{issue.tip}</p>
                  <button
                    type="button"
                    className="mt-3 flex items-center gap-2 text-[15px] font-semibold text-primary hover:underline"
                    aria-pressed={fixed[i]}
                    onClick={() => setFixed((old) => old.map((value, j) => (i === j ? !value : value)))}
                  >
                    {fixed[i] ? 'Undo fix' : 'Preview fix'}{' '}
                    <span>
                      {fixed[i] ? '−' : '+'}
                      {issue.points} pts
                    </span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
