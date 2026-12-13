import { MarkdownContent } from '@/components/notices/MarkdownContent';
import { buttonVariants } from '@/components/ui/button';
import type { LandingPage } from '@/types/database';

/** The organizer's own landing page. Markdown is sanitized by MarkdownContent. */
export function LandingContent({ landing }: { landing: LandingPage }) {
  return (
    <section className="mb-5 overflow-hidden rounded-xl border bg-card">
      {landing.bannerUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={landing.bannerUrl} alt="" className="max-h-80 w-full object-cover" />
      )}
      {(landing.content || (landing.buttons?.length ?? 0) > 0) && (
        <div className="flex flex-col gap-4 p-5">
          {landing.content && <MarkdownContent markdown={landing.content} />}
          {(landing.buttons?.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-2">
              {landing.buttons!.map((b, i) => (
                <a
                  key={i}
                  href={b.url}
                  target={b.url.startsWith('/') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: i === 0 ? 'default' : 'outline' })}
                >
                  {b.label}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
