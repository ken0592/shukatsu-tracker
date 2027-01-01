const cacheName = "shukatsu-tracker-v156";
const assets = [
  "./",
  "./index.html",
  "./styles.css",
  "./lab-room.css",
  "./lab-my-posts.css",
  "./lab-my-posts.js",
  "./lab-admin.css",
  "./lab-admin.js",
  "./lab-invite.css",
  "./lab-invite.js",
  "./lab-invite-join.css",
  "./lab-invite-join.js",
  "./lab-diorama.js",
  "./lab-launch.js",
  "./lab-launch-gl.js",
  "./lab-rockets.js",
  "./lab-pagoda.js",
  "./lab-clock.js",
  "./lab-mecha.js",
  "./lab-metal.js",
  "./lab-inlay.js",
  "./lab-jelly.js",
  "./lab-gantry.js",
  "./lab-port.js",
  "./lab-polar.js",
  "./lab-mesa.js",
  "./lab-lunar.js",
  "./lab-sky.js",
  "./lab-landscape.js",
  "./lab-clock-ship.js",
  "./lab-hangar-floor.js",
  "./lab-ocean-life.js",
  // Additional panoramas and assets/lab-inlay/*.webp are cached on first use.
  "./assets/lab-harbor.webp",
  "./assets/lab-bridge.webp",
  "./assets/lab-polar.webp",
  "./assets/lab-mesa.webp",
  "./assets/lab-lunar.webp",
  "./assets/lab-polar-back.webp",
  "./assets/lab-mesa-back.webp",
  "./assets/lab-lunar-back.webp",
  "./lab-invite-qr.js",
  "./privacy-settings.css",
  "./privacy-settings.js",
  "./privacy-ai.js",
  "./lab-room-model.js",
  "./lab-bulk-model.js",
  "./lab-bulk.js",
  "./lab-room.js",
  "./scenes.css",
  "./clockwork.css",
  "./atmosphere.css",
  "./storybook.css",
  "./company-cards.css",
  "./assets/card-spring.svg",
  "./assets/card-summer.svg",
  "./assets/card-autumn.svg",
  "./assets/card-winter.svg",
  "./assets/card-prism.svg",
  "./assets/card-circuit.svg",
  "./assets/quest-hall.svg",
  "./assets/clock-interior.svg",
  "./assets/brass-gear.svg",
  "./assets/candy-land.svg",
  "./assets/guild-scroll.svg",
  "./assets/guild-seal.svg",
  "./assets/watch-dial.svg",
  "./assets/butter-cookie.svg",
  "./assets/jam-heart.svg",
  "./assets/chocolate.svg",
  "./season-theme.js",
  "./assets/district-night.webp",
  "./assets/prism-glass.webp",
  "./assets/lakeside.svg",
  "./assets/neon-skyline.svg",
  "./scratchpad.js",
  "./assets/season-spring.svg",
  "./assets/season-summer.svg",
  "./assets/season-autumn.svg",
  "./assets/season-winter.svg",
  "./quotes.js",
  "./ai.js",
  "./career-ai.js",
  "./career-ai.css",
  "./ai-image.js",
  "./ai-image.css",
  "./ai-es.css",
  "./organizer.js",
  "./organizer.css",
  "./icon-ai-validation.js",
  "./company-icons.js",
  "./company-groups.js",
  "./company-pins.js",
  "./company-archive.js",
  "./company-order.js",
  "./company-sort.js",
  "./company-usage.js",
  "./es-drafts.js",
  "./personal-sync-db.js",
  "./personal-sync.js",
  "./company-quick.js",
  "./company-quick.css",
  "./company-layout-sync.js",
  "./company-arrange.js",
  "./company-arrange.css",
  "./csv-import.js",
  "./AI_SETUP.md",
  "./app.js",
  "./mascot-motion.js",
  "./mascot-studio.js",
  "./mascot-worker.js",
  "./mascot-catalog.js",
  "./mascot-rig.js",
  "./mascot-wardrobe.js",
  "./mascot-blink.js",
  "./manifest.json",
  "./icon.svg",
  "./vendor/three.module.min.js",
  "./assets/buddy-spring.png",
  "./assets/buddy-summer.png",
  "./assets/buddy-autumn.png",
  "./assets/buddy-winter.png",
  "./assets/buddy-skeleton.png",
  "./assets/buddy-cyberpunk.png",
  "./assets/buddy-quest.png",
  "./assets/buddy-clockwork.png",
  "./assets/buddy-candy.png"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("shukatsu-tracker-") && key !== cacheName).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  // APIの接続状態や認証情報をオフライン用キャッシュに残さない。
  if (url.origin !== self.location.origin || /^\/api(?:\/|$)/u.test(url.pathname) || event.request.headers.has("Authorization")) return;

  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("./index.html")));
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && !/no-store|private/iu.test(response.headers.get("Cache-Control") || "")) {
          const copy = response.clone();
          event.waitUntil(caches.open(cacheName).then((cache) => cache.put(event.request, copy)).catch(() => {}));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
