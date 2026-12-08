function resolveSafeNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return '/';
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('//')) {
    return '/';
  }

  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin) {
      const relative = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      if (relative.startsWith('//')) {
        return '/';
      }
      return relative;
    }
  } catch {
    return '/';
  }

  return '/';
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed;
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) {
          payload = { body: text };
        }
      } catch {
        payload = {};
      }
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'Bengal Swiss';
  const body = typeof payload.body === 'string' ? payload.body : '';
  const url = resolveSafeNotificationUrl(payload.url);
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim()
      : undefined;

  const options = {
    body,
    data: { url },
  };

  if (tag) {
    options.tag = tag;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const safePath = resolveSafeNotificationUrl(event.notification?.data?.url);
  const targetUrl = `${self.location.origin}${safePath}`;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url === targetUrl && 'focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
