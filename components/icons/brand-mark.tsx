import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn('size-5 shrink-0', className)}
    >
      <rect x="2" y="2" width="7.5" height="7.5" rx="1.5" className="fill-primary" />
      <rect x="10.5" y="2" width="7.5" height="7.5" rx="1.5" className="fill-foreground/15" />
      <rect x="2" y="10.5" width="7.5" height="7.5" rx="1.5" className="fill-foreground/15" />
      <rect x="10.5" y="10.5" width="7.5" height="7.5" rx="1.5" className="fill-primary" />
    </svg>
  );
}
