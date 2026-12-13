'use client';


interface HeaderProps {
  name: string;
  slug: string;
  format: string;
  status: string;
  currentRound: number;
  totalRounds: number;
}

export function TournamentManageHeader({
  name,
  slug,
  format,
  status,
  currentRound,
  totalRounds,
}: HeaderProps) {
  return (
    <div className="mb-6 border-b pb-4">
      <div>
        <h1 className="mb-1 break-words text-xl font-bold tracking-tight sm:text-2xl">{name}</h1>
        <p className="text-sm text-muted-foreground">
          <span className="capitalize">{format.replace(/_/g, ' ')}</span>
          {' · '}
          <span className={status === 'running' ? 'font-medium text-primary' : undefined}>
            {status === 'draft' ? 'Draft' : status === 'running' ? 'Live' : status}
          </span>
          {' · '}
          <span className="tabular-nums">
            Round {currentRound} / {totalRounds}
          </span>
        </p>
      </div>

    </div>
  );
}

