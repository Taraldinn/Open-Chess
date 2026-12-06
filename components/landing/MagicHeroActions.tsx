'use client';

import { useRouter } from 'next/navigation';
import { PlusIcon } from 'lucide-react';
import { ShimmerButton } from '@/components/ui/shimmer-button';
import { InteractiveHoverButton } from '@/components/ui/interactive-hover-button';

export function MagicHeroActions() {
  const router = useRouter();

  return (
    <div className="flex flex-wrap items-center gap-3 pt-1">
      <ShimmerButton
        type="button"
        onClick={() => router.push('/t/new')}
        background="var(--primary)"
        shimmerColor="#ffffff"
        borderRadius="10px"
        className="h-10 gap-2 px-5 py-2 text-sm font-semibold shadow-sm"
      >
        <PlusIcon className="size-4" />
        <span>Create tournament</span>
      </ShimmerButton>

      <InteractiveHoverButton
        type="button"
        onClick={() => router.push('/dashboard')}
        className="h-10 rounded-[10px] border-border px-5 text-sm font-semibold"
      >
        Open dashboard
      </InteractiveHoverButton>
    </div>
  );
}
