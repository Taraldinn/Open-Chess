import Link from 'next/link';
import {
  ArrowLeftIcon,
  BookOpenIcon,
  FileSpreadsheetIcon,
  MonitorIcon,
  ScaleIcon,
  ShieldCheckIcon,
  SwordsIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const FORMAT_DOCS = [
  {
    name: 'Swiss System (Dutch / Seeded / Random)',
    code: 'swiss',
    summary:
      'Score-bracket pairing using Edmonds-Blossom matching with zero repeat opponents, color-streak limits, and optional Baku Accelerated Pairings for large opens.',
  },
  {
    name: 'Team Swiss',
    code: 'team_swiss',
    summary:
      '4-board team matches (+ up to 2 substitutes) paired by Match Points (2-1-0) and Game Points, with captain invite links and alternating board colors.',
  },
  {
    name: 'Round Robin & Double Round Robin',
    code: 'round_robin / double_round_robin',
    summary:
      'Berger circle tables with balanced White/Black alternation. Mid-tournament withdrawals keep their table slot as byes so remaining pairings never scramble.',
  },
  {
    name: 'Knockout & Double Elimination',
    code: 'knockout / double_elimination',
    summary:
      'Standard seeded bracket progression (keeping top seeds on opposite halves). Double Elimination runs Winners + Losers brackets through Grand Final and bracket reset.',
  },
  {
    name: 'Scheveningen',
    code: 'scheveningen',
    summary:
      'Cross-team format where every player on Group A plays every player on Group B with alternating colors.',
  },
  {
    name: 'Arena',
    code: 'arena',
    summary:
      'Lichess-style matchmaking awarding 2 pts per win (4 pts on a 2+ win fire streak) and 1 pt per draw while avoiding immediate back-to-back rematches.',
  },
];

const TIEBREAK_DOCS = [
  { key: 'buchholz', label: 'Buchholz', desc: 'Sum of all opponents’ final scores (virtual opponent rule for byes).' },
  { key: 'buchholz_cut1', label: 'BH-C1', desc: 'Buchholz with the single lowest opponent score dropped.' },
  { key: 'buchholz_cut2', label: 'BH-C2', desc: 'Buchholz with the two lowest opponent scores dropped.' },
  { key: 'median_buchholz', label: 'BH-M', desc: 'Buchholz with both the highest and lowest opponent scores dropped.' },
  { key: 'sonneborn_berger', label: 'S-B', desc: 'Sum of defeated opponents’ scores plus half of drawn opponents’ scores.' },
  { key: 'direct_encounter', label: 'DE', desc: 'Head-to-head points among tied players (applies when all tied players have met).' },
  { key: 'wins', label: 'Wins', desc: 'Greater number of over-the-board / forfeit wins (excludes byes).' },
  { key: 'progressive', label: 'Prog', desc: 'Sum of cumulative running scores after each round 1..N.' },
  { key: 'koya', label: 'Koya', desc: 'Points scored against opponents who achieved 50% or higher.' },
  { key: 'games_with_black', label: 'Black', desc: 'Greater number of over-the-board games played with the Black pieces.' },
  { key: 'aroc', label: 'AROC', desc: 'Average Rating of rated Opponents played over the board.' },
  { key: 'aroc_cut1', label: 'AROC-1', desc: 'Average Rating of Opponents with the lowest-rated opponent dropped.' },
  { key: 'performance_rating', label: 'TPR', desc: 'FIDE Tournament Performance Rating (Ra + dp) over rated OTB games.' },
];

export default function DocsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 text-xs font-medium text-primary">
            <BookOpenIcon className="size-4" />
            <span>Bengal Swiss Documentation</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">User Manual</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Complete guide for tournament organizers, chief arbiters, and players.
          </p>
        </div>
        <Link href="/dashboard" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <ArrowLeftIcon />
          Back to dashboard
        </Link>
      </div>

      {/* Section navigation */}
      <nav aria-label="Manual sections" className="mb-8 flex flex-wrap gap-2">
        <a href="#quickstart" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          1. Quick Start
        </a>
        <a href="#formats" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          2. Formats
        </a>
        <a href="#arbiter" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          3. Arbiter Controls
        </a>
        <a href="#tiebreaks" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          4. FIDE Tiebreaks &amp; Elo
        </a>
        <a href="#exports" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          5. Exports &amp; TV Display
        </a>
      </nav>

      <div className="flex flex-col gap-10">
        {/* 1. Quick Start */}
        <section id="quickstart" className="scroll-mt-20 space-y-4">
          <div className="flex items-center gap-2">
            <SwordsIcon className="size-5 text-primary" />
            <h2 className="text-xl font-bold tracking-tight">1. Arbiter Quick Start</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="gap-2 p-5">
              <h3 className="font-semibold">Step 1 · Create &amp; Configure</h3>
              <p className="text-sm text-muted-foreground">
                Open <strong>New tournament</strong>, choose your format, total rounds, point system
                (default 1 / 0.5 / 1), and ordered FIDE tiebreaks.
              </p>
            </Card>
            <Card className="gap-2 p-5">
              <h3 className="font-semibold">Step 2 · Add Players or Teams</h3>
              <p className="text-sm text-muted-foreground">
                Add players individually, bulk-import CSV lists, or share the public registration URL.
                For Team Swiss, create teams and share captain invite links.
              </p>
            </Card>
            <Card className="gap-2 p-5">
              <h3 className="font-semibold">Step 3 · Generate &amp; Publish Rounds</h3>
              <p className="text-sm text-muted-foreground">
                Open <strong>R1</strong> in the sidebar and generate the draw, review or flip
                colors if needed, then click <strong>Publish Round</strong> so players see live boards.
              </p>
            </Card>
            <Card className="gap-2 p-5">
              <h3 className="font-semibold">Step 4 · Score &amp; Export</h3>
              <p className="text-sm text-muted-foreground">
                Enter results (or approve player self-reports), advance to the next round, and export
                FIDE <code>.trf</code>, <code>.pgn</code>, or <code>.csv</code> standings anytime.
              </p>
            </Card>
          </div>
        </section>

        {/* 2. Formats */}
        <section id="formats" className="scroll-mt-20 space-y-4">
          <div className="flex items-center gap-2">
            <ScaleIcon className="size-5 text-primary" />
            <h2 className="text-xl font-bold tracking-tight">2. Supported Tournament Formats</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {FORMAT_DOCS.map((fmt) => (
              <Card key={fmt.code} className="gap-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{fmt.name}</h3>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {fmt.code}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">{fmt.summary}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* 3. Arbiter Controls */}
        <section id="arbiter" className="scroll-mt-20 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="size-5 text-primary" />
            <h2 className="text-xl font-bold tracking-tight">3. Arbiter Controls &amp; Byes</h2>
          </div>
          <Card className="divide-y p-0">
            <div className="p-4">
              <h3 className="font-semibold">Bye Types (Full, Half-Point, Zero-Point)</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                On any bye board, use the menu next to the badge to switch between a{' '}
                <strong>Full-point bye (1 - 0)</strong>, <strong>Half-point requested bye (½ - 0)</strong>,
                or <strong>Zero-point bye (0 - 0)</strong>. Byes never increment OTB games played or wins.
              </p>
            </div>
            <div className="p-4">
              <h3 className="font-semibold">Color Flip, Forfeits &amp; Undo/Redo</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Click <strong>Flip</strong> on any paired board to swap White and Black. Use the{' '}
                <strong>More results</strong> menu for forfeit wins (<code>1F - 0</code>,{' '}
                <code>0 - 1F</code>) and double forfeits (<code>0F - 0F</code>). You can also undo or
                re-pair the current round with a different pairing method.
              </p>
            </div>
            <div className="p-4">
              <h3 className="font-semibold">Arbiter-Verified Player Self-Reporting</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                On published rounds, players can tap <code>1 - 0</code>, <code>½ - ½</code>, or{' '}
                <code>0 - 1</code> on their public board. Arbiters see an amber{' '}
                <strong>Reported</strong> badge in Round Management with one-click{' '}
                <strong>Approve</strong> or <strong>Dismiss</strong> controls.
              </p>
            </div>
          </Card>
        </section>

        {/* 4. FIDE Tiebreaks & Live Elo */}
        <section id="tiebreaks" className="scroll-mt-20 space-y-4">
          <div className="flex items-center gap-2">
            <ScaleIcon className="size-5 text-primary" />
            <h2 className="text-xl font-bold tracking-tight">4. FIDE Tiebreaks &amp; Live Elo ΔR</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Standings sort by total Score first, then by your configured tiebreak order. Rated players
            also show a live FIDE-style rating change estimate (<code>ΔR</code>, using K=10 for 2400+
            and K=20 otherwise) across played rated games.
          </p>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tiebreak</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Definition</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {TIEBREAK_DOCS.map((tb) => (
                  <TableRow key={tb.key}>
                    <TableCell className="font-semibold">{tb.label}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{tb.key}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{tb.desc}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>

        {/* 5. Exports & TV Display */}
        <section id="exports" className="scroll-mt-20 space-y-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheetIcon className="size-5 text-primary" />
            <h2 className="text-xl font-bold tracking-tight">5. Exports &amp; Live Hall Display</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="gap-2 p-5">
              <div className="flex items-center gap-2">
                <FileSpreadsheetIcon className="size-4 text-primary" />
                <h3 className="font-semibold">TRF16, PGN &amp; CSV Exports</h3>
              </div>
              <p className="text-sm text-muted-foreground">
                Open <strong>Share &amp; Export</strong> on any public tournament page to download FIDE{' '}
                <code>.trf</code> (TRF16) rating reports, <code>.pgn</code> game header skeletons, or
                full <code>.csv</code> standings with all configured tiebreaks.
              </p>
            </Card>
            <Card className="gap-2 p-5">
              <div className="flex items-center gap-2">
                <MonitorIcon className="size-4 text-primary" />
                <h3 className="font-semibold">Presentation mode</h3>
              </div>
              <p className="text-sm text-muted-foreground">
                Click <strong>Presentation</strong> on the public page to open{' '}
                <code>/t/&lt;slug&gt;/display</code> on a hall projector. It cycles through matchups,
                boards, standings and the schedule, and updates live. Use the arrow keys to move,
                Space to pause and F for full screen.
              </p>
            </Card>
          </div>
        </section>
      </div>
    </div>
  );
}
