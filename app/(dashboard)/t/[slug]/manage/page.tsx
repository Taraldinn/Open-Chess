import { redirect } from 'next/navigation';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';

interface Props {
  params: Promise<{ slug: string }>;
}

// /t/[slug]/manage has no content of its own. Send admins to the
// configuration editor (the Settings tab), which holds the tournament
// name, format, rounds, scoring, tie-breaks and public homepage.
export default async function ManageIndexPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }
  redirect(`/t/${slug}/manage/settings`);
}
