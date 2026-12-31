self.addEventListener('push', (event) => {
  const messages = {
    published: 'A new shift has been published.',
    exchanged: 'A shift swap has been approved.',
    cancelled: 'A published shift has been cancelled.',
  };
  const action = event.data?.json()?.event;
  event.waitUntil(
    self.registration.showNotification('Roster update', {
      body: messages[action] || 'Check your latest shifts.',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/hr/roster'));
});
