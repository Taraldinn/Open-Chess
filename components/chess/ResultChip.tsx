import { cn } from '@/lib/utils';

export type Outcome = 'won' | 'lost' | 'draw' | 'bye' | 'live';

const STYLE: Record<Outcome, { letter: string; word: string; className: string }> = {
  won: { letter: 'W', word: 'Won', className: 'bg-emerald-600 text-white' },
  lost: { letter: 'L', word: 'Lost', className: 'bg-rose-600 text-white' },
  draw: { letter: 'D', word: 'Draw', className: 'bg-amber-200 text-amber-950 dark:bg-amber-300' },
  bye: { letter: 'B', word: 'Bye', className: 'bg-muted text-foreground' },
  live: { letter: '…', word: 'Playing', className: 'border border-dashed text-muted-foreground' },
};

/** One result, as a letter square or a full word. Colour is never the only signal. */
export function ResultChip({ outcome, title, word }: { outcome: Outcome; title?: string; word?: boolean }) {
  const style = STYLE[outcome];
  const label = title ?? style.word;
  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        'inline-flex h-6 shrink-0 items-center justify-center rounded text-xs font-bold',
        word ? 'w-16 px-2' : 'w-6',
        style.className
      )}
    >
      {word ? style.word : style.letter}
    </span>
  );
}
