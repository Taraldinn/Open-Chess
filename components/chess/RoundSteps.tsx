import { CheckIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type RoundStage = 'draft' | 'released' | 'results' | 'complete';

const STEPS: { key: RoundStage; label: string; hint: string }[] = [
  { key: 'draft', label: 'Draw', hint: 'Check pairings; redo if needed' },
  { key: 'released', label: 'Released', hint: 'Draw is public' },
  { key: 'results', label: 'Results', hint: 'Enter every board' },
  { key: 'complete', label: 'Complete', hint: 'Locked; next round' },
];

/** Where a round sits in its life cycle, shown as a row of steps. */
export function RoundSteps({ stage }: { stage: RoundStage }) {
  const current = STEPS.findIndex((s) => s.key === stage);
  return (
    <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
      {STEPS.map((s, i) => {
        const done = i < current || stage === 'complete';
        const active = i === current;
        return (
          <li
            key={s.key}
            className={cn('flex items-center gap-2.5 bg-card px-3 py-2', active && 'bg-primary/5')}
          >
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                done && 'border-primary bg-primary text-primary-foreground',
                active && 'border-primary text-primary',
                !done && !active && 'text-muted-foreground'
              )}
            >
              {done ? <CheckIcon className="size-3.5" /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className={cn('block text-sm font-medium', !done && !active && 'text-muted-foreground')}>
                {s.label}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{s.hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function roundStage(status: string | undefined, decided: number, total: number): RoundStage {
  if (status === 'completed') return 'complete';
  if (status === 'draft' || !status) return 'draft';
  if (total > 0 && decided === total) return 'complete';
  return decided > 0 ? 'results' : 'released';
}
