// FleetGuard Service Worker v1.0
const CACHE_NAME = 'fleetguard-v1.2';
const STATIC_ASSETS = [
  '/index.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

// ─── Install ───────────────────────────────────────────────────────────────
self.addEventListener('install', event => {
  console.log('[SW] Installing FleetGuard Service Worker...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[SW] Caching app shell');
      return cache.addAll(STATIC_ASSETS).catch(err => {
        console.warn('[SW] Some assets failed to cache:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// ─── Activate ──────────────────────────────────────────────────────────────
self.addEventListener('activate', event => {
  console.log('[SW] Activating FleetGuard Service Worker...');
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      );
    }).then(() => self.clients.claim())
  );
});

// ─── Fetch (Cache-first with network fallback) ─────────────────────────────
self.addEventListener('fetch', event => {
  // Skip non-GET and cross-origin requests
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith(self.location.origin)) return;

  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      if (cachedResponse) {
        // Serve from cache, update in background
        fetch(event.request).then(networkResponse => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then(cache => {
              cache.put(event.request, networkResponse.clone());
            });
          }
        }).catch(() => {});
        return cachedResponse;
      }
      // Not in cache — fetch from network
      return fetch(event.request).then(networkResponse => {
        if (!networkResponse || networkResponse.status !== 200) return networkResponse;
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then(cache => {
          cache.put(event.request, responseToCache);
        });
        return networkResponse;
      }).catch(() => {
        // Offline fallback
        return caches.match('/index.html');
      });
    })
  );
});

// ─── Push Notifications ────────────────────────────────────────────────────
self.addEventListener('push', event => {
  console.log('[SW] Push notification received');
  let data = {
    title: 'FleetGuard Alert',
    body: 'A vehicle document is expiring soon!',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-96.png',
    tag: 'fleetguard-reminder',
    data: { url: '/index.html#alerts' }
  };

  if (event.data) {
    try {
      const payload = event.data.json();
      data = { ...data, ...payload };
    } catch (e) {
      data.body = event.data.text() || data.body;
    }
  }

  const options = {
    body: data.body,
    icon: data.icon,
    badge: data.badge,
    tag: data.tag,
    vibrate: [200, 100, 200, 100, 200],
    requireInteraction: true,
    actions: [
      { action: 'view', title: '👁 View Details' },
      { action: 'dismiss', title: '✕ Dismiss' }
    ],
    data: data.data
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// ─── Notification Click ────────────────────────────────────────────────────
self.addEventListener('notificationclick', event => {
  console.log('[SW] Notification clicked:', event.action);
  event.notification.close();

  if (event.action === 'dismiss') return;

  const urlToOpen = (event.notification.data && event.notification.data.url)
    ? event.notification.data.url
    : '/index.html#alerts';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
      // Focus existing window if open
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.focus();
          client.navigate(urlToOpen);
          return;
        }
      }
      // Open new window
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});

// ─── Background Sync (for offline queued actions) ─────────────────────────
self.addEventListener('sync', event => {
  if (event.tag === 'sync-vehicles') {
    console.log('[SW] Background sync: vehicles');
    event.waitUntil(syncVehicleData());
  }
});

async function syncVehicleData() {
  // Placeholder for future backend sync
  console.log('[SW] Syncing vehicle data...');
}

// ─── Periodic Background Sync (for daily reminders) ───────────────────────
self.addEventListener('periodicsync', event => {
  if (event.tag === 'daily-reminder-check') {
    event.waitUntil(checkExpiringDocuments());
  }
});

async function checkExpiringDocuments() {
  // This runs in background — check for expiring documents and notify
  try {
    const allClients = await clients.matchAll();
    if (allClients.length === 0) {
      // App is in background — show notification if needed
      await self.registration.showNotification('FleetGuard Daily Check', {
        body: 'Open the app to check your vehicle document statuses.',
        icon: '/icons/icon-192.png',
        tag: 'daily-check'
      });
    }
  } catch (err) {
    console.warn('[SW] Periodic sync error:', err);
  }
}

// ─── Message Handling (from main app) ─────────────────────────────────────
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag, url } = event.data.payload;
    self.registration.showNotification(title || 'FleetGuard', {
      body: body || 'Document expiry reminder',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-96.png',
      tag: tag || 'fleetguard-alert',
      vibrate: [200, 100, 200],
      requireInteraction: true,
      data: { url: url || '/index.html#alerts' }
    });
  }
});