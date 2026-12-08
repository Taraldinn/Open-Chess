import Link from 'next/link';

export const GITHUB_URL = 'https://github.com/Taraldinn/Open-Chess';

export function Footer() {
  return (
    <footer className="border-t border-border/60 py-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 text-xs text-muted-foreground sm:flex-row">
        <p>© {new Date().getFullYear()} Bengal Swiss</p>
        <nav aria-label="Footer" className="flex items-center gap-4">
          <Link href="/docs" className="hover:text-foreground hover:underline">
            User Manual
          </Link>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground hover:underline"
          >
            Source on GitHub
          </a>
          <span>
            Built by{' '}
            <a
              href="https://github.com/Taraldinn"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              Taraldinn
            </a>
          </span>
        </nav>
      </div>
    </footer>
  );
}
