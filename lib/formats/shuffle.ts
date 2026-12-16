import type { PairingBoard } from './types';

export function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Who met whom in a draw that is about to be replaced. `unit` maps a player to their team. */
export function replacedPairs(boards: PairingBoard[] = [], unit: (id: string) => string | undefined = (id) => id) {
  const pairs = new Set<string>();
  for (const { whiteId, blackId } of boards) {
    const a = whiteId ? unit(whiteId) : undefined;
    const b = blackId ? unit(blackId) : undefined;
    if (a && b) pairs.add(pairKey(a, b));
  }
  return pairs;
}

/** A random order in which neighbours (0-1, 2-3, …) repeat as few of the `avoid` pairs as possible. */
export function shuffleForPairs<T extends { id: string }>(list: readonly T[], avoid: Set<string>): T[] {
  let best = shuffled(list);
  let fewest = Infinity;
  for (let attempt = 0; attempt < 200 && fewest > 0; attempt++) {
    const order = attempt === 0 ? best : shuffled(list);
    let repeats = 0;
    for (let i = 0; i + 1 < order.length; i += 2) {
      if (avoid.has(pairKey(order[i].id, order[i + 1].id))) repeats++;
    }
    if (repeats < fewest) {
      fewest = repeats;
      best = order;
    }
  }
  return best;
}
