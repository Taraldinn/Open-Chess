'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  ChevronDownIcon,
  CircleIcon,
  ExternalLinkIcon,
  LayoutDashboardIcon,
  MenuIcon,
  Settings2Icon,
  TrophyIcon,
  XIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SidebarRound {
  number: number;
  status: string; // draft | published | completed
}

interface Props {
  slug: string;
  name: string;
  isTeam: boolean;
  rounds: SidebarRound[];
  currentRound: number;
  totalRounds: number;
}

function roundDot(status: string | undefined) {
  if (status === 'completed') return 'fill-emerald-500 text-emerald-500';
  if (status === 'published') return 'fill-sky-500 text-sky-500';
  if (status === 'draft') return 'fill-amber-400 text-amber-400';
  return 'text-muted-foreground/50';
}

function Group({
  label,
  icon,
  defaultOpen,
  children,
}: {
  label: React.ReactNode;
  icon: React.ReactNode;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-sidebar-accent',
          defaultOpen && 'text-foreground'
        )}
      >
        {icon}
        <span className="flex-1 text-left">{label}</span>
        <ChevronDownIcon className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <ul className="mb-1 ml-5 mt-0.5 flex flex-col border-l pl-2">{children}</ul>}
    </li>
  );
}

function Item({
  href,
  active,
  external,
  children,
}: {
  href: string;
  active: boolean;
  external?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        target={external ? '_blank' : undefined}
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground',
          active && 'bg-sidebar-accent font-medium text-foreground'
        )}
      >
        {children}
        {external && <ExternalLinkIcon className="size-3" />}
      </Link>
    </li>
  );
}

export function ManageSidebar({ slug, name, isTeam, rounds, currentRound, totalRounds }: Props) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const base = `/t/${slug}/manage`;
  const is = (path: string) => pathname === path || pathname === `${path}/`;
  const under = (path: string) => pathname.startsWith(path);

  const setupItems = [
    { href: `${base}/settings`, label: 'Configuration' },
    { href: `${base}/participants`, label: 'Participants' },
    { href: `${base}/${isTeam ? 'teams' : 'players'}`, label: isTeam ? 'Teams & import' : 'Players & import' },
    { href: `${base}/arbiters`, label: 'Arbiters' },
    { href: `${base}/links`, label: 'Private URLs' },
    { href: `${base}/schedule`, label: 'Schedule' },
    { href: `${base}/email`, label: 'Emails' },
    { href: `${base}/notices`, label: 'Notices' },
  ];
  const inSetup = setupItems.some((i) => under(i.href));

  // Show every drawn round, plus the next one so the organiser can see what is coming.
  const byNumber = new Map(rounds.map((r) => [r.number, r]));
  const lastDrawn = Math.max(0, ...rounds.map((r) => r.number));
  const shown = Math.min(totalRounds, lastDrawn + 1);
  const roundNumbers = Array.from({ length: shown }, (_, i) => i + 1);

  const nav = (
    <nav className="flex flex-col gap-1 p-3 text-sm">
      <ul className="flex flex-col gap-0.5">
        <li>
          <Link
            href={base}
            className={cn(
              'flex items-center gap-2.5 rounded-md px-3 py-2 font-medium hover:bg-sidebar-accent',
              is(base) && 'bg-sidebar-accent'
            )}
          >
            <LayoutDashboardIcon className="size-4" />
            Overview
          </Link>
        </li>

        <li>
          <Link
            href={`${base}/standings`}
            className={cn(
              'flex items-center gap-2.5 rounded-md px-3 py-2 font-medium hover:bg-sidebar-accent',
              under(`${base}/standings`) && 'bg-sidebar-accent'
            )}
          >
            <TrophyIcon className="size-4" />
            Standings
          </Link>
        </li>

        <Group label="Setup" icon={<Settings2Icon className="size-4" />} defaultOpen={inSetup || is(base)}>
          {setupItems.map((i) => (
            <Item key={i.href} href={i.href} active={under(i.href)}>
              {i.label}
            </Item>
          ))}
          <Item href={`/t/${slug}/register`} active={false} external>
            Registration form
          </Item>
        </Group>

        {roundNumbers.map((n) => {
          const r = byNumber.get(n);
          const roundBase = `${base}/rounds/${n}`;
          return (
            <Group
              key={n}
              label={`R${n}`}
              icon={<CircleIcon className={cn('size-3', roundDot(r?.status))} />}
              defaultOpen={under(roundBase) || (!under(`${base}/rounds/`) && n === currentRound && !inSetup)}
            >
              <Item href={`${roundBase}/availability`} active={under(`${roundBase}/availability`)}>
                Availability
              </Item>
              <Item href={`${roundBase}/draw`} active={under(`${roundBase}/draw`)}>
                Draw
              </Item>
              <Item href={`${roundBase}/results`} active={under(`${roundBase}/results`)}>
                Results
              </Item>
              <Item href={`/t/${slug}/display`} active={false} external>
                Display
              </Item>
            </Group>
          );
        })}

        <li className="mt-2 border-t pt-2">
          <Link
            href={`/t/${slug}`}
            target="_blank"
            className="flex items-center gap-2.5 rounded-md px-3 py-2 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <ExternalLinkIcon className="size-4" />
            Public area
          </Link>
        </li>
      </ul>
    </nav>
  );

  return (
    <>
      {/* Mobile: a bar with a menu button */}
      <div className="sticky top-14 z-20 flex items-center gap-2 border-b bg-background px-4 py-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          className="flex items-center gap-2 rounded-md px-2 py-1 text-sm font-medium hover:bg-muted"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <XIcon className="size-4" /> : <MenuIcon className="size-4" />}
          Menu
        </button>
        <span className="truncate text-sm text-muted-foreground">{name}</span>
      </div>
      {mobileOpen && (
        <div className="border-b bg-sidebar lg:hidden" onClick={() => setMobileOpen(false)}>
          {nav}
        </div>
      )}

      {/* Desktop: fixed-width column */}
      <aside className="hidden w-56 shrink-0 border-r bg-sidebar lg:block">
        <div className="sticky top-14 max-h-[calc(100vh-3.5rem)] overflow-y-auto">
          <div className="border-b px-4 py-3">
            <p className="truncate text-sm font-semibold" title={name}>
              {name}
            </p>
          </div>
          {nav}
        </div>
      </aside>
    </>
  );
}
