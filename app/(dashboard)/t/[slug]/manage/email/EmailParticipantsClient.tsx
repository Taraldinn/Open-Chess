'use client';

import { useMemo, useState } from 'react';
import { Loader2Icon, SearchIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MarkdownEditor } from '@/components/notices/MarkdownEditor';
import { notify } from '@/lib/notify';
import { uploadNoticeImageAction } from '@/lib/actions/noticeImages';
import {
  checkEmailConnectionAction,
  sendParticipantEmailAction,
  sendTestEmailAction,
  type EmailParticipant,
} from '@/lib/actions/participantEmail';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REPLY_TO_KEY = 'email-participants:reply-to';

interface Props {
  tournament: { id: string; name: string };
  initial: { players: EmailParticipant[]; smtpConfigured: boolean;
    from: string | null;
    contactsError: string | null;
  };
}

export function EmailParticipantsClient({ tournament, initial }: Props) {
  const { players, smtpConfigured, from } = initial;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState(() =>
    typeof window === 'undefined' ? '' : window.localStorage.getItem(REPLY_TO_KEY) || ''
  );
  const [extra, setExtra] = useState('');
  const [testTo, setTestTo] = useState('');
  const [sending, setSending] = useState(false);
  const [testing, setTesting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [connection, setConnection] = useState<null | {
    transport: string;
    ok: boolean;
    from: string | null;
    error?: string;
  }>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.email ?? '').toLowerCase().includes(q)
    );
  }, [players, query]);

  const selectable = (list: EmailParticipant[]) => list.filter((p) => p.email).map((p) => p.id);
  const withEmailCount = selectable(players).length;

  const extraList = useMemo(
    () =>
      Array.from(
        new Set(
          extra
            .split(/[\s,;]+/)
            .map((e) => e.trim())
            .filter(Boolean)
        )
      ),
    [extra]
  );
  const badExtra = extraList.filter((e) => !EMAIL_PATTERN.test(e));
  const replyToInvalid = replyTo.trim() !== '' && !EMAIL_PATTERN.test(replyTo.trim());
  const recipientCount = selected.size + extraList.length;
  const canSend =
    smtpConfigured &&
    !sending &&
    subject.trim().length >= 2 &&
    body.trim().length >= 2 &&
    recipientCount > 0 &&
    badExtra.length === 0 &&
    !replyToInvalid;

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const uploadImage = async (file: File) => {
    const fd = new FormData();
    fd.set('file', file);
    const { url } = await uploadNoticeImageAction(tournament.id, fd);
    return url;
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    try {
      const trimmedReply = replyTo.trim();
      window.localStorage.setItem(REPLY_TO_KEY, trimmedReply);
      const res = await sendParticipantEmailAction(tournament.id, {
        subject,
        body,
        playerIds: Array.from(selected),
        extraEmails: extraList,
        replyTo: trimmedReply || undefined,
      });
      if (!res.smtpConfigured) {
        notify({ color: 'red', title: 'Email is not set up', message: 'No email server is configured.' });
        return;
      }
      const parts = [`${res.sent} sent`];
      if (res.failed.length) parts.push(`${res.failed.length} failed`);
      if (res.skippedNoEmail) parts.push(`${res.skippedNoEmail} had no email`);
      if (res.failed.length) {
        notify({ color: 'red',
          title: 'Some emails failed',
          message: `${parts.join(', ')}. First error: ${res.failed[0].error}`,
        });
      } else {
        notify({ color: 'green', title: 'Email sent', message: parts.join(', ') });
        setSubject('');
        setBody('');
        setSelected(new Set());
        setExtra('');
      }
    } catch (err: any) {
      notify({ color: 'red', title: 'Could not send', message: err?.message || 'Please try again.' });
    } finally {
      setSending(false);
    }
  };

  const handleCheckConnection = async () => {
    setChecking(true);
    try {
      setConnection(await checkEmailConnectionAction(tournament.id));
    } catch (err: any) {
      setConnection({ transport: 'none', ok: false, from: null, error: err?.message || 'Check failed' });
    } finally {
      setChecking(false);
    }
  };

  const handleTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    try {
      const res = await sendTestEmailAction(tournament.id, testTo);
      if (!res.smtpConfigured) {
        notify({ color: 'red', title: 'Email is not set up', message: 'No email server is configured.' });
      } else if (res.sent) {
        notify({ color: 'green', title: 'Test email sent', message: `Check ${testTo.trim()}.` });
      } else {
        notify({ color: 'red', title: 'Test email failed', message: res.error || 'Delivery failed.' });
      }
    } catch (err: any) {
      notify({ color: 'red', title: 'Test email failed', message: err?.message || 'Please try again.' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      {initial.contactsError && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Could not load participant emails ({initial.contactsError}). Has the latest database
          migration been applied?
        </p>
      )}
      {!smtpConfigured && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Email is not set up on this server. Set the <code>SMTP_*</code> environment variables to
          enable sending.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-lg">Recipients</CardTitle>
            <CardDescription>
              {selected.size} of {withEmailCount} participants with an email selected.
              {players.length - withEmailCount > 0 &&
                ` ${players.length - withEmailCount} have no email on file.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  aria-label="Find participants"
                  placeholder="Find in table"
                  className="pl-8"
                  value={query}
                  onChange={(e) => setQuery(e.currentTarget.value)}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelected((prev) => new Set([...prev, ...selectable(visible)]))}
              >
                {query ? 'Select shown' : 'All'}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setSelected(new Set())}>
                None
              </Button>
            </div>

            <div className="max-h-[28rem] overflow-y-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/80 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2">Send</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Email</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => (
                    <tr key={p.id} className="border-t">
                      <td className="px-3 py-2">
                        <Checkbox
                          aria-label={`Send to ${p.name}`}
                          disabled={!p.email}
                          checked={selected.has(p.id)}
                          onCheckedChange={(v) => toggle(p.id, v === true)}
                        />
                      </td>
                      <td className="px-3 py-2">{p.name}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {p.email ?? <span className="italic">No email on file</span>}
                      </td>
                    </tr>
                  ))}
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                        No participants match.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="extra-emails">Also send to (optional)</Label>
              <Textarea
                id="extra-emails"
                rows={2}
                placeholder="other@example.com, another@example.com"
                value={extra}
                onChange={(e) => setExtra(e.currentTarget.value)}
              />
              {badExtra.length > 0 && (
                <p className="text-xs text-destructive">Not valid: {badExtra.join(', ')}</p>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Send custom email</CardTitle>
              <CardDescription>
                Sent from <strong>{from ?? 'no sender configured'}</strong>. Each person gets their
                own copy.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSend} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="mail-subject">Subject</Label>
                  <Input
                    id="mail-subject"
                    value={subject}
                    maxLength={120}
                    onChange={(e) => setSubject(e.currentTarget.value)}
                    disabled={sending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mail-body">Message</Label>
                  <MarkdownEditor
                    id="mail-body"
                    value={body}
                    onChange={setBody}
                    onUploadImage={uploadImage}
                    disabled={sending}
                    placeholder="Write your message. Markdown and images supported."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mail-reply-to">Reply-to address</Label>
                  <Input
                    id="mail-reply-to"
                    type="email"
                    placeholder="organizer@example.com"
                    value={replyTo}
                    onChange={(e) => setReplyTo(e.currentTarget.value)}
                    disabled={sending}
                  />
                  <p className="text-xs text-muted-foreground">
                    {replyTo.trim()
                      ? 'Replies go to this address.'
                      : 'Not set: participants will not be able to reply to your message.'}
                  </p>
                  {replyToInvalid && (
                    <p className="text-xs text-destructive">Enter a valid email address.</p>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={!canSend}>
                  {sending && <Loader2Icon className="animate-spin" />}
                  {sending
                    ? 'Sending…'
                    : `Send to ${recipientCount} ${recipientCount === 1 ? 'recipient' : 'recipients'}`}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Connection check</CardTitle>
              <CardDescription>
                Confirms the email service is reachable and its SMTP login works. Sends no mail.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button type="button" variant="outline" onClick={handleCheckConnection} disabled={checking}>
                {checking && <Loader2Icon className="animate-spin" />}
                Check connection
              </Button>
              {connection && (
                <div className="space-y-1 text-sm">
                  <p className={connection.ok ? 'text-green-600' : 'text-red-600'}>
                    {connection.ok ? 'Connected' : 'Not connected'} via {connection.transport}
                    {connection.from ? ` (from ${connection.from})` : ''}
                  </p>
                  {connection.error && <p className="text-muted-foreground">{connection.error}</p>}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Send test email</CardTitle>
              <CardDescription>
                Check your email settings before writing to participants.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleTest} className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Label htmlFor="test-to">Recipient email address</Label>
                  <Input
                    id="test-to"
                    type="email"
                    value={testTo}
                    onChange={(e) => setTestTo(e.currentTarget.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={!smtpConfigured || testing || !testTo.trim()}>
                  {testing && <Loader2Icon className="animate-spin" />}
                  Send test email
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
