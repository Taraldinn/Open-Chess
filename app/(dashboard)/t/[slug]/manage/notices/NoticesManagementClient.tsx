'use client';

import { useState } from 'react';
import { Loader2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { MarkdownContent } from '@/components/notices/MarkdownContent';
import { MarkdownEditor } from '@/components/notices/MarkdownEditor';
import { notify } from '@/lib/notify';
import { sendTournamentNoticeAction } from '@/lib/actions/notifications';
import { uploadNoticeImageAction } from '@/lib/actions/noticeImages';
import { resolveEmailRecipients, type EmailRule } from '@/lib/email/recipients';

const MAX_BODY = 10000;
const MAX_EXTRA_EMAILS = 50;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface TournamentNoticeItem {
  id: string;
  tournament_id: string;
  title: string;
  body: string;
  created_by: string | null;
  created_at: string;
  recipient_player_ids: string[] | null;
  email_rule?: EmailRule;
  email_sent_count?: number;
}

export interface NoticeAudienceInfo {
  players: { id: string; hasEmail: boolean; hasPush: boolean }[];
  smtpConfigured: boolean;
}

export interface NoticeRecipientOption {
  id: string;
  name: string;
}

type RecipientMode = 'all' | 'selected';

interface NoticesManagementClientProps {
  tournament: {
    id: string;
    slug: string;
    name: string;
  };
  initialNotices: TournamentNoticeItem[];
  initialSubscriberCount: number;
  players: NoticeRecipientOption[];
  audience: NoticeAudienceInfo;
}

function formatNoticeTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function NoticesManagementClient({
  tournament,
  initialNotices,
  initialSubscriberCount,
  players,
  audience,
}: NoticesManagementClientProps) {
  const [notices, setNotices] = useState<TournamentNoticeItem[]>(initialNotices);
  const [subscriberCount, setSubscriberCount] = useState<number>(initialSubscriberCount);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recipientMode, setRecipientMode] = useState<RecipientMode>('all');
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [playerSearch, setPlayerSearch] = useState('');

  const [emailRule, setEmailRule] = useState<EmailRule>('fallback');
  const [extraEmailsText, setExtraEmailsText] = useState('');

  const sortedPlayers = [...players].sort((a, b) => a.name.localeCompare(b.name));
  const visiblePlayers = sortedPlayers.filter((p) =>
    p.name.toLowerCase().includes(playerSearch.trim().toLowerCase())
  );
  const selectedSet = new Set(selectedPlayerIds);
  const recipientsValid =
    recipientMode === 'all' || selectedPlayerIds.length > 0;

  const togglePlayer = (playerId: string, checked: boolean) => {
    setSelectedPlayerIds((prev) =>
      checked
        ? prev.includes(playerId)
          ? prev
          : [...prev, playerId]
        : prev.filter((id) => id !== playerId)
    );
  };

  const smtpConfigured = audience.smtpConfigured;
  const effectiveRule: EmailRule = smtpConfigured ? emailRule : 'off';

  const extraEmails = extraEmailsText
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  const invalidExtras = extraEmails.filter((e) => !EMAIL_PATTERN.test(e));
  const extrasValid =
    !smtpConfigured ||
    (invalidExtras.length === 0 && extraEmails.length <= MAX_EXTRA_EMAILS);

  const emailPreview = resolveEmailRecipients({
    rule: effectiveRule,
    audiencePlayerIds: recipientMode === 'selected' ? selectedPlayerIds : null,
    players: audience.players.map((p) => ({ id: p.id, name: '' })),
    emailByPlayerId: Object.fromEntries(
      audience.players.filter((p) => p.hasEmail).map((p) => [p.id, 'on-file'])
    ),
    subscribedPlayerIds: new Set(
      audience.players.filter((p) => p.hasPush).map((p) => p.id)
    ),
    extraEmails: [],
  });

  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  const canSubmit =
    !isSending &&
    trimmedTitle.length >= 2 &&
    trimmedBody.length >= 2 &&
    trimmedBody.length <= MAX_BODY &&
    recipientsValid &&
    extrasValid;

  const uploadImage = async (file: File) => {
    const fd = new FormData();
    fd.set('file', file);
    const { url } = await uploadNoticeImageAction(tournament.id, fd);
    return url;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSending(true);
    setError(null);

    try {
      const res = await sendTournamentNoticeAction(tournament.id, {
        title: trimmedTitle,
        body: trimmedBody,
        recipientMode,
        playerIds: recipientMode === 'selected' ? selectedPlayerIds : [],
        emailRule: effectiveRule,
        extraEmails: smtpConfigured ? extraEmails : [],
      });

      if (res.notice) {
        setNotices((prev) => [res.notice as TournamentNoticeItem, ...prev]);
      }

      if (typeof res.prunedCount === 'number' && res.prunedCount > 0) {
        setSubscriberCount((prev) => Math.max(0, prev - res.prunedCount));
      }

      setTitle('');
      setBody('');
      setExtraEmailsText('');

      const audienceText =
        recipientMode === 'selected'
          ? `${selectedPlayerIds.length} selected ${selectedPlayerIds.length === 1 ? 'participant' : 'participants'}`
          : 'all participants';

      const emailFailedCount = res.emailFailed?.length ?? 0;
      const emailNote = res.emailError
        ? ` Email was not sent: ${res.emailError}`
        : (res.emailSent > 0 || emailFailedCount > 0
            ? ` Emailed ${res.emailSent}${emailFailedCount > 0 ? `, ${emailFailedCount} failed` : ''}.`
            : '') +
          (res.emailSkippedNoAddress > 0
            ? ` ${res.emailSkippedNoAddress} had no email address.`
            : '');
      const emailProblem = emailFailedCount > 0 || Boolean(res.emailError);

      notify({
        title: emailProblem ? 'Notice sent, but email had problems' : 'Notice sent',
        message:
          (res.sentCount > 0
            ? `Sent to ${audienceText}, pushed to ${res.sentCount} subscribed ${res.sentCount === 1 ? 'device' : 'devices'}.`
            : `Notice published for ${audienceText}.`) + emailNote,
        color: emailProblem ? 'orange' : 'green',
      });
    } catch (err: any) {
      const msg = err?.message || 'Could not send notification.';
      setError(msg);
      notify({
        title: 'Failed to send notice',
        message: msg,
        color: 'red',
      });
    } finally {
      setIsSending(false);
    }
  };

  const audienceLabel = (ids: string[] | null) =>
    ids === null
      ? 'All participants'
      : `${ids.length} selected ${ids.length === 1 ? 'participant' : 'participants'}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-lg">Send a notice</CardTitle>
          <CardDescription>
            Posts to the player portal, pushes to{' '}
            <span className="tabular-nums">{subscriberCount}</span> subscribed{' '}
            {subscriberCount === 1 ? 'device' : 'devices'}, and can be emailed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="notice-title">Title</Label>
              <Input
                id="notice-title"
                placeholder="e.g. Round 3 starts in 10 minutes"
                value={title}
                onChange={(e) => setTitle(e.currentTarget.value)}
                maxLength={120}
                required
                disabled={isSending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notice-body">Message</Label>
              <MarkdownEditor
                id="notice-body"
                placeholder="Room changes, schedule updates, arbiter announcements. Markdown and images supported."
                value={body}
                onChange={setBody}
                onUploadImage={uploadImage}
                maxLength={MAX_BODY}
                disabled={isSending}
              />
            </div>

            <div className="space-y-2">
              <Label id="recipients-label">Send to</Label>
              <RadioGroup
                aria-labelledby="recipients-label"
                value={recipientMode}
                onValueChange={(value) => setRecipientMode(value as RecipientMode)}
                disabled={isSending}
                className="flex flex-wrap gap-x-6 gap-y-2"
              >
                <label
                  htmlFor="recipients-all"
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <RadioGroupItem id="recipients-all" value="all" />
                  All participants ({players.length})
                </label>
                <label
                  htmlFor="recipients-selected"
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <RadioGroupItem id="recipients-selected" value="selected" />
                  Selected participants
                </label>
              </RadioGroup>

              {recipientMode === 'selected' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1">
                    <Input
                      type="search"
                      aria-label="Search participants"
                      placeholder="Search participants"
                      value={playerSearch}
                      onChange={(e) => setPlayerSearch(e.currentTarget.value)}
                      className="h-8 flex-1"
                      disabled={isSending}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSending || visiblePlayers.length === 0}
                      onClick={() =>
                        setSelectedPlayerIds((prev) =>
                          Array.from(
                            new Set([...prev, ...visiblePlayers.map((p) => p.id)])
                          )
                        )
                      }
                    >
                      Select shown
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSending || selectedPlayerIds.length === 0}
                      onClick={() => setSelectedPlayerIds([])}
                    >
                      Clear
                    </Button>
                  </div>

                  <div className="max-h-56 divide-y overflow-y-auto rounded-md border">
                    {visiblePlayers.length === 0 ? (
                      <p className="px-3 py-4 text-sm text-muted-foreground">
                        No participants match.
                      </p>
                    ) : (
                      visiblePlayers.map((player) => (
                        <label
                          key={player.id}
                          htmlFor={`recipient-${player.id}`}
                          className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50"
                        >
                          <Checkbox
                            id={`recipient-${player.id}`}
                            checked={selectedSet.has(player.id)}
                            onCheckedChange={(checked) =>
                              togglePlayer(player.id, checked === true)
                            }
                            disabled={isSending}
                          />
                          <span className="truncate">{player.name}</span>
                        </label>
                      ))
                    )}
                  </div>

                  <p className="text-xs text-muted-foreground tabular-nums">
                    {selectedPlayerIds.length} of {players.length} selected
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label id="email-rule-label">Email</Label>
              <RadioGroup
                aria-labelledby="email-rule-label"
                value={effectiveRule}
                onValueChange={(value) => setEmailRule(value as EmailRule)}
                disabled={isSending || !smtpConfigured}
                className="space-y-1.5"
              >
                {(
                  [
                    ['fallback', 'Fallback only', 'Email people who have no push-enabled device'],
                    ['all', 'Everyone with an email', 'Email all, even if they also get the push'],
                    ['off', 'Off', 'Portal and push only'],
                  ] as const
                ).map(([value, label, hint]) => (
                  <label
                    key={value}
                    htmlFor={`email-rule-${value}`}
                    className="flex cursor-pointer items-start gap-2 text-sm"
                  >
                    <RadioGroupItem id={`email-rule-${value}`} value={value} className="mt-0.5" />
                    <span>
                      {label}
                      <span className="block text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
              {smtpConfigured ? (
                effectiveRule !== 'off' && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {emailPreview.recipients.length}{' '}
                    {emailPreview.recipients.length === 1 ? 'participant' : 'participants'} will be
                    emailed, {emailPreview.skippedNoEmail} without an email address{' '}
                    {emailPreview.skippedNoEmail === 1 ? 'is' : 'are'} skipped.
                  </p>
                )
              ) : (
                <p className="text-xs text-muted-foreground">
                  Email is not set up on this server (SMTP is not configured), so notices go to
                  the portal and push only.
                </p>
              )}

              <div className="space-y-1.5 pt-1">
                <Label htmlFor="notice-extra-emails">Additional email addresses</Label>
                <Textarea
                  id="notice-extra-emails"
                  placeholder="coach@example.com, parent@example.com"
                  value={extraEmailsText}
                  onChange={(e) => setExtraEmailsText(e.currentTarget.value)}
                  rows={2}
                  disabled={isSending || !smtpConfigured}
                />
                {smtpConfigured && invalidExtras.length > 0 && (
                  <p className="text-xs text-destructive">
                    Not a valid email: {invalidExtras.slice(0, 3).join(', ')}
                    {invalidExtras.length > 3 ? '…' : ''}
                  </p>
                )}
                {smtpConfigured && extraEmails.length > MAX_EXTRA_EMAILS && (
                  <p className="text-xs text-destructive">
                    At most {MAX_EXTRA_EMAILS} addresses per notice.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Always emailed when listed, whatever the choice above. They get the message without a private link.
                </p>
              </div>
            </div>

            {error && (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            )}

            <Button type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
              {isSending ? (
                <>
                  <Loader2Icon className="size-4 animate-spin" />
                  Sending...
                </>
              ) : (
                'Send notice'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Sent notices</CardTitle>
        </CardHeader>
        <CardContent>
          {notices.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing sent yet. Notices you send appear here.
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {notices.map((notice) => (
                <div key={notice.id} className="space-y-1 p-4">
                  <h3 className="font-semibold leading-snug">{notice.title}</h3>
                  <MarkdownContent markdown={notice.body} className="text-muted-foreground" />
                  <p
                    suppressHydrationWarning
                    className="text-xs text-muted-foreground tabular-nums"
                  >
                    {formatNoticeTimestamp(notice.created_at)} ·{' '}
                    {audienceLabel(notice.recipient_player_ids)}
                    {(notice.email_sent_count ?? 0) > 0
                      ? ` · Emailed ${notice.email_sent_count}`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
