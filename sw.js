// عامل الخدمة للتطبيق المثبّت. الشبكة أولًا دائمًا، فلا تظهر نسخة قديمة ما دام الإنترنت متوفرًا.
// بيانات الطلبات لا تُحفظ هنا أبدًا، فطلبات Firebase تمر كما هي.
const CACHE = "mubdi-v1", SHELL = ["offline.html", "css/style.css", "assets/anbar-logo.webp"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith("mubdi-") && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), key = url.origin + url.pathname;
    try {
      // no-cache: يسأل الخادم عن نسخة أحدث بدل انتظار الذاكرة المؤقتة للمتصفح
      const res = request.mode === "navigate" ? await fetch(key, { cache: "no-cache" }) : await fetch(request, { cache: "no-cache" });
      if (res.ok && !res.redirected) e.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (err) {
      const old = await cache.match(key) || (request.mode === "navigate" && await cache.match(new URL("offline.html", self.registration.scope).href));
      if (old) return old;
      throw err;
    }
  })());
});
