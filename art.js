(function (root) {
  "use strict";

  const BT = root.BT = root.BT || {};
  const THEMES = [
    { paper: "#efe6f8", box: "#e8c393", boxEdge: "#a46a40", ink: "#542f29",
      ribbons: ["#3f1d6b", "#5a2f96", "#35175a", "#4d2485", "#64379f", "#452076"] },
    { paper: "#f3e8f7", box: "#ffd09e", boxEdge: "#c47945", ink: "#662f23",
      ribbons: ["#3f1d6b", "#5a2f96", "#35175a", "#4d2485", "#64379f", "#452076"] },
    { paper: "#ebe7f8", box: "#becfd9", boxEdge: "#70889a", ink: "#24394e",
      ribbons: ["#3f1d6b", "#5a2f96", "#35175a", "#4d2485", "#64379f", "#452076"] },
    { paper: "#f2e5f6", box: "#dfc9e2", boxEdge: "#9f7795", ink: "#512b46",
      ribbons: ["#3f1d6b", "#5a2f96", "#35175a", "#4d2485", "#64379f", "#452076"] },
    { paper: "#ece8f7", box: "#bedcca", boxEdge: "#63957e", ink: "#20483e",
      ribbons: ["#3f1d6b", "#5a2f96", "#35175a", "#4d2485", "#64379f", "#452076"] },
    { paper: "#e9e0f4", box: "#ccd3f0", boxEdge: "#7b83b8", ink: "#372b3c",
      ribbons: ["#3f1d6b", "#5a2f96", "#35175a", "#4d2485", "#64379f", "#452076"] }
  ];
  const TAU = Math.PI * 2;
  const reduced = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => reduced && reduced.matches;
  const clamp = n => Math.min(1, Math.max(0, n));
  const ratio = ctx => Math.min(3, Math.max(1, ctx.getTransform().a));
  const palette = ch => THEMES[ch] || THEMES[0];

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

  function path(g, d, fill, edge, width = 1) {
    const p = typeof d === "string" ? new Path2D(d) : d;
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

  // Only the current table, gift and home illustration stay in memory.
  const layers = Object.create(null);
  function bitmap(w, h, scale, paint) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const g = canvas.getContext("2d");
    g.scale(scale, scale);
    g.lineJoin = g.lineCap = "round";
    paint(g);
    return canvas;
  }

  function layer(name, key, w, h, scale, paint) {
    const prev = layers[name];
    const id = [key, w, h, scale].join("|");
    if (prev && prev.id === id) return prev.canvas;
    if (prev) prev.canvas.width = 0;
    const canvas = bitmap(w, h, scale, paint);
    layers[name] = { id, canvas };
    return canvas;
  }

  function grain(g, w, h, count) {
    let seed = 107;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < count; i++) {
      g.fillStyle = i % 2 ? "#673d2112" : "#ffffff49";
      g.fillRect(rand() * w, rand() * h, .5 + rand() * 1.4, .4 + rand() * .7);
    }
  }

  function paper(g, W, H, ch) {
    const base = palette(ch).paper;
    g.fillStyle = gradient(g, 0, 0, W * .6, H, [[0, mix(base, .35)], [.6, base], [1, mix(base, -.055)]]);
    g.fillRect(0, 0, W, H);
    for (let i = -H; i < W; i += 13) {
      const line = new Path2D();
      line.moveTo(i, 0);
      line.lineTo(i + H, H);
      path(g, line, null, "#8550230b", .7);
    }
    grain(g, W, H, W * H / 65);
    for (let i = 0; i < 2; i++) {
      g.save();
      if (i) { g.translate(W, H); g.rotate(Math.PI); }
      g.translate(0, H * .16);
      path(g, "M-12 -44 C37 -18 28 17 -9 33 M-15 -36 C23 -10 20 10 -11 24", null, "#aa7a4059", 1.1);
      spark(g, 34, 21, 5, "#bf914e");
      oval(g, 23, 34, 1.4, 1.4, "#bf914e");
      g.restore();
    }
  }

  function background(ctx, W, H, ch) {
    if (!(W > 0 && H > 0)) return;
    const scale = ratio(ctx);
    const img = layer("paper", ch, W, H, scale, g => paper(g, W, H, ch));
    ctx.drawImage(img, 0, 0, img.width / scale, img.height / scale);
  }

  // Walk exposed edges clockwise. At a diagonal contact each part turns right.
  function outline(w, h, mask, cell) {
    const edges = new Map();
    const inside = (x, y) => x >= 0 && x < w && y >= 0 && y < h && (!mask || mask[y][x] === "#");
    const at = (x, y) => y * (w + 1) + x;
    function add(x, y, dir) {
      const k = at(x, y);
      edges.set(k, (edges.get(k) || 0) | (1 << dir));
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) add(x, y, 0);
      if (!inside(x + 1, y)) add(x + 1, y, 1);
      if (!inside(x, y + 1)) add(x + 1, y + 1, 2);
      if (!inside(x - 1, y)) add(x, y + 1, 3);
    }
    const p = new Path2D(), step = [1, w + 1, -1, -w - 1];
    const X = i => (i % (w + 1)) * cell;
    const Y = i => Math.floor(i / (w + 1)) * cell;
    while (edges.size) {
      const first = edges.keys().next().value;
      let k = first, dir = 0;
      const loop = [];
      do {
        loop.push(k);
        const bits = edges.get(k);
        dir = [(dir + 1) % 4, dir, (dir + 3) % 4].find(d => bits & (1 << d)) ??
          (31 - Math.clz32(bits));
        const rest = bits & ~(1 << dir);
        if (rest) edges.set(k, rest);
        else edges.delete(k);
        k += step[dir];
      } while (k !== first);
      const n = loop.length;
      p.moveTo((X(first) + X(loop[n - 1])) / 2, (Y(first) + Y(loop[n - 1])) / 2);
      for (let i = 0; i < n; i++) {
        const a = loop[i], b = loop[(i + 1) % n];
        p.arcTo(X(a), Y(a), (X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2, cell * .23);
      }
      p.closePath();
    }
    return p;
  }

  function box(ctx, { x, y, cell, w, h, mask, ch, open = 0 }) {
    if (!(cell > 0 && w && h)) return;
    const theme = palette(ch), W = w * cell, H = h * cell;
    const scale = ratio(ctx), pad = Math.ceil(cell * .36), lift = clamp(open);
    const key = [ch, cell, w, h, mask && mask.join("")].join("/");
    const dw = W + pad * 2, dh = H + pad * 2;
    function paint(g, inner) {
      const p = outline(w, h, mask, cell);
      g.translate(pad, pad);
      g.save();
      g.translate(cell * .03, cell * .18);
      path(g, p, "#4a241529", "#4a241510", cell * .12);
      g.translate(-cell * .03, -cell * .06);
      path(g, p, theme.boxEdge, mix(theme.boxEdge, -.2), 1);
      g.restore();
      const c = inner ? "#d8aa75" : theme.box;
      path(g, p, gradient(g, 0, 0, W * .55, H, [[0, mix(c, .14)], [.52, c], [1, mix(c, -.07)]]),
        mix(theme.boxEdge, -.13), 1.3);
      g.save();
      g.clip(p);
      if (inner) {
        path(g, p, null, "#60350f75", cell * .52);
        path(g, p, null, "#fadcaa", cell * .22);
        path(g, p, null, theme.boxEdge, cell * .14);
      } else {
        path(g, p, null, "#fff9dd65", .16 * cell);
        path(g, p, null, theme.boxEdge, .065 * cell);
      }
      grain(g, W, H, W * H / 65);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (mask && mask[j][i] !== "#") continue;
        const cx = (i + .5) * cell, cy = (j + .5) * cell;
        if (inner) {
          spark(g, cx, cy, cell * .15, "#fff1be");
          oval(g, cx - .21 * cell, cy + .21 * cell, 1.2, 1.2, "#ac623a");
        } else {
          spark(g, cx, cy, cell * .102, ch === 5 ? "#f9da9670" : "#70412638");
          oval(g, i * cell, j * cell, cell * .034, cell * .034, "#fff5d580");
        }
      }
      g.restore();
    }
    ctx.save();
    ctx.translate(x, y);
    function draw(inner) {
      const img = layer(inner ? "inside" : "lid", key, dw, dh, scale, g => paint(g, inner));
      ctx.drawImage(img, -pad, -pad, img.width / scale, img.height / scale);
    }
    if (lift > 0) draw(true);
    if (lift < 1) {
      ctx.translate(0, -cell * lift * .78);
      ctx.scale(1, Math.cos(lift * Math.PI / 2));
      ctx.globalAlpha *= clamp((1 - lift) * 2.3);
      draw(false);
    }
    ctx.restore();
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

  function wax(g, value) {
    const p = new Path2D();
    for (let i = 0; i < 64; i++) {
      const a = i * TAU / 64;
      const r = 45 + 1.7 * Math.sin(7 * a) + 2 * Math.cos(5 * a);
      p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    p.closePath();
    path(g, p, gradient(g, -22, -45, 14, 43, [[0, "#f36a51"], [.48, "#bc232d"], [1, "#720f21"]]), "#6d1822", 3);
    oval(g, 0, 1, 36, 36, "#95192a", "#f98964", 3.3);
    oval(g, 0, 0, 31, 31, null, "#681423", 2);
    g.fillStyle = "#fff4ce";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold " + (value > 9 ? 45 : 56) + "px -apple-system, sans-serif";
    g.fillText(String(value), 0, 3, 59);
  }

  function paintRibbon(g, pts, cell, color, kind, left, big, state, t) {
    const last = pts.length - 1;
    const a = pts[0], b = pts[1], z = pts[last], y = pts[last - 1];
    const line = new Path2D();
    line.moveTo(...a);
    for (let i = 1; i < last; i++) {
      const prev = pts[i - 1], v = pts[i], next = pts[i + 1];
      const r = Math.min(cell * .42, Math.hypot(v[0] - prev[0], v[1] - prev[1]) * .5,
        Math.hypot(next[0] - v[0], next[1] - v[1]) * .5);
      line.arcTo(v[0], v[1], next[0], next[1], r);
    }
    line.lineTo(...z);
    g.save();
    g.lineJoin = "round";
    g.lineCap = "butt";
    function stripe(width, ink, offset = 0) {
      g.save();
      g.translate(offset * cell, offset * cell);
      path(g, line, null, ink, width * cell);
      g.restore();
    }
    if (state === "hint" || state === "blocked") {
      g.lineCap = "round";
      const hint = state === "hint";
      const wave = hint && !still() ? Math.sin(t * 5) : 0;
      stripe(.89 + wave * .09, hint ? "#ebac19be" : "#a11d2780");
      stripe(.69 + wave * .05, "#fff9dc");
      g.lineCap = "butt";
    }
    stripe(.48, "#40232142", .045);
    stripe(.46, mix(color, -.42));
    stripe(.403, color);
    stripe(.095, "#2d061835", .1);
    stripe(.04, "#fff8cd7d", .128);
    stripe(.115, "#fffce936", -.074);
    stripe(.048, "#fffde862", -.09);
    stripe(.025, "#fffde8a3", -.13);
    g.lineCap = "round";
    function end(v, prev, isBow) {
      g.save();
      g.translate(...v);
      g.rotate(Math.atan2(v[1] - prev[1], v[0] - prev[0]) + (isBow ? 0 : Math.PI));
      const size = cell * (isBow && big ? 1.15 : 1) / 100;
      g.scale(size, size);
      if (isBow) tip(g, color);
      else tail(g, color);
      g.restore();
    }
    end(a, b, kind === "d");
    end(z, y, true);
    if (kind === "s" && left > 0) {
      g.translate(...pts[Math.floor((last - 1) / 2)]);
      g.scale(cell / 105, cell / 105);
      wax(g, left);
    }
    g.restore();
  }

  // Cache stationary ribbons in tight rectangles. Cap the backing store on iOS.
  const strips = new Map();
  let pixels = 0;
  function ribbon(ctx, pts, { cell, color, kind, seal, sealLeft = seal, bigTips,
    state = "idle", alpha = 1, t = 0 }) {
    if (pts.length < 2 || !(cell > 0) || alpha <= 0) return;
    if (typeof color === "number") color = THEMES[0].ribbons[color];
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    const paint = g => paintRibbon(g, pts, cell, color, kind, sealLeft, bigTips, state, t);
    if (state === "idle") {
      const scale = Math.min(2, ratio(ctx));
      let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
      for (const v of pts) {
        x = Math.min(v[0], x); X = Math.max(v[0], X);
        y = Math.min(v[1], y); Y = Math.max(v[1], Y);
      }
      const pad = cell * (bigTips ? .74 : .62) + 2;
      x -= pad; y -= pad;
      // форма без места на экране: при сдвиге поля картинка берётся готовой
      const shape = pts.map(v => Math.round((v[0] - x) / cell * 4) + "," + Math.round((v[1] - y) / cell * 4));
      const key = [scale, cell.toFixed(2), color, kind, sealLeft, bigTips, ...shape].join("|");
      let cached = strips.get(key);
      if (!cached) {
        const w = X - x + pad, h = Y - y + pad;
        const img = bitmap(w, h, scale, g => { g.translate(-x, -y); paint(g); });
        cached = { img };
        pixels += img.width * img.height;
        while (strips.size && (pixels > 4000000 || strips.size >= 128)) {
          const first = strips.keys().next().value;
          const old = strips.get(first).img;
          pixels -= old.width * old.height;
          old.width = 0;
          strips.delete(first);
        }
      } else strips.delete(key);
      strips.set(key, cached);
      const { img } = cached;
      ctx.drawImage(img, x, y, img.width / scale, img.height / scale);
    } else paint(ctx);
    ctx.restore();
  }

  function knot(g, color) {
    const dark = mix(color, -.47);
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.rotate(side * .09);
      const fold = gradient(g, 6, 0, 47, -6, [[0, dark], [.3, color],
        [.65, mix(color, .34)], [.85, color], [1, mix(color, -.24)]]);
      path(g, "M1 3 Q22 10 24 23 T46 39 L32 39 26 50 Q14 43 13 28 T-2 7Z", fold, dark, .85);
      path(g, "M6 7 C23 20 10 34 26 46 M13 12 C29 23 18 30 39 37", null, "#ffe8bb74", .85);
      path(g, "M0 -2 C13 -15 42 -41 47 -18 Q56 9 37 13 Q19 16 1 5Z", fold, dark, .9);
      path(g, "M4 3 C18 -3 37 -16 44 -7 C54 8 33 19 4 3Z", dark);
      path(g, "M5 5 Q35 14 44 3 Q41 19 5 5", mix(color, -.08));
      path(g, "M5 -3 C24 -20 37 -31 44 -21 M6 1 Q21 -9 32 -11 M14 7 Q31 14 40 10", null, "#ffdfabaf", .9);
      path(g, "M6 -5 Q16 -17 31 -22 Q22 -18 6 -1", "#fff6c951");
      g.restore();
    }
    path(g, "M-8 -8 Q1 -13 8 -8 Q6 1 9 8 Q0 13 -8 8 Q-6 0 -8 -8Z",
      satin(g, color, -10, 21), dark, .95);
    path(g, "M-5 -6 Q-1 -9 5 -7 M-5 6 L-5 -2", null, "#fff6cc9e", .9);
  }

  function bow(ctx, cx, cy, size, gold) {
    ctx.save();
    ctx.translate(cx, cy - size * .08);
    ctx.scale(size / 103, size / 103);
    ctx.lineJoin = ctx.lineCap = "round";
    knot(ctx, gold ? "#da8d13" : "#bd2542");
    ctx.restore();
  }

  function sprig(g, x, y, angle, scale) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(scale, scale);
    path(g, "M0 0 Q25 -27 22 -81 M14 -24 L35 -41 M20 -51 L7 -66", null, "#88683a", 1.1);
    for (const [a,b,r] of [[6,-9,-1],[11,-18,.82],[17,-33,-.68],[19,-40,.95],[22,-58,.6],[22,-66,-.41],[23,-77,.12],[28,-35,1.03],[12,-60,-.9]]) {
      g.save();
      g.translate(a,b);
      g.rotate(r);
      path(g, "M0 0 Q-9 -9 0 -21 Q9 -10 0 0", r < 0 ? "#527663" : "#799580");
      path(g, "M0 0 L0 -15", null, "#e0c395", .65);
      g.restore();
    }
    for (const [a,b] of [[36,-42],[31,-46],[7,-68],[12,-72]]) {
      oval(g, a,b,3,3,"#b84236","#85332a",.45);
      oval(g,a-1,b-1,.8,.8,"#ffd495");
    }
    g.restore();
  }

  function present(g) {
    const red = "#b2213b";
    g.rotate(-.13);
    const lid = new Path2D("M-80 -79 H80 Q88 -79 88 -71 V71 Q88 79 80 79 H-80 Q-88 79 -88 71 V-71 Q-88 -79 -80 -79Z");
    function square(y, color, edge) {
      g.save();
      g.translate(0, y);
      path(g, lid, color, edge, 1.3);
      g.restore();
    }
    for (let i = 12; i > 0; i -= 3) {
      g.save();
      g.translate(i * .48, 7);
      square(i, "#6429100d");
      g.restore();
    }
    square(8, "#1f423c", "#213d32");
    square(4, "#497260", "#1e4638");
    square(0, gradient(g, -82, -80, 64, 70, [[0,"#59877b"],[.5,"#306858"],[1,"#204e46"]]), "#204837");
    g.save();
    g.scale(82 / 88, 73 / 79);
    path(g, lid, null, "#f4ce86", 1);
    g.restore();
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const x = 22 * i + (j % 2) * 8, y = j * 20;
      spark(g, x, y, 3.6, "#f2d08a");
      oval(g, x + 3, y + 9, .91, .91, "#efd290");
    }
    for (const turn of [0, 1]) {
      g.save();
      if (turn) g.rotate(Math.PI / 2);
      const half = turn ? 79 : 88;
      g.fillStyle = "#142e2c72";
      g.fillRect(-half, -10, half * 2, 29);
      g.fillStyle = satin(g, red, -14, 28);
      g.fillRect(-half, -14, half * 2, 28);
      g.fillStyle = "#ffcb95";
      for (const y of [-12, 11]) g.fillRect(-half, y, 2 * half, .7);
      g.restore();
    }
    g.save();
    g.translate(47, 24);
    g.rotate(-.37);
    const tag = "M-22 11 L-11 0 H11 L22 11 V64 H-22Z";
    g.translate(1, 3);
    path(g, tag, "#182a2680");
    g.translate(-1,-3);
    path(g, tag, "#fff1cb", "#ca9654", 1);
    path(g, "M-18 13 L-9 4 H9 L18 13 V60 H-18Z", null, "#d5a361", .65);
    oval(g,0,9,3,3,"#584d32","#bc9049",1.7);
    oval(g,0,36,14,14,"#aa2531","#7b2029",1);
    oval(g,0,36,11,11,null,"#f0815e",1);
    path(g,"M0 43 C-16 33 -4 26 0 33 C5 26 15 33 0 43Z","#f3a479");
    g.restore();
    path(g, "M0 -8 Q77 -5 50 33 Q40 9 4 -8", null, "#f0c578", 1.6);
    g.translate(-4, -12);
    g.rotate(.06);
    g.scale(1.45,1.45);
    knot(g, red);
  }

  function home(ctx, W, H, t = 0) {
    if (!(W > 0 && H > 0)) return;
    const scale = ratio(ctx), x = W * .49, y = H * .41;
    const size = Math.min(W * .66, H * .327, 320);
    const img = layer("home", 0, W, H, scale, g => {
      paper(g, W, H, 0);
      g.save();
      g.translate(x, y);
      g.scale(size / 200, size / 200);
      sprig(g,-79,61,-.76,1.1);
      sprig(g,51,-51,.42,1);
      for (const side of [1, -1]) {
        g.save();
        g.scale(side,side);
        const curl = "M76 14 C146 11 115 92 165 76 S185 -32 122 -61 C89 -79 152 -130 259 -79";
        path(g,curl,null,"#832635",12);
        path(g,curl,null,"#bc3c46",10);
        path(g,curl,null,"#ed8c7a",3);
        path(g,"M124 52 Q126 56 128 61 M130 -56 Q138 -48 142 -43",null,"#fac89e88",3.5);
        g.restore();
      }
      present(g);
      g.restore();
    });
    ctx.drawImage(img, 0, 0, img.width / scale, img.height / scale);
    if (still()) t = 0;
    for (const [u,v,r] of [[-.59,-.32,7],[.6,.09,5],[.41,-.54,7],[-.46,.49,5],[.55,.39,8],[-.54,-.41,3]]) {
      spark(ctx, x + u * size, y + v * size, r * (1 + .19 * Math.sin(t * 2.7 + u * 30)), "#c48a33");
    }
  }

  // Miniatures share a 100 × 100 drawing space, a pen and a small set of paints.
  function item(ctx, itemId, cx, cy, size) {
    const ink = "#573933", red = "#c94942", pine = "#337565", leaf = "#86a46a";
    const blue = "#497695", sky = "#aed9d7", gold = "#e7a93a", ivory = "#fff2ce";
    const pink = "#ee9c83", brass = "#b7783d", dark = "#303f4a";
    const shape = (d, c, edge = ink, width = 2.4) => path(ctx, d, c, edge, width);
    const pen = (d, c = ink, width = 2.2) => path(ctx, d, null, c, width);
    const dot = (x, y, rx, ry, c, edge = ink, width = 2.2) => oval(ctx,x,y,rx,ry,c,edge,width);
    const star = (x, y, r, c = ivory) => spark(ctx,x,y,r,c);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size / 100, size / 100);
    ctx.translate(-50, -50);
    ctx.lineCap = ctx.lineJoin = "round";
    dot(50,88,33,4,"#65321220",null);
    switch (itemId) {
      case "kettle":
        pen("M28 46 C9 0 83 -5 78 47", ink, 9);
        pen("M28 46 C9 0 83 -5 78 47", brass, 4);
        shape("M32 56 Q20 51 16 36 L4 39 Q13 52 15 69 L34 76Z", pine);
        shape("M36 36 Q15 51 25 78 Q29 91 72 84 Q97 78 74 36Z", pine);
        pen("M27 71 Q50 77 81 70", ivory, 3);
        dot(54,35,23,6,gold);
        dot(54,27,6,5,red);
        pen("M37 46 Q31 50 31 59", sky, 4);
        star(58,56,10);
        break;
      case "mitten":
        shape("M35 73 Q13 61 9 42 C7 30 20 27 30 44 L32 27 C34 2 74 4 79 29 Q81 48 65 79Z", red);
        pen("M42 24 Q46 17 56 17", pink, 4);
        pen("M51 33 V59 M40 39 L62 53 M40 53 L62 39 M47 36 L51 39 55 36 M47 56 L51 53 55 56",ivory,3);
        shape("M29 68 Q30 65 34 66 L71 73 Q75 74 74 78 L71 89 Q70 92 66 91 L28 84 Q24 83 26 78Z",ivory);
        pen("M36 72 L34 80 M45 73 L43 82 M54 75 L52 83 M63 77 L61 85",brass);
        break;
      case "candle":
        dot(50,79,39,10,pine);
        shape("M28 41 H72 V76 Q50 87 28 76Z",gold);
        shape("M28 47 Q28 56 35 51 C39 47 34 65 41 64 S43 48 51 50 S57 59 62 53 Q75 54 72 40 Q54 33 28 40Z",ivory);
        pen("M50 43 L48 29");
        shape("M49 35 Q30 27 54 5 Q52 14 60 21 Q65 34 49 35", "#ee772b");
        dot(50,28,4,6,ivory,null);
        star(18,31,8,gold); star(79,19,7,gold);
        pen("M35 68 V74", ivory, 4);
        break;
      case "cactus":
        shape("M40 68 V55 Q11 56 14 29 Q21 18 28 30 Q27 44 40 41 V23 C40 7 61 5 62 25 V47 Q76 47 75 36 C75 25 89 26 89 37 Q89 61 62 61 V69Z",pine);
        pen("M49 60 V22 M22 32 Q21 47 32 47 M82 37 Q82 51 70 53",leaf,3);
        shape("M27 64 H74 L68 88 H34Z",red);
        shape("M24 60 H77 V69 H24Z",pink);
        pen("M38 75 L44 81 50 75 56 81 62 75",ivory);
        for (const [x,y] of [[58,12],[65,18],[53,19],[60,23]]) dot(x,y,5,5,pink,red,1.5);
        dot(59,18,4,4,gold);
        break;
      case "camera":
        shape("M16 28 V20 H31 V28 M38 28 L43 17 H65 L71 28", gold);
        shape("M16 26 H84 Q92 26 92 34 V73 Q92 80 84 80 H16 Q8 80 8 73 V34 Q8 26 16 26",ivory);
        shape("M8 41 H92 V70 H8Z",pine);
        dot(54,54,23,23,brass);
        dot(54,54,18,18,dark);
        dot(54,54,12,12,blue);
        dot(50,50,5,5,ivory,null);
        dot(21,34,4,4,red);
        pen("M77 34 H84",ink,4);
        break;
      case "lighthouse":
        shape("M29 84 L41 35 H59 L71 84Z",ivory);
        shape("M39 44 L63 54 66 66 36 54Z M34 64 L69 76 71 84 31 73Z",red);
        shape("M38 34 V19 H62 V34Z",gold);
        shape("M32 20 L50 6 68 20Z M31 33 H69 V39 H31Z",red);
        pen("M50 22 V31 M50 6 V3");
        pen("M12 18 L29 23 M16 32 L28 29 M71 24 L90 18 M71 29 L86 31",gold,3);
        shape("M8 87 Q15 73 33 80 Q49 75 57 82 Q86 74 92 87Z",blue);
        pen("M21 87 Q28 82 37 87 M55 87 Q65 83 74 87",ivory);
        break;
      case "snowglobe":
        dot(50,43,36,36,sky);
        shape("M40 65 L58 26 77 65Z",pine);
        shape("M25 64 L38 36 51 64Z",leaf);
        shape("M20 61 Q36 54 50 62 Q66 55 80 62 Q51 97 20 61",ivory);
        for (const [x,y] of [[38,26],[49,40],[25,45],[71,38],[61,51],[50,18]]) dot(x,y,2,2,"#fff",null);
        shape("M28 71 H72 L81 88 H19Z",red);
        pen("M29 81 H71",gold,3);
        pen("M23 37 Q25 24 38 18","#ffffff",4);
        star(59,25,7,gold);
        break;
      case "umbrella":
        pen("M51 11 V79 C51 96 33 93 33 80",ink,5);
        pen("M51 73 V79 C51 96 33 93 33 80",gold,2);
        shape("M7 53 Q13 17 51 17 Q88 18 94 53 Q82 42 72 53 Q50 42 30 53 Q17 42 7 53Z",red);
        shape("M30 53 Q31 26 51 17 Q68 24 72 53 Q51 42 30 53Z",pink);
        pen("M20 37 Q24 30 31 28",ivory,3);
        pen("M15 65 L12 71 M76 67 L73 73 M86 57 L84 62",blue,3);
        break;
      case "radio":
        pen("M28 35 L76 7",dark,3);
        dot(76,7,3,3,red);
        pen("M54 34 V23 H82 V34",ink,5);
        shape("M18 32 H82 Q92 32 92 43 V76 Q92 86 82 86 H18 Q8 86 8 76 V42 Q8 32 18 32",red);
        dot(34,59,19,19,ivory);
        pen("M22 50 H46 M19 56 H49 M19 62 H49 M22 68 H46",brass,3);
        shape("M58 43 H84 V55 H58Z",ivory);
        pen("M75 45 V53",pine,3);
        dot(64,70,6,6,gold); dot(80,70,6,6,gold);
        break;
      case "lemon":
        shape("M64 32 Q35 29 34 7 Q58 6 64 32",leaf);
        shape("M64 31 Q70 6 91 14 Q84 33 64 31",pine);
        pen("M52 16 L65 31 81 19",ivory,1.5);
        shape("M16 65 C13 41 37 22 62 29 Q78 22 78 38 C93 63 62 91 31 82 Q13 88 16 65", "#f1bd2f");
        pen("M25 56 Q30 39 48 37",ivory,5);
        for (const [x,y] of [[57,69],[61,61],[67,64],[52,65],[69,55]]) dot(x,y,1.6,1.6,brass,null);
        break;
      case "teacup":
        dot(48,79,41,8,sky);
        shape("M68 44 Q98 32 91 54 Q88 68 64 68 L66 60 Q83 61 84 51 Q85 46 70 52Z",ivory);
        shape("M15 39 Q16 80 44 80 Q72 80 73 39Z",ivory);
        dot(44,39,29,8,gold);
        dot(44,40,24,5,"#984f2d");
        pen("M22 55 Q44 65 66 55",pine,4);
        star(44,66,7,red);
        pen("M34 26 C40 20 26 18 34 10 M49 24 C58 18 43 14 51 6",brass,2.6);
        break;
      case "shell":
        shape("M40 81 Q7 59 10 44 Q4 29 22 28 Q24 14 39 19 Q50 5 61 19 Q78 15 79 30 Q96 30 89 47 Q91 61 60 81 Q50 92 40 81",pink);
        pen("M44 77 Q27 51 22 29 M47 77 L39 20 M51 77 L61 20 M55 77 L78 30 M40 75 L14 46 M59 76 L86 47",red,2.5);
        pen("M45 63 L34 32 M53 59 L65 28 M61 64 L80 40",ivory,3);
        shape("M35 82 Q50 65 65 82 Q52 90 35 82",ivory);
        break;
      case "key":
        shape("M48 46 L80 78 89 69 83 63 77 68 72 63 79 56 72 49 65 56 55 46Z",gold);
        dot(34,32,22,22,gold);
        dot(34,32,13,13,ivory);
        shape("M34 40 Q18 26 30 26 L34 29 Q41 21 43 30 Q43 34 34 40",red);
        pen("M18 29 Q19 19 33 15 M52 46 L74 68",ivory,3);
        star(29,71,9,gold); star(69,25,7,gold);
        break;
      case "boat":
        pen("M48 66 V9",ink,3);
        shape("M48 10 H73 L67 15 73 21 H48Z",red);
        shape("M43 21 L12 59 H43Z",ivory);
        shape("M54 26 Q74 37 82 59 H54Z",sky);
        shape("M8 65 H92 L77 81 H24Z",red);
        pen("M19 71 H81",ivory,3);
        pen("M9 86 Q20 80 30 86 T51 86 T72 86 T92 86",blue,4);
        break;
      case "lamp":
        pen("M49 45 V81 M68 46 V64",ink,3);
        dot(68,65,3,4,gold);
        dot(49,84,22,5,brass);
        shape("M42 78 Q33 64 49 56 Q65 64 56 78Z",pine);
        dot(49,44,11,11,gold);
        shape("M16 48 L30 14 Q49 9 68 14 L82 48 Q75 54 66 48 Q58 54 49 48 Q40 54 32 48 Q23 54 16 48",gold);
        pen("M32 46 L39 16 M49 46 V16 M66 46 L59 16",ivory,3);
        pen("M13 58 L7 64 M84 58 L90 64",brass,3);
        break;
      case "bell":
        dot(50,81,8,8,brass);
        dot(50,19,9,10,gold);
        dot(50,19,4,5,ivory);
        shape("M17 73 Q30 63 28 47 C28 12 72 12 72 47 Q70 62 83 73Z",gold);
        dot(50,74,34,6,"#eda539");
        pen("M36 51 Q35 34 45 32 M27 72 H61",ivory,4);
        shape("M49 23 Q18 0 24 26 Q26 37 49 23 Q79 42 76 17 Q72 9 49 23",red);
        dot(50,23,6,6,red);
        break;
      case "pear":
        pen("M50 29 Q51 12 62 6",brass,5);
        shape("M52 21 Q35 23 28 6 Q45 2 52 21",pine);
        shape("M50 21 C69 21 62 38 76 51 C98 80 63 95 48 87 C23 94 6 69 25 49 C38 36 32 21 50 21", "#b5be50");
        pen("M43 31 Q42 42 34 50 M29 56 L27 62",ivory,4);
        dot(65,65,10,8,"#e88d49",null);
        pen("M46 84 L50 81 54 84",ink);
        break;
      case "book":
        shape("M8 25 Q28 16 50 30 Q72 16 92 25 V81 Q66 71 50 85 Q29 72 8 81Z",pine);
        shape("M13 18 Q32 13 50 25 Q67 13 87 18 V72 Q68 67 50 79 Q33 67 13 72Z",ivory);
        pen("M50 25 V78 M21 32 Q30 29 41 35 M21 42 Q30 39 41 45 M21 52 Q30 49 41 55 M59 58 Q70 52 79 54",brass);
        shape("M65 18 V44 L71 37 77 42 V16Z",red);
        break;
      case "skates":
        for (const back of [true, false]) {
          ctx.save();
          if (back) { ctx.translate(30,-6); ctx.scale(.75,.75); }
          pen("M25 69 V82 M55 70 V82 M12 84 H66 Q80 84 79 75",dark,4);
          shape("M14 20 H44 Q42 47 56 51 Q80 53 75 68 Q52 75 15 69 Q11 54 16 47Z",back ? sky : ivory);
          shape("M11 17 H47 V30 H11Z",back ? blue : red);
          pen("M34 38 L46 35 M36 46 L48 42 M42 52 L53 48 M17 62 Q39 69 71 62",back ? blue : red,3);
          ctx.restore();
        }
        break;
      case "telescope":
        pen("M49 47 L27 86 M49 47 L72 86 M49 47 V83",ink,6);
        pen("M49 48 L27 85 M49 48 L72 85 M49 48 V82",brass,2.5);
        shape("M10 51 L53 28 62 46 18 65Z",blue);
        shape("M36 34 L77 11 90 40 46 56Z",gold);
        shape("M71 14 L81 9 94 39 84 44Z M7 51 L16 47 24 64 15 68Z",pine);
        pen("M45 36 L69 23",ivory,4);
        dot(49,52,6,6,brass);
        star(21,19,10,gold);
        break;
    }
    ctx.restore();
  }

  const fx = [];
  function burst(kind, x, y, color) {
    if (still()) return;
    const confetti = kind === "confetti", dust = kind === "dust";
    const n = confetti ? 18 : dust ? 7 : 13;
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * TAU;
      const speed = (dust ? 42 : confetti ? 215 : 105) * (.45 + Math.random());
      fx.push({ x, y, kind, color: color || (dust ? "#bd8a46" : "#b92c39"),
        dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed - (confetti ? 210 : 46),
        angle, spin: Math.random() * 18 - 9, size: 2 + Math.random() * 3,
        age: 0, life: (dust ? .4 : confetti ? 1.18 : .57) * (.72 + Math.random() * .42) });
    }
    if (fx.length > 160) fx.splice(0, fx.length - 160);
  }

  function drawFx(ctx, dt) {
    if (still()) fx.length = 0;
    let count = 0;
    for (const f of fx) {
      f.age += dt;
      if (f.age >= f.life) continue;
      fx[count++] = f;
      const dust = f.kind === "dust", s = f.size;
      f.x += f.dx * dt;
      f.y += f.dy * dt;
      f.dy += (dust ? 60 : 610) * dt;
      f.angle += f.spin * dt;
      ctx.save();
      ctx.globalAlpha *= clamp((1 - f.age / f.life) * 3);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      if (dust) spark(ctx, 0, 0, s, f.color);
      else if (f.kind === "seal") {
        ctx.scale(s, s);
        path(ctx, "M-1 -.3 L.1 -1 1 .3 .5 .8 -.8 .6Z", f.color);
      } else {
        ctx.fillStyle = f.color;
        ctx.fillRect(-s, -s * .5, 2 * s, s * Math.cos(f.angle));
      }
      ctx.restore();
    }
    fx.length = count;
  }

  const clearFx = () => { fx.length = 0; };

  const hasFx = () => fx.length > 0;

  BT.Art = { hasFx, clearFx, THEMES, background, box, ribbon, item, bow, burst, drawFx, home };
})(typeof window !== "undefined" ? window : globalThis);
