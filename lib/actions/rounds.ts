'use server';

import { createClient } from '@/lib/supabase/server';
import { getFormatEngine, PairingContext, PastGame, PlayerInfo, TeamInfo } from '@/lib/formats';
import { applyRoundAvailability } from '@/lib/availability';
import type { GameResult, RoundStatus, TournamentStatus } from '@/types/database';
import { assertTournamentAdmin } from './authGuards';
import { notifyRoundPairings } from '@/lib/notifications/dispatch';
import { sendRoundEmails, type RoundEmailSummary } from '@/lib/notifications/roundEmail';
import type { RoundEmailKind } from '@/lib/email/round';

export async function startTournamentAction(
  tournamentId: string,
  options?: { pairingMethod?: string; onlyCheckedIn?: boolean }
) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  // Fetch tournament
  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('*')
    .eq('id', tournamentId)
    .single();

  if (tErr || !tournament) throw new Error('Tournament not found');
  const t = tournament as any;

  // Round 1 must be generated only once; a second draw would duplicate it.
  const { count: existingRounds } = await supabase
    .from('rounds')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId);
  if ((existingRounds ?? 0) > 0) {
    throw new Error('Round 1 already exists. Use the round controls to redo or undo the draw.');
  }

  // Fetch active players
  const { data: players, error: pErr } = await supabase
    .from('players')
    .select('*')
    .eq('tournament_id', tournamentId)
    .eq('status', 'active')
    .order('seed', { ascending: true });

  if (pErr || !players || players.length < 2) {
    throw new Error('At least 2 active players are required to start the tournament.');
  }

  const checkedInIds = new Set<string>(t.settings?.checkedInPlayerIds || []);
  let playerInfos: PlayerInfo[] = (players as any[]).map((p) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
    checkedIn: Boolean(p.checked_in || checkedInIds.has(p.id)),
    teamId: p.team_id,
    teamRole: p.team_role,
  }));

  const { data: rawTeams } = await supabase
    .from('teams')
    .select('id, name, seed, status')
    .eq('tournament_id', tournamentId)
    .order('seed', { ascending: true });

  const teamInfos: TeamInfo[] = ((rawTeams as any[]) || []).map((tm) => ({
    id: tm.id,
    name: tm.name,
    seed: tm.seed,
    status: tm.status || 'active',
  }));

  const method = options?.pairingMethod || t.settings?.roundPairingMethods?.['1'] || t.format;
  const engine = getFormatEngine(method);

  playerInfos = applyRoundAvailability(playerInfos, t.settings, 1, method);

  const pairingCtx: PairingContext = {
    tournamentId: t.id,
    roundNumber: 1,
    players: playerInfos,
    pastGames: [],
    settings: t.settings,
    pairingMethod: method,
    onlyCheckedIn: options?.onlyCheckedIn ?? t.settings?.requireCheckIn,
    teams: teamInfos,
  };

  const pairingResult = engine.generateRound(pairingCtx);
  if (pairingResult.boards.length === 0) {
    throw new Error(pairingResult.warnings?.[0] || 'Could not generate pairings for Round 1.');
  }

  // 1. Insert Round 1
  const roundInsertData: Record<string, any> = {
    tournament_id: tournamentId,
    number: 1,
    status: 'draft',
    pairing_method: method,
  };

  const { data: round, error: rErr } = await supabase
    .from('rounds')
    .insert(roundInsertData as any)
    .select()
    .single();

  if (rErr || !round) throw new Error(rErr?.message || 'Failed to create Round 1');

  // 2. Insert Games
  const gamesToInsert = pairingResult.boards.map((b) => ({
    tournament_id: tournamentId,
    round_id: (round as any).id,
    board: b.board,
    white_id: b.whiteId,
    black_id: b.blackId,
    result: (b.isBye ? 'bye' : 'unplayed') as GameResult,
  }));

  const { error: gErr } = await supabase.from('games').insert(gamesToInsert as any);
  if (gErr) throw new Error(gErr.message);

  // 3. Update tournament status & settings with round pairing method
  const currentSettings = t.settings || {};
  const roundPairingMethods = { ...(currentSettings.roundPairingMethods || {}), '1': method };

  await supabase
    .from('tournaments')
    .update({
      status: 'running' as TournamentStatus,
      current_round: 1,
      settings: {
        ...currentSettings,
        roundPairingMethods,
      },
    } as any)
    .eq('id', tournamentId);

  return { success: true, roundNumber: 1, method };
}

export async function publishRoundAction(roundId: string) {
  const supabase = (await createClient()) as any;

  // Retrieve tournament_id, number, and status for authorization and notification
  const { data: round, error: fetchErr } = await supabase
    .from('rounds')
    .select('id, tournament_id, number, status')
    .eq('id', roundId)
    .single();

  if (fetchErr || !round) {
    throw new Error('Round not found');
  }

  await assertTournamentAdmin(round.tournament_id);

  const { error } = await supabase
    .from('rounds')
    .update({ status: 'published' as RoundStatus })
    .eq('id', roundId);

  if (error) throw new Error(error.message);
  let email: RoundEmailSummary | null = null;

  if (round.status === 'draft') {
    try {
      await notifyRoundPairings(round.tournament_id, round.number);
    } catch (err) {
      console.warn(`Failed to send Round ${round.number} pairing notifications:`, err);
    }
    email = await autoEmail(supabase, round.tournament_id, round.number, 'draw');
  }

  return { success: true, email };
}

export async function generateNextRoundAction(
  tournamentId: string,
  options?: { pairingMethod?: string }
) {
  await assertTournamentAdmin(tournamentId);
  try {
  const supabase = (await createClient()) as any;

  // Fetch tournament
  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('*')
    .eq('id', tournamentId)
    .single();

  if (tErr || !tournament) throw new Error('Tournament not found');
  const t = tournament as any;

  const nextRoundNumber = t.current_round + 1;
  if (nextRoundNumber > t.total_rounds) {
    // Finish tournament: the last round must be fully played first.
    const { data: lastRound } = await supabase
      .from('rounds')
      .select('id, status')
      .eq('tournament_id', tournamentId)
      .eq('number', t.current_round)
      .maybeSingle();
    if (lastRound) {
      const { count: open } = await supabase
        .from('games')
        .select('id', { count: 'exact', head: true })
        .eq('round_id', (lastRound as any).id)
        .eq('result', 'unplayed');
      if ((open ?? 0) > 0) {
        return {
          success: false as const,
          error: `Cannot finish: all results in Round ${t.current_round} must be entered first.`,
        };
      }
      await supabase
        .from('rounds')
        .update({ status: 'completed' as RoundStatus } as any)
        .eq('id', (lastRound as any).id);
    }
    const { error: finErr } = await supabase
      .from('tournaments')
      .update({ status: 'finished' as TournamentStatus } as any)
      .eq('id', tournamentId);
    if (finErr) throw new Error(finErr.message);
    const email =
      lastRound && (lastRound as any).status !== 'completed'
        ? await autoEmail(supabase, tournamentId, t.current_round, 'results', t.settings)
        : null;
    return { success: true, finished: true, email };
  }

  // Fetch all past games
  const { data: rawGames, error: gErr } = await supabase
    .from('games')
    .select('*, rounds!inner(number)')
    .eq('tournament_id', tournamentId);

  if (gErr) throw new Error(gErr.message);

  // Check if current round has unplayed games
  const unplayedInCurrent = ((rawGames as any[]) || []).filter(
    (g: any) => g.rounds.number === t.current_round && g.result === 'unplayed'
  );

  if (unplayedInCurrent.length > 0) {
    return {
      success: false as const,
      error: `Cannot generate Round ${nextRoundNumber}: all results in Round ${t.current_round} must be entered first.`,
    };
  }

  const { data: previousRound } = await supabase
    .from('rounds')
    .select('status')
    .eq('tournament_id', tournamentId)
    .eq('number', t.current_round)
    .maybeSingle();

  // Mark previous round as completed
  await supabase
    .from('rounds')
    .update({ status: 'completed' as RoundStatus } as any)
    .eq('tournament_id', tournamentId)
    .eq('number', t.current_round);

  const resultsEmail =
    previousRound && (previousRound as any).status !== 'completed'
      ? await autoEmail(supabase, tournamentId, t.current_round, 'results', t.settings)
      : null;

  // Fetch active players
  const { data: players, error: pErr } = await supabase
    .from('players')
    .select('*')
    .eq('tournament_id', tournamentId);

  if (pErr || !players) throw new Error('Failed to load players');

  const checkedInIds = new Set<string>(t.settings?.checkedInPlayerIds || []);
  let playerInfos: PlayerInfo[] = (players as any[]).map((p: any) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
    checkedIn: Boolean(p.checked_in || checkedInIds.has(p.id)),
    withdrawnAfterRound: p.withdrawn_after_round,
    teamId: p.team_id,
    teamRole: p.team_role,
  }));

  const { data: rawTeams } = await supabase
    .from('teams')
    .select('id, name, seed, status')
    .eq('tournament_id', tournamentId)
    .order('seed', { ascending: true });

  const teamInfos: TeamInfo[] = ((rawTeams as any[]) || []).map((tm) => ({
    id: tm.id,
    name: tm.name,
    seed: tm.seed,
    status: tm.status || 'active',
  }));

  const pastGames: PastGame[] = ((rawGames as any[]) || []).map((g: any) => ({
    id: g.id,
    roundNumber: g.rounds.number,
    board: g.board,
    whiteId: g.whiteId || g.white_id,
    blackId: g.blackId || g.black_id,
    result: g.result as GameResult,
  }));

  // Determine round pairing method
  const method =
    options?.pairingMethod ||
    t.settings?.roundPairingMethods?.[String(nextRoundNumber)] ||
    t.format;

  const engine = getFormatEngine(method);
  playerInfos = applyRoundAvailability(playerInfos, t.settings, nextRoundNumber, method);

  const pairingCtx: PairingContext = {
    tournamentId: t.id,
    roundNumber: nextRoundNumber,
    players: playerInfos,
    pastGames,
    settings: t.settings,
    pairingMethod: method,
    onlyCheckedIn: t.settings?.requireCheckIn,
    teams: teamInfos,
  };

  const pairingResult = engine.generateRound(pairingCtx);
  if (pairingResult.boards.length === 0) {
    throw new Error(
      pairingResult.warnings?.[0] || `Unable to generate pairings for Round ${nextRoundNumber}.`
    );
  }

  // Insert new round
  const roundInsertData: Record<string, any> = {
    tournament_id: tournamentId,
    number: nextRoundNumber,
    status: 'draft',
    pairing_method: method,
  };

  const { data: newRound, error: nrErr } = await supabase
    .from('rounds')
    .insert(roundInsertData as any)
    .select()
    .single();

  if (nrErr || !newRound) throw new Error(nrErr?.message || 'Failed to create new round');

  // Insert new games
  const gamesToInsert = pairingResult.boards.map((b) => ({
    tournament_id: tournamentId,
    round_id: (newRound as any).id,
    board: b.board,
    white_id: b.whiteId,
    black_id: b.blackId,
    result: (b.isBye ? 'bye' : 'unplayed') as GameResult,
  }));

  const { error: insErr } = await supabase.from('games').insert(gamesToInsert as any);
  if (insErr) throw new Error(insErr.message);

  // Update current round in tournament and persist roundPairingMethods
  const currentSettings = t.settings || {};
  const roundPairingMethods = {
    ...(currentSettings.roundPairingMethods || {}),
    [String(nextRoundNumber)]: method,
  };

  await supabase
    .from('tournaments')
    .update({
      current_round: nextRoundNumber,
      settings: {
        ...currentSettings,
        roundPairingMethods,
      },
    } as any)
    .eq('id', tournamentId);

  return {
    success: true,
    email: resultsEmail,
    roundNumber: nextRoundNumber,
    pairingMethod: method,
    warnings: pairingResult.warnings,
  };
  } catch (err: any) {
    console.error('generateNextRoundAction error:', err);
    return {
      success: false as const,
      error: err?.message || 'Failed to generate next round',
    };
  }
}

/** A draw can be undone or redone only while its round is still being played. */
async function assertDrawEditable(supabase: any, t: any, round: any) {
  if (t.status === 'finished') {
    throw new Error('The tournament is finished. Its draws can no longer be changed.');
  }
  if (round?.status === 'completed') {
    throw new Error(`Round ${round.number} is completed. Its draw can no longer be changed.`);
  }
  if (round?.id) {
    const { count: open } = await supabase
      .from('games')
      .select('id', { count: 'exact', head: true })
      .eq('round_id', round.id)
      .eq('result', 'unplayed');
    const { count: total } = await supabase
      .from('games')
      .select('id', { count: 'exact', head: true })
      .eq('round_id', round.id);
    if ((total ?? 0) > 0 && (open ?? 0) === 0) {
      throw new Error(`All results in Round ${round.number} are entered. Its draw can no longer be changed.`);
    }
  }
}

export async function undoDrawAction(tournamentId: string) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  // Fetch tournament
  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('*')
    .eq('id', tournamentId)
    .single();

  if (tErr || !tournament) throw new Error('Tournament not found');
  const t = tournament as any;

  if (t.current_round === 0) {
    throw new Error('No rounds have been drawn yet to undo.');
  }

  const targetRoundNum = t.current_round;

  // Fetch current round record
  const { data: targetRound, error: rErr } = await supabase
    .from('rounds')
    .select('*')
    .eq('tournament_id', tournamentId)
    .eq('number', targetRoundNum)
    .single();

  await assertDrawEditable(supabase, t, targetRound);

  if (targetRound) {
    const { data: drawn } = await supabase.from('games').select('id').eq('round_id', targetRound.id);

    // 1. Delete all games in current round
    const { error: gamesError } = await supabase.from('games').delete().eq('round_id', targetRound.id);
    if (gamesError) throw new Error(gamesError.message);
    // 2. Delete the round itself
    const { error: roundError } = await supabase.from('rounds').delete().eq('id', targetRound.id);
    if (roundError) throw new Error(roundError.message);

    // 3. Forget what was stored about this draw. Player availability is the organizer's input and stays.
    const settings = { ...(t.settings || {}) };
    const methods = { ...(settings.roundPairingMethods || {}) };
    delete methods[String(targetRoundNum)];
    const reports = { ...(settings.pendingResultReports || {}) };
    for (const game of (drawn as any[]) || []) delete reports[game.id];
    const { error: settingsError } = await supabase
      .from('tournaments')
      .update({ settings: { ...settings, roundPairingMethods: methods, pendingResultReports: reports } } as any)
      .eq('id', tournamentId);
    if (settingsError) throw new Error(settingsError.message);
  }

  // 3. If Round 1 was undone: revert tournament to 'draft', current_round = 0
  if (targetRoundNum === 1) {
    await supabase
      .from('tournaments')
      .update({
        status: 'draft' as TournamentStatus,
        current_round: 0,
      } as any)
      .eq('id', tournamentId);

    return { success: true, newCurrentRound: 0, status: 'draft' };
  }

  // If Round N (N > 1) was undone: set current_round = N - 1, and reopen previous round as 'published'
  const prevRoundNum = targetRoundNum - 1;
  await supabase
    .from('rounds')
    .update({ status: 'published' as RoundStatus } as any)
    .eq('tournament_id', tournamentId)
    .eq('number', prevRoundNum);

  await supabase
    .from('tournaments')
    .update({
      status: 'running' as TournamentStatus,
      current_round: prevRoundNum,
    } as any)
    .eq('id', tournamentId);

  return { success: true, newCurrentRound: prevRoundNum, status: 'running' };
}

export async function redoDrawAction(
  tournamentId: string,
  options?: { roundNumber?: number; pairingMethod?: string }
) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  // Fetch tournament
  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('*')
    .eq('id', tournamentId)
    .single();

  if (tErr || !tournament) throw new Error('Tournament not found');
  const t = tournament as any;

  const targetRoundNum = options?.roundNumber || t.current_round;
  if (targetRoundNum < 1) {
    throw new Error('Tournament has not started. Please generate Round 1 first.');
  }

  // Fetch the target round
  const { data: round, error: rErr } = await supabase
    .from('rounds')
    .select('*')
    .eq('tournament_id', tournamentId)
    .eq('number', targetRoundNum)
    .single();

  if (rErr || !round) {
    throw new Error(`Round ${targetRoundNum} not found.`);
  }

  await assertDrawEditable(supabase, t, round);

  // Fetch all past games from rounds prior to targetRoundNum
  const { data: rawGames } = await supabase
    .from('games')
    .select('*, rounds!inner(number)')
    .eq('tournament_id', tournamentId)
    .lt('rounds.number', targetRoundNum);

  // Fetch active players
  const { data: players } = await supabase
    .from('players')
    .select('*')
    .eq('tournament_id', tournamentId);

  if (!players || players.length < 2) {
    throw new Error('At least 2 active players are required to generate pairings.');
  }

  const checkedInIds = new Set<string>(t.settings?.checkedInPlayerIds || []);
  let playerInfos: PlayerInfo[] = (players as any[]).map((p: any) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
    checkedIn: Boolean(p.checked_in || checkedInIds.has(p.id)),
    withdrawnAfterRound: p.withdrawn_after_round,
    teamId: p.team_id,
    teamRole: p.team_role,
  }));

  const { data: rawTeams } = await supabase
    .from('teams')
    .select('id, name, seed, status')
    .eq('tournament_id', tournamentId)
    .order('seed', { ascending: true });

  const teamInfos: TeamInfo[] = ((rawTeams as any[]) || []).map((tm) => ({
    id: tm.id,
    name: tm.name,
    seed: tm.seed,
    status: tm.status || 'active',
  }));

  const pastGames: PastGame[] = ((rawGames as any[]) || []).map((g: any) => ({
    id: g.id,
    roundNumber: g.rounds.number,
    board: g.board,
    whiteId: g.whiteId || g.white_id,
    blackId: g.blackId || g.black_id,
    result: g.result as GameResult,
  }));

  const method =
    options?.pairingMethod ||
    round.pairing_method ||
    t.settings?.roundPairingMethods?.[String(targetRoundNum)] ||
    t.format;

  const engine = getFormatEngine(method);
  playerInfos = applyRoundAvailability(playerInfos, t.settings, targetRoundNum, method);

  const { data: currentGames } = await supabase
    .from('games')
    .select('board, white_id, black_id')
    .eq('round_id', round.id);

  const pairingCtx: PairingContext = {
    tournamentId: t.id,
    roundNumber: targetRoundNum,
    players: playerInfos,
    pastGames,
    settings: t.settings,
    pairingMethod: method,
    onlyCheckedIn: t.settings?.requireCheckIn,
    teams: teamInfos,
    replacedBoards: ((currentGames as any[]) || []).map((g) => ({
      board: g.board,
      whiteId: g.white_id,
      blackId: g.black_id,
    })),
  };

  const pairingResult = engine.generateRound(pairingCtx);
  if (pairingResult.boards.length === 0) {
    throw new Error(pairingResult.warnings?.[0] || 'Unable to generate pairings.');
  }

  // 1. Delete existing games in this round
  await supabase.from('games').delete().eq('round_id', round.id);

  // 2. Insert new games
  const gamesToInsert = pairingResult.boards.map((b) => ({
    tournament_id: tournamentId,
    round_id: round.id,
    board: b.board,
    white_id: b.whiteId,
    black_id: b.blackId,
    result: (b.isBye ? 'bye' : 'unplayed') as GameResult,
  }));

  const { error: insErr } = await supabase.from('games').insert(gamesToInsert as any);
  if (insErr) throw new Error(insErr.message);

  // 3. Update pairing_method on round and settings
  try {
    await supabase.from('rounds').update({ pairing_method: method }).eq('id', round.id);
  } catch (err: any) {
    console.warn('Could not update rounds.pairing_method:', err.message);
  }

  const currentSettings = t.settings || {};
  const roundPairingMethods = {
    ...(currentSettings.roundPairingMethods || {}),
    [String(targetRoundNum)]: method,
  };

  await supabase
    .from('tournaments')
    .update({
      settings: {
        ...currentSettings,
        roundPairingMethods,
      },
    } as any)
    .eq('id', tournamentId);

  if (round.status === 'published') {
    try {
      await notifyRoundPairings(tournamentId, targetRoundNum);
    } catch (err) {
      console.warn(`Failed to send Round ${targetRoundNum} pairing notifications:`, err);
    }
    // The released draw changed, so players get the new one.
    await autoEmail(supabase, tournamentId, targetRoundNum, 'draw', currentSettings);
  }

  return {
    success: true,
    roundNumber: targetRoundNum,
    pairingMethod: method,
    warnings: pairingResult.warnings,
  };
}

export async function setGameResultAction(gameId: string, result: GameResult) {
  const supabase = (await createClient()) as any;

  // Retrieve tournament_id for authorization
  const { data: game, error: fetchErr } = await supabase
    .from('games')
    .select('tournament_id')
    .eq('id', gameId)
    .single();

  if (fetchErr || !game) {
    throw new Error('Game not found');
  }

  await assertTournamentAdmin(game.tournament_id);

  const { error } = await supabase
    .from('games')
    .update({
      result,
      played_at: new Date().toISOString(),
    } as any)
    .eq('id', gameId);

  if (error) throw new Error(error.message);
  return { success: true };
}

export async function flipBoardColorsAction(gameId: string) {
  const supabase = (await createClient()) as any;
  const { data: game, error: fetchErr } = await supabase
    .from('games')
    .select('id, tournament_id, white_id, black_id')
    .eq('id', gameId)
    .single();

  if (fetchErr || !game) throw new Error('Game not found');
  await assertTournamentAdmin(game.tournament_id);

  if (!game.white_id || !game.black_id) {
    throw new Error('Cannot flip colors on a bye board.');
  }

  const { error } = await supabase
    .from('games')
    .update({ white_id: game.black_id, black_id: game.white_id } as any)
    .eq('id', gameId);

  if (error) throw new Error(error.message);
  return { success: true };
}

export async function swapBoardPlayersAction(
  gameAId: string,
  sideA: 'white' | 'black',
  gameBId: string,
  sideB: 'white' | 'black'
) {
  const supabase = (await createClient()) as any;
  const { data: games, error: fetchErr } = await supabase
    .from('games')
    .select('id, tournament_id, round_id, white_id, black_id')
    .in('id', [gameAId, gameBId]);

  if (fetchErr || !games || games.length !== 2) {
    throw new Error('Both boards must exist to swap players.');
  }

  const gA = games.find((g: any) => g.id === gameAId);
  const gB = games.find((g: any) => g.id === gameBId);
  if (!gA || !gB || gA.round_id !== gB.round_id) {
    throw new Error('Swapped boards must belong to the same round.');
  }

  await assertTournamentAdmin(gA.tournament_id);

  const colA = sideA === 'white' ? 'white_id' : 'black_id';
  const colB = sideB === 'white' ? 'white_id' : 'black_id';
  const playerA = gA[colA];
  const playerB = gB[colB];

  const { error: errA } = await supabase
    .from('games')
    .update({ [colA]: playerB } as any)
    .eq('id', gameAId);
  if (errA) throw new Error(errA.message);

  const { error: errB } = await supabase
    .from('games')
    .update({ [colB]: playerA } as any)
    .eq('id', gameBId);
  if (errB) throw new Error(errB.message);

  return { success: true };
}

export async function updateGameMatchupAction(
  gameId: string,
  whiteId: string | null,
  blackId: string | null
) {
  const supabase = (await createClient()) as any;
  const { data: game, error: fetchErr } = await supabase
    .from('games')
    .select('id, tournament_id')
    .eq('id', gameId)
    .single();

  if (fetchErr || !game) {
    return { success: false as const, error: 'Game not found.' };
  }

  await assertTournamentAdmin(game.tournament_id);

  if (whiteId && blackId && whiteId === blackId) {
    return { success: false as const, error: 'White and Black cannot be the same player.' };
  }

  const isBye = !whiteId || !blackId;
  const { error: upErr } = await supabase
    .from('games')
    .update({
      white_id: whiteId,
      black_id: blackId,
      ...(isBye ? { result: 'bye' } : {}),
    } as any)
    .eq('id', gameId);

  if (upErr) {
    return { success: false as const, error: upErr.message };
  }

  return { success: true as const };
}

export async function submitPlayerResultReportAction(
  tournamentId: string,
  gameId: string,
  result: 'white_win' | 'draw' | 'black_win'
) {
  if (result !== 'white_win' && result !== 'draw' && result !== 'black_win') {
    throw new Error('Invalid result.');
  }

  const supabase = (await createClient()) as any;
  const { data: game, error: gErr } = await supabase
    .from('games')
    .select('id, tournament_id, result, rounds!inner(status)')
    .eq('id', gameId)
    .eq('tournament_id', tournamentId)
    .single();

  if (gErr || !game) throw new Error('Game not found.');
  if (game.rounds?.status !== 'published') {
    throw new Error('Results can only be reported for published rounds.');
  }
  if (game.result !== 'unplayed') {
    throw new Error('This board already has an official result.');
  }

  const { data: t, error: tErr } = await supabase
    .from('tournaments')
    .select('settings')
    .eq('id', tournamentId)
    .single();
  if (tErr || !t) throw new Error('Tournament not found.');

  const settings = (t.settings || {}) as Record<string, any>;
  const pendingResultReports = {
    ...(settings.pendingResultReports || {}),
    [gameId]: {
      gameId,
      result,
      reportedAt: new Date().toISOString(),
    },
  };

  const { error: updErr } = await supabase
    .from('tournaments')
    .update({ settings: { ...settings, pendingResultReports } } as any)
    .eq('id', tournamentId);

  if (updErr) throw new Error(updErr.message);
  return { success: true };
}

export async function resolvePlayerResultReportAction(
  tournamentId: string,
  gameId: string,
  decision: 'approve' | 'dismiss'
) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { data: t, error: tErr } = await supabase
    .from('tournaments')
    .select('settings')
    .eq('id', tournamentId)
    .single();
  if (tErr || !t) throw new Error('Tournament not found.');

  const settings = (t.settings || {}) as Record<string, any>;
  const pendingResultReports = { ...(settings.pendingResultReports || {}) };
  const report = pendingResultReports[gameId];

  if (decision === 'approve' && report?.result) {
    const { error: gErr } = await supabase
      .from('games')
      .update({
        result: report.result,
        played_at: new Date().toISOString(),
      } as any)
      .eq('id', gameId)
      .eq('tournament_id', tournamentId);
    if (gErr) throw new Error(gErr.message);
  }

  delete pendingResultReports[gameId];
  const { error: updErr } = await supabase
    .from('tournaments')
    .update({ settings: { ...settings, pendingResultReports } } as any)
    .eq('id', tournamentId);
  if (updErr) throw new Error(updErr.message);

  return { success: true, approvedResult: decision === 'approve' ? report?.result : null };
}

/** Saves who is away for a round. Draws made afterwards leave them out. */
export async function setRoundAvailabilityAction(tournamentId: string, roundNumber: number, awayIds: string[]) {
  const { tournament } = await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  if (!Number.isInteger(roundNumber) || roundNumber < 1) throw new Error('Invalid round number.');

  const { data: round } = await supabase
    .from('rounds')
    .select('status')
    .eq('tournament_id', tournamentId)
    .eq('number', roundNumber)
    .maybeSingle();
  if ((round as any)?.status === 'completed') {
    throw new Error(`Round ${roundNumber} is completed. Its availability can no longer be changed.`);
  }

  const settings = ((tournament as any).settings || {}) as any;
  const { error } = await supabase
    .from('tournaments')
    .update({
      settings: {
        ...settings,
        roundUnavailable: { ...(settings.roundUnavailable || {}), [String(roundNumber)]: awayIds },
      },
    } as any)
    .eq('id', tournamentId);
  if (error) throw new Error(error.message);
  return { success: true };
}

/** Emails are manual by default: this sends only if the organizer switched automatic emails on. */
async function autoEmail(
  supabase: any,
  tournamentId: string,
  roundNumber: number,
  kind: RoundEmailKind,
  settings?: any
): Promise<RoundEmailSummary | null> {
  let current = settings;
  if (current === undefined) {
    const { data } = await supabase.from('tournaments').select('settings').eq('id', tournamentId).single();
    current = data?.settings;
  }
  if (current?.autoRoundEmails !== true) return null;
  return sendRoundEmails(supabase, tournamentId, roundNumber, kind);
}

/** Manual send or resend from the round screen. */
export async function sendRoundEmailsAction(tournamentId: string, roundNumber: number, kind: RoundEmailKind) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;
  const { data: round, error } = await supabase
    .from('rounds')
    .select('status')
    .eq('tournament_id', tournamentId)
    .eq('number', roundNumber)
    .single();
  if (error || !round) throw new Error('Round not found');
  if (round.status === 'draft') throw new Error('Publish the draw before emailing it.');
  return sendRoundEmails(supabase, tournamentId, roundNumber, kind);
}

export async function setAutoRoundEmailsAction(tournamentId: string, enabled: boolean) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;
  const { data, error } = await supabase.from('tournaments').select('settings').eq('id', tournamentId).single();
  if (error) throw new Error(error.message);
  const { error: upErr } = await supabase
    .from('tournaments')
    .update({ settings: { ...(data?.settings || {}), autoRoundEmails: enabled === true } } as any)
    .eq('id', tournamentId);
  if (upErr) throw new Error(upErr.message);
  return { success: true };
}
