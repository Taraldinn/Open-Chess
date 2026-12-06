'use client';

import { useEffect, useState } from 'react';
import { MoonIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { AnimatedThemeToggler } from '@/components/ui/animated-theme-toggler';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <button
        type="button"
        aria-label="Toggle color scheme"
        className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'rounded-[10px]')}
      >
        <MoonIcon />
      </button>
    );
  }

  const currentTheme = resolvedTheme === 'dark' ? 'dark' : 'light';

  return (
    <AnimatedThemeToggler
      theme={currentTheme}
      onThemeChange={(next) => setTheme(next)}
      variant="circle"
      duration={360}
      aria-label="Toggle color scheme"
      className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'rounded-[10px]')}
    />
  );
}
