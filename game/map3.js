// Объёмные картинки фигур для списка подарков. BT.Map3.icon(canvas, level, state, size)
// level: нужны только size и shape. state: "locked", "open", "current", "done", "gold".
// size: сторона картинки в точках CSS; без неё берётся ширина холста на странице, иначе 48.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});

  // Взгляд сверху и чуть справа: видны стороны +x, +y, +z. Длинная вглубь фигура (2027 гармошкой) читается с угла.
  const YAW = 0.47, PITCH = 0.45, YY = -Math.cos(PITCH);
  let XX, XY, ZX, ZY;
  function look3(yaw) {
    XX = Math.cos(yaw);
    XY = Math.sin(yaw) * Math.sin(PITCH);
    ZX = -Math.sin(yaw);
    ZY = Math.cos(yaw) * Math.sin(PITCH);
  }

  // top верх, front перёд (сверху вниз), side бок, edge блик на ребре, line швы кубиков
  const LOOK = {
    locked: { top: "#eee6f5", front: ["#dccfe9", "#d3c4e2"], side: "#c6b5d8", edge: "#f8f3fc", line: "#b9a5cd30", shade: "95,60,130", dark: 0.1 },
    open: { top: "#e6d2ff", front: ["#c39cf0", "#a679df"], side: "#8658c2", edge: "#f8efff", line: "#5a2f9630", shade: "70,30,110", dark: 0.26 },
    current: { top: "#fff0bd", front: ["#ffd36e", "#f7ac3c"], side: "#8f55cf", edge: "#fffbe8", line: "#a0560030", shade: "90,35,120", dark: 0.32 },
    done: { top: "#a77be0", front: ["#7442b4", "#552a90"], side: "#40207a", edge: "#d5b8f8", line: "#1f084538", shade: "50,20,90", dark: 0.32 },
    gold: { top: "#fff3bf", front: ["#fbd267", "#e6a02c"], side: "#b56c14", edge: "#fffdf0", line: "#8a4a0033", shade: "120,70,10", dark: 0.3 },
  };

  // Непрозрачный цвет шва: оттенок стороны с подмешанной линией, одна обводка вместо двух
  function mix(tone, line) {
    const n = (c, i) => parseInt(c.slice(i, i + 2), 16), k = n(line, 7) / 255 * 0.7;
    return "rgb(" + [1, 3, 5].map(i => Math.round(n(tone, i) * (1 - k) + n(line, i) * k)) + ")";
  }

  // Простая коробка: три стороны целиком, швы проведёт сетка
  function boxModel([a, b, c]) {
    return { slices: null, box: [c * ZX, b * YY, a * XX, a * XY + c * ZY], left: c * ZX, right: a * XX };
  }

  // Фигура слоями от дальних к ближним; одинаковые соседние слои (сердце, буквы) идут одним толстым.
  // walls: верх и бока [сторона, x, y], front: перёд, up и rim: рёбра с бликом
  function model(s, split) {
    const [a, b, c] = s, box = [1e9, 1e9, -1e9, -1e9];
    const has = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < a && y < b && z < c && s.mask[x + a * (y + b * z)] === 1;
    const slices = [];
    let foot = b, left = 1e9, right = -1e9;
    const same = z => {
      if (split) return false; // в своих цветах слои могут отличаться
      for (let i = a * b * z, e = i + a * b; i < e; i++) if (s.mask[i] !== s.mask[i + a * b]) return false;
      return true;
    };
    for (let z = 0; z < c; z++) {
      const from = z;
      while (z + 1 < c && same(z)) z++;
      const sl = { from, to: z + 1, walls: [], front: [], up: [], rim: [] };
      for (let x = 0; x < a; x++) for (let y = 0; y < b; y++) {
        if (!has(x, y, z)) continue;
        for (let i = 0; i < 8; i++) {
          const X = x + (i & 1), Y = y + (i >> 1 & 1), Z = i >> 2 ? z + 1 : from, px = X * XX + Z * ZX, py = X * XY + Y * YY + Z * ZY;
          if (px < box[0]) box[0] = px;
          if (py < box[1]) box[1] = py;
          if (px > box[2]) box[2] = px;
          if (py > box[3]) box[3] = py;
        }
        if (y < foot) { foot = y; left = 1e9; right = -1e9; }
        if (y === foot) { left = Math.min(left, x * XX + (z + 1) * ZX); right = Math.max(right, (x + 1) * XX + from * ZX); }
        const up = !has(x, y + 1, z), side = !has(x + 1, y, z);
        if (up) sl.walls.push([2, x, y]);
        if (side) sl.walls.push([0, x, y]);
        if (!has(x, y, z + 1)) {
          sl.front.push([x, y]);
          if (up && !has(x, y + 1, z + 1)) sl.up.push([x, y]);
          if (side && !has(x + 1, y, z + 1)) sl.rim.push([x, y]);
        }
      }
      slices.push(sl);
    }
    return { slices, box, left, right };
  }

  // Светлее или темнее: верх и бок одного цвета
  function tone(hex, k) {
    const to = k > 0 ? 255 : 30;
    return "rgb(" + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (to - v) * Math.abs(k)); }) + ")";
  }

  function paint(g, level, state, px, dpr) {
    const s = BT.Box.body(level), own = state === "done" && BT.tint;
    look3(s.mask && s[2] > s[0] * 1.5 ? Math.PI / 4 : YAW);
    let look = LOOK[state];
    if (own) {
      const c = BT.tint(level, [0, 0, 0, 4]);
      look = { ...look, top: tone(c, 0.35), front: [tone(c, 0.08), tone(c, -0.08)], side: tone(c, -0.3), edge: "#ffffff", line: "#3a1a4a40" };
    }
    const m = s.mask ? model(s, own) : boxModel(s), [x0, y0, x1, y1] = m.box;
    const color = (x, y, z, n) => own ? tone(BT.tint(level, [x, y, z, n]), n === 2 ? 0.3 : n === 0 ? -0.26 : 0) : n === 2 ? look.top : n === 0 ? look.side : front;
    const w = x1 - x0, h = y1 - y0;
    // маленькие коробки чуть меньше, чтобы рост подарков был заметен
    const grow = s.mask ? 1 : 0.86 + 0.14 * Math.min(1, Math.max(...s) / 7);
    const k = px * 0.9 * grow / Math.max(w, h);
    const ox = px / 2 - (x0 + w / 2) * k, oy = px * 0.475 - (y0 + h / 2) * k;
    const X = (x, y, z) => ox + (x * XX + z * ZX) * k;
    const Y = (x, y, z) => oy + (x * XY + y * YY + z * ZY) * k;

    // мягкая тень на полу
    const sx = ox + (m.left + m.right) / 2 * k;
    const rw = Math.min(Math.max((m.right - m.left) * 0.62, w * 0.36) * k, sx, px - sx);
    const floor = Math.min(oy + y1 * k - px * 0.02, px * 0.92);
    g.save();
    g.translate(sx, floor);
    g.scale(rw, px * 0.075);
    const soft = g.createRadialGradient(0, 0, 0.15, 0, 0, 1);
    soft.addColorStop(0, "rgba(" + look.shade + "," + look.dark + ")");
    soft.addColorStop(1, "rgba(" + look.shade + ",0)");
    g.fillStyle = soft;
    g.fillRect(-1, -1, 2, 2);
    g.restore();

    const front = g.createLinearGradient(0, oy + y0 * k, 0, oy + y1 * k);
    front.addColorStop(0, look.front[0]);
    front.addColorStop(1, look.front[1]);
    const seams = k / dpr > 2.6;
    const thin = dpr * 0.6, seam = own ? { 0: look.line, 2: look.line, 4: look.line } : { 0: mix(look.side, look.line), 2: mix(look.top, look.line), 4: mix(look.front[1], look.line) };
    g.lineJoin = g.lineCap = "round";
    if (!m.slices) {
      const [a, b, c] = s;
      side(look.top, () => quad(0, b, 0, a, b, 0, a, b, c, 0, b, c), () => {
        for (let x = 1; x < a; x++) seg(x, b, 0, x, b, c);
        for (let z = 1; z < c; z++) seg(0, b, z, a, b, z);
      });
      side(look.side, () => quad(a, 0, 0, a, b, 0, a, b, c, a, 0, c), () => {
        for (let y = 1; y < b; y++) seg(a, y, 0, a, y, c);
        for (let z = 1; z < c; z++) seg(a, 0, z, a, b, z);
      });
      side(front, () => quad(0, 0, c, a, 0, c, a, b, c, 0, b, c), () => {
        for (let x = 1; x < a; x++) seg(x, 0, c, x, b, c);
        for (let y = 1; y < b; y++) seg(0, y, c, a, y, c);
      });
      g.strokeStyle = look.edge;
      g.lineWidth = dpr * 0.9;
      g.beginPath();
      seg(0, b, c, a, b, c);
      g.stroke();
      g.globalAlpha = 0.45;
      g.beginPath();
      seg(a, 0, c, a, b, c);
      g.stroke();
      g.globalAlpha = 1;
      return;
    }
    for (const { from, to, walls, front: faces, up, rim } of m.slices) {
      // верх и бока по порядку; подряд идущие одного тона одним махом
      for (let i = 0; i < walls.length;) {
        const n = walls[i][0], ink = color(walls[i][1], walls[i][2], from, n);
        const begin = i;
        g.beginPath();
        for (; i < walls.length && walls[i][0] === n && (!own || color(walls[i][1], walls[i][2], from, n) === ink); i++) {
          const [, x, y] = walls[i];
          if (n === 2) quad(x, y + 1, from, x + 1, y + 1, from, x + 1, y + 1, to, x, y + 1, to);
          else quad(x + 1, y, from, x + 1, y + 1, from, x + 1, y + 1, to, x + 1, y, to);
        }
        g.fillStyle = ink;
        g.fill();
        // швы поперёк толстого слоя
        if (seams) for (let j = begin; j < i; j++) for (let z = from + 1; z < to; z++) {
          const [, x, y] = walls[j];
          if (n === 2) seg(x, y + 1, z, x + 1, y + 1, z);
          else seg(x + 1, y, z, x + 1, y + 1, z);
        }
        g.strokeStyle = seams ? seam[n] : g.fillStyle;
        g.lineWidth = thin;
        g.stroke();
      }
      if (!faces.length) continue;
      const inks = new Map();
      for (const f of faces) { const c = color(f[0], f[1], to - 1, 4); if (!inks.has(c)) inks.set(c, []); inks.get(c).push(f); }
      for (const [ink, list] of inks) {
        g.beginPath();
        for (const [x, y] of list) quad(x, y, to, x + 1, y, to, x + 1, y + 1, to, x, y + 1, to);
        g.fillStyle = ink;
        g.fill();
        g.strokeStyle = seams ? seam[4] : ink;
        g.lineWidth = thin;
        g.stroke();
      }
      // блик на передних рёбрах, как на леденце
      g.strokeStyle = look.edge;
      g.lineWidth = dpr * 0.9;
      edge(up, (x, y) => seg(x, y + 1, to, x + 1, y + 1, to));
      g.globalAlpha = 0.45;
      edge(rim, (x, y) => seg(x + 1, y, to, x + 1, y + 1, to));
      g.globalAlpha = 1;
    }

    // сторона коробки одним тоном и швы кубиков на ней
    function side(tone, shape, grid) {
      g.beginPath();
      shape();
      g.fillStyle = g.strokeStyle = tone;
      g.lineWidth = dpr;
      g.fill();
      g.stroke();
      if (!seams) return;
      g.beginPath();
      grid();
      g.strokeStyle = look.line;
      g.lineWidth = thin * 1.2;
      g.stroke();
    }
    function quad(a, b, c, d, e, f, p, q, r, t, u, v) {
      g.moveTo(X(a, b, c), Y(a, b, c));
      g.lineTo(X(d, e, f), Y(d, e, f));
      g.lineTo(X(p, q, r), Y(p, q, r));
      g.lineTo(X(t, u, v), Y(t, u, v));
      g.closePath();
    }
    function seg(a, b, c, d, e, f) {
      g.moveTo(X(a, b, c), Y(a, b, c));
      g.lineTo(X(d, e, f), Y(d, e, f));
    }
    function edge(list, one) {
      if (!list.length) return;
      g.beginPath();
      for (const [x, y] of list) one(x, y);
      g.stroke();
    }
  }

  // Запас: какой холст списка уже держит такую картинку. Лишних холстов нет, повтор копируется с последнего.
  const LIMIT = 80, stock = new Map(), holds = new WeakMap();

  function icon(canvas, level, state, size) {
    if (!LOOK[state]) state = "open";
    const css = size || canvas.clientWidth || 48;
    const dpr = Math.min(root.devicePixelRatio || 1, 3), px = Math.round(css * dpr);
    const name = (level.shape || level.size.join("x") + ":" + level.ch) + "|" + state + "|" + px;
    const twin = stock.get(name), good = twin && holds.get(twin) === name && twin.width === px;
    if (good && twin === canvas) return;
    if (canvas.width !== px) canvas.width = px;
    if (canvas.height !== px) canvas.height = px;
    const g = canvas.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, px, px);
    if (good) g.drawImage(twin, 0, 0);
    else paint(g, level, state, px, dpr);
    holds.set(canvas, name);
    // держим самый новый холст, старый список уходит из памяти
    stock.delete(name);
    stock.set(name, canvas);
    if (stock.size > LIMIT) stock.delete(stock.keys().next().value);
  }
  // Отпустить холсты, когда список закрыт
  const clear = () => stock.clear();

  BT.Map3 = { icon, clear };
})(typeof window !== "undefined" ? window : globalThis);
