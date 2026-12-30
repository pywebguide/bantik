// Офлайн-работа. Страница и скрипты: сначала сеть, при обрыве кэш. Музыка: сначала кэш, она не меняется.
// Сменил музыку или хочешь сбросить старый кэш: увеличь номер в CACHE.
"use strict";
const CACHE = "bantik-3";
const WAIT = 1500; // столько ждём сеть, если в кэше уже есть запас
const FILES = [
  "./", "index.html", "style.css",
  "box.js", "gen.js", "levels.js", "endless.js", "items.js", "notes.js", "store.js", "audio.js", "engine.js", "art.js", "art3.js", "view3.js", "main.js",
  "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"
];
const MUSIC = ["music/menu.mp3", "music/play.mp3"];

async function keep(cache, url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (res.status === 200) await cache.put(url, res.clone());
  return res;
}

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // allSettled: нет одного файла, остальные всё равно сохранятся
    await Promise.allSettled(FILES.concat(MUSIC).map(f => keep(cache, new URL(f, self.location).href)));
    // Шрифты и картинки, на которые ссылается style.css
    try {
      const cssUrl = new URL("style.css", self.location).href;
      const css = await (await cache.match(cssUrl)).text();
      const urls = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
        .map(m => new URL(m[1], cssUrl))
        .filter(u => u.origin === self.location.origin);
      await Promise.allSettled(urls.map(u => { u.hash = ""; return keep(cache, u.href); }));
    } catch (err) { /* нет стилей, нечего и разбирать */ }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("bantik-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (/\.(mp3|m4a)$/.test(url.pathname)) e.respondWith(music(req, url));
  else e.respondWith(networkFirst(e, req, url));
});

async function networkFirst(e, req, url) {
  const cache = await caches.open(CACHE);
  const key = url.origin + url.pathname;
  const net = fetch(req, req.mode === "navigate" ? undefined : { cache: "no-cache" }).then(async res => {
    if (res.status === 200 && !res.redirected) await cache.put(key, res.clone()).catch(() => {});
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  const saved = await cache.match(key) ||
    (req.mode === "navigate" ? await cache.match(new URL("index.html", self.location).href) : undefined);
  if (!saved) return net.catch(() => Response.error());
  const late = new Promise(r => setTimeout(r, WAIT, saved));
  // Ошибка сервера тоже повод взять запас
  return Promise.race([net.then(r => r.ok ? r : saved, () => saved), late]);
}

// Safari просит mp3 кусками и не играет, если в ответ пришёл не 206. Храним файл целиком и режем сами.
async function music(req, url) {
  const cache = await caches.open(CACHE);
  const key = url.origin + url.pathname;
  let res = await cache.match(key);
  if (!res) {
    try { res = await keep(cache, key); } catch (err) { return Response.error(); }
    if (res.status !== 200) return res;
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
