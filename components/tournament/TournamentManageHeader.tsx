'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeftIcon, BellIcon, ExternalLinkIcon, FlameIcon, LayoutDashboardIcon, SettingsIcon, ShieldCheckIcon, UsersIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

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
  const pathname = usePathname();
  const router = useRouter();

  const getActiveTab = () => {
    if (pathname.endsWith('/manage') || pathname.endsWith('/manage/')) return 'overview';
    if (pathname.includes('/manage/teams')) return 'teams';
    if (pathname.includes('/manage/rounds')) return 'rounds';
    if (pathname.includes('/manage/arbiters')) return 'arbiters';
    if (pathname.includes('/manage/notices')) return 'notices';
    if (pathname.includes('/manage/settings')) return 'settings';
    return 'players';
  };

  return (
    <div className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Link href="/dashboard" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <ArrowLeftIcon />
          Back
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href={`/t/${slug}/register`}
            target="_blank"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Registration form
            <ExternalLinkIcon />
          </Link>
          <Link
            href={`/t/${slug}`}
            target="_blank"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Public link
            <ExternalLinkIcon />
          </Link>
        </div>
      </div>

      <div className="mb-4">
        <h1 className="mb-1 break-words text-xl font-bold tracking-tight sm:text-2xl">{name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="capitalize">
            {format.replace(/_/g, ' ')}
          </Badge>
          <Badge variant={status === 'running' ? 'default' : 'secondary'}>
            {status === 'draft' ? 'Draft' : status === 'running' ? 'Live' : status}
          </Badge>
          <span className="text-sm tabular-nums text-muted-foreground">
            Round {currentRound} / {totalRounds}
          </span>
        </div>
      </div>

      <Tabs value={getActiveTab()} onValueChange={(val) =>
          router.push(val === 'overview' ? `/t/${slug}/manage` : `/t/${slug}/manage/${val}`)
        }>
        <div className="max-w-full overflow-x-auto border-b">
          <TabsList variant="line" className="w-max">
            <TabsTrigger value="overview" className="px-3 pb-2">
              <LayoutDashboardIcon />
              Overview
            </TabsTrigger>
            {format === 'team_swiss' ? (
              <TabsTrigger value="teams" className="px-3 pb-2">
                <UsersIcon />
                Teams
              </TabsTrigger>
            ) : (
              <TabsTrigger value="players" className="px-3 pb-2">
                <UsersIcon />
                Players
              </TabsTrigger>
            )}
            <TabsTrigger value="rounds" className="px-3 pb-2">
              <FlameIcon />
              Rounds &amp; results
            </TabsTrigger>
            <TabsTrigger value="arbiters" className="px-3 pb-2">
              <ShieldCheckIcon />
              Arbiters
            </TabsTrigger>
            <TabsTrigger value="notices" className="px-3 pb-2">
              <BellIcon />
              Notices
            </TabsTrigger>
            <TabsTrigger value="settings" className="px-3 pb-2">
              <SettingsIcon />
              Settings
            </TabsTrigger>
          </TabsList>
        </div>
      </Tabs>
    </div>
  );
}

