'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  Loader2Icon,
  MailIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  TrophyIcon,
} from 'lucide-react';
import { AnimatedCircularProgressBar } from '@/components/ui/animated-circular-progress-bar';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { notify } from '@/lib/notify';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { PairingBoard, BoardGameItem } from '@/components/chess/PairingBoard';
import { TeamMatchCard, groupTeamMatches } from '@/components/chess/TeamMatchCard';
import { RoundSteps, roundStage } from '@/components/chess/RoundSteps';
import {
  setGameResultAction,
  flipBoardColorsAction,
  updateGameMatchupAction,
  resolvePlayerResultReportAction,
  generateNextRoundAction,
  publishRoundAction,
  sendRoundEmailsAction,
  setAutoRoundEmailsAction,
  undoDrawAction,
  redoDrawAction,
} from '@/lib/actions/rounds';
import type { GameResult, PendingResultReport } from '@/types/database';

interface RoundItem {
  id: string;
  number: number;
  status: 'draft' | 'published' | 'completed';
  pairing_method?: string | null;
  games: BoardGameItem[];
}

interface Props {
  tournament: any;
  initialRounds: RoundItem[];
  /** Team tournaments only: player id -> team id, and team id -> name. */
  playerTeam?: Record<string, string>;
  teamNames?: Record<string, string>;
  /** draw: pairings and draw controls; results: result entry and advancing. */
  view?: 'all' | 'draw' | 'results';
  /** Pin the page to one round (hides the round tabs). */
  roundNumber?: number;
}

type EmailSummary = { sent: number; failed: number; skippedNoEmail: number; error?: string } | null | undefined;

function notifyEmail(summary: EmailSummary) {
  if (!summary) return;
  const parts = [
    `${summary.sent} sent`,
    summary.failed ? `${summary.failed} failed` : null,
    summary.skippedNoEmail ? `${summary.skippedNoEmail} without an email` : null,
    summary.error ?? null,
  ].filter(Boolean);
  notify({
    title: 'Emails',
    message: parts.join(', '),
    color: summary.error || summary.failed ? 'red' : 'green',
  });
}

const PAIRING_METHODS = [
  { value: 'swiss_dutch', label: 'FIDE Swiss (Dutch / Score Brackets)' },
  { value: 'swiss_seeded', label: 'Seeded Swiss (Rating Top-Half vs Bottom-Half)' },
  { value: 'swiss_random', label: 'Random Swiss (Random Within Score Groups)' },
  { value: 'round_robin', label: 'Round Robin (Berger Tables)' },
  { value: 'knockout', label: 'Knockout (Bracket Elimination)' },
];

export function RoundsManagementClient({
  tournament,
  initialRounds,
  playerTeam,
  teamNames,
  view = 'all',
  roundNumber,
}: Props) {
  const showDraw = view !== 'results';
  const showResults = view !== 'draw';
  const manageBase = `/t/${tournament.slug}/manage`;
  const router = useRouter();
  const [rounds, setRounds] = useState<RoundItem[]>(initialRounds);
  const [currentTournamentRound, setCurrentTournamentRound] = useState<number>(
    tournament.current_round || (initialRounds.length > 0 ? initialRounds[initialRounds.length - 1].number : 1)
  );
  const [activeRoundNumber, setActiveRoundNumber] = useState<string>(
    String(roundNumber ?? (currentTournamentRound || 1))
  );
  useEffect(() => {
    if (roundNumber) setActiveRoundNumber(String(roundNumber));
  }, [roundNumber]);
  const [loadingAction, setLoadingAction] = useState(false);
  const [autoEmail, setAutoEmail] = useState<boolean>(tournament.settings?.autoRoundEmails === true);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Round-wise pairing method state
  const isTeam = tournament.format === 'team_swiss';
  const roundMethodsFromSettings = tournament.settings?.roundPairingMethods || {};
  const [selectedPairingMethod, setSelectedPairingMethod] = useState<string>(
    isTeam
      ? 'team_swiss'
      : roundMethodsFromSettings[activeRoundNumber] ||
      rounds.find((r) => String(r.number) === activeRoundNumber)?.pairing_method ||
      tournament.format ||
      'swiss_dutch'
  );

  // Confirm dialogs
  const [confirmUndoOpen, setConfirmUndoOpen] = useState(false);
  const [editMatchupsOpen, setEditMatchupsOpen] = useState(false);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [confirmRedoOpen, setConfirmRedoOpen] = useState(false);
  const [pendingReports, setPendingReports] = useState<Record<string, PendingResultReport>>(
    tournament.settings?.pendingResultReports || {}
  );

  const activeRound = rounds.find((r) => r.number === Number(activeRoundNumber));

  // Sync server-refreshed rounds & current round after router.refresh()
  useEffect(() => {
    setRounds(initialRounds);
  }, [initialRounds]);

  useEffect(() => {
    if (tournament.current_round) {
      setCurrentTournamentRound(tournament.current_round);
    }
  }, [tournament.current_round]);

  useEffect(() => {
    if (isTeam) {
      setSelectedPairingMethod('team_swiss');
      return;
    }
    const methodForRound =
      tournament.settings?.roundPairingMethods?.[activeRoundNumber] ||
      rounds.find((r) => String(r.number) === activeRoundNumber)?.pairing_method ||
      tournament.format ||
      'swiss_dutch';
    setSelectedPairingMethod(methodForRound);
  }, [activeRoundNumber, rounds, tournament.format, tournament.settings?.roundPairingMethods]);

  const handleSetResult = async (gameId: string, result: GameResult) => {
    let previousResult: GameResult | undefined;
    // Optimistic update (capture previous result for rollback on error)
    setRounds((prev) =>
      prev.map((r) => ({
        ...r,
        games: r.games.map((g) => {
          if (g.id === gameId) {
            previousResult = g.result;
            return { ...g, result };
          }
          return g;
        }),
      }))
    );

    try {
      await setGameResultAction(gameId, result);
    } catch (err: any) {
      if (previousResult !== undefined) {
        setRounds((prev) =>
          prev.map((r) => ({
            ...r,
            games: r.games.map((g) => (g.id === gameId ? { ...g, result: previousResult! } : g)),
          }))
        );
      }
      notify({
        title: 'Error Saving Result',
        message: err.message,
        color: 'red',
      });
    }
  };

  const handleFlipColors = async (gameId: string) => {
    setRounds((prev) =>
      prev.map((r) => ({
        ...r,
        games: r.games.map((g) =>
          g.id === gameId
            ? { ...g, whiteId: g.blackId, blackId: g.whiteId, whitePlayer: g.blackPlayer, blackPlayer: g.whitePlayer }
            : g
        ),
      }))
    );

    try {
      await flipBoardColorsAction(gameId);
      notify({ title: 'Colors Flipped', message: 'White and Black swapped.', color: 'green' });
    } catch (err: any) {
      setRounds((prev) =>
        prev.map((r) => ({
          ...r,
          games: r.games.map((g) =>
            g.id === gameId
              ? { ...g, whiteId: g.blackId, blackId: g.whiteId, whitePlayer: g.blackPlayer, blackPlayer: g.whitePlayer }
              : g
          ),
        }))
      );
      notify({ title: 'Cannot Flip Colors', message: err.message, color: 'red' });
    }
  };

  const handleResolveReport = async (gameId: string, decision: 'approve' | 'dismiss') => {
    try {
      const res = await resolvePlayerResultReportAction(tournament.id, gameId, decision);
      setPendingReports((prev) => {
        const next = { ...prev };
        delete next[gameId];
        return next;
      });
      if (decision === 'approve' && res.approvedResult) {
        setRounds((prev) =>
          prev.map((r) => ({
            ...r,
            games: r.games.map((g) => (g.id === gameId ? { ...g, result: res.approvedResult } : g)),
          }))
        );
      }
      notify({
        title: decision === 'approve' ? 'Report Approved' : 'Report Dismissed',
        message: decision === 'approve' ? 'Official result recorded.' : 'Player report dismissed.',
        color: decision === 'approve' ? 'green' : 'blue',
      });
    } catch (err: any) {
      notify({ title: 'Error', message: err.message, color: 'red' });
    }
  };

  const handlePublishRound = async () => {
    if (!activeRound) return;
    setLoadingAction(true);
    try {
      const published = await publishRoundAction(activeRound.id);
      setRounds((prev) =>
        prev.map((r) => (r.id === activeRound.id ? { ...r, status: 'published' } : r))
      );
      notify({
        title: 'Round Published',
        message: `Round ${activeRound.number} is now visible to the public.`,
        color: 'green',
      });
      notifyEmail(published.email);
    } catch (err: any) {
      notify({ title: 'Error', message: err.message, color: 'red' });
    } finally {
      setLoadingAction(false);
    }
  };

  const handleSendEmail = async (kind: 'draw' | 'results') => {
    if (!activeRound) return;
    if (!window.confirm(`Email the Round ${activeRound.number} ${kind} to all players with an email?`)) return;
    setSendingEmail(true);
    try {
      notifyEmail(await sendRoundEmailsAction(tournament.id, activeRound.number, kind));
    } catch (err: any) {
      notify({ title: 'Error', message: err.message, color: 'red' });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleAutoEmail = async (enabled: boolean) => {
    setAutoEmail(enabled);
    try {
      await setAutoRoundEmailsAction(tournament.id, enabled);
    } catch (err: any) {
      setAutoEmail(!enabled);
      notify({ title: 'Error', message: err.message, color: 'red' });
    }
  };

  const handleGenerateNextRound = async () => {
    setLoadingAction(true);
    try {
      const res = await generateNextRoundAction(tournament.id, {
        pairingMethod: selectedPairingMethod,
      });
      if (!res.success) {
        notify({
          title: 'Cannot Generate Next Round',
          message: res.error,
          color: 'red',
        });
        return;
      }
      if (res.success) {
        notifyEmail(res.email);
        if (res.finished) {
          setIsFinished(true);
          notify({
            title: 'Tournament Finished!',
            message: 'All scheduled rounds are complete. Final standings calculated.',
            color: 'yellow',
          });
        } else {
          notify({
            title: `Round ${res.roundNumber} Generated!`,
            message: `Pairings ready using ${formatMethodName(selectedPairingMethod)}.`,
            color: 'green',
          });
          setCurrentTournamentRound(res.roundNumber);
          setActiveRoundNumber(String(res.roundNumber));
          if (roundNumber) {
            router.push(`${manageBase}/rounds/${res.roundNumber}/draw`);
            return;
          }
        }
        router.refresh();
      }
    } catch (err: any) {
      notify({
        title: 'Cannot Generate Next Round',
        message: err.message,
        color: 'red',
      });
    } finally {
      setLoadingAction(false);
    }
  };

  const handleUndoDraw = async () => {
    setConfirmUndoOpen(false);
    setLoadingAction(true);
    try {
      const res = await undoDrawAction(tournament.id);
      if (res.success) {
        notify({
          title: 'Draw Undone',
          message:
            res.newCurrentRound === 0
              ? 'Round 1 draw was undone. Tournament reverted to draft.'
              : `Round pairings rolled back to Round ${res.newCurrentRound}.`,
          color: 'blue',
        });

        // Drop the undone round from the screen and from cached pages.
        setRounds((prev) => prev.filter((r) => r.number <= res.newCurrentRound));
        router.refresh();

        if (res.newCurrentRound === 0) {
          // Reverted to pre-start: redirect to players page
          router.push(`${manageBase}/${isTeam ? 'teams' : 'players'}`);
        } else {
          setCurrentTournamentRound(res.newCurrentRound);
          setActiveRoundNumber(String(res.newCurrentRound));
          if (roundNumber) {
            router.push(`${manageBase}/rounds/${res.newCurrentRound}/results`);
          }
        }
      }
    } catch (err: any) {
      notify({
        title: 'Undo Draw Failed',
        message: err.message,
        color: 'red',
      });
    } finally {
      setLoadingAction(false);
    }
  };

  const handleRedoDraw = async () => {
    setConfirmRedoOpen(false);
    if (!activeRound) return;
    setLoadingAction(true);
    try {
      const res = await redoDrawAction(tournament.id, {
        roundNumber: activeRound.number,
        pairingMethod: selectedPairingMethod,
      });

      if (res.success) {
        notify({
          title: 'Draw Redone',
          message: `Round ${activeRound.number} re-paired with ${formatMethodName(selectedPairingMethod)}.`,
          color: 'green',
        });
        router.refresh();
      }
    } catch (err: any) {
      notify({
        title: 'Redo Draw Failed',
        message: err.message,
        color: 'red',
      });
    } finally {
      setLoadingAction(false);
    }
  };

  const formatMethodName = (val?: string | null) => {
    const found = PAIRING_METHODS.find((m) => m.value === val);
    if (found) return found.label;
    return (val || 'Swiss').replace(/_/g, ' ');
  };

  const totalGamesInActiveRound = activeRound?.games.length || 0;
  const completedGamesInActiveRound =
    activeRound?.games.filter((g) => g.result !== 'unplayed').length || 0;
  const progressPercent =
    totalGamesInActiveRound > 0
      ? (completedGamesInActiveRound / totalGamesInActiveRound) * 100
      : 0;

  const isCurrentActiveRound = activeRound?.number === currentTournamentRound;
  // Undo/redo only while the round is still in play.
  const drawLocked =
    tournament.status === 'finished' ||
    activeRound?.status === 'completed' ||
    (!!activeRound && activeRound.games.length > 0 && activeRound.games.every((g) => g.result !== 'unplayed'));
  const allCurrentGamesFinished =
    totalGamesInActiveRound > 0 && completedGamesInActiveRound === totalGamesInActiveRound;
  const isFinalRound = currentTournamentRound >= tournament.total_rounds;
  const [isFinished, setIsFinished] = useState(tournament.status === 'finished');

  return (
    <div className="flex flex-col gap-5">
      {/* Top Header & Global Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">
            {view === 'draw'
              ? `Draw for Round ${activeRoundNumber}`
              : view === 'results'
                ? `Enter results for Round ${activeRoundNumber}`
                : 'Round management'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {view === 'draw'
              ? 'Check the pairings, then release the draw. Redo or undo it while no round is complete.'
              : view === 'results'
                ? 'Enter every board. When the round is complete, advance to the next round.'
                : 'Manage pairings, undo/redo draws, and enter game results.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {view === 'results' && (
            <Link href={`${manageBase}/rounds/${activeRoundNumber}/draw`} className={buttonVariants({ variant: 'outline' })}>
              <ChevronLeftIcon className="size-4" /> Draw
            </Link>
          )}
          {showDraw && activeRound?.status === 'draft' && (
            <Button variant="outline" onClick={handlePublishRound} disabled={loadingAction}>
              {loadingAction && <Loader2Icon className="animate-spin" />}
              Publish round {activeRound.number}
            </Button>
          )}

          {activeRound && activeRound.status !== 'draft' && view !== 'all' && (
            <Button variant="outline" onClick={() => handleSendEmail(view)} disabled={sendingEmail}>
              {sendingEmail ? <Loader2Icon className="animate-spin" /> : <MailIcon className="size-4" />}
              Email {view === 'draw' ? 'draw' : 'results'}
            </Button>
          )}

          {/* Draw Redo Button */}
          {showDraw && isCurrentActiveRound && activeRound && !drawLocked && !isFinished && (
            <Button
              variant="outline"
              onClick={() => {
                if (completedGamesInActiveRound > 0) {
                  setConfirmRedoOpen(true);
                } else {
                  handleRedoDraw();
                }
              }}
              disabled={loadingAction}
              className="gap-1.5"
              title="Redo pairings for this round"
            >
              <RefreshCwIcon className="size-4" />
              Redo Draw
            </Button>
          )}

          {/* Edit Matchups Button */}
          {activeRound && activeRound.status !== 'completed' && !isFinished && (
            <Button
              variant="outline"
              onClick={() => setEditMatchupsOpen(true)}
              disabled={loadingAction}
              className="gap-1.5"
            >
              Edit Matchups
            </Button>
          )}

          {/* Draw Undo Button */}
          {showDraw && isCurrentActiveRound && activeRound && !drawLocked && !isFinished && (
            <Button
              variant="outline"
              onClick={() => setConfirmUndoOpen(true)}
              disabled={loadingAction}
              className="gap-1.5 text-destructive hover:bg-destructive/10"
              title="Delete this round's draw and revert"
            >
              <RotateCcwIcon className="size-4" />
              Undo Draw
            </Button>
          )}

          {/* Generate Next Round Button */}
          {view === 'draw' && activeRound && (
            <Link href={`${manageBase}/rounds/${activeRoundNumber}/results`} className={buttonVariants({ variant: 'default' })}>
              Enter results <ChevronRightIcon className="size-4" />
            </Link>
          )}
          {showResults && isFinished && (
            <Badge className="h-9 gap-1.5 px-3 text-sm">
              <TrophyIcon className="size-4" /> Tournament finished
            </Badge>
          )}
          {showResults && isCurrentActiveRound && !isFinished && (
            <Button
              disabled={!allCurrentGamesFinished || loadingAction}
              onClick={handleGenerateNextRound}
            >
              {loadingAction && <Loader2Icon className="animate-spin" />}
              {isFinalRound ? 'Complete tournament' : `Generate round ${currentTournamentRound + 1}`}
              {isFinalRound ? <TrophyIcon className="ml-1 size-4" /> : <ArrowRightIcon className="ml-1 size-4" />}
            </Button>
          )}
        </div>
      </div>

      <label className="flex w-fit items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={autoEmail}
          onChange={(e) => handleAutoEmail(e.currentTarget.checked)}
        />
        Email players automatically: the draw when published, results and standings when a round completes
      </label>

      {/* Round Tabs */}
      {!roundNumber && (
      <div className="overflow-x-auto">
        <Tabs
          value={activeRoundNumber}
          onValueChange={(v) => {
            if (v) {
              setActiveRoundNumber(String(v));
              const roundMethod =
                roundMethodsFromSettings[v] ||
                rounds.find((r) => String(r.number) === v)?.pairing_method ||
                tournament.format ||
                'swiss_dutch';
              setSelectedPairingMethod(roundMethod);
            }
          }}
        >
          <TabsList className="w-max">
            {rounds.map((r) => (
              <TabsTrigger key={r.number} value={String(r.number)} className="gap-2 px-3">
                Round {r.number}
                {r.status === 'completed' ? (
                  <CheckIcon className="size-3.5 text-emerald-600" />
                ) : r.status === 'published' ? (
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                    Live
                  </Badge>
                ) : (
                  <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                    Draft
                  </Badge>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      )}

      {/* Active Round Controls & Progress Card */}
      {activeRound && (
        <Card className="gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-sm">Round {activeRound.number}</span>
              <Badge variant={activeRound.status === 'completed' ? 'default' : 'secondary'}>
                {activeRound.status.toUpperCase()}
              </Badge>
              <Badge variant="outline" className="text-xs">
                Method: {formatMethodName(activeRound.pairing_method || selectedPairingMethod)}
              </Badge>
            </div>

            {/* Round-Wise Pairing Method Changing Control */}
            {isCurrentActiveRound && !isTeam && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1 text-xs text-muted-foreground font-medium">
                  <SlidersHorizontalIcon className="size-3.5" />
                  Pairing Method:
                </span>
                <Select
                  value={selectedPairingMethod}
                  onValueChange={(val) => val && setSelectedPairingMethod(val)}
                >
                  <SelectTrigger className="h-8 w-64 text-xs">
                    <SelectValue placeholder="Select Pairing Method" />
                  </SelectTrigger>
                  <SelectContent>
                    {PAIRING_METHODS.map((m) => (
                      <SelectItem key={m.value} value={m.value} className="text-xs">
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {activeRound.games.length > 0 && selectedPairingMethod !== (activeRound.pairing_method || 'swiss_dutch') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 text-xs gap-1"
                    onClick={handleRedoDraw}
                    disabled={loadingAction}
                  >
                    <RefreshCwIcon className="size-3" />
                    Apply &amp; Redo
                  </Button>
                )}
              </div>
            )}
          </div>

          {showResults && (
          <div className="flex items-center gap-3">
            <AnimatedCircularProgressBar
              max={100}
              min={0}
              value={Math.round(progressPercent)}
              gaugePrimaryColor="var(--color-primary)"
              gaugeSecondaryColor="var(--color-muted)"
              className="size-11 shrink-0 text-[11px]"
            />
            <div className="flex-1 space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Progress</span>
                <span>
                  {completedGamesInActiveRound} / {totalGamesInActiveRound} boards completed
                </span>
              </div>
              <Progress value={progressPercent} />
            </div>
          </div>
          )}
        </Card>
      )}

      {activeRound && activeRound.games.length > 0 && (
        <RoundSteps
          stage={roundStage(
            activeRound.status,
            activeRound.games.filter((g) => g.result !== 'unplayed').length,
            activeRound.games.length
          )}
        />
      )}

      {/* Boards / Pairings List */}
      {!activeRound || activeRound.games.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No pairings generated for this round yet.
          {roundNumber && (
            <>
              {' '}
              <Link href={`${manageBase}/rounds/${roundNumber}/availability`} className="font-medium text-primary underline">
                Set availability and generate the draw
              </Link>
            </>
          )}
        </Card>
      ) : (
        isTeam && playerTeam ? (
          <div className="flex flex-col gap-2">
            <div className="hidden grid-cols-[2rem_1fr_auto_1fr_9rem_1.5rem] gap-3 px-4 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid">
              <span>#</span>
              <span className="text-right">Team</span>
              <span className="min-w-16 text-center">Score</span>
              <span>Team</span>
              <span className="text-right">Status</span>
              <span />
            </div>
            {groupTeamMatches(activeRound.games, (id) => playerTeam[id]).map((match, i) => (
              <TeamMatchCard
                key={match.key}
                index={i + 1}
                match={match}
                teamName={(id) => teamNames?.[id] ?? 'Unknown team'}
                disabled={loadingAction}
                readOnly={view === 'draw'}
                onSetResult={handleSetResult}
                onFlipColors={handleFlipColors}
              />
            ))}
          </div>
        ) : (
        <div className="flex flex-col gap-3">
          {activeRound.games.map((game) => (
            <PairingBoard
              key={game.id}
              game={game}
              disabled={view === 'draw' || loadingAction}
              onSetResult={handleSetResult}
              onFlipColors={handleFlipColors}
              pendingReport={pendingReports[game.id]}
              onResolveReport={handleResolveReport}
            />
          ))}
        </div>
        )
      )}

      {/* Confirmation Dialog: Undo Draw */}
      <Dialog open={confirmUndoOpen} onOpenChange={setConfirmUndoOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangleIcon className="size-5" />
              <DialogTitle>Undo Round {activeRound?.number} Draw?</DialogTitle>
            </div>
            <DialogDescription className="pt-2 text-sm leading-relaxed">
              Undoing the draw will delete all boards, pairings, and any entered results for{' '}
              <strong>Round {activeRound?.number}</strong>.
              {activeRound?.number === 1
                ? ' The tournament will return to Draft state so you can manage players and settings.'
                : ` The tournament will revert back to Round ${Number(activeRound?.number) - 1}.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button variant="outline" onClick={() => setConfirmUndoOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleUndoDraw} disabled={loadingAction}>
              {loadingAction && <Loader2Icon className="mr-2 size-4 animate-spin" />}
              Yes, Undo Draw
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog: Redo Draw */}
      <Dialog open={confirmRedoOpen} onOpenChange={setConfirmRedoOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2 text-primary">
              <RefreshCwIcon className="size-5" />
              <DialogTitle>Redo Round {activeRound?.number} Draw?</DialogTitle>
            </div>
            <DialogDescription className="pt-2 text-sm leading-relaxed">
              Results have already been recorded for some boards in Round {activeRound?.number}. Redoing
              the draw will re-pair the round using <strong>{formatMethodName(selectedPairingMethod)}</strong> and
              reset all results in this round.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button variant="outline" onClick={() => setConfirmRedoOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRedoDraw} disabled={loadingAction}>
              {loadingAction && <Loader2Icon className="mr-2 size-4 animate-spin" />}
              Yes, Redo Draw
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Manual Edit Matchups */}
      <Dialog open={editMatchupsOpen} onOpenChange={setEditMatchupsOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Round {activeRound?.number} Matchups</DialogTitle>
            <DialogDescription>
              Change White or Black players on any board. Leave Black empty for a bye.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            {(activeRound?.games || []).map((g) => {
              const playersList = (tournament.players || []) as Array<{
                id: string;
                name: string;
                rating: number | null;
                club: string | null;
              }>;
              const isSaving = editingBoardId === g.id;
              return (
                <div key={g.id} className="grid grid-cols-[64px_1fr_1fr] items-center gap-2 rounded-md border p-2">
                  <span className="text-xs font-medium text-muted-foreground">Bd {g.board}</span>
                  <select
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                    value={g.whiteId || ''}
                    disabled={isSaving}
                    onChange={async (e) => {
                      const nextWhite = e.target.value || null;
                      setEditingBoardId(g.id);
                      const res = await updateGameMatchupAction(g.id, nextWhite, g.blackId || null);
                      setEditingBoardId(null);
                      if (!res.success) {
                        notify({ title: 'Update Failed', message: res.error, color: 'red' });
                        return;
                      }
                      const wp = playersList.find((p) => p.id === nextWhite) || null;
                      setRounds((prev) =>
                        prev.map((r) =>
                          r.id === activeRound?.id
                            ? {
                                ...r,
                                games: r.games.map((gm) =>
                                  gm.id === g.id ? { ...gm, whiteId: nextWhite, whitePlayer: wp } : gm
                                ),
                              }
                            : r
                        )
                      );
                      router.refresh();
                    }}
                  >
                    <option value="">— Bye / Empty —</option>
                    {playersList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                    value={g.blackId || ''}
                    disabled={isSaving}
                    onChange={async (e) => {
                      const nextBlack = e.target.value || null;
                      setEditingBoardId(g.id);
                      const res = await updateGameMatchupAction(g.id, g.whiteId || null, nextBlack);
                      setEditingBoardId(null);
                      if (!res.success) {
                        notify({ title: 'Update Failed', message: res.error, color: 'red' });
                        return;
                      }
                      const bp = playersList.find((p) => p.id === nextBlack) || null;
                      setRounds((prev) =>
                        prev.map((r) =>
                          r.id === activeRound?.id
                            ? {
                                ...r,
                                games: r.games.map((gm) =>
                                  gm.id === g.id ? { ...gm, blackId: nextBlack, blackPlayer: bp } : gm
                                ),
                              }
                            : r
                        )
                      );
                      router.refresh();
                    }}
                  >
                    <option value="">— Bye / Empty —</option>
                    {playersList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditMatchupsOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
