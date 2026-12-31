self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "Convo", body: event.data.text() };
  }

  const title = payload.title || "Convo";
  const body = payload.body || "Bạn có thông báo mới";
  const icon = payload.icon || "/favicon.svg";
  const badge = payload.badge || "/favicon.svg";
  const tag = payload.tag || "convo-notification";
  const url = payload.url || "/";
  const data = Object.assign({ url }, payload.data || {});

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const hasFocusedVisibleClient = clientList.some(
          (client) => client.focused && client.visibilityState === "visible"
        );
        if (hasFocusedVisibleClient) {
          return;
        }
        return self.registration.showNotification(title, {
          body,
          icon,
          badge,
          tag,
          renotify: true,
          data,
        });
      })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || "/";
  const conversationId = notifData.conversationId;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            client.postMessage({
              type: "OPEN_CONVERSATION",
              conversationId,
              url: targetUrl,
            });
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
