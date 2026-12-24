import { ArrowRight, MousePointer2 } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Hero() {
  return (
    <section className="dl-hero mx-auto px-1 sm:px-5 pb-12 pt-14 text-center md:pb-16 md:pt-20">
      <h1 className="dl-headline">
        Design feedback, <em>in focus.</em>
      </h1>
      <p className="mx-auto mt-5 max-w-[650px] text-balance text-lg leading-relaxed tracking-[-.015em] text-muted-foreground md:text-xl">
        Turn a URL or screenshot into a visual audit. See exactly where your design needs work and preview the
        fixes.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link className="dl-action" to="/analyze">
          Analyze my website <ArrowRight size={17} />
        </Link>
        <Link className="dl-action dl-secondary" to="/sample-report">
          <MousePointer2 size={16} />
          View sample report
        </Link>
      </div>
    </section>
  );
}
