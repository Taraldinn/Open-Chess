import { redirect } from 'next/navigation';

interface Props {
  params: Promise<{ slug: string; round: string }>;
}

export default async function RoundIndexPage({ params }: Props) {
  const { slug, round } = await params;
  redirect(`/t/${slug}/manage/rounds/${round}/draw`);
}
