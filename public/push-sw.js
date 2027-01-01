self.addEventListener('push', event => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data ? event.data.text() : '' }
  }

  event.waitUntil(self.registration.showNotification(payload.title || 'Habit reminder', {
    body: payload.body || 'It is time for your habit.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: payload.tag,
    data: { url: payload.url || '/' },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
    const existingClient = clientList.find(client => client.url === targetUrl)
    if (existingClient) return existingClient.focus()
    return self.clients.openWindow(targetUrl)
  }))
})
