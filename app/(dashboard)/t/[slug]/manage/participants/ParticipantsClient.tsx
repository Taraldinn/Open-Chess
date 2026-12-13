'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ExportCsvButton } from '@/components/tournament/ExportCsvButton';

interface Row {
  id: string;
  name: string;
  team: string;
  institute: string;
  club: string;
  rating: number | null;
  email: string;
  withdrawn: boolean;
}

export function ParticipantsClient({
  slug,
  isTeam,
  players,
  arbiters,
}: {
  slug: string;
  isTeam: boolean;
  players: Row[];
  arbiters: string[];
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = players.filter((p) => `${p.name} ${p.team} ${p.club} ${p.institute} ${p.email}`.toLowerCase().includes(q));
  const missing = players.filter((p) => !p.email).length;
  const header = ['Name', ...(isTeam ? ['Team', 'Club', 'Institute'] : []), 'Rating', 'Email'];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          placeholder="Find in table"
          aria-label="Find in table"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="max-w-xs"
        />
        <Badge variant="secondary">{players.length} players</Badge>
        {missing > 0 && <Badge variant="destructive">{missing} without an email</Badge>}
        <div className="ml-auto">
          <ExportCsvButton
            filename={`${slug}-participants.csv`}
            rows={[header, ...shown.map((p) => [p.name, ...(isTeam ? [p.team, p.club, p.institute] : []), p.rating ?? '', p.email])]}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        <section className="h-fit rounded-lg border">
          <h3 className="border-b px-3 py-2 font-semibold">Arbiters</h3>
          {arbiters.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">No co-arbiters yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {arbiters.map((a, i) => (
                <li key={i} className="px-3 py-2">
                  {a}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                {header.map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((p) => (
                <tr key={p.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 font-medium">
                    {p.name}
                    {p.withdrawn && <span className="ml-2 text-xs text-muted-foreground">withdrawn</span>}
                  </td>
                  {isTeam &&
                    [p.team, p.club, p.institute].map((value, i) => (
                      <td key={i} className="px-3 py-2">
                        {value || '—'}
                      </td>
                    ))}
                  <td className="px-3 py-2 tabular-nums">{p.rating ?? '—'}</td>
                  <td className="px-3 py-2 break-all">
                    {p.email || <span className="text-destructive">No email</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No players found.</p>}
        </section>
      </div>
    </div>
  );
}
