import { notFound } from 'next/navigation';
import { RoundsPageView } from '../../RoundsPageView';

interface Props {
  params: Promise<{ slug: string; round: string }>;
}

export default async function RoundResultsPage({ params }: Props) {
  const { slug, round } = await params;
  const n = Number(round);
  if (!Number.isInteger(n) || n < 1) notFound();
  return <RoundsPageView slug={slug} view="results" roundNumber={n} />;
}
