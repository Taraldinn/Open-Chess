'use client';

import { useState } from 'react';
import {
  BellIcon,
  BellRingIcon,
  ClockIcon,
  Loader2Icon,
  SendIcon,
  SmartphoneIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { notify } from '@/lib/notify';
import { sendTournamentNoticeAction } from '@/lib/actions/notifications';

export interface TournamentNoticeItem {
  id: string;
  tournament_id: string;
  title: string;
  body: string;
  created_by: string | null;
  created_at: string;
}

interface NoticesManagementClientProps {
  tournament: {
    id: string;
    slug: string;
    name: string;
  };
  initialNotices: TournamentNoticeItem[];
  initialSubscriberCount: number;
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
}: NoticesManagementClientProps) {
  const [notices, setNotices] = useState<TournamentNoticeItem[]>(initialNotices);
  const [subscriberCount, setSubscriberCount] = useState<number>(initialSubscriberCount);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  const canSubmit =
    !isSending && trimmedTitle.length >= 2 && trimmedBody.length >= 2;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSending(true);
    setError(null);

    try {
      const res = await sendTournamentNoticeAction(tournament.id, {
        title: trimmedTitle,
        body: trimmedBody,
      });

      if (res.notice) {
        setNotices((prev) => [res.notice as TournamentNoticeItem, ...prev]);
      }

      if (typeof res.prunedCount === 'number' && res.prunedCount > 0) {
        setSubscriberCount((prev) => Math.max(0, prev - res.prunedCount));
      }

      setTitle('');
      setBody('');

      notify({
        title: 'Notice sent',
        message:
          res.sentCount > 0
            ? `Published and pushed to ${res.sentCount} subscribed ${res.sentCount === 1 ? 'device' : 'devices'}.`
            : 'Notice published to the tournament feed.',
        color: 'green',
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

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      {/* Send Custom Notification Form */}
      <Card className="h-fit">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg">
              <BellRingIcon className="size-4 text-primary" />
              Send Custom Notification
            </CardTitle>
            <Badge variant="secondary" className="gap-1.5 tabular-nums">
              <SmartphoneIcon className="size-3.5" />
              {subscriberCount} subscribed {subscriberCount === 1 ? 'device' : 'devices'}
            </Badge>
          </div>
          <CardDescription>
            Broadcast an announcement to players on their private portal and send a push
            notification to subscribed devices.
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
              <p className="text-xs text-muted-foreground">
                2–120 characters ({trimmedTitle.length}/120)
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notice-body">Message</Label>
              <Textarea
                id="notice-body"
                placeholder="Share room updates, schedule changes, or important arbiter announcements..."
                value={body}
                onChange={(e) => setBody(e.currentTarget.value)}
                rows={4}
                maxLength={2000}
                required
                disabled={isSending}
              />
              <p className="text-xs text-muted-foreground">
                2–2000 characters ({trimmedBody.length}/2000)
              </p>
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
                <>
                  <SendIcon className="size-4" />
                  Send notification
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Sent Notices History */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg">
              <BellIcon className="size-4 text-primary" />
              Sent Notices
            </CardTitle>
            <Badge variant="outline" className="tabular-nums">
              {notices.length} {notices.length === 1 ? 'notice' : 'notices'}
            </Badge>
          </div>
          <CardDescription>
            History of announcements sent for {tournament.name}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {notices.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
              <BellIcon className="size-8 text-muted-foreground" />
              <p className="font-medium">No notices sent yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Use the form to send your first announcement to players and subscribed devices.
              </p>
            </div>
          ) : (
            <div className="divide-y rounded-lg border">
              {notices.map((notice) => (
                <div key={notice.id} className="space-y-1.5 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-semibold leading-snug">{notice.title}</h3>
                    <span
                      suppressHydrationWarning
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums"
                    >
                      <ClockIcon className="size-3" />
                      {formatNoticeTimestamp(notice.created_at)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                    {notice.body}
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
