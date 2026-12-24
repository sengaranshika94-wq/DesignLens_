import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Logo from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import ProductPreview from '@/components/landing/ProductPreview';
import './landing.css';

const scores = [
  ['Visual design', 88],
  ['Layout', 90],
  ['Accessibility', 60],
  ['Typography', 70],
  ['Consistency', 86],
  ['User experience', 74],
];

export default function SampleReport() {
  return (
    <div className="dl-landing min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="dl-container flex h-[72px] items-center justify-between gap-2">
          <Logo />
          <div className="flex items-center gap-3 sm:gap-5">
            <ThemeToggle className="border-transparent" />
            <Link
              className="inline-flex items-center gap-2 text-sm font-semibold text-primary sm:text-base"
              to="/analyze"
            >
              New analysis <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </header>
      <main className="dl-container pb-16 pt-9 sm:pt-12">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">Sample report</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-[-.05em] sm:text-5xl">Forma Studio</h1>
        <p className="mb-8 mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          The layout is strong, but the description is hard to read. Select a numbered marker and preview a
          fix to see how it changes the design.
        </p>
        <ProductPreview report />
        <section className="mt-10" aria-labelledby="baseline">
          <h2 id="baseline" className="text-2xl font-semibold tracking-tight">
            Original category scores
          </h2>
          <p className="mt-1 text-muted-foreground">
            These illustrative scores average 78/100. Previewing fixes only changes the projected score above.
          </p>
          <dl className="mt-6 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {scores.map(([name, value]) => (
              <div key={name} className="grid grid-cols-[1fr_auto] gap-2 font-medium">
                <dt>{name}</dt>
                <dd className="tabular-nums">{value}/100</dd>
                <div aria-hidden="true" className="col-span-2 h-2 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: value + '%' }} />
                </div>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </div>
  );
}
