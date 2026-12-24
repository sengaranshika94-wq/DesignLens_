import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

const sizes = {
  sm: 'text-base',
  default: 'text-lg',
  lg: 'text-2xl',
};

export default function Logo({ className, size = 'default', to = '/' }) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-[.34em] font-bold tracking-[-.05em] text-foreground',
        sizes[size],
        className,
      )}
    >
      <img src="/favicon.svg?v=2" alt="" width="32" height="32" className="size-[1.45em] shrink-0" />
      DesignLens
    </Link>
  );
}
