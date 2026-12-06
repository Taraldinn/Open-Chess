import Link from 'next/link';
import { BrandMark } from '@/components/icons/brand-mark';
import { GithubIcon } from '@/components/icons/github-icon';
import { buttonVariants } from '@/components/ui/button';
import { GridPattern } from '@/components/ui/grid-pattern';
import { MagicHoverLink } from '@/components/ui/magic-link-button';
import { cn } from '@/lib/utils';

export const GITHUB_URL = 'https://github.com/Taraldinn';

export function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-border/60 bg-card/40 py-8 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-linear-to-r before:from-transparent before:via-primary/35 before:to-transparent">
      <GridPattern
        width={32}
        height={32}
        className={cn(
          'fill-primary/[0.03] stroke-border/45',
          '[mask-image:radial-gradient(520px_circle_at_50%_0%,white,transparent)]'
        )}
      />

      <div className="relative mx-auto w-full max-w-6xl px-4">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <Link
              href="/"
              className="inline-flex w-fit items-center gap-2 rounded-[10px] font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
            >
              <BrandMark className="size-[18px]" />
              <span>OpenVChess</span>
            </Link>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Swiss, Team Swiss, Round Robin, and Knockout tournaments with live pairings and tie-breaks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard"
              className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-10 sm:h-8')}
            >
              Dashboard
            </Link>
            <MagicHoverLink href="/t/new" size="sm">
              New tournament
            </MagicHoverLink>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-10 sm:h-8')}
            >
              <GithubIcon />
              <span>Taraldinn</span>
            </a>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center justify-between gap-2 border-t border-border/60 pt-5 text-xs text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} OpenVChess</p>
          <p>
            Built by{' '}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              Taraldinn
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
