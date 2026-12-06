'use client';

import { useRouter } from 'next/navigation';
import { ShimmerButton } from '@/components/ui/shimmer-button';
import { InteractiveHoverButton } from '@/components/ui/interactive-hover-button';
import { cn } from '@/lib/utils';

interface MagicLinkProps {
  href: string;
  children: React.ReactNode;
  className?: string;
  size?: 'sm' | 'default' | 'lg';
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<'sm' | 'default' | 'lg', string> = {
  sm: 'h-10 gap-1.5 px-3.5 py-1.5 text-xs font-semibold sm:h-8',
  default: 'h-10 gap-1.5 px-4 py-2 text-sm font-semibold sm:h-9',
  lg: 'h-11 gap-2 px-5 py-2 text-sm font-semibold sm:h-10',
};

export function MagicShimmerLink({
  href,
  children,
  className,
  size = 'default',
  ariaLabel,
}: MagicLinkProps) {
  const router = useRouter();

  return (
    <ShimmerButton
      type="button"
      onClick={() => router.push(href)}
      aria-label={ariaLabel}
      background="var(--primary)"
      shimmerColor="#ffffff"
      borderRadius="10px"
      className={cn('shadow-sm', SIZE_CLASSES[size], className)}
    >
      {children}
    </ShimmerButton>
  );
}

export function MagicHoverLink({
  href,
  children,
  className,
  size = 'default',
  ariaLabel,
}: MagicLinkProps) {
  const router = useRouter();

  return (
    <InteractiveHoverButton
      type="button"
      onClick={() => router.push(href)}
      aria-label={ariaLabel}
      className={cn(
        'touch-manipulation rounded-[10px] border-border font-semibold',
        size === 'sm' && 'h-10 px-3.5 py-1 text-xs sm:h-8',
        size === 'default' && 'h-10 px-4 py-1.5 text-sm sm:h-9',
        size === 'lg' && 'h-11 px-5 py-2 text-sm sm:h-10',
        className
      )}
    >
      {children}
    </InteractiveHoverButton>
  );
}
