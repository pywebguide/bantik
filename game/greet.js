// Поздравления: строка в меню, окно по праздникам и картинка в этом окне (снег, салют, сердце).
// Слова можно править свободно. Имя берётся из notes.js (BT.FOR.name), id не менять: по ним помним, что уже показано.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});

  /* ───── слова ───── */
  // «С Новым годом» + имя: «С Новым годом, Лариса»
  const dear = text => { const n = BT.FOR && BT.FOR.name; return n ? text + ", " + n : text; };
  const look = () => { const n = BT.FOR && BT.FOR.name; return n ? n + ", смотри!" : "Смотри!"; };

  const first = () => ({
    id: "v3", scene: "heart", title: look(),
    text: "Игра стала объёмной: проведи пальцем, и фигура повернётся. А\u00a0ещё у тебя теперь есть своя комната и\u00a0письма. Внутри подарков спрятаны буквы твоего имени.",
  });
  // День знакомства из notes.js: BT.FOR.met
  const ours = d => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec((BT.FOR && BT.FOR.met) || ""); return !!m && +m[1] === d.m && +m[2] === d.d; };
  function holiday(d) {
    if (ours(d)) return {
      id: "met-" + d.y, scene: "heart", title: dear("Наш день") + "!",
      text: "В этот день мы познакомились. Спасибо, что ты есть. Сегодняшний подарок посмотри обязательно.",
    };
    if (d.m === 12 && d.d === 31) return {
      id: "ny-eve-" + (d.y + 1), scene: "snow", title: dear("С\u00a0наступающим") + "!",
      text: "Пусть в новом году у тебя будет больше спокойных дней и поводов посмеяться. А сегодня просто хорошего вечера. Обнимаю.",
    };
    if (d.m === 1 && d.d <= 7) return {
      id: "ny-" + d.y, scene: "salute", title: dear("С\u00a0Новым\u00a0годом") + "!",
      text: "Пусть " + d.y + "-й будет к тебе добрым. Отдыхай, ешь мандарины и никуда не торопись. Обнимаю.",
    };
    if (d.m === 2 && d.d === 14) return {
      id: "feb14-" + d.y, scene: "heart", title: dear("С\u00a014\u00a0февраля") + "!",
      text: "Хотел написать что-нибудь умное, а вышло коротко: мне с тобой хорошо.",
    };
    if (d.m === 3 && d.d === 8) return {
      id: "mar8-" + d.y, scene: "heart", title: dear("С\u00a08\u00a0Марта") + "!",
      text: "Сегодня отдыхай и ничего не делай. Завтра, если захочешь, тоже.",
    };
    return null;
  }

  // Дата: Date, строка "2026-12-31" или ничего (тогда сейчас). Всё по местному времени.
  function day(date) {
    const s = typeof date === "string" && /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
    if (s) return { y: +s[1], m: +s[2], d: +s[3] };
    const t = date == null ? new Date() : new Date(date);
    return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
  }
  const mark = id => "greet-" + id;

  function line(date) {
    const d = day(date);
    if (ours(d)) return dear("Сегодня наш день");
    if (d.m === 12 && d.d >= 20) return dear("С наступающим");
    if (d.m === 1 && d.d <= 7) return dear("С Новым годом");
    if (d.m === 2 && d.d === 14) return dear("С 14 февраля");
    if (d.m === 3 && d.d === 8) return dear("С 8 Марта");
    return "";
  }
  // Сначала рассказ о новой версии, потом праздник
  function pending(date) {
    for (const g of [first(), holiday(day(date))]) if (g && !BT.Store.seen(mark(g.id))) return g;
    return null;
  }
  const shown = id => BT.Store.markSeen(mark(id));

  /* ───── картинка ───── */
  const calm = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const STILL = { snow: 3, salute: 5.2, heart: 0.9 }; // какой миг показать, если движение выключено
  const TAU = Math.PI * 2;
  // Случайное число от 0 до 1, одно и то же для одного номера: картинка зависит только от времени
  const rnd = n => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

  // Неподвижную часть рисуем один раз на запасной холст, в кадре только переносим
  let kept = null;
  function still(c, W, H, name, draw) {
    const q = c.getTransform().a || 1, id = [name, W, H, q].join();
    if (!kept || kept.id !== id) {
      const cv = root.document.createElement("canvas");
      cv.width = Math.ceil(W * q);
      cv.height = Math.ceil(H * q);
      const g = cv.getContext("2d");
      g.scale(q, q);
      draw(g);
      kept = { id, cv };
    }
    c.drawImage(kept.cv, 0, 0, kept.cv.width / q, kept.cv.height / q);
  }

  function night(c, W, H) {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#241447");
    g.addColorStop(0.65, "#5a3a8c");
    g.addColorStop(1, "#a57cc4");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#fff4d6";
    c.globalAlpha = 0.75;
    c.beginPath();
    for (let i = 0; i < 26; i++) {
      const x = rnd(i) * W, y = rnd(i + 50) * H * 0.55, r = 0.4 + rnd(i + 90) * 0.7;
      c.moveTo(x + r, y);
      c.arc(x, y, r, 0, TAU);
    }
    c.fill();
    c.globalAlpha = 1;
  }
  function hill(c, W, H, y, amp, shift, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, H);
    for (let i = 0; i <= 12; i++) c.lineTo(W * i / 12, H * y - Math.sin(i / 12 * Math.PI * 1.7 + shift) * H * amp);
    c.lineTo(W, H);
    c.fill();
  }
  function tree(c, x, y, h, dark, snow) {
    for (let i = 0; i < 3; i++) {
      const top = y - h * (0.46 + i * 0.27), w = h * (0.34 - i * 0.075), low = y - h * (0.08 + i * 0.25);
      c.fillStyle = dark;
      c.beginPath();
      c.moveTo(x, top - h * 0.03);
      c.quadraticCurveTo(x + w * 0.3, (top + low) / 2, x + w, low);
      c.quadraticCurveTo(x, low + h * 0.06, x - w, low);
      c.quadraticCurveTo(x - w * 0.3, (top + low) / 2, x, top - h * 0.03);
      c.fill();
      c.strokeStyle = snow;
      c.lineWidth = Math.max(1, h * 0.022);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(x - w * 0.94, low);
      c.quadraticCurveTo(x, low + h * 0.06, x + w * 0.94, low);
      c.stroke();
    }
  }
  function land(c, W, H) {
    hill(c, W, H, 0.8, 0.07, 0.4, "#c3a6dc");
    tree(c, W * 0.12, H * 0.84, H * 0.34, "#3c2a68", "#dccbee");
    tree(c, W * 0.9, H * 0.85, H * 0.28, "#3c2a68", "#dccbee");
    hill(c, W, H, 0.92, 0.05, 2.6, "#f3ebfb");
    const x = W * 0.74, y = H * 0.95, h = H * 0.62;
    tree(c, x, y, h, "#1f5a50", "#f3ebfb");
    star(c, x, y - h * 1.05, h * 0.075, "#ffd36b");
  }
  // Огоньки на ёлке
  function lights(c, W, H, t) {
    const x = W * 0.74, y = H * 0.95, h = H * 0.62;
    const colors = ["#ffd36b", "#ff7f92", "#fff4d6"];
    for (let i = 0; i < 9; i++) {
      const lvl = Math.floor(i / 3), side = i % 3 - 1;
      c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 2.2 + i * 2.1);
      c.fillStyle = colors[(i + lvl) % 3];
      c.beginPath();
      c.arc(x + side * h * (0.2 - lvl * 0.05), y - h * (0.16 + lvl * 0.25) + (side ? 0 : h * 0.015), Math.max(1.4, h * 0.022), 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
  }
  function star(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r;
      c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.fill();
  }
  function flakes(c, W, H, t, count) {
    c.fillStyle = "#fff";
    for (let layer = 0; layer < 2; layer++) {
      c.globalAlpha = layer ? 0.95 : 0.55;
      c.beginPath();
      for (let i = layer; i < count; i += 2) {
        const r = (layer ? 1.5 : 0.8) + rnd(i + 7) * 0.9, speed = (layer ? 22 : 13) + rnd(i + 31) * 8;
        const y = (rnd(i + 200) * (H + 8) + t * speed) % (H + 8) - 4;
        const x = (rnd(i + 400) * W + Math.sin(t * 0.7 + i) * 9 + W) % W;
        c.moveTo(x + r, y);
        c.arc(x, y, r, 0, TAU);
      }
      c.fill();
    }
    c.globalAlpha = 1;
  }

  const SPARKS = ["#ffd36b", "#ff8fa3", "#c9a4ff", "#8fe3d0", "#fff4d6"];
  function salute(c, W, H, t) {
    const period = 2.8, rise = 0.6, count = 4;
    c.lineCap = "round";
    for (let j = 0; j < count; j++) {
      const own = t + j * period / count, n = Math.floor(own / period), s = own - n * period, id = n * count + j;
      const x = W * (0.1 + (j * 0.5 % 1) * 0.36 + rnd(id) * 0.2), y = H * (0.28 + rnd(id + 70) * 0.14);
      const color = SPARKS[Math.floor(rnd(id + 9) * SPARKS.length)];
      c.strokeStyle = color;
      if (s < rise) {
        const at = q => H * 0.8 + (y - H * 0.8) * (1 - (1 - q) * (1 - q)), q = s / rise;
        c.globalAlpha = 0.8;
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(x, at(Math.max(0, q - 0.12)));
        c.lineTo(x, at(q));
        c.stroke();
        continue;
      }
      const k = (s - rise) / (period - rise);
      if (k > 0.85) continue;
      const R = H * (0.24 + rnd(id + 33) * 0.1), out = q => R * (1 - Math.pow(1 - Math.max(0, q), 4)), fall = k * k * H * 0.22;
      c.globalAlpha = Math.pow(1 - k / 0.85, 0.7);
      for (let ring = 0; ring < 2; ring++) {
        const rays = ring ? 10 : 18, q = ring ? 0.55 : 1;
        c.lineWidth = ring ? 1.6 : 2.4;
        c.strokeStyle = ring ? "#fff4d6" : color;
        c.beginPath();
        for (let i = 0; i < rays; i++) {
          const a = i / rays * TAU + rnd(id) * 3, dx = Math.cos(a) * q, dy = Math.sin(a) * q, r0 = out(k - 0.16), r1 = out(k) + 0.5;
          c.moveTo(x + dx * r0, y + dy * r0 + fall * 0.75);
          c.lineTo(x + dx * r1, y + dy * r1 + fall);
        }
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  }

  // Сердце из кубиков, как фигуры в игре
  const HEART = [".##...##.", "####.####", "#########", "#########", ".#######.", "..#####..", "...###...", "....#...."];
  const DEEP = 3;
  const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  let faces = null;
  function heartFaces() {
    const w = HEART[0].length, h = HEART.length, out = [];
    const has = (x, y, z) => z >= 0 && z < DEEP && y >= 0 && y < h && HEART[h - 1 - y][x] === "#";
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) for (let z = 0; z < DEEP; z++) {
      if (!has(x, y, z)) continue;
      SIDES.forEach((N, n) => {
        if (has(x + N[0], y + N[1], z + N[2])) return;
        const o = [x + 0.5 - w / 2 + N[0] / 2, y + 0.5 - h / 2 + N[1] / 2, z + 0.5 - DEEP / 2 + N[2] / 2];
        const a = n >> 1 === 0 ? [0, 0.5, 0] : [0.5, 0, 0], b = n >> 1 === 2 ? [0, 0.5, 0] : [0, 0, 0.5];
        out.push({ o, n, a, b, z: 0 });
      });
    }
    return out;
  }
  function heart(c, W, H, t) {
    still(c, W, H, "heart", g => {
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#f7effd");
      sky.addColorStop(1, "#dcc8ee");
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
    });
    // маленькие сердечки всплывают по бокам
    for (let i = 0; i < 12; i++) {
      const q = (rnd(i + 5) + t * (0.05 + rnd(i) * 0.04)) % 1, x = W * ((i % 2 ? 0.7 : 0.02) + rnd(i + 20) * 0.28);
      c.globalAlpha = Math.sin(q * Math.PI) * 0.6;
      c.fillStyle = i % 3 ? "#c9527a" : "#8a5cc4";
      small(c, x + Math.sin(t + i) * 5, H * (1.05 - q * 1.1), 3.5 + rnd(i + 60) * 4);
    }
    c.globalAlpha = 1;

    faces = faces || heartFaces();
    const beat = 1 + 0.035 * Math.pow(Math.max(0, Math.sin(t * 2.6)), 6);
    const k = Math.min(H / 10.6, W / 12) * beat, yaw = Math.sin(t * 0.6) * 0.85, pitch = 0.3;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const X = v => v[0] * cy + v[2] * sy, Q = v => v[2] * cy - v[0] * sy;
    const Y = v => -(v[1] * cp - Q(v) * sp), Z = v => v[1] * sp + Q(v) * cp;
    // тень
    c.fillStyle = "#7a4fa3";
    c.globalAlpha = 0.2;
    c.beginPath();
    c.ellipse(W / 2, H * 0.94, k * 3.1, k * 0.45, 0, 0, TAU);
    c.fill();
    c.globalAlpha = 1;
    // боковые клетки от дальних к ближним, перёд последним: его ничто не заслоняет
    const seen = faces.filter(f => f.n < 4 && Z(SIDES[f.n]) > 0.001);
    for (const f of seen) f.z = Z(f.o);
    seen.sort((p, q) => p.z - q.z);
    for (const f of faces) if (f.n === 4) seen.push(f);
    const tone = SIDES.map(N => {
      const l = Math.min(1.04, 0.58 + 0.36 * Math.max(0, Z(N)) + 0.36 * N[1]);
      return "rgb(" + Math.round(238 * l) + "," + Math.round(82 * l) + "," + Math.round(122 * l) + ")";
    });
    // Соседние клетки одной стороны красим одним махом: тёмная подложка, на ней клетки чуть меньше.
    // Заливка заметно дешевле обводки.
    const quads = (from, to, m) => {
      c.beginPath();
      for (let i = from; i < to; i++) {
        const f = seen[i], x = W / 2 + X(f.o) * k, y = H * 0.48 + Y(f.o) * k;
        const ax = X(f.a) * k * m, ay = Y(f.a) * k * m, bx = X(f.b) * k * m, by = Y(f.b) * k * m;
        c.moveTo(x - ax - bx, y - ay - by);
        c.lineTo(x + ax - bx, y + ay - by);
        c.lineTo(x + ax + bx, y + ay + by);
        c.lineTo(x - ax + bx, y - ay + by);
      }
      c.fill();
    };
    for (let i = 0, j; i < seen.length; i = j) {
      for (j = i + 1; j < seen.length && seen[j].n === seen[i].n;) j++;
      c.fillStyle = "#94234c";
      quads(i, j, 1.03);
      c.fillStyle = tone[seen[i].n];
      quads(i, j, 0.93);
    }
  }
  function small(c, x, y, r) {
    c.beginPath();
    c.moveTo(x, y + r);
    c.bezierCurveTo(x - r * 1.9, y - r * 0.2, x - r * 0.8, y - r * 1.3, x, y - r * 0.4);
    c.bezierCurveTo(x + r * 0.8, y - r * 1.3, x + r * 1.9, y - r * 0.2, x, y + r);
    c.fill();
  }

  // Рисует всё поле W x H целиком, t в секундах
  function scene(c, W, H, t, name) {
    if (calm.matches) t = STILL[name] || 0;
    c.save();
    if (name === "heart") heart(c, W, H, t);
    else {
      still(c, W, H, "night", g => { night(g, W, H); land(g, W, H); });
      if (name === "salute") salute(c, W, H, t);
      lights(c, W, H, t);
      flakes(c, W, H, t, name === "salute" ? 26 : 70);
    }
    c.restore();
  }

  // Крутит картинку на холсте сама. Возвращает функцию, которая всё останавливает и освобождает память.
  function play(canvas, name) {
    const c = canvas.getContext("2d"), t0 = performance.now();
    let raf = 0;
    const frame = now => {
      const W = canvas.clientWidth, H = canvas.clientHeight, q = Math.min(root.devicePixelRatio || 1, 3);
      const w = Math.round(W * q), h = Math.round(H * q);
      if (w && h) {
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        c.setTransform(q, 0, 0, q, 0, 0);
        scene(c, W, H, Math.max(0, now - t0) / 1000, name);
      }
      raf = root.requestAnimationFrame(frame);
    };
    raf = root.requestAnimationFrame(frame);
    return () => { root.cancelAnimationFrame(raf); canvas.width = canvas.height = 1; kept = null; };
  }

  BT.Greet = { line, pending, shown, scene, play };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Greet;
})(typeof window !== "undefined" ? window : globalThis);
