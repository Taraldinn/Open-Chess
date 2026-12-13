import type { BuiltEmail } from './notice';
import type { GameResult } from '@/types/database';

export type RoundEmailKind = 'draw' | 'results';

export interface RoundEmailGame {
  board: number;
  whiteId: string | null;
  blackId: string | null;
  result: GameResult;
}

export interface StandingsTable {
  header: string[];
  rows: (string | number)[][];
}

export interface RoundEmailData {
  tournamentName: string;
  roundNumber: number;
  kind: RoundEmailKind;
  games: RoundEmailGame[];
  /** player id → "Name" or "Name (Team)" */
  labelById: Map<string, string>;
  standings: StandingsTable | null;
}

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Stored convention: black_forfeit_win means White wins (Black forfeited) and vice versa.
const SCORE: Partial<Record<GameResult, string>> = {
  white_win: '1-0',
  black_win: '0-1',
  draw: '½-½',
  black_forfeit_win: '1-0 (forfeit)',
  white_forfeit_win: '0-1 (forfeit)',
  double_forfeit: '0-0 (forfeit)',
};

function describeGame(game: RoundEmailGame, data: RoundEmailData): string[] {
  const name = (id: string | null) => (id ? (data.labelById.get(id) ?? 'Unknown') : 'Bye');
  const outcome =
    data.kind === 'results' ? (game.blackId ? (SCORE[game.result] ?? 'not played') : 'bye') : game.blackId ? 'vs' : '';
  return [String(game.board), name(game.whiteId), outcome, name(game.blackId)];
}

function personalLine(playerId: string, data: RoundEmailData): string {
  const game = data.games.find((g) => g.whiteId === playerId || g.blackId === playerId);
  if (!game) return `You are not on a board in Round ${data.roundNumber}.`;
  if (!game.blackId || !game.whiteId) return `You have a bye in Round ${data.roundNumber}.`;
  const isWhite = game.whiteId === playerId;
  const opponent = data.labelById.get(isWhite ? game.blackId : game.whiteId) ?? 'your opponent';
  const where = `Board ${game.board}, ${isWhite ? 'White' : 'Black'} against ${opponent}`;
  if (data.kind === 'draw') return `${where}.`;
  return `${where}: ${SCORE[game.result] ?? 'not played'} (White–Black).`;
}

function htmlTable(header: string[], rows: (string | number)[][]): string {
  const cell = (tag: 'th' | 'td', v: string | number) =>
    `<${tag} style="border:1px solid #ddd;padding:4px 8px;text-align:left">${esc(String(v))}</${tag}>`;
  return `<table style="border-collapse:collapse;font-size:13px"><tr>${header.map((h) => cell('th', h)).join('')}</tr>${rows
    .map((r) => `<tr>${r.map((v) => cell('td', v)).join('')}</tr>`)
    .join('')}</table>`;
}

const textTable = (header: string[], rows: (string | number)[][]) =>
  [header, ...rows].map((r) => r.join(' | ')).join('\n');

export function buildRoundEmail(
  data: RoundEmailData,
  player: { id: string; name: string; portalUrl: string | null }
): BuiltEmail {
  const title = `Round ${data.roundNumber} ${data.kind === 'draw' ? 'draw' : 'results and standings'}`;
  const header = ['Board', 'White', data.kind === 'draw' ? '' : 'Result', 'Black'];
  const rows = [...data.games].sort((a, b) => a.board - b.board).map((g) => describeGame(g, data));
  const line = personalLine(player.id, data);

  const html = `<div style="font-family:system-ui,sans-serif;max-width:640px">
<p style="color:#666;font-size:13px;margin:0 0 4px">${esc(data.tournamentName)}</p>
<h2 style="margin:0 0 12px">${esc(title)}</h2>
<p>Hi ${esc(player.name)},</p>
<p><strong>${esc(line)}</strong></p>
${htmlTable(header, rows)}
${data.standings ? `<h3>Standings after Round ${data.roundNumber}</h3>${htmlTable(data.standings.header, data.standings.rows)}` : ''}
${player.portalUrl ? `<p><a href="${esc(player.portalUrl)}">Open your private tournament page</a></p>` : ''}
</div>`;

  const text = [
    data.tournamentName,
    title,
    '',
    `Hi ${player.name},`,
    line,
    '',
    textTable(header, rows),
    data.standings ? `\nStandings after Round ${data.roundNumber}\n${textTable(data.standings.header, data.standings.rows)}` : '',
    player.portalUrl ? `\nOpen your private tournament page: ${player.portalUrl}` : '',
  ]
    .join('\n')
    .trim();

  return { subject: `${data.tournamentName}: ${title}`.replace(/[\r\n]+/g, ' '), html, text };
}
