import { useState } from 'react';
import { ArrowUpRight, Check, Monitor, Smartphone, Sparkles, Undo2 } from 'lucide-react';
import { Sculpture } from './ProductPreview';

const findings = [
  { label: 'Low text contrast', fix: 'Darken text', gain: 8 },
  { label: 'Unclear button label', fix: 'Rename button', gain: 6 },
];

function Step({ number, title, description, children }) {
  return (
    <li className="dl-step">
      <div className="dl-stage">{children}</div>
      <div className="p-6">
        <h3 className="mb-2 flex items-baseline gap-3 text-[22px] font-semibold tracking-tight">
          <span className="font-mono text-base font-medium text-primary">0{number}</span>
          {title}
        </h3>
        <p>{description}</p>
      </div>
    </li>
  );
}

export default function HowItWorks() {
  const [mobile, setMobile] = useState(false);
  const [selected, select] = useState(0);
  const [fixed, setFixed] = useState([false, false]);
  const score = findings.reduce((sum, item, i) => sum + (fixed[i] ? item.gain : 0), 78);
  const current = findings[selected];

  function pin(i) {
    return (
      <button
        type="button"
        className="dl-marker"
        data-fixed={fixed[i]}
        aria-pressed={selected === i}
        aria-label={'Inspect ' + findings[i].label.toLowerCase()}
        onClick={() => select(i)}
      >
        {fixed[i] ? <Check size={14} /> : i + 1}
      </button>
    );
  }

  return (
    <section id="how-it-works" className="dl-section">
      <h2>How it works</h2>
      <ol className="dl-steps">
        <Step
          number={1}
          title="Start with a page"
          description="Enter a URL or upload a screenshot. Try switching the sample between desktop and mobile."
        >
          <div key={String(mobile)} className="dl-mini-site" data-phone={mobile}>
            <strong>Forma®</strong>
            <Sculpture />
          </div>
          <div className="dl-switch">
            {[Monitor, Smartphone].map((Icon, i) => (
              <button
                type="button"
                key={i ? 'mobile' : 'desktop'}
                aria-label={i ? 'Mobile sample' : 'Desktop sample'}
                className="dl-device"
                aria-pressed={mobile === Boolean(i)}
                onClick={() => setMobile(Boolean(i))}
              >
                <Icon size={16} />
                {i ? 'Mobile' : 'Desktop'}
              </button>
            ))}
          </div>
        </Step>
        <Step
          number={2}
          title="Inspect the findings"
          description="Select either marker to see the issue. The next card shows the suggested fix for your selection."
        >
          <div className="dl-mini-detail">
            <div className="relative w-fit" style={{ color: fixed[0] ? '#464239' : '#928f88' }}>
              Independent studio{pin(0)}
            </div>
            <div className="dl-sample-link">
              {fixed[1] ? 'Explore work' : 'More'}
              <ArrowUpRight size={14} />
              {pin(1)}
            </div>
          </div>
          <span aria-live="polite" className="text-base font-medium">
            {fixed[selected] ? 'Preview applied' : current.label}
          </span>
        </Step>
        <Step
          number={3}
          title="Check your fix"
          description="Preview the change and its estimated impact. After updating your site, rescan to verify the fix."
        >
          <div className="flex items-center gap-4" aria-live="polite">
            <div className="dl-meter" style={{ '--dl-score': score + '%' }}>
              <strong key={score}>{score}</strong>
            </div>
            <div className="font-medium">
              Sample score
              <div className="text-sm text-muted-foreground">
                {score === 78 ? 'Before fixes' : '+' + (score - 78) + ' projected'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="dl-action"
            aria-pressed={fixed[selected]}
            onClick={() =>
              setFixed((previous) => previous.map((value, i) => (i === selected ? !value : value)))
            }
          >
            {fixed[selected] ? (
              <>
                <Undo2 size={17} />
                Undo change
              </>
            ) : (
              <>
                <Sparkles size={17} />
                {current.fix}
              </>
            )}
          </button>
        </Step>
      </ol>
    </section>
  );
}
