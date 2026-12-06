'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboardIcon, MenuIcon, PlusIcon } from 'lucide-react';
import { BrandMark } from '@/components/icons/brand-mark';
import { GithubIcon } from '@/components/icons/github-icon';
import { Button, buttonVariants } from '@/components/ui/button';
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
  const isDashboard = pathname === '/dashboard';
  const isNew = pathname === '/t/new';

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-linear-to-r after:from-transparent after:via-primary/35 after:to-transparent">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md px-1 py-0.5 font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
        >
          <BrandMark />
          <span>OpenVChess</span>
        </Link>

        <nav className="hidden items-center gap-1.5 md:flex" aria-label="Main navigation">
          <Link
            href="/dashboard"
            aria-current={isDashboard ? 'page' : undefined}
            className={cn(
              buttonVariants({ variant: isDashboard ? 'secondary' : 'ghost' }),
              isDashboard && 'font-semibold'
            )}
          >
            Dashboard
          </Link>
          <Link
            href="/t/new"
            aria-current={isNew ? 'page' : undefined}
            className={buttonVariants({ variant: isNew ? 'secondary' : 'default' })}
          >
            <PlusIcon />
            New tournament
          </Link>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub: Taraldinn"
            className={buttonVariants({ variant: 'outline', size: 'icon' })}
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
              render={<Button variant="outline" size="icon" aria-label="Open navigation" />}
            >
              <MenuIcon />
            </SheetTrigger>
            <SheetContent side="right">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <BrandMark />
                  OpenVChess
                </SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-2 px-4">
                <SheetClose
                  nativeButton={false}
                  render={<Link href="/dashboard" className={buttonVariants({ variant: 'secondary' })} />}
                >
                  <LayoutDashboardIcon />
                  Dashboard
                </SheetClose>
                <SheetClose nativeButton={false} render={<Link href="/t/new" className={buttonVariants()} />}>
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
