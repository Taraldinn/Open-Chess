import { NextRequest, NextResponse } from 'next/server';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { isPublicHomepageEnabled } from '@/lib/tournament-settings';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import { generateTrf16Export } from '@/lib/exports/trf16';
import { generatePgnExport } from '@/lib/exports/pgn';
import type { PastGame, PlayerInfo } from '@/lib/formats';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const formatParam = request.nextUrl.searchParams.get('format') || 'csv';
  const tournament = await getTournamentBySlugAction(slug);

  if (!tournament) {
    return new NextResponse('Tournament not found', { status: 404 });
  }

  if (!isPublicHomepageEnabled(tournament) && !(await verifyUserIsTournamentAdmin(slug))) {
    return NextResponse.json(
      { error: 'Public homepage is not enabled for this tournament.' },
      { status: 403 }
    );
  }

  const players: PlayerInfo[] = (tournament.players || []).map((p: any) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
    fideId: p.fide_id,
    title: p.title,
    federation: p.federation,
    birthYear: p.birth_year,
  }));

  const games: PastGame[] = [];
  for (const r of tournament.rounds || []) {
    for (const g of r.games || []) {
      games.push({
        id: g.id,
        roundNumber: r.number,
        board: g.board,
        whiteId: g.white_id,
        blackId: g.black_id,
        result: g.result,
      });
    }
  }

  const standings = computeStandingsEngine({
    players,
    games,
    settings: tournament.settings,
  });

  if (formatParam === 'trf') {
    const trfContent = generateTrf16Export({
      tournamentName: tournament.name,
      venue: tournament.venue,
      startDate: tournament.start_date,
      timeControl: tournament.time_control,
      format: tournament.format,
      totalRounds: tournament.total_rounds,
      players,
      games,
      standings,
    });

    return new NextResponse(trfContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="${tournament.slug}.trf"`,
      },
    });
  }

  if (formatParam === 'pgn') {
    const pgnContent = generatePgnExport({
      tournamentName: tournament.name,
      venue: tournament.venue,
      startDate: tournament.start_date,
      players,
      games,
    });

    return new NextResponse(pgnContent, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-chess-pgn; charset=utf-8',
        'Content-Disposition': `attachment; filename="${tournament.slug}.pgn"`,
      },
    });
  }

  // Build CSV including all configured tiebreaks
  const configuredTieBreaks: string[] =
    tournament.settings?.tieBreaks && tournament.settings.tieBreaks.length > 0
      ? tournament.settings.tieBreaks
      : ['buchholz', 'sonneborn_berger'];

  const header = [
    'Rank',
    'Seed',
    'Title',
    'Name',
    'FIDE_ID',
    'Fed',
    'Rating',
    'Club',
    'Score',
    'Played',
    'Wins',
    'Draws',
    'Losses',
    ...configuredTieBreaks,
  ];

  const rows = standings.map((s) => {
    const player = players.find((p) => p.id === s.playerId);
    const seed = player?.seed ?? '';
    return [
      s.rank,
      seed,
      player?.title || '',
      `"${s.playerName.replace(/"/g, '""')}"`,
      player?.fideId || '',
      player?.federation || '',
      s.rating || '',
      `"${(s.club || '').replace(/"/g, '""')}"`,
      s.score,
      s.played,
      s.wins,
      s.draws,
      s.losses,
      ...configuredTieBreaks.map((tb) => {
        const val = s.tiebreaks?.[tb];
        return val !== undefined ? val : 0;
      }),
    ].join(',');
  });

  const csvContent = [header.join(','), ...rows].join('\n');

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="${tournament.slug}-standings.csv"`,
    },
  });
}
