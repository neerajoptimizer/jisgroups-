// Shows new-lead notifications for the admin dashboard (server/push.ts sends them), also while it is closed.
self.addEventListener("push", (event) => {
  const { title, body, url, tag } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, tag, icon: "/images/logo.png", vibrate: [300, 150, 300], requireInteraction: true, data: url }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // A new window, so an open dashboard keeps any unsaved text.
  event.waitUntil(self.clients.openWindow(event.notification.data));
});
