// Офлайн-работа. Игра всегда берётся из одного запаса, поэтому файлы разных версий не смешиваются.
// Любая правка игры: увеличь номер здесь и VERSION в main.js, иначе телефон её не увидит.
"use strict";
const CACHE = "bantik-6";
const FILES = [
  "./", "index.html", "podarok.html", "game/style.css", "game/days.css", "game/room.css", "game/gift-maker.css",
  "game/box.js", "game/shapes.js", "game/shapes2.js", "game/glyphs.js", "game/gen.js", "game/levels.js", "game/endless.js", "game/items.js", "game/notes.js",
  "game/store.js", "game/backup.js", "game/gift.js", "game/audio.js", "game/engine.js", "game/greet.js", "game/art.js", "game/art3.js", "game/fx3.js", "game/map3.js",
  "game/tint.js", "game/view3.js", "game/scene3.js", "game/things.js", "game/room3.js", "game/days.js", "game/menu3.js", "game/main.js", "game/gift-maker.js",
  "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"
];
const MUSIC = ["music/menu.mp3", "music/play.mp3"];

// Номер версии в адресе, чтобы хостинг не подсунул старую копию
async function keep(cache, url) {
  const res = await fetch(url + "?v=" + CACHE, { cache: "reload" });
  if (!res.ok) throw new Error(res.status + " " + url);
  await cache.put(url, res.clone());
  return res;
}

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE), full = f => new URL(f, self.location).href;
    // не скачался хоть один файл: остаёмся на прежней версии и пробуем в другой раз
    await Promise.all(FILES.map(f => keep(cache, full(f))));
    const css = await (await cache.match(full("game/style.css"))).text();
    const urls = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(m => new URL(m[1], full("game/style.css"))).filter(u => u.origin === self.location.origin);
    await Promise.allSettled(urls.map(u => { u.hash = ""; return keep(cache, u.href); }).concat(MUSIC.map(f => keep(cache, full(f)))));
  })());
});
self.addEventListener("message", e => { if (e.data === "go") self.skipWaiting(); });

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("bantik-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
    for (const c of await self.clients.matchAll()) c.postMessage({ version: CACHE });
  })());
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (/\.(mp3|m4a)$/.test(url.pathname)) e.respondWith(music(req, url));
  else e.respondWith(saved(req, url));
});

async function saved(req, url) {
  const cache = await caches.open(CACHE);
  return await cache.match(url.origin + url.pathname) ||
    fetch(req).catch(async () => (req.mode === "navigate" && await cache.match(new URL("index.html", self.location).href)) || Response.error());
}

// Safari просит mp3 кусками и не играет, если в ответ пришёл не 206. Храним файл целиком и режем сами.
async function music(req, url) {
  const cache = await caches.open(CACHE);
  const key = url.origin + url.pathname;
  let res = await cache.match(key);
  if (!res) {
    try { res = await keep(cache, key); } catch (err) { return Response.error(); }
  }
  const range = req.headers.get("range");
  if (!range) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let from = 0, to = size - 1;
  if (m && m[1]) { from = +m[1]; if (m[2]) to = Math.min(+m[2], size - 1); }
  else if (m && m[2]) from = Math.max(0, size - +m[2]);
  if (!m || from > to) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
  return new Response(buf.slice(from, to + 1), {
    status: 206,
    headers: {
      "Content-Type": res.headers.get("Content-Type") || "audio/mpeg",
      "Content-Range": `bytes ${from}-${to}/${size}`,
      "Content-Length": String(to - from + 1),
      "Accept-Ranges": "bytes"
    }
  });
}
