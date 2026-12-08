import Link from 'next/link';
import { BookOpenIcon } from 'lucide-react';
import { BrandMark } from '@/components/icons/brand-mark';
import { GithubIcon } from '@/components/icons/github-icon';
import { buttonVariants } from '@/components/ui/button';
import { GridPattern } from '@/components/ui/grid-pattern';
import { MagicHoverLink } from '@/components/ui/magic-link-button';
import { cn } from '@/lib/utils';

export const GITHUB_URL = 'https://github.com/Taraldinn/Open-Chess';

export function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-border/60 bg-card/40 py-10 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-linear-to-r before:from-transparent before:via-primary/35 before:to-transparent">
      <GridPattern
        width={32}
        height={32}
        className={cn(
          'fill-primary/[0.03] stroke-border/45',
          '[mask-image:radial-gradient(640px_circle_at_50%_0%,white,transparent)]'
        )}
      />

      <div className="relative mx-auto w-full max-w-6xl px-4">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          {/* Brand & quick actions */}
          <div className="flex flex-col gap-3">
            <Link
              href="/"
              className="inline-flex w-fit items-center gap-2 rounded-[10px] font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
            >
              <BrandMark className="size-[18px]" />
              <span>Bengal Swiss</span>
            </Link>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Open-source chess tournament manager for over-the-board and online events. Run Swiss,
              Team Swiss, Round Robin, Knockout, Double Elimination, Scheveningen, and Arena formats
              with FIDE tie-breaks, TRF16/PGN exports, and live hall displays.
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <MagicHoverLink href="/t/new" size="sm">
                New tournament
              </MagicHoverLink>
              <Link
                href="/docs"
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-9 sm:h-8')}
              >
                <BookOpenIcon className="size-3.5" />
                User Manual
              </Link>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-9 sm:h-8')}
              >
                <GithubIcon />
                <span>GitHub</span>
              </a>
            </div>
          </div>

          {/* Formats */}
          <div className="flex flex-col gap-2.5 text-xs">
            <h2 className="font-semibold text-foreground">Tournament Formats</h2>
            <ul className="flex flex-col gap-1.5 text-muted-foreground">
              <li>
                <Link href="/docs#formats" className="hover:text-foreground hover:underline">
                  Swiss System &amp; Baku Accelerated
                </Link>
              </li>
              <li>
                <Link href="/docs#formats" className="hover:text-foreground hover:underline">
                  Team Swiss (4 Boards + 2 Subs)
                </Link>
              </li>
              <li>
                <Link href="/docs#formats" className="hover:text-foreground hover:underline">
                  Round Robin &amp; Double Berger
                </Link>
              </li>
              <li>
                <Link href="/docs#formats" className="hover:text-foreground hover:underline">
                  Knockout &amp; Double Elimination
                </Link>
              </li>
              <li>
                <Link href="/docs#formats" className="hover:text-foreground hover:underline">
                  Scheveningen &amp; Arena Streak
                </Link>
              </li>
            </ul>
          </div>

          {/* FIDE & Arbiter Tools */}
          <div className="flex flex-col gap-2.5 text-xs">
            <h2 className="font-semibold text-foreground">Arbiter &amp; FIDE Tools</h2>
            <ul className="flex flex-col gap-1.5 text-muted-foreground">
              <li>
                <Link href="/docs#arbiter" className="hover:text-foreground hover:underline">
                  Color Flip &amp; Manual Byes
                </Link>
              </li>
              <li>
                <Link href="/docs#arbiter" className="hover:text-foreground hover:underline">
                  Player Self-Report Verification
                </Link>
              </li>
              <li>
                <Link href="/docs#tiebreaks" className="hover:text-foreground hover:underline">
                  13 FIDE Tiebreak Systems
                </Link>
              </li>
              <li>
                <Link href="/docs#tiebreaks" className="hover:text-foreground hover:underline">
                  Live Elo ΔR Estimator
                </Link>
              </li>
              <li>
                <Link href="/docs#exports" className="hover:text-foreground hover:underline">
                  FIDE TRF16, PGN &amp; CSV Exports
                </Link>
              </li>
            </ul>
          </div>

          {/* Documentation & Navigation */}
          <div className="flex flex-col gap-2.5 text-xs">
            <h2 className="font-semibold text-foreground">User Manual &amp; App</h2>
            <ul className="flex flex-col gap-1.5 text-muted-foreground">
              <li>
                <Link href="/docs#quickstart" className="hover:text-foreground hover:underline">
                  Arbiter Quick Start
                </Link>
              </li>
              <li>
                <Link href="/docs#exports" className="hover:text-foreground hover:underline">
                  TV / Hall Wall Display
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-foreground hover:underline">
                  Arbiter Dashboard
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-foreground hover:underline">
                  Sign In / Co-Arbiters
                </Link>
              </li>
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-foreground hover:underline"
                >
                  Source on GitHub
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-border/60 pt-5 text-xs text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} Bengal Swiss · Built for OTB &amp; online chess arbiters</p>
          <div className="flex items-center gap-4">
            <Link href="/docs" className="hover:text-foreground hover:underline">
              User Manual
            </Link>
            <span>
              Built by{' '}
              <a
                href="https://github.com/Taraldinn"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                Taraldinn
              </a>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
