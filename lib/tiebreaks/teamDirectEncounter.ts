/**
 * Direct Encounter for team events, after FIDE C.07 Art. 6 and 13.3.
 *
 * It ranks a group of teams that are level so far, using only the matches they
 * played against each other:
 * - 6.1: a pair that met more than once counts the average of those matches.
 * - 6.2: when every pair met, the separate standings rank the group; a subset
 *   still level is ranked again on its own.
 * - 6.3: when some pairs did not meet, a team is ranked first only if it stays
 *   alone on top whatever the missing matches would have given; then second,
 *   and so on. The rest are ranked again on their own.
 * - 13.3.1: match points first; if that breaks no tie, game points.
 */

/** One team match: game points each side scored. */
export interface TeamEncounter {
  teamA: string;
  teamB: string;
  ptsA: number;
  ptsB: number;
}

type Scorer = (own: number, other: number) => number;

/** Match points from one match: 2 for a win, 1 for a draw. */
const matchPointScore: Scorer = (own, other) => (own > other ? 2 : own === other ? 1 : 0);
const gamePointScore: Scorer = (own) => own;

interface Separate {
  /** Average score against each opponent in the group that was met. */
  vs: Map<string, Map<string, number>>;
  /** The most one match can be worth under this scoring. */
  maxPerMatch: number;
}

function separateStandings(group: string[], encounters: TeamEncounter[], score: Scorer, maxPerMatch: number): Separate {
  const inGroup = new Set(group);
  const sums = new Map<string, Map<string, { total: number; n: number }>>();
  const add = (team: string, opp: string, value: number) => {
    const byOpp = sums.get(team) ?? new Map();
    const cur = byOpp.get(opp) ?? { total: 0, n: 0 };
    byOpp.set(opp, { total: cur.total + value, n: cur.n + 1 });
    sums.set(team, byOpp);
  };
  for (const e of encounters) {
    if (!inGroup.has(e.teamA) || !inGroup.has(e.teamB) || e.teamA === e.teamB) continue;
    add(e.teamA, e.teamB, score(e.ptsA, e.ptsB));
    add(e.teamB, e.teamA, score(e.ptsB, e.ptsA));
  }
  const vs = new Map<string, Map<string, number>>();
  for (const team of group) {
    const avg = new Map<string, number>();
    for (const [opp, { total, n }] of sums.get(team) ?? []) avg.set(opp, total / n);
    vs.set(team, avg);
  }
  return { vs, maxPerMatch };
}

/** Ranks `group` into classes, best first; teams in one class stay level. */
function rankWith(group: string[], sep: Separate): string[][] {
  if (group.length <= 1) return [group];

  const pts = (team: string, among: string[]) =>
    among.reduce((sum, opp) => sum + (opp === team ? 0 : (sep.vs.get(team)!.get(opp) ?? 0)), 0);
  const missing = (team: string, among: string[]) =>
    among.filter((opp) => opp !== team && !sep.vs.get(team)!.has(opp)).length;

  const allMet = group.every((t) => missing(t, group) === 0);

  if (allMet) {
    // 6.2: separate standings decide; each level subset is ranked again on its own.
    const byPts = new Map<number, string[]>();
    for (const t of group) {
      const p = pts(t, group);
      byPts.set(p, [...(byPts.get(p) ?? []), t]);
    }
    if (byPts.size === 1) return [group];
    return Array.from(byPts.entries())
      .sort((a, b) => b[0] - a[0])
      .flatMap(([, subset]) => rankWith(subset, sep));
  }

  // 6.3: take off the top whoever is first whatever the missing matches would give.
  const classes: string[][] = [];
  let rest = [...group];
  while (rest.length > 1) {
    const top = rest.find((t) => {
      const worst = pts(t, rest); // its missing matches all lost
      return rest.every((o) => o === t || worst > pts(o, rest) + missing(o, rest) * sep.maxPerMatch);
    });
    if (!top) break;
    classes.push([top]);
    rest = rest.filter((t) => t !== top);
  }
  if (rest.length === 0) return classes;
  if (rest.length === group.length) return [group]; // nobody could be separated
  return [...classes, ...rankWith(rest, sep)];
}

/**
 * Direct Encounter ranking of a level group.
 * Returns each team's class, 0 for the best; teams with the same class stay level.
 */
export function teamDirectEncounterClasses(group: string[], encounters: TeamEncounter[]): Map<string, number> {
  const maxGame = Math.max(0, ...encounters.map((e) => e.ptsA + e.ptsB));
  let classes = rankWith(group, separateStandings(group, encounters, matchPointScore, 2));
  if (classes.length === 1) {
    classes = rankWith(group, separateStandings(group, encounters, gamePointScore, maxGame));
  }
  const out = new Map<string, number>();
  classes.forEach((members, idx) => members.forEach((t) => out.set(t, idx)));
  return out;
}

/** Match points a team scored against the rest of the group: the figure shown in the DE column. */
export function teamDirectEncounterPoints(team: string, group: string[], encounters: TeamEncounter[]): number {
  if (group.length <= 1) return 0;
  const sep = separateStandings(group, encounters, matchPointScore, 2);
  let sum = 0;
  for (const v of sep.vs.get(team)?.values() ?? []) sum += v;
  return sum;
}
