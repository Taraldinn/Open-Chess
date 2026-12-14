'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RadioIcon } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/badge';

interface RealtimeListenerProps {
  tournamentId: string;
  /** Keep listening but show no badge, e.g. outside a running event. */
  quiet?: boolean;
}

export function RealtimeListener({ tournamentId, quiet }: RealtimeListenerProps) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`tournament-live-${tournamentId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'games', filter: `tournament_id=eq.${tournamentId}` },
        () => router.refresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rounds', filter: `tournament_id=eq.${tournamentId}` },
        () => router.refresh()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tournamentId, router]);

  if (quiet) return null;

  return (
    <Badge variant="outline" className="gap-1.5">
      <RadioIcon className="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      Live sync
    </Badge>
  );
}
