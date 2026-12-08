import './globals.css';

import type { Metadata, Viewport } from 'next';
import { Space_Grotesk } from 'next/font/google';
import { Navbar } from '@/components/navigation/Navbar';
import { Footer } from '@/components/navigation/Footer';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-sans' });

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  authors: [{ name: 'Taraldinn', url: 'https://github.com/Taraldinn' }],
  creator: 'Taraldinn',
  title: 'Bengal Swiss — Chess Tournament Manager',
  description:
    'Create and run Swiss, Round Robin, and Knockout chess tournaments with live pairings and standings.',
  manifest: '/manifest.webmanifest',
  icons: {
    apple: '/icon-192.png',
  },
  appleWebApp: {
    capable: true,
    title: 'Bengal Swiss',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={cn('font-sans', spaceGrotesk.variable)}>
      <body className="flex min-h-dvh flex-col">
        <ThemeProvider>
          <TooltipProvider>
            <Navbar />
            <main className="flex-1">{children}</main>
            <Footer />
            <Toaster position="top-right" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
