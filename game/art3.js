(function (root) {
  "use strict";

  const BT = root.BT = root.BT || {};
  const purple = ["#3f1d6b", "#5a2f96", "#35175a", "#4d2485", "#64379f", "#452076"];
  // Keep the chapter colours available when this script loads before art.js.
  const themes = [
    { box: "#e8c393", boxEdge: "#a46a40", ink: "#542f29" },
    { box: "#ffd09e", boxEdge: "#c47945", ink: "#662f23" },
    { box: "#becfd9", boxEdge: "#70889a", ink: "#24394e" },
    { box: "#dfc9e2", boxEdge: "#9f7795", ink: "#512b46" },
    { box: "#bedcca", boxEdge: "#63957e", ink: "#20483e" },
    { box: "#ccd3f0", boxEdge: "#7b83b8", ink: "#372b3c" }
  ];
  const palette = ch => BT.Art?.THEMES?.[ch] || themes[ch] || themes[0];
  const TAU = Math.PI * 2;
  const reduced = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => reduced && reduced.matches;
  const clamp = n => Math.min(1, Math.max(0, n));

  function mix(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const target = amount > 0 ? 255 : 0;
    return "rgb(" + [16, 8, 0].map(shift => {
      const v = (n >> shift) & 255;
      return Math.round(v + (target - v) * Math.abs(amount));
    }).join(",") + ")";
  }

  function gradient(g, x, y, X, Y, stops) {
    const grad = g.createLinearGradient(x, y, X, Y);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    return grad;
  }

  const shapes = new Map();
  function path(g, d, fill, edge, width = 1) {
    let p = d;
    if (typeof d === "string") {
      p = shapes.get(d);
      if (!p) {
        p = new Path2D(d);
        shapes.set(d, p);
      }
    }
    if (fill) { g.fillStyle = fill; g.fill(p); }
    if (edge) { g.strokeStyle = edge; g.lineWidth = width; g.stroke(p); }
  }

  function oval(g, x, y, rx, ry, fill, edge, width, angle = 0) {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, angle, 0, TAU);
    path(g, p, fill, edge, width);
  }

  function spark(g, x, y, r, color) {
    g.save();
    g.translate(x, y);
    g.scale(r, r);
    path(g, "M0 -1 Q.09 -.11 .7 0 Q.09 .11 0 1 Q-.09 .11 -.7 0 Q-.09 -.11 0 -1", color);
    g.restore();
  }

  // Work in cells so the same paper can be reused at any zoom.
  function paper(g, w, h, ch, axis) {
    const {box, boxEdge} = palette(ch);
    g.fillStyle = gradient(g, 0, 0, w, h, [
      [0, mix(box, .41)], [.3, mix(box, .2)], [.72, mix(box, .09)], [1, mix(box, -.045)]
    ]);
    g.fillRect(0, 0, w, h);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();

    // Offset rows of foil rosettes and pinpoints, clear of the ribbon centres.
    g.strokeStyle = boxEdge + "46";
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const x = i + ((j + axis) % 2) * .5;
        if ((i + j + axis) % 2) {
          spark(g, x, j, .086, "#fffde7a6");
          oval(g, x + .44, j, .025, .025, boxEdge + "59");
        } else {
          g.save();
          g.translate(x, j);
          path(g, "M0 0C-.31-.18-.31.18 0 0C.18-.31-.18-.31 0 0C.31.18.31-.18 0 0C-.18.31.18.31 0 0Z",
            "#fff9d940", g.strokeStyle, .017);
          g.restore();
        }
      }
    }
    for (const [width, ink] of [[.18, boxEdge + "15"], [.074, boxEdge + "35"], [.029, boxEdge + "72"]]) {
      g.lineWidth = width;
      g.strokeStyle = ink;
      g.strokeRect(0, 0, w, h);
    }
  }

  // Three bounded textures, shared by opposite faces. Warm them during face()
  // so opening the box never rebuilds the pattern in the animation loop.
  const sheets = [];
  function face(g, {w, h, cell, ch = 0, n = 0}) {
    if (!(w > 0 && h > 0 && cell > 0)) return;
    const axis = n >> 1;
    let sheet = sheets[axis];
    if (!sheet || sheet.w !== w || sheet.h !== h || sheet.ch !== ch) {
      const scale = Math.min(72, 768 / Math.max(w, h));
      const W = Math.ceil(w * scale), H = Math.ceil(h * scale);
      const canvas = root.document?.createElement("canvas") ||
        (root.OffscreenCanvas && new root.OffscreenCanvas(W, H));
      if (canvas) {
        if (canvas.width !== W) canvas.width = W;
        if (canvas.height !== H) canvas.height = H;
      }
      const ctx = canvas && canvas.getContext("2d");
      if (!ctx) {
        g.save();
        g.scale(cell, cell);
        paper(g, w, h, ch, axis);
        g.restore();
        return;
      }
      ctx.scale(W / w, H / h);
      paper(ctx, w, h, ch, axis);
      sheet = sheets[axis] = {w, h, ch, canvas};
    }
    g.drawImage(sheet.canvas, 0, 0, w * cell, h * cell);
  }

  function satin(g, color, y, height) {
    return gradient(g, 0, y, 0, y + height, [
      [0, mix(color, -.28)], [.09, mix(color, .26)], [.2, color],
      [.38, mix(color, .43)], [.57, color], [.88, mix(color, -.21)], [1, mix(color, .09)]
    ]);
  }

  function tail(g, color) {
    const d = "M10 -21 L-41 -21 -21 0 -41 21 10 21 Z";
    path(g, d, satin(g, color, -21, 42));
    path(g, "M10 -21 H-41 L-21 0 -41 21 H10", null, mix(color, -.42), 3);
    path(g, "M6 -16 H-34 M-34 16 H6", null, "#fffbd883", 2);
  }

  // Local +X always points out of the ribbon. Both loops sit behind the fold.
  function tip(g, color) {
    const deep = mix(color, -.48);
    for (const side of [1, -1]) {
      g.save();
      g.scale(1, side);
      path(g, "M-6 1 C-23 -5 -53 -4 -44 -24 Q-40 -46 -24 -36 Q-7 -25 -6 1Z",
        satin(g, color, -39, 39), deep, 3);
      path(g, "M-10 -5 Q-39 -7 -36 -19 Q-31 -26 -10 -5", deep);
      path(g, "M-41 -23 Q-34 -42 -20 -25", null, "#fffae394", 3);
      g.restore();
    }
    path(g, "M-6 -4 L-5 -33 Q-5 -37 0 -34 L40 -3 Q43 0 40 3 L0 34 Q-5 37 -5 33Z",
      satin(g, color, -35, 70), deep, 3.3);
    path(g, "M-2 0 L39 0 0 30Z", "#37081833");
    path(g, "M4 -17 L26 0 4 17", null, deep, 12);
    path(g, "M4 -17 L26 0 4 17", null, "#fffbe6", 8);
    path(g, "M-20 -10 Q-10 -15 -4 -9 L-4 9 Q-10 15 -20 10Z", satin(g, color, -12, 24), deep, 2.5);
  }

  let waxEdge;
  function wax(g, value) {
    if (!waxEdge) {
      waxEdge = new Path2D();
      for (let i = 0; i < 64; i++) {
        const a = i * TAU / 64;
        const r = 45 + 1.7 * Math.sin(7 * a) + 2 * Math.cos(5 * a);
        waxEdge.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      waxEdge.closePath();
    }
    path(g, waxEdge, gradient(g, -22, -45, 14, 43, [[0, "#f36a51"], [.48, "#bc232d"], [1, "#720f21"]]), "#6d1822", 3);
    oval(g, 0, 1, 36, 36, "#95192a", "#f98964", 3.3);
    oval(g, 0, 0, 31, 31, null, "#681423", 2);
    g.fillStyle = "#fff4ce";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold " + (value > 9 ? 45 : 56) + "px -apple-system, sans-serif";
    g.fillText(String(value), 0, 3, 59);
  }

  // Значок посередине стрелки: [x, y, число, вид]. Без вида это сургуч, у ключа и замка с одним номером один цвет.
  const PAIR = ["#e79a12", "#1f978f", "#e2447a"];
  function mark(g, [x, y, value, kind], cell) {
    g.translate(x, y);
    g.scale(cell / 105, cell / 105);
    if (!kind) return wax(g, value);
    const turn = kind === "turn", color = turn ? "#6a45b8" : PAIR[(value - 1) % 3];
    oval(g, 0, 4, 47, 47, "#2b14442e");
    oval(g, 0, 0, 46, 46, turn ? "#fffdfa" : color, "#fffdfa", 6);
    oval(g, 0, 0, 46, 46, null, mix(color, -.35), 2.5);
    if (turn) {
      for (const k of [0, 1]) {
        g.save();
        g.rotate(k * Math.PI);
        path(g, "M-25 6 A25 25 0 0 1 15 -20", null, color, 9);
        path(g, "M11 -35 L30 -16 L6 -6Z", color, color, 2);
        g.restore();
      }
    } else if (kind === "key") {
      oval(g, -13, 0, 13, 13, null, "#fff", 9);
      path(g, "M1 0 H31 M20 0 V13 M31 0 V11", null, "#fff", 9);
    } else {
      path(g, "M-12 -4 V-14 A12 13 0 0 1 12 -14 V-4", null, "#fff", 8);
      path(g, "M-20 -5 H20 V23 H-20Z", "#fff", "#fff", 4);
      oval(g, 0, 7, 5, 5, color);
      path(g, "M0 8 V16", null, color, 5);
    }
  }

  function piece(g, pts, {cell, color, start = "tail", end = "bow", seal, bigTips, state = "idle", t = 0}) {
    if (pts.length < 2 || !(cell > 0)) return;
    if (typeof color === "number") color = purple[color % purple.length];
    // A moving split can land exactly on an existing vertex.
    let first = 0, last = pts.length - 1;
    const same = (u, v) => u[0] === v[0] && u[1] === v[1];
    while (first < last && same(pts[first], pts[first + 1])) first++;
    while (last > first && same(pts[last], pts[last - 1])) last--;
    if (first === last) return;

    const a = pts[first], z = pts[last];
    const line = new Path2D();
    line.moveTo(...a);
    for (let i = first + 1; i < last; i++) {
      const prev = pts[i - 1], v = pts[i], next = pts[i + 1];
      const r = Math.min(cell * .42, Math.hypot(v[0] - prev[0], v[1] - prev[1]) * .5,
        Math.hypot(next[0] - v[0], next[1] - v[1]) * .5);
      line.arcTo(v[0], v[1], next[0], next[1], r);
    }
    line.lineTo(...z);
    g.save();
    g.lineJoin = "round";
    g.lineCap = "butt";
    const stripe = (width, ink) => path(g, line, null, ink, cell * width);
    if (state === "hint" || state === "blocked") {
      const hint = state === "hint";
      const wave = hint && !still() ? Math.sin(t * 5) : 0;
      const halo = hint ? "#e49b08dc" : "#bf2136cf";
      stripe(.86 + wave * .065, halo);
      stripe(.67 + wave * .04, "#fff9dc");
      if (start === "bow") oval(g, ...a, cell * .47, cell * .47, halo);
      if (end === "bow") oval(g, ...z, cell * .47, cell * .47, halo);
    }

    // Centred hems keep both sides of a fold in register even if the next
    // face reverses the local normal. Every layer ends at the same butt cap.
    stripe(.555, "#33152b1f");
    stripe(.503, "#3a173336");
    stripe(.46, mix(color, -.43));
    stripe(.405, color);
    stripe(.354, "#fff1bd79");
    stripe(.308, color);
    const glint = state === "moving" && !still() ? "#fff9e7aa" : "#fff9e77c";
    stripe(.222, same(a, z) ? "#fff9e73e" : gradient(g, ...a, ...z, [
      [0, "#fff9e73e"], [.23, "#fff9e709"], [.43, glint], [.66, "#fff9e716"], [1, "#fff9e73e"]
    ]));
    stripe(.089, "#fffaec21");

    g.lineCap = "round";
    function cap(v, prev, type) {
      if (type === "cut") return;
      const isBow = type === "bow";
      g.save();
      g.translate(...v);
      g.rotate(Math.atan2(v[1] - prev[1], v[0] - prev[0]) + (isBow ? 0 : Math.PI));
      const size = cell * (isBow && bigTips ? 1.14 : 1) / 100;
      g.scale(size, size);
      if (isBow) tip(g, color);
      else tail(g, color);
      g.restore();
    }
    cap(a, pts[first + 1], start);
    cap(z, pts[last - 1], end);
    if (seal) mark(g, seal, cell);
    g.restore();
  }

  // Чистая стрелка: линия с наконечником. Те же параметры, что у piece, но без атласа и бантов.
  function arrow(g, pts, {cell, color, start = "tail", end = "bow", seal, bigTips, state = "idle", t = 0}) {
    const line = cell * .2, head = cell * (bigTips ? .4 : .33), n = pts.length - 1;
    const dir = (a, b) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [(a[0] - b[0]) / l, (a[1] - b[1]) / l]; };
    const heads = [];
    if (end === "bow") heads.push([pts[n], dir(pts[n], pts[n - 1])]);
    if (start === "bow") heads.push([pts[0], dir(pts[0], pts[1])]);
    const body = (ink, width, grow) => {
      g.strokeStyle = g.fillStyle = ink;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(...pts[0]);
      for (let i = 1; i < n; i++) g.arcTo(...pts[i], ...pts[i + 1], cell * .2);
      g.lineTo(...pts[n]);
      g.stroke();
      for (const p of [start === "tail" && pts[0], end === "tail" && pts[n]]) if (p) { g.beginPath(); g.arc(...p, width / 2, 0, Math.PI * 2); g.fill(); }
      for (const [p, d] of heads) {
        const h = head + grow, x = p[0] + d[0] * cell * .06, y = p[1] + d[1] * cell * .06;
        g.beginPath();
        g.moveTo(x + d[0] * h, y + d[1] * h);
        g.lineTo(x - d[0] * h * .62 - d[1] * h * .86, y - d[1] * h * .62 + d[0] * h * .86);
        g.lineTo(x - d[0] * h * .62 + d[1] * h * .86, y - d[1] * h * .62 - d[0] * h * .86);
        g.closePath();
        g.lineWidth = cell * .07;
        g.fill();
        g.stroke();
      }
    };
    g.save();
    g.lineCap = "butt";
    g.lineJoin = "round";
    if (state === "hint") body("rgba(240,166,28," + (.62 + .3 * Math.sin(t * 5)) + ")", line + cell * .26, cell * .13);
    body(state === "blocked" ? "#d3264a" : state === "moving" ? mix(color, .3) : color, line, 0);
    if (seal) mark(g, seal, cell);
    g.restore();
  }

  function quad(g, corners) {
    g.beginPath();
    g.moveTo(...corners[0]);
    for (let i = 1; i < 4; i++) g.lineTo(...corners[i]);
    g.closePath();
  }

  function shade(g, corners, light) {
    const d = clamp(light) - .72;
    if (d === 0) return;
    g.save();
    quad(g, corners);
    g.fillStyle = d < 0 ? "#301939" : "#fff4cb";
    g.globalAlpha *= Math.abs(d) * (d < 0 ? .33 : .24);
    g.fill();
    g.restore();
  }

  function rim(g, corners, ch) {
    const [o, u, p, v] = corners;
    const span = Math.max(Math.hypot(p[0] - o[0], p[1] - o[1]), Math.hypot(v[0] - u[0], v[1] - u[1]));
    if (span < 1) return;
    g.save();
    g.lineJoin = "round";
    quad(g, corners);
    g.strokeStyle = palette(ch).boxEdge + "a6";
    g.lineWidth = 1.35;
    g.stroke();
    const inset = Math.min(.12, 1.9 / span);
    g.transform(1 - inset, 0, 0, 1 - inset, (o[0] + p[0]) * inset / 2, (o[1] + p[1]) * inset / 2);
    quad(g, corners);
    g.strokeStyle = "#fff8daab";
    g.lineWidth = .86;
    g.stroke();
    g.restore();
  }

  function ground(g, cx, cy, r, ch) {
    if (!(r > 0)) return;
    g.save();
    g.translate(cx, cy);
    g.scale(r, r * .26);
    const ink = palette(ch).ink;
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, ink + "60");
    grad.addColorStop(.55, ink + "32");
    grad.addColorStop(1, ink + "00");
    g.fillStyle = grad;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  // corners follow the local rectangle (0,0), (W,0), (W,H), (0,H).
  let skin = null; // чем обтянуты стороны открывающейся коробки: бумага или готовый рисунок
  function surface(g, f, view, ch) {
    const {cell, size: [a, b, c]} = view;
    const w = f.n < 2 ? c : a, h = f.n === 2 || f.n === 3 ? c : b;
    const [o, u, , v] = f.corners;
    const ux = u[0] - o[0], uy = u[1] - o[1], vx = v[0] - o[0], vy = v[1] - o[1];
    if (Math.abs(ux * vy - uy * vx) < .01) return;
    g.save();
    // Match the half-point overlap of view3's closed box.
    const e = .5 / cell;
    g.transform(ux / w, uy / w, vx / h, vy / h, ...o);
    g.translate(-e, -e);
    g.scale(1 + 2 * e / w, 1 + 2 * e / h);
    if (skin) skin(g, f.n, w, h); else face(g, {w, h, cell: 1, ch, n: f.n});
    g.restore();
    shade(g, f.corners, f.front > 0 ? f.light : .15);
  }

  function inside(g, view, corners) {
    const [o, u, p, v] = corners;
    g.save();
    quad(g, corners);
    g.clip();
    g.fillStyle = "#ffdb82";
    g.fill();
    // Only the backs of the far walls can be seen through the aperture.
    for (const f of view.faces) {
      if (f.front > 0 || f.n === 2 || f.n === 3) continue;
      quad(g, f.corners);
      g.fillStyle = f.n < 2 ? "#b05b36" : "#d78242";
      g.fill();
    }
    g.transform((u[0] - o[0]) / 2, (u[1] - o[1]) / 2, (v[0] - o[0]) / 2, (v[1] - o[1]) / 2,
      (o[0] + p[0]) / 2, (o[1] + p[1]) / 2);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 1.36);
    glow.addColorStop(0, "#fffef0");
    glow.addColorStop(.35, "#fff5b8f2");
    glow.addColorStop(.64, "#ffc54d9c");
    glow.addColorStop(1, "#70282e85");
    g.fillStyle = glow;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  function smooth(x) {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  }

  function lid(g, view, top, ch, k, calm) {
    if (k >= 1) return;
    const [a, b, c] = view.size;
    g.save();
    g.globalAlpha *= 1 - smooth(calm ? k : (k - .44) / .56);
    if (!calm) {
      const lift = clamp(k / .8) * Math.min(1.55, b * .43);
      const slide = smooth((k - .19) / .81);
      const origin = view.project([0, b / 2, 0]);
      const dest = view.project([a * .71 * slide, b / 2 + lift, -c * .32 * slide]);
      g.translate(dest[0] - origin[0], dest[1] - origin[1]);

      // The narrow folded edge stays visible even when the lid is edge-on.
      const lower = view.project([0, b / 2 - Math.min(lift, .115), 0]);
      const dx = lower[0] - origin[0], dy = lower[1] - origin[1];
      const points = top.corners;
      g.fillStyle = palette(ch).boxEdge;
      for (let i = 0; i < 4; i++) {
        const p = points[i], q = points[(i + 1) % 4], r = points[(i + 2) % 4];
        const ex = q[0] - p[0], ey = q[1] - p[1];
        if ((ex * dy - ey * dx) * (ex * (r[1] - p[1]) - ey * (r[0] - p[0])) > 0) continue;
        g.beginPath();
        g.moveTo(...p);
        g.lineTo(...q);
        g.lineTo(q[0] + dx, q[1] + dy);
        g.lineTo(p[0] + dx, p[1] + dy);
        g.closePath();
        g.fill();
      }
    }
    surface(g, top, view, ch);
    rim(g, top.corners, ch);
    g.restore();
  }

  function sparks(g, view, k, t, calm) {
    const [a, b, c] = view.size;
    const cell = view.cell;
    g.save();
    g.globalAlpha *= smooth((k - .12) / .55);
    const [x, y] = view.project([0, b / 2, 0]);
    const radius = cell * Math.min(a, c) * .57;
    const halo = g.createRadialGradient(x, y, 0, x, y, radius);
    halo.addColorStop(0, "#fffbdabd");
    halo.addColorStop(.52, "#ffda6936");
    halo.addColorStop(1, "#ffc85400");
    g.fillStyle = halo;
    g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    for (let i = 0; i < (calm ? 5 : 11); i++) {
      const f = calm ? 1 : smooth((k - .13 - i % 4 * .06) / .65);
      if (!f) continue;
      const angle = i * 2.4;
      const spread = (.16 + (i % 3) * .13) * (.55 + f * .45);
      const height = calm ? .06 : f * (.28 + (i % 5) * .35);
      const pos = view.project([a * spread * Math.cos(angle), b / 2 + height, c * spread * Math.sin(angle)]);
      const twinkle = calm ? 1 : .86 + .19 * Math.sin(t * 5 + i * 4);
      spark(g, ...pos, cell * (.08 + .042 * (i % 3)) * f * twinkle, i % 3 ? "#fffef1" : "#ffc33d");
    }
    g.restore();
  }

  function open(g, view, k, {ch = 0, t = 0, dress = null} = {}) {
    skin = dress;
    k = clamp(k);
    const {faces, size, cell} = view;
    let low = -Infinity;
    for (const f of faces) {
      if (f.front > 0) for (const p of f.corners) low = Math.max(low, p[1]);
    }
    if (Number.isFinite(low)) {
      ground(g, view.project([0, 0, 0])[0], low, Math.hypot(size[0], size[2]) * cell / 2, ch);
    }
    const top = k > 0 && faces.find(f => f.n === 2);
    const calm = still();
    // The lifted plane always lies beyond +Y. Looking up at the box reverses
    // its paint order relative to the body, regardless of lateral displacement.
    if (top && top.front > .015) {
      inside(g, view, top.corners);
    } else if (top) {
      sparks(g, view, k, t, calm);
      lid(g, view, top, ch, k, calm);
    }
    for (const f of faces) if (f !== top && f.front > .015) surface(g, f, view, ch);
    for (const f of faces) if (f.front > .015) rim(g, f.corners, ch);
    if (top && top.front > .015) {
      sparks(g, view, k, t, calm);
      lid(g, view, top, ch, k, calm);
    }
  }

  BT.Art3 = { face, piece, arrow, shade, rim, ground, open };
})(typeof window !== "undefined" ? window : globalThis);
