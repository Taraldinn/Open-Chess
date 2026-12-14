import Link from 'next/link';
import { ChevronRightIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Leader {
  id: string;
  name: string;
  /** Level entries share a place. */
  place: number;
  /** One per column. */
  scores: number[];
}

/** The top of the table, laid out like a scoresheet. */
export function Leaders({
  title,
  columns,
  leaders,
  more,
  href,
}: {
  title: string;
  columns: string[];
  leaders: Leader[];
  /** Entries level with the last one that did not fit. */
  more: number;
  href: string;
}) {
  if (leaders.length === 0) return null;
  const grid = { gridTemplateColumns: `2rem minmax(0, 1fr) repeat(${columns.length}, 3.5rem)` };
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="grid items-end gap-x-3 border-b px-4 py-3" style={grid}>
        <h2 className="col-span-2 text-lg font-bold">{title}</h2>
        {columns.map((c) => (
          <span key={c} className="text-right text-xs text-muted-foreground">
            {c}
          </span>
        ))}
      </div>
      <ol className="divide-y">
        {leaders.map((l) => (
          <li
            key={l.id}
            className={cn('grid items-center gap-x-3 px-4 py-2.5', l.place === 1 && 'bg-primary/10 py-3.5')}
            style={grid}
          >
            {/* Place sits on a board square: filled for first. */}
            <span
              className={cn(
                'grid size-8 place-items-center rounded-[4px] text-sm font-bold tabular-nums',
                l.place === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted'
              )}
            >
              {l.place}
            </span>
            <span className={cn('min-w-0 break-words font-semibold', l.place === 1 && 'text-lg leading-tight')}>
              {l.name}
            </span>
            {l.scores.map((s, i) => (
              <span key={columns[i]} className={cn('text-right tabular-nums', i === 0 ? 'font-bold' : 'text-muted-foreground')}>
                {s}
              </span>
            ))}
          </li>
        ))}
      </ol>
      <Link
        href={href}
        className="flex items-center justify-between border-t px-4 py-2.5 text-sm font-medium hover:bg-muted/50"
      >
        {more > 0 ? `${more} more level. See the full table` : 'See the full table'}
        <ChevronRightIcon className="size-4 text-muted-foreground" />
      </Link>
    </section>
  );
}
