'use client';

import { useEffect, useState } from 'react';
import { BellIcon, BellOffIcon, CheckCircle2Icon, InfoIcon, ShareIcon, SmartphoneIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface PushNotificationCardProps {
  token: string;
  vapidPublicKey: string | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectIos(): boolean {
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean(nav.standalone)
  );
}

export function PushNotificationCard({
  token,
  vapidPublicKey,
}: PushNotificationCardProps) {
  const [mounted, setMounted] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const ios = detectIos();
    const standalone = detectStandalone();
    const supported =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;

    setIsIos(ios);
    setIsStandalone(standalone);
    setIsSupported(supported);
    if ('Notification' in window) {
      setPermission(Notification.permission);
    }
    setMounted(true);

    if (!vapidPublicKey || !supported || (ios && !standalone)) {
      return () => {
        active = false;
      };
    }

    (async () => {
      try {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        const registration = await navigator.serviceWorker.ready;
        const existingSub = await registration.pushManager.getSubscription();
        if (active) {
          setSubscription(existingSub);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to initialize push notifications.'
          );
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [vapidPublicKey]);

  async function handleEnable() {
    if (!vapidPublicKey) return;
    setLoading(true);
    setError(null);

    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission !== 'granted') {
        setLoading(false);
        return;
      }

      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const registration = await navigator.serviceWorker.ready;

      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const subJson = sub.toJSON();
      const response = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          endpoint: subJson.endpoint,
          keys: subJson.keys,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        await sub.unsubscribe().catch(() => undefined);
        throw new Error(body?.error || 'Failed to save push subscription.');
      }

      setSubscription(sub);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to enable push notifications.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleDisable() {
    if (!subscription) return;
    setLoading(true);
    setError(null);

    try {
      const endpoint = subscription.endpoint;
      const response = await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          endpoint,
        }),
      });

      if (!response.ok && response.status !== 404) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || 'Failed to remove push subscription.');
      }

      await subscription.unsubscribe();
      setSubscription(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to disable push notifications.'
      );
    } finally {
      setLoading(false);
    }
  }

  if (!mounted) {
    return (
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <BellIcon className="size-5 text-muted-foreground" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium">Round &amp; Notice Alerts</p>
            <p className="text-xs text-muted-foreground">
              Checking notification support…
            </p>
          </div>
        </div>
      </Card>
    );
  }

  if (!vapidPublicKey) {
    return (
      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <InfoIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold">Live Feed Only</p>
                <Badge variant="secondary">Push unavailable</Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Push notifications are not configured on this server. Keep this portal open for live pairings, results, and organizer notices.
              </p>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  if (isIos && !isStandalone) {
    return (
      <Card className="border-amber-500/30 bg-amber-500/5 p-4">
        <div className="flex items-start gap-3">
          <SmartphoneIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold">Enable iPhone / iPad Push Alerts</p>
              <Badge variant="outline">Add to Home Screen</Badge>
            </div>
            <p className="text-sm text-foreground">
              Tap Share → Add to Home Screen, then open from your Home Screen to enable push notifications.
            </p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShareIcon className="size-3.5" aria-hidden="true" />
              iOS requires installed Home Screen web apps for background push alerts.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  if (!isSupported) {
    return (
      <Card className="p-4">
        <div className="flex items-start gap-3">
          <BellOffIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">Push Notifications Unsupported</p>
            <p className="mt-1 text-xs text-muted-foreground">
              This browser does not support Web Push notifications. Your live feed on this page will still update automatically.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  if (permission === 'denied') {
    return (
      <Card className="p-4">
        <div className="flex items-start gap-3">
          <BellOffIcon className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">Notifications Blocked</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Notifications are blocked in your browser settings. Allow notifications for this site in your browser settings, then reload this page.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {subscription ? (
            <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <BellIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold">Round &amp; Notice Alerts</p>
              {subscription ? (
                <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                  Enabled
                </Badge>
              ) : (
                <Badge variant="secondary">Off</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {subscription
                ? 'You will receive push notifications when new pairings or organizer notices are posted.'
                : 'Get instant alerts on your device when new round pairings or organizer notices are published.'}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {subscription ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDisable}
              disabled={loading}
            >
              <BellOffIcon className="size-4" aria-hidden="true" />
              {loading ? 'Disabling…' : 'Disable Notifications'}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={handleEnable}
              disabled={loading}
            >
              <BellIcon className="size-4" aria-hidden="true" />
              {loading ? 'Enabling…' : 'Enable Notifications'}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <p className="mt-3 text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}
