'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboardIcon, MenuIcon, PlusIcon } from 'lucide-react';
import { BrandMark } from '@/components/icons/brand-mark';
import { GithubIcon } from '@/components/icons/github-icon';
import { Button, buttonVariants } from '@/components/ui/button';
import { ShimmerButton } from '@/components/ui/shimmer-button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';
import { UserMenu } from './UserMenu';

const GITHUB_URL = 'https://github.com/Taraldinn';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const isDashboard = pathname === '/dashboard';
  const isNew = pathname === '/t/new';

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-linear-to-r after:from-transparent after:via-primary/35 after:to-transparent">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-[10px] px-1.5 py-1 font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
        >
          <BrandMark />
          <span>Bengal Swiss</span>
        </Link>

        <nav className="hidden items-center gap-2 md:flex" aria-label="Main navigation">
          <Link
            href="/dashboard"
            aria-current={isDashboard ? 'page' : undefined}
            className={cn(
              buttonVariants({ variant: isDashboard ? 'secondary' : 'ghost' }),
              'rounded-[10px]',
              isDashboard && 'font-semibold'
            )}
          >
            Dashboard
          </Link>
          <ShimmerButton
            type="button"
            onClick={() => router.push('/t/new')}
            aria-current={isNew ? 'page' : undefined}
            background="var(--primary)"
            shimmerColor="#ffffff"
            borderRadius="10px"
            className={cn(
              'h-8 gap-1.5 px-3.5 py-1.5 text-sm font-semibold shadow-sm',
              isNew && 'ring-2 ring-ring ring-offset-2 ring-offset-background'
            )}
          >
            <PlusIcon className="size-4" />
            <span>New tournament</span>
          </ShimmerButton>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub: Taraldinn"
            className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'rounded-[10px]')}
          >
            <GithubIcon />
          </a>
          <UserMenu />
          <ThemeToggle />
        </nav>

        <div className="flex items-center gap-1.5 md:hidden">
          <ThemeToggle />
          <UserMenu />
          <Sheet>
            <SheetTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Open navigation"
                  className="rounded-[10px]"
                />
              }
            >
              <MenuIcon />
            </SheetTrigger>
            <SheetContent side="right">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <BrandMark />
                  Bengal Swiss
                </SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-2 px-4">
                <SheetClose
                  nativeButton={false}
                  render={
                    <Link
                      href="/dashboard"
                      className={cn(buttonVariants({ variant: 'secondary' }), 'rounded-[10px]')}
                    />
                  }
                >
                  <LayoutDashboardIcon />
                  Dashboard
                </SheetClose>
                <SheetClose
                  nativeButton={false}
                  render={
                    <Link
                      href="/t/new"
                      className={cn(buttonVariants(), 'rounded-[10px]')}
                    />
                  }
                >
                  <PlusIcon />
                  New tournament
                </SheetClose>
                <Separator className="my-1" />
                <SheetClose nativeButton={false} render={<Link href="/" className={buttonVariants({ variant: 'ghost' })} />}>
                  Home
                </SheetClose>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'outline' })}
                >
                  <GithubIcon />
                  github.com/Taraldinn
                </a>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
