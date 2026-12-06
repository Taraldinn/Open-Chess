import { GridPattern } from '@/components/ui/grid-pattern';
import { BentoShowcase } from '@/components/landing/BentoShowcase';
import { LiveBoardPreview } from '@/components/landing/LiveBoardPreview';
import { MagicHeroActions } from '@/components/landing/MagicHeroActions';
import { cn } from '@/lib/utils';

export default function HomePage() {
  return (
    <div className="relative overflow-hidden">
      {/* Architectural tournament grid backdrop */}
      <div className="relative border-b bg-card/40">
        <GridPattern
          width={36}
          height={36}
          squares={[
            [2, 1],
            [4, 2],
            [3, 4],
            [7, 1],
            [8, 3],
            [6, 5],
            [11, 2],
            [12, 4],
          ]}
          className={cn(
            'fill-primary/[0.05] stroke-border/60',
            '[mask-image:radial-gradient(680px_circle_at_65%_35%,white,transparent)]'
          )}
        />

        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-8 px-4 py-10 sm:py-14 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:py-16">
          <div className="flex flex-col items-start gap-5">
            <div className="inline-flex items-center gap-2 rounded-md border bg-background px-2.5 py-1 text-xs font-medium text-foreground">
              <span className="size-2 rounded-[2px] bg-primary" aria-hidden="true" />
              Swiss · Team Swiss · Round Robin · Knockout
            </div>

            <h1 className="max-w-xl text-balance text-3xl font-bold tracking-tight sm:text-5xl sm:leading-[1.08]">
              Pair rounds cleanly.{' '}
              <span className="text-primary">Publish live boards.</span>
            </h1>

            <p className="max-w-lg text-pretty text-base text-muted-foreground">
              Run over-the-board or online chess tournaments from player check-in to final
              tie-breaks, with live public pairing sheets that need no player login.
            </p>

            <MagicHeroActions />

            <dl className="mt-2 grid w-full max-w-lg grid-cols-1 gap-3 border-t pt-5 text-left sm:grid-cols-3 sm:gap-4">
              <div>
                <dt className="text-xs text-muted-foreground">Pairing engine</dt>
                <dd className="text-sm font-semibold">Edmonds-Blossom</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Tie-breaks</dt>
                <dd className="text-sm font-semibold">Buchholz · S-B · DE</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Spectators</dt>
                <dd className="text-sm font-semibold">Live URL &amp; QR</dd>
              </div>
            </dl>
          </div>

          <LiveBoardPreview />
        </div>
      </div>

      {/* Asymmetric Live Stream + Format Specification */}
      <section className="mx-auto w-full max-w-6xl px-4 py-10 sm:py-14">
        <BentoShowcase />
      </section>
    </div>
  );
}
