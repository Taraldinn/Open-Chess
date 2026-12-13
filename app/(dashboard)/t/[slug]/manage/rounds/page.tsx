import { redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { RoundsPageView } from './RoundsPageView';

interface Props {
  params: Promise<{ slug: string }>;
}

/** Sends organisers to the current round's draw; shows the empty state before Round 1. */
export default async function ManageRoundsPage({ params }: Props) {
  const { slug } = await params;
  const tournament = await getTournamentBySlugAction(slug);
  const current = tournament?.current_round ?? 0;
  if (current > 0) redirect(`/t/${slug}/manage/rounds/${current}/draw`);
  return <RoundsPageView slug={slug} />;
}
