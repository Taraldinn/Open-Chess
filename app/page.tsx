import { AnimatedShinyText } from '@/components/ui/animated-shiny-text';
import { BlurFade } from '@/components/ui/blur-fade';
import { GridPattern } from '@/components/ui/grid-pattern';
import { Marquee } from '@/components/ui/marquee';
import { BentoShowcase } from '@/components/landing/BentoShowcase';
import { LiveBoardPreview } from '@/components/landing/LiveBoardPreview';
import { MagicHeroActions } from '@/components/landing/MagicHeroActions';
import { cn } from '@/lib/utils';

const CAPABILITY_PILLS = [
  'Dutch & Seeded Swiss',
  'Team Swiss (4+2)',
  'Berger Round Robin',
  'Double Elimination',
  'Scheveningen',
  'Arena Streak',
  '13 FIDE Tiebreaks',
  'FIDE TRF16 Export',
  'PGN Skeleton Export',
  'Live TV Wall Display',
  'Live Elo ΔR Estimator',
  'Arbiter-Verified Results',
];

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
          <BlurFade delay={0.05} className="flex flex-col items-start gap-5">
            <div className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 backdrop-blur-xs">
              <AnimatedShinyText className="text-xs font-medium">
                Swiss · Team Swiss · Round Robin · Double Elim · Arena
              </AnimatedShinyText>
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
                <dd className="text-sm font-semibold">7 Formats · FIDE</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Tie-breaks</dt>
                <dd className="text-sm font-semibold">13 FIDE Systems</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Exports &amp; Hall</dt>
                <dd className="text-sm font-semibold">TRF16 · PGN · TV</dd>
              </div>
            </dl>
          </BlurFade>

          <BlurFade delay={0.15}>
            <LiveBoardPreview />
          </BlurFade>
        </div>
      </div>

      {/* Capability Marquee */}
      <div className="border-b bg-muted/20 py-3">
        <Marquee pauseOnHover className="[--duration:35s]">
          {CAPABILITY_PILLS.map((label) => (
            <span
              key={label}
              className="mx-1.5 inline-flex items-center rounded-md border bg-card px-3 py-1 text-xs font-medium text-muted-foreground"
            >
              {label}
            </span>
          ))}
        </Marquee>
      </div>

      {/* Asymmetric Live Stream + Format Specification */}
      <section className="mx-auto w-full max-w-6xl px-4 py-10 sm:py-14">
        <BentoShowcase />
      </section>
    </div>
  );
}
