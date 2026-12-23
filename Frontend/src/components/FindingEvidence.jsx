import { useState } from 'react';

const labels = { verified: 'Verified contrast', review: 'Measured · review', ai: 'AI recommendation' };
const reasons = {
  1: 'Visual judgment without a confirmed element.',
  2: 'The element was located. The recommendation requires design judgment.',
  3: 'Computed colors were checked against the capture and the contrast ratio was calculated.',
};

export default function FindingEvidence({ issue }) {
  const [copy, setCopy] = useState('Copy CSS');
  if (!issue?.source) return null;
  const { source, measurement, confidence, cssFix } = issue;
  async function copyFix() {
    try {
      await navigator.clipboard.writeText(cssFix);
      setCopy('Copied');
    } catch {
      setCopy('Select the code to copy');
    }
  }
  return (
    <div className="my-3 space-y-2 text-xs leading-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={source === 'verified' ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'font-semibold text-primary'}>
          {labels[source]}
        </span>
        <details className="text-muted-foreground">
          <summary className="cursor-pointer">Confidence {confidence}/3</summary>
          <p className="max-w-sm">{reasons[confidence]}</p>
        </details>
      </div>
      {measurement && <p className="tabular-nums">{measurement}</p>}
      {cssFix && (
        <div className="rounded-lg border border-border bg-secondary/50 p-3">
          <div className="mb-1 flex flex-wrap justify-between gap-1">
            <span className="font-semibold">{['gap', 'alignment'].includes(issue.rule) ? 'Parent row CSS' : 'Suggested CSS'}</span>
            <button type="button" onClick={copyFix} className="font-medium text-primary print:hidden" aria-live="polite">{copy}</button>
          </div>
          <code className="select-all break-words">{cssFix}</code>
        </div>
      )}
    </div>
  );
}
