// Shows notifications and opens the right screen when one is tapped. It stores no pages.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('push', event => {
  let data = {}
  try {
    data = event.data.json()
  } catch {
    // Phones require a notification for every push, so an unreadable one still shows something.
  }
  const work = [
    self.registration.showNotification(data.title || 'Family Training Board', {
      body: data.body || 'You have a new message.',
      tag: data.tag || 'board',
      renotify: true,
      icon: '/icon-192.png',
      data: { url: data.url || '/messages' },
    }),
  ]
  if (data.unread && self.navigator.setAppBadge) work.push(self.navigator.setAppBadge(data.unread).catch(() => {}))
  event.waitUntil(Promise.all(work))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/messages', self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      if (!open) return self.clients.openWindow(url.href)
      await open.focus().catch(() => {})
      await open.navigate(url.href).catch(() => self.clients.openWindow(url.href))
    })(),
  )
})
