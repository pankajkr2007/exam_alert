const CACHE = 'pknotifyx-v1';
const SHELL = ['./','./index.html','./manifest.json','./icon.svg'];

// ── Install ──────────────────────────────────────────────
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});

// ── Activate ─────────────────────────────────────────────
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ── Fetch (cache-first, fallback to network) ─────────────
self.addEventListener('fetch', e => {
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).catch(() => caches.match('./index.html')))
  );
});

// ── Scheduled alarm store (in-memory; rehydrated on each SW wake) ─
const alarms = new Map();

// ── Message from page: schedule / cancel alarms ──────────
self.addEventListener('message', e => {
  const msg = e.data;
  if (!msg) return;

  if (msg.type === 'SCHEDULE') {
    const { exam, alerts } = msg; // alerts: [{msUntil, label}]
    // Clear existing alarms for this exam
    const existing = alarms.get(exam.id) || [];
    existing.forEach(t => clearTimeout(t));
    const timers = alerts
      .filter(a => a.msUntil > 0 && a.msUntil < 8 * 24 * 3600 * 1000)
      .map(a =>
        setTimeout(() => fireNotif(exam, a.label), a.msUntil)
      );
    alarms.set(exam.id, timers);
  }

  if (msg.type === 'CANCEL') {
    const timers = alarms.get(msg.examId) || [];
    timers.forEach(t => clearTimeout(t));
    alarms.delete(msg.examId);
  }
});

// ── Push (for real FCM integration) ─────────────────────
self.addEventListener('push', e => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(
    self.registration.showNotification(d.title || 'PK NotifyX', {
      body: d.body || 'Exam reminder',
      icon: './icon.svg',
      badge: './icon.svg',
      vibrate: [100, 50, 100, 50, 200],
      tag: d.tag || 'pknotifyx',
      requireInteraction: true,
      data: d
    })
  );
});

// ── Notification click ────────────────────────────────────
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) if (c.url.includes(self.location.origin) && 'focus' in c) return c.focus();
      return clients.openWindow('./');
    })
  );
});

// ── Fire local notification ───────────────────────────────
function fireNotif(exam, label) {
  self.registration.showNotification(`⏰ ${label}: ${exam.subject}`, {
    body: `${exam.courseCode ? '[' + exam.courseCode + '] ' : ''}${exam.date} at ${formatTime(exam.time)}${exam.venue ? ' · ' + exam.venue : ''}`,
    icon: './icon.svg',
    badge: './icon.svg',
    vibrate: [200, 100, 200, 100, 400],
    tag: `exam-${exam.id}-${label}`,
    requireInteraction: true,
    silent: false
  });
}

function formatTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2,'0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
