import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { getEmailParticipantsAction } from '@/lib/actions/participantEmail';
import { createClient } from '@/lib/supabase/server';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { EmailParticipantsClient } from './EmailParticipantsClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManageEmailPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) {
    notFound();
  }

  const audience = await getEmailParticipantsAction(tournament.id);
  const supabase = (await createClient()) as any;
  const { data: log, error: logError } = await supabase
    .from('email_log')
    .select('id, subject, sent, failed, skipped, created_at')
    .eq('tournament_id', tournament.id)
    .order('created_at', { ascending: false })
    .limit(50);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <TournamentManageHeader
        name={tournament.name}
        slug={tournament.slug}
        format={tournament.format}
        status={tournament.status}
        currentRound={tournament.current_round}
        totalRounds={tournament.total_rounds}
      />
      <EmailParticipantsClient
        tournament={{ id: tournament.id, name: tournament.name }}
        initial={audience}
      />

      <section className="mt-6">
        <h3 className="mb-2 font-semibold">Email statuses</h3>
        {logError ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">
            The email history is not set up in the database yet.
          </p>
        ) : !log?.length ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">No emails sent yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  {['Sent at (UTC)', 'Email', 'Delivered', 'Failed', 'No address'].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y tabular-nums">
                {log.map((row: any) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-3 py-2">
                      {new Date(row.created_at).toISOString().slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2">{row.subject}</td>
                    <td className="px-3 py-2">{row.sent}</td>
                    <td className={row.failed ? 'px-3 py-2 text-destructive' : 'px-3 py-2'}>{row.failed}</td>
                    <td className="px-3 py-2">{row.skipped}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
