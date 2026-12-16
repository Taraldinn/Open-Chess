import type { TieBreakType } from '../../types/database';

export const TIEBREAK_META: Record<TieBreakType, { label: string; decimals: number }> = {
  buchholz: { label: 'Buchholz', decimals: 1 },
  buchholz_cut1: { label: 'BH-C1', decimals: 1 },
  buchholz_cut2: { label: 'BH-C2', decimals: 1 },
  median_buchholz: { label: 'BH-M', decimals: 1 },
  sonneborn_berger: { label: 'S-B', decimals: 2 },
  wins: { label: 'Wins', decimals: 0 },
  direct_encounter: { label: 'DE', decimals: 1 },
  progressive: { label: 'Prog', decimals: 1 },
  koya: { label: 'Koya', decimals: 1 },
  games_with_black: { label: 'Black', decimals: 0 },
  aroc: { label: 'AROC', decimals: 0 },
  aroc_cut1: { label: 'AROC-1', decimals: 0 },
  performance_rating: { label: 'TPR', decimals: 0 },
};

/** The organizer's tie-breaks in their order; the same fallback the ranking uses. */
export function selectedTieBreaks(tieBreaks?: TieBreakType[] | null): TieBreakType[] {
  return tieBreaks && tieBreaks.length > 0 ? tieBreaks : ['buchholz', 'sonneborn_berger', 'wins'];
}

export function formatTieBreak(key: TieBreakType, value: number | undefined): string {
  return value === undefined ? '-' : value.toFixed(TIEBREAK_META[key]?.decimals ?? 1);
}
