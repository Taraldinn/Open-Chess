'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MaximizeIcon,
  MinimizeIcon,
  PauseIcon,
  PlayIcon,
  XIcon,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import type { TeamStandingRow } from '@/lib/formats/teamSwiss';
import { formatTieBreak, TIEBREAK_META } from '@/lib/tiebreaks/labels';
import type { GameResult, TieBreakType } from '@/types/database';
import { cn } from '@/lib/utils';
import type { PublicBoardItem, PublicRoundItem } from './PublicPairings';
import { affiliationLabel, type PublicTeam } from './PublicTeamMatches';
import { RealtimeListener } from './RealtimeListener';
import { groupTeamMatches, matchScore, type TeamMatch } from './TeamMatchCard';
import { embeddedFontCss, snapshot } from '@/lib/exports/snapshot';
import { saveSlides, type SlideFormat } from '@/lib/exports/slides';
import { notify } from '@/lib/notify';
import './presentation.css';

interface PlayerRow {
  id: string;
  rank: number;
  name: string;
  score: number;
  wins: number;
  draws: number;
  losses: number;
  tieBreaks: string[];
}

interface Props {
  tournament: {
    id: string;
    slug: string;
    name: string;
    venue: string | null;
    timeControl: string | null;
    totalRounds: number;
    headline: string;
    announcement: string;
    events: { id: string; date: string; time: string; title: string }[];
  };
  rounds: PublicRoundItem[];
  teams: PublicTeam[] | null;
  teamByPlayer: Record<string, string>;
  teamStandings: TeamStandingRow[];
  playerStandings: PlayerRow[];
  /** Selected tie-breaks, in order, without "Wins". */
  tieBreakLabels: string[];
  /** Start with only this section switched on. */
  only?: Section;
}

type Section = 'Welcome' | 'Matchups' | 'Boards' | 'Team standings' | 'Top players' | 'Schedule';

interface Slide {
  section: Section;
  title: string;
  body: ReactNode;
  /** Drop confetti when this slide appears. */
  party?: boolean;
}

/** Background glow and icon for each part of the show. */
const LOOK: Record<Section, { icon: string; glow: [string, string] }> = {
  Welcome: { icon: '♞', glow: ['#10b981', '#6366f1'] },
  Matchups: { icon: '⚔️', glow: ['#f97316', '#ec4899'] },
  Boards: { icon: '♟️', glow: ['#06b6d4', '#8b5cf6'] },
  'Team standings': { icon: '🏆', glow: ['#f59e0b', '#10b981'] },
  'Top players': { icon: '🌟', glow: ['#d946ef', '#f59e0b'] },
  Schedule: { icon: '🗓️', glow: ['#3b82f6', '#14b8a6'] },
};

const MEDALS = ['🥇', '🥈', '🥉'];
const CONFETTI = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899'];

// Positions come from the index, so the server and the browser draw the same thing.
function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: 90 }, (_, i) => (
        <span
          key={i}
          className="pres-confetti absolute top-0 rounded-sm"
          style={{
            left: `${(i * 37) % 100}%`,
            width: `${0.6 + (i % 3) * 0.25}vw`,
            height: `${1.2 + (i % 4) * 0.4}vh`,
            background: CONFETTI[i % CONFETTI.length],
            animationDelay: `${(i % 15) * 0.12}s`,
            animationDuration: `${2.6 + (i % 7) * 0.35}s`,
          }}
        />
      ))}
    </div>
  );
}

function FloatingPieces() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      {['♞', '♛', '♜', '♝', '♚', '♟', '♘', '♕', '♖', '♗'].map((piece, i) => (
        <span
          key={piece}
          className="pres-float"
          style={{
            left: `${(i * 29 + 4) % 94}%`,
            fontSize: `${6 + (i % 4) * 2}vh`,
            animationDuration: `${11 + (i % 5) * 2}s`,
            animationDelay: `${(i * 1.3) % 8}s`,
          }}
        >
          {piece}
        </span>
      ))}
    </div>
  );
}

const chunk = <T,>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

const points = (n: number) => (n % 1 ? `${Math.floor(n) || ''}½` : String(n));
const page = (i: number, total: number) => (total > 1 ? ` (${i + 1}/${total})` : '');

/** The result as read from the left-hand player. */
function resultText(result: GameResult, leftIsWhite: boolean) {
  if (result === 'draw') return '½ – ½';
  if (result === 'double_forfeit') return '0 – 0';
  const whiteWon = result === 'white_win' || result === 'black_forfeit_win';
  if (!whiteWon && result !== 'black_win' && result !== 'white_forfeit_win') return 'vs';
  return whiteWon === leftIsWhite ? '1 – 0' : '0 – 1';
}

function Piece({ white }: { white: boolean }) {
  return (
    <span
      aria-label={white ? 'White' : 'Black'}
      className={cn(
        'inline-block size-[2vh] shrink-0 rounded-sm border-2',
        white ? 'border-foreground/50 bg-white' : 'border-foreground bg-neutral-900'
      )}
    />
  );
}

/** Rows share the screen height, so every slide fits a projector without scrolling. */
function Rows({ children, size }: { children: ReactNode; size: number }) {
  return (
    <div className="pres-stagger grid h-full min-h-0 gap-[1.2vh]" style={{ gridTemplateRows: `repeat(${size}, minmax(0, 1fr))` }}>
      {children}
    </div>
  );
}

const ROW = 'grid min-h-0 items-center gap-[2vw] rounded-xl border bg-card px-[2vw]';

export function Presentation({ tournament, rounds, teams, teamByPlayer, teamStandings, playerStandings, tieBreakLabels, only }: Props) {
  const latest = rounds[rounds.length - 1]?.number ?? 0;
  const [picked, setPicked] = useState<number | null>(null);
  const round = rounds.find((r) => r.number === (picked ?? latest)) ?? rounds[rounds.length - 1];
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [seconds, setSeconds] = useState(12);
  const [off, setOff] = useState<Section[]>(() =>
    only ? (Object.keys(LOOK) as Section[]).filter((section) => section !== only) : []
  );
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [motion, setMotion] = useState<'pres-next' | 'pres-prev'>('pres-next');
  const [saving, setSaving] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const teamById = new Map((teams ?? []).map((t) => [t.id, t]));
  const teamTitle = (id: string | null) => {
    const t = id ? teamById.get(id) : undefined;
    return t ? `${t.flag ? `${t.flag} ` : ''}${t.name}` : 'Unknown team';
  };

  const slides: Slide[] = [
    {
      section: 'Welcome',
      title: '',
      body: (
        <div className="pres-stagger flex h-full flex-col items-center justify-center gap-[3vh] text-center">
          <FloatingPieces />
          <span className="pres-wiggle pres-mark" aria-hidden>♞</span>
          <h2 className="pres-shimmer text-[8vh] font-extrabold leading-tight tracking-tight">{tournament.name}</h2>
          <p className="text-[3.5vh] text-muted-foreground">
            {[tournament.venue, tournament.timeControl].filter(Boolean).join(' · ')}
          </p>
          {round && (
            <p className="rounded-full bg-primary px-[3vw] py-[1vh] text-[4vh] font-bold text-primary-foreground">
              Round {round.number} of {tournament.totalRounds}
            </p>
          )}
          {tournament.headline && <p className="text-[4vh] font-semibold">{tournament.headline}</p>}
          {tournament.announcement && (
            <p className="max-w-[70vw] whitespace-pre-line text-[2.8vh] text-muted-foreground">
              {tournament.announcement}
            </p>
          )}
        </div>
      ),
    },
  ];

  if (round && teams) {
    const games = new Map<string, PublicBoardItem>(round.games.map((g) => [g.id, g]));
    const matches: TeamMatch[] = groupTeamMatches(
      round.games.map((g) => ({
        ...g,
        whitePlayer: { name: g.whiteName },
        blackPlayer: g.blackName ? { name: g.blackName } : undefined,
      })) as any,
      (id) => teamByPlayer[id]
    );
    const score = (m: TeamMatch) => {
      if (!m.teamB) return 'Bye';
      const { left, right, decided } = matchScore(m);
      return decided ? `${points(left)} – ${points(right)}` : 'vs';
    };

    // Only a finished match has a winner.
    const winner = (m: TeamMatch) => {
      const { left, right, decided } = matchScore(m);
      if (!m.teamB || decided < m.boards.length || left === right) return null;
      return left > right ? m.teamA : m.teamB;
    };

    // The boards a match sits on, numbered across the hall as on the players' own pages.
    const seats = (m: TeamMatch) => {
      const numbers = m.boards.map((b) => games.get(b.game.id)!.board);
      const [first, last] = [Math.min(...numbers), Math.max(...numbers)];
      return first === last ? `Board ${first}` : `Boards ${first}–${last}`;
    };

    chunk(matches, 6).forEach((group, i, all) =>
      slides.push({
        section: 'Matchups',
        title: `Round ${round.number} matchups${page(i, all.length)}`,
        body: (
          <Rows size={6}>
            {group.map((m) => (
              <div key={m.key} className={cn(ROW, 'grid-cols-[1fr_14vw_1fr]')}>
                {[m.teamA, null, m.teamB].map((id, at) =>
                  at === 1 ? (
                    <span key="score" className="pres-pop flex flex-col rounded-lg bg-muted py-[0.5vh] text-center leading-tight">
                      <span className="text-[3.6vh] font-extrabold tabular-nums">{score(m)}</span>
                      {m.teamB && <span className="text-[1.9vh] font-semibold text-muted-foreground tabular-nums">{seats(m)}</span>}
                    </span>
                  ) : id ? (
                    <span key={id} className={cn('min-w-0', at === 0 && 'text-right')}>
                      <span className={cn('block truncate text-[3.4vh] font-bold', winner(m) === id && 'text-emerald-600 dark:text-emerald-400')}>
                        {winner(m) === id && <span className="pres-wiggle mx-[0.6vw]" aria-label="Winner">🏆</span>}
                        {teamTitle(id)}
                      </span>
                      <span className="block truncate text-[2vh] text-muted-foreground">
                        {affiliationLabel(teamById.get(id))}
                      </span>
                    </span>
                  ) : (
                    <span key="none" />
                  )
                )}
              </div>
            ))}
          </Rows>
        ),
      })
    );

    chunk(matches, 2).forEach((group, i, all) =>
      slides.push({
        section: 'Boards',
        title: `Round ${round.number} boards${page(i, all.length)}`,
        body: (
          <Rows size={2}>
            {group.map((m) => (
              <div key={m.key} className="flex min-h-0 flex-col rounded-xl border bg-card">
                <div className="grid grid-cols-[9vw_1fr_14vw_1fr] items-center gap-[2vw] border-b px-[2vw] py-[1vh] text-[3vh] font-bold">
                  <span className="whitespace-nowrap text-[2vh] text-muted-foreground tabular-nums">{m.teamB ? seats(m) : ''}</span>
                  <span className="truncate text-right">{teamTitle(m.teamA)}</span>
                  <span className="text-center tabular-nums">{score(m)}</span>
                  <span className="truncate">{m.teamB ? teamTitle(m.teamB) : ''}</span>
                </div>
                <div className="pres-stagger flex min-h-0 flex-1 flex-col justify-evenly">
                  {m.boards.map((b) => (
                    <div key={b.game.id} className="grid grid-cols-[9vw_1fr_14vw_1fr] items-center gap-[2vw] px-[2vw] text-[2.5vh]">
                      <span className="whitespace-nowrap font-bold text-primary tabular-nums">Board {games.get(b.game.id)!.board}</span>
                      <span className="flex min-w-0 items-center justify-end gap-[0.8vw]">
                        <span className="truncate">{b.leftName ?? 'No player'}</span>
                        <Piece white={b.leftIsWhite} />
                      </span>
                      <span className="text-center font-semibold tabular-nums">
                        {b.rightName && !b.walkover
                          ? resultText(games.get(b.game.id)!.result, b.leftIsWhite)
                          : 'bye'}
                      </span>
                      <span className="flex min-w-0 items-center gap-[0.8vw]">
                        <Piece white={!b.leftIsWhite} />
                        <span className="truncate">{b.rightName ?? 'No player'}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </Rows>
        ),
      })
    );
  } else if (round) {
    chunk(round.games, 8).forEach((group, i, all) =>
      slides.push({
        section: 'Matchups',
        title: `Round ${round.number} pairings${page(i, all.length)}`,
        body: (
          <Rows size={8}>
            {group.map((g) => (
              <div key={g.id} className={cn(ROW, 'grid-cols-[9vw_1fr_12vw_1fr] text-[3vh]')}>
                <span className="whitespace-nowrap font-bold tabular-nums text-primary">Board {g.board}</span>
                <span className="flex min-w-0 items-center justify-end gap-[0.8vw]">
                  <span className="truncate font-semibold">{g.whiteName}</span>
                  <Piece white />
                </span>
                <span className="text-center font-bold tabular-nums">
                  {g.blackId ? resultText(g.result, true) : 'bye'}
                </span>
                <span className="flex min-w-0 items-center gap-[0.8vw]">
                  {g.blackId && <Piece white={false} />}
                  <span className="truncate font-semibold">{g.blackName ?? ''}</span>
                </span>
              </div>
            ))}
          </Rows>
        ),
      })
    );
  }

  const table = (
    rows: { id: string; rank: number; name: string; detail?: string; cells: (string | number)[] }[],
    labels: string[]
  ) => {
    // More tie-breaks mean narrower number columns, so names keep their room.
    const cols = `6vw minmax(0,1fr) repeat(${labels.length}, ${Math.min(10, 42 / labels.length).toFixed(2)}vw)`;
    return (
      <div className="flex h-full min-h-0 flex-col gap-[1vh]">
        <div className="grid gap-[1vw] px-[2vw] text-[min(2vh,1vw)] font-semibold uppercase text-muted-foreground" style={{ gridTemplateColumns: cols }}>
          <span>#</span>
          <span>Name</span>
          {labels.map((l) => (
            <span key={l} className="text-center">{l}</span>
          ))}
        </div>
        <div className="min-h-0 flex-1">
          <Rows size={10}>
            {rows.map((r) => (
              <div
                key={r.id}
                className={cn('grid min-h-0 items-center gap-[1vw] rounded-lg border bg-card px-[2vw] text-[min(3vh,2vw)] tabular-nums', r.rank === 1 && 'border-primary bg-primary/10')}
                style={{ gridTemplateColumns: cols }}
              >
                <span className="font-extrabold">{MEDALS[r.rank - 1] ?? r.rank}</span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate font-semibold">{r.name}</span>
                  <span className="truncate text-[min(1.7vh,1.1vw)] text-muted-foreground">{r.detail}</span>
                </span>
                {r.cells.map((c, i) => (
                  <span key={i} className={cn('text-center', labels[i] === 'Match pts' || labels[i] === 'Points' ? 'font-extrabold' : '')}>{c}</span>
                ))}
              </div>
            ))}
          </Rows>
        </div>
      </div>
    );
  };

  const teamExtra = (Object.keys(teamStandings[0]?.tiebreaks ?? {}) as TieBreakType[]).filter((k) => k !== 'wins');

  chunk(teamStandings, 10).forEach((group, i, all) =>
    slides.push({
      section: 'Team standings',
      title: `Team standings${page(i, all.length)}`,
      party: i === 0,
      body: table(
        group.map((t) => ({
          id: t.teamId,
          rank: t.rank,
          name: teamTitle(t.teamId),
          detail: affiliationLabel(teamById.get(t.teamId)),
          cells: [
            t.matchWins,
            t.matchDraws,
            t.matchLosses,
            points(t.gamePoints),
            points(t.matchPoints),
            ...teamExtra.map((k) => formatTieBreak(k, t.tiebreaks?.[k])),
          ],
        })),
        ['Won', 'Drawn', 'Lost', 'Board pts', 'Match pts', ...teamExtra.map((k) => TIEBREAK_META[k].label)]
      ),
    })
  );

  chunk(playerStandings, 10).forEach((group, i, all) =>
    slides.push({
      section: 'Top players',
      title: `Top players${page(i, all.length)}`,
      party: i === 0,
      body: table(
        group.map((p) => ({
          id: p.id,
          rank: p.rank,
          name: p.name,
          detail: teams ? teamById.get(teamByPlayer[p.id])?.name : undefined,
          cells: [p.wins, p.draws, p.losses, points(p.score), ...p.tieBreaks],
        })),
        ['Won', 'Drawn', 'Lost', 'Points', ...tieBreakLabels]
      ),
    })
  );

  chunk(tournament.events, 8).forEach((group, i, all) =>
    slides.push({
      section: 'Schedule',
      title: `Schedule${page(i, all.length)}`,
      body: (
        <Rows size={8}>
          {group.map((e) => (
            <div key={e.id} className={cn(ROW, 'grid-cols-[22vw_1fr] text-[3.4vh]')}>
              <span className="tabular-nums text-muted-foreground">{e.date} {e.time}</span>
              <span className="truncate font-semibold">{e.title}</span>
            </div>
          ))}
        </Rows>
      ),
    })
  );

  const sections = Array.from(new Set(slides.map((s) => s.section)));
  const shown = slides.filter((s) => !off.includes(s.section));
  const count = shown.length;
  const at = count ? index % count : 0;
  const slide = shown[at];

  const go = useCallback(
    (step: number) => {
      setMotion(step > 0 ? 'pres-next' : 'pres-prev');
      setIndex((i) => (count ? ((i % count) + step + count) % count : 0));
    },
    [count]
  );
  const look = LOOK[slide?.section ?? 'Welcome'];
  // A new key replays the entrance; live score updates keep the same key.
  const slideKey = `${slide?.title}-${slide?.section}-${round?.number}`;
  const newSection = at === 0 || shown[at - 1]?.section !== slide?.section;

  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }, []);

  /** Saves every switched-on slide as it looks on this screen. */
  const download = async (format: SlideFormat) => {
    const startAt = at;
    const wasPlaying = playing;
    setPlaying(false);
    setSaving('Preparing…');
    try {
      const fonts = await embeddedFontCss();
      const pages: HTMLCanvasElement[] = [];
      for (let i = 0; i < count; i++) {
        setSaving(`Saving slide ${i + 1} of ${count}…`);
        setIndex(i);
        // Let the slide render; animations are off while saving, so it is already in place.
        await new Promise((resolve) => setTimeout(resolve, 150));
        pages.push(await snapshot(stage.current!, fonts));
      }
      await saveSlides(pages, format, `${tournament.slug}-slides`);
    } catch (err) {
      notify({ title: 'Download failed', message: err instanceof Error ? err.message : 'Try again.', color: 'red' });
    } finally {
      setIndex(startAt);
      setPlaying(wasPlaying);
      setSaving(null);
    }
  };

  useEffect(() => {
    if (!playing || count < 2) return;
    const timer = setTimeout(() => go(1), seconds * 1000);
    return () => clearTimeout(timer);
  }, [playing, seconds, at, count, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Leave browser shortcuts such as Ctrl+F alone.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A focused list uses the arrows; a focused button or link uses Space.
      const target = e.target as HTMLElement;
      if (target.closest('select, input, textarea')) return;
      if (e.key === ' ' && target.closest('button, a')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
      else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'f') toggleFull();
    };
    const onFull = () => setFull(!!document.fullscreenElement);
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFull);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFull);
    };
  }, [go, toggleFull]);

  // In full screen the controls get out of the way until the mouse moves.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 4000);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
    };
  }, []);

  return (
    <div
      ref={stage}
      className={cn('fixed inset-0 z-50 flex flex-col overflow-hidden bg-background', saving && 'pres-still')}
    >
      {[0, 1].map((i) => (
        <div
          key={i}
          aria-hidden
          className={cn('pres-blob', i === 0 ? 'pres-blob-a' : 'pres-blob-b')}
          style={{ backgroundColor: look.glow[i], animationDelay: `${i * -8}s` }}
        />
      ))}
      <header className="flex items-baseline justify-between gap-4 px-[3vw] pt-[2vh]">
        <h1 key={slideKey} className="pres-title truncate text-[4vh] font-extrabold tracking-tight">
          {slide?.title && <span className="mr-[0.8vw]" aria-hidden>{look.icon}</span>}
          {slide?.title}
        </h1>
        {slide?.section !== 'Welcome' && (
          <p className="shrink-0 text-[2.2vh] text-muted-foreground">{tournament.name}</p>
        )}
      </header>

      <main className="min-h-0 flex-1 px-[3vw] py-[2vh]" aria-live="polite">
        {slide ? (
          <div key={slideKey} className={cn('h-full', newSection ? 'pres-section' : motion)}>
            {slide.body}
          </div>
        ) : (
          <p className="text-[3vh] text-muted-foreground">Choose at least one section to show.</p>
        )}
      </main>

      {slide?.party && !saving && <Confetti key={slideKey} />}

      {/* Time left on this slide; full while paused. */}
      <div className="h-1.5 bg-muted" data-no-export>
        <div
          key={`${slideKey}-${playing}-${seconds}`}
          className={cn('h-full', playing && count > 1 && 'pres-progress')}
          style={{
            animationDuration: `${seconds}s`,
            background: `linear-gradient(90deg, ${look.glow[0]}, ${look.glow[1]})`,
          }}
        />
      </div>

      <nav
        data-no-export
        aria-label="Presentation controls"
        // A mouse click must not leave a button focused, or Space would press it again.
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button, a')) e.preventDefault();
        }}
        className={cn(
          'flex flex-wrap items-center gap-2 px-4 py-2 transition-opacity focus-within:opacity-100',
          full && idle && 'opacity-0'
        )}
      >
        <Button variant="outline" size="icon-sm" onClick={() => go(-1)} aria-label="Previous slide">
          <ChevronLeftIcon />
        </Button>
        <Button size="icon-sm" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <PauseIcon /> : <PlayIcon />}
        </Button>
        <Button variant="outline" size="icon-sm" onClick={() => go(1)} aria-label="Next slide">
          <ChevronRightIcon />
        </Button>
        <span className="text-xs tabular-nums text-muted-foreground">
          {count ? at + 1 : 0} / {count}
        </span>

        {sections.map((s) => (
          <Button
            key={s}
            variant={off.includes(s) ? 'ghost' : 'secondary'}
            size="sm"
            aria-pressed={!off.includes(s)}
            onClick={() => {
              setOff((o) => (o.includes(s) ? o.filter((x) => x !== s) : [...o, s]));
              setIndex(0);
            }}
          >
            {s}
          </Button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          {rounds.length > 1 && (
            <select
              aria-label="Round to present"
              className="h-8 rounded-md border bg-background px-2 text-sm"
              value={round?.number}
              onChange={(e) => {
                setPicked(Number(e.target.value) === latest ? null : Number(e.target.value));
                e.target.blur();
              }}
            >
              {rounds.map((r) => (
                <option key={r.number} value={r.number}>Round {r.number}</option>
              ))}
            </select>
          )}
          <select
            aria-label="Seconds per slide"
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={seconds}
            onChange={(e) => {
              setSeconds(Number(e.target.value));
              e.target.blur();
            }}
          >
            {[8, 12, 20, 30].map((n) => (
              <option key={n} value={n}>{n}s</option>
            ))}
          </select>
          <select
            aria-label="Download slides"
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value=""
            disabled={!!saving || count === 0}
            onChange={(e) => {
              const format = e.target.value as SlideFormat;
              e.target.blur();
              void download(format);
            }}
          >
            <option value="" disabled>
              {saving ?? 'Download'}
            </option>
            <option value="pdf">PDF</option>
            <option value="pptx">PowerPoint (PPTX)</option>
            <option value="png">PNG</option>
          </select>
          <RealtimeListener tournamentId={tournament.id} />
          <Button variant="outline" size="sm" onClick={toggleFull}>
            {full ? <MinimizeIcon /> : <MaximizeIcon />}
            {full ? 'Exit full screen' : 'Full screen'}
          </Button>
          <Link href={`/t/${tournament.slug}`} className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })} aria-label="Close presentation">
            <XIcon />
          </Link>
        </div>
      </nav>
    </div>
  );
}
