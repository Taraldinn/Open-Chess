import { ArrowRightIcon, CheckCircle2Icon, FileSpreadsheetIcon, FlameIcon, MonitorIcon, ShieldCheckIcon, TrophyIcon } from 'lucide-react';
import Link from 'next/link';
import { AnimatedList } from '@/components/ui/animated-list';
import { BentoCard, BentoGrid } from '@/components/ui/bento-grid';
import { NumberTicker } from '@/components/ui/number-ticker';
import { cn } from '@/lib/utils';

const LIVE_FEED_ITEMS = [
  {
    board: 'B1',
    title: 'A. Lindqvist 1 - 0 K. Okafor',
    meta: 'Round 4 · Dutch Swiss',
    accent: 'bg-primary text-primary-foreground',
  },
  {
    board: 'B2',
    title: 'M. Kovacs ½ - ½ S. Takahashi',
    meta: 'Round 4 · Time trouble draw',
    accent: 'bg-muted text-foreground',
  },
  {
    board: 'LIVE',
    title: 'Standings & Buchholz recalculated',
    meta: 'Synced to public QR page',
    accent: 'bg-emerald-600 text-white',
  },
  {
    board: 'B3',
    title: 'D. Petrov 1 - 0 R. Alvarez',
    meta: 'Round 4 · Black win',
    accent: 'bg-zinc-900 text-white dark:bg-zinc-800',
  },
];

const FORMAT_SPECS = [
  {
    name: 'Dutch & Seeded Swiss',
    detail: 'Edmonds-Blossom matching with zero repeat pairings and color alternation.',
    metric: 'FIDE',
  },
  {
    name: 'Team Swiss',
    detail: '4-board club lineups with up to 2 substitutes and captain invite links.',
    metric: '4+2',
  },
  {
    name: 'Round Robin & Double',
    detail: 'Berger pairing tables with automatic color balance and crosstable grid.',
    metric: 'Berger',
  },
  {
    name: 'Knockout Brackets',
    detail: 'Single-elimination seeded brackets with automatic bye advancement.',
    metric: 'KO',
  },
];

export function BentoShowcase() {
  return (
    <div className="flex flex-col gap-10">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.15fr] lg:items-start">
      {/* Left: Live round event stream */}
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FlameIcon className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Live round stream</h2>
          </div>
          <span className="text-xs tabular-nums text-muted-foreground">Auto-synced</span>
        </div>
        <div className="h-[260px] overflow-hidden p-4">
          <AnimatedList delay={1400} className="items-stretch gap-2.5">
            {LIVE_FEED_ITEMS.map((item) => (
              <div
                key={item.title}
                className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      'inline-flex h-6 min-w-10 shrink-0 items-center justify-center rounded px-1.5 text-[11px] font-bold tabular-nums',
                      item.accent
                    )}
                  >
                    {item.board}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.meta}</p>
                  </div>
                </div>
              </div>
            ))}
          </AnimatedList>
        </div>
        <div className="flex items-center justify-between border-t bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
          <span>Public QR pages update as results are entered</span>
          <Link href="/t/new" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
            Start event
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* Right: Structured format & tie-break specification list (not uniform cards) */}
      <div className="flex flex-col gap-6">
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <div className="flex items-center gap-2">
              <TrophyIcon className="size-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold">Supported tournament formats</h2>
            </div>
            <span className="text-xs text-muted-foreground">4 engines</span>
          </div>
          <div className="divide-y">
            {FORMAT_SPECS.map((fmt) => (
              <div key={fmt.name} className="flex items-start justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{fmt.name}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{fmt.detail}</p>
                </div>
                <span className="shrink-0 rounded border bg-muted/50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground">
                  {fmt.metric}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x overflow-hidden rounded-xl border bg-card">
          <div className="px-4 py-3.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCircle2Icon className="size-3.5 text-primary" aria-hidden="true" />
              Tie-breaks
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums">
              <NumberTicker value={4} />
            </div>
            <div className="text-[11px] text-muted-foreground">Buchholz, S-B, DE, Wins</div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-xs text-muted-foreground">Result entry</div>
            <div className="mt-1 text-lg font-bold tabular-nums">1-tap</div>
            <div className="text-[11px] text-muted-foreground">With instant undo</div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-xs text-muted-foreground">Spectators</div>
            <div className="mt-1 text-lg font-bold tabular-nums">No login</div>
            <div className="text-[11px] text-muted-foreground">Live URL &amp; QR sheet</div>
          </div>
        </div>
      </div>
      </div>

      {/* Magic UI Bento Grid */}
      <BentoGrid className="auto-rows-[15rem] lg:grid-cols-3">
        <BentoCard
          name="FIDE TRF16 & PGN Exports"
          description="Download FIDE-ready .trf rating reports, PGN game skeletons, and full tiebreak CSVs in one click."
          href="/t/new"
          cta="Create tournament"
          Icon={FileSpreadsheetIcon}
          className="col-span-3 lg:col-span-1"
          background={
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/10 to-transparent" />
          }
        />
        <BentoCard
          name="Live Wall & TV Display"
          description="Auto-refreshing projector view for tournament halls showing live pairings, standings, and Elo deltas."
          href="/t/new"
          cta="Launch an event"
          Icon={MonitorIcon}
          className="col-span-3 lg:col-span-1"
          background={
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-emerald-500/10 to-transparent" />
          }
        />
        <BentoCard
          name="Arbiter-Verified Reporting"
          description="Players self-report board results from their phones; arbiters approve or dismiss in one tap."
          href="/login"
          cta="Arbiter sign in"
          Icon={ShieldCheckIcon}
          className="col-span-3 lg:col-span-1"
          background={
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-sky-500/10 to-transparent" />
          }
        />
      </BentoGrid>
    </div>
  );
}
