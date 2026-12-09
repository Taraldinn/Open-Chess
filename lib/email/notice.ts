import { sendSmtpEmail } from '@/lib/email/smtp';
import { markdownToPlainText, renderMarkdownToHtml } from '@/lib/markdown/render';

export interface BuiltEmail {
  subject: string;
  html: string;
  text: string;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

function escUrl(url: string): string {
  return esc(url);
}

export function buildNoticeEmail(p: {
  tournamentName: string;
  title: string;
  bodyMarkdown: string;
  portalUrl: string | null;
  imageHosts?: string[];
}): BuiltEmail {
  const body = renderMarkdownToHtml(
    p.bodyMarkdown,
    p.imageHosts ? { allowedImageHosts: p.imageHosts } : undefined
  );
  const linkHtml = p.portalUrl
    ? `<p><a href="${escUrl(p.portalUrl)}">Open your private tournament page</a></p><p style="color:#666;font-size:12px">Or copy this link: ${esc(p.portalUrl)}</p>`
    : '';
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
<p style="color:#666;font-size:13px;margin:0 0 4px">${esc(p.tournamentName)}</p>
<h2 style="margin:0 0 12px">${esc(p.title)}</h2>
${body}
${linkHtml}
</div>`;
  const text = [
    p.tournamentName,
    p.title,
    '',
    markdownToPlainText(p.bodyMarkdown),
    p.portalUrl ? `\nOpen your private tournament page: ${p.portalUrl}` : '',
  ]
    .join('\n')
    .trim();
  return { subject: oneLine(`${p.tournamentName}: ${p.title}`), html, text };
}

export function buildPortalLinkEmail(p: {
  tournamentName: string;
  playerName: string;
  portalUrl: string;
}): BuiltEmail {
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
<p>Hi ${esc(p.playerName)},</p>
<p>Here is your private page for <strong>${esc(p.tournamentName)}</strong>: your pairings, results and organizer notices.</p>
<p><a href="${escUrl(p.portalUrl)}">Open my tournament page</a></p>
<p style="color:#666;font-size:12px">Or copy this link: ${esc(p.portalUrl)}. Keep it private; anyone with the link can see your page.</p>
</div>`;
  const text = `Hi ${p.playerName},\n\nHere is your private page for ${p.tournamentName}: ${p.portalUrl}\n\nKeep it private; anyone with the link can see your page.`;
  return { subject: oneLine(`Your private link for ${p.tournamentName}`), html, text };
}

export interface BatchItem {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

export interface BatchResult {
  sent: number;
  failed: { to: string; error: string }[];
}

/** Sends with limited concurrency; one failing item never stops the rest. */
export async function sendEmailBatch(
  items: BatchItem[],
  opts: { concurrency?: number } = {}
): Promise<BatchResult> {
  const concurrency = Math.max(1, opts.concurrency ?? 5);
  const result: BatchResult = { sent: 0, failed: [] };
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const item = items[next++];
      try {
        const res = await sendSmtpEmail(item);
        if (res.sent) result.sent++;
        else result.failed.push({ to: item.to, error: res.error || 'Delivery failed' });
      } catch (err: any) {
        result.failed.push({ to: item.to, error: err?.message || 'Delivery failed' });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return result;
}
