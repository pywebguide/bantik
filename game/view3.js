// Вид объёмной фигуры: поворот, проекция, касания, рисование. Правила в engine.js, краски в art3.js.
// Проекция параллельная, поэтому каждая плоскость это готовый рисунок, который растягивает setTransform.
// Коробка рисуется тремя сторонами целиком, фигура и рассыпание по кубикам, от дальних к ближним.
(function () {
  "use strict";
  const BT = window.BT, Box = BT.Box;
  const { DIR, U, V } = Box;
  const LIGHT = [-0.36, 0.74, 0.57]; // свет сверху слева, в осях экрана
  const PAD = 2; // запас вокруг рисунка плоскости, чтобы между кубиками не было щелей
  const slot = (x, y, z, n) => x | (y << 4) | (z << 8) | (n << 12);

  function create() {
    const view = { yaw: -0.6, pitch: 0.5, cx: 0, cy: 0, cell: 30, base: 30, size: [3, 3, 3], wide: 1, tall: 1, faces: [] };
    let game = null, level = null, res = 1, tracks = [], planes = [], index = new Map(), voxels = [], owners = new Map(), figure = false;
    let cosY = 1, sinY = 0, cosP = 1, sinP = 0;

    const rot = (x, y, z) => {
      const x1 = x * cosY + z * sinY, z1 = z * cosY - x * sinY;
      return [x1, y * cosP - z1 * sinP, y * sinP + z1 * cosP];
    };
    const project = p => {
      const r = rot(p[0], p[1], p[2]);
      return [view.cx + r[0] * view.cell, view.cy - r[1] * view.cell];
    };

    // Для каждой стороны: насколько она повёрнута к нам, освещение, углы и матрица самой внешней плоскости
    function update() {
      cosY = Math.cos(view.yaw); sinY = Math.sin(view.yaw);
      cosP = Math.cos(view.pitch); sinP = Math.sin(view.pitch);
      const s = view.size, c = view.cell;
      for (let n = 0; n < 6; n++) {
        const N = DIR[n], a = DIR[U[n]], b = DIR[V[n]], [w, h] = Box.faceSize(s, n);
        const nr = rot(N[0], N[1], N[2]), u = rot(a[0], a[1], a[2]), v = rot(b[0], b[1], b[2]);
        const o = project([0, 1, 2].map(k => N[k] * s[k] / 2 - a[k] * w / 2 - b[k] * h / 2));
        const m = [u[0] * c, -u[1] * c, v[0] * c, -v[1] * c, o[0], o[1]];
        const at = (x, y) => [m[4] + m[0] * x + m[2] * y, m[5] + m[1] * x + m[3] * y];
        const lit = nr[0] * LIGHT[0] + nr[1] * LIGHT[1] + nr[2] * LIGHT[2];
        view.faces[n] = {
          n, w, h, m, at, front: nr[2], light: Math.max(0, Math.min(1, 0.35 + lit * 0.65)),
          corners: [at(0, 0), at(w, 0), at(w, h), at(0, h)],
          deep: [-nr[0] * c, nr[1] * c], // сдвиг на экране при переходе на плоскость глубже
        };
      }
    }
    // Глубина плоскости: 0 у самой внешней
    const depth = c => { const k = c[3] >> 1; return c[3] & 1 ? c[k] : view.size[k] - 1 - c[k]; };

    // Путь стрелки кусками по плоскостям: точки [u, v, s], где s расстояние от хвоста в клетках.
    // out: на сколько клеток продолжить путь за наконечник, прямо, в той же плоскости.
    function track(p, out) {
      const s = view.size, runs = [];
      let run = null;
      const half = (c, to, i) => {
        const q = Box.flat(s, c), f = Box.flatDir(c[3], Box.between(s, c, to));
        return [q[0] + f[0] / 2, q[1] + f[1] / 2, i];
      };
      p.forEach((c, i) => {
        // новый кусок: другая сторона или другая плоскость (сосед через внутренний угол)
        if (!run || run.n !== c[3] || run.deep !== depth(c)) {
          if (run) run.pts.push(half(p[i - 1], c, i - 0.5));
          const first = !run;
          run = { n: c[3], deep: depth(c), pts: [], cells: [] };
          runs.push(run);
          if (!first) run.pts.push(half(c, p[i - 1], i - 0.5));
        }
        const q = Box.flat(s, c);
        run.pts.push([q[0], q[1], i]);
        run.cells.push([slot(c[0], c[1], c[2], c[3]), i]);
      });
      if (out) {
        const L = p.length - 1, h = p[L], d = Box.between(s, h, p[L - 1]) ^ 1, q = Box.flat(s, h), f = Box.flatDir(h[3], d);
        run.pts.push([q[0] + f[0] * out, q[1] + f[1] * out, L + out]);
        const far = Math.min(Math.ceil(out), Box.reach(s, h, d));
        for (let k = 1; k <= far; k++) run.cells.push([slot(h[0] + DIR[d][0] * k, h[1] + DIR[d][1] * k, h[2] + DIR[d][2] * k, h[3]), L + k]);
        run.edge = L + Box.reach(s, h, d) + 0.5; // дальше фигуры уже нет
      }
      return runs;
    }
    // Часть куска между расстояниями a и b или null
    function cut(run, a, b) {
      const P = run.pts, s0 = P[0][2], s1 = P[P.length - 1][2], from = Math.max(a, s0), to = Math.min(b, s1);
      if (to - from < 0.02) return null;
      const at = s => {
        let k = 1;
        while (k < P.length - 1 && P[k][2] < s) k++;
        const A = P[k - 1], B = P[k], t = (s - A[2]) / (B[2] - A[2]);
        return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      };
      const pts = [at(from)];
      for (const q of P) if (q[2] > from + 0.001 && q[2] < to - 0.001) pts.push([q[0], q[1]]);
      pts.push(at(to));
      return { pts, start: a >= s0 ? "tail" : "cut", end: b <= s1 ? "bow" : "cut" };
    }

    function setGame(g) {
      release();
      game = g; level = g.level; view.size = g.size; figure = !!g.size.mask;
      update();
      tracks = g.ribbons.map(r => track(r.p, 0));
      owners = new Map();
      for (const r of g.ribbons) for (const c of r.p) owners.set(Box.key(c), r.i);
      // плоскости с клетками; index: клетка → плоскость и место на ней
      const map = new Map();
      planes = []; index = new Map(); voxels = [];
      const seen = new Set();
      for (const c of Box.cells(g.size)) {
        const id = c[3] * 16 + depth(c), q = Box.flat(g.size, c), u = Math.floor(q[0]), v = Math.floor(q[1]);
        let pl = map.get(id);
        if (!pl) { pl = { n: c[3], deep: depth(c), cells: [], u0: u, v0: v, u1: u + 1, v1: v + 1, list: [], top: null, sig: "" }; map.set(id, pl); planes.push(pl); }
        pl.u0 = Math.min(pl.u0, u); pl.v0 = Math.min(pl.v0, v); pl.u1 = Math.max(pl.u1, u + 1); pl.v1 = Math.max(pl.v1, v + 1);
        pl.cells.push([u, v, c]);
        index.set(slot(...c), { pl, u, v, key: Box.key(c) });
        const w = slot(c[0], c[1], c[2], 0);
        if (!seen.has(w)) { seen.add(w); voxels.push([c[0], c[1], c[2]]); }
      }
      // насколько фигура широка и высока при любом повороте
      view.wide = view.tall = 0;
      for (const q of voxels) {
        const [x, y, z] = [0, 1, 2].map(k => Math.abs(q[k] + 0.5 - g.size[k] / 2) + 0.5), r = Math.hypot(x, z);
        view.wide = Math.max(view.wide, r * 2);
        view.tall = Math.max(view.tall, Math.hypot(r, y) * 2);
      }
      for (const r of g.ribbons) for (const run of tracks[r.i]) {
        const pl = map.get(run.n * 16 + run.deep);
        if (!pl.list.includes(r)) pl.list.push(r);
      }
    }
    function release() {
      for (const p of planes) { if (p.top) p.top.width = p.top.height = 0; p.top = null; p.sig = ""; }
    }
    function setScale(base, dpr) {
      if (base === view.base && dpr === res) return;
      view.base = base; res = dpr;
      release();
    }

    /* ───── рисование ───── */
    // Значок на стрелке: [число, вид] или null
    function badge(r) {
      const left = game.sealLeft(r);
      return left > 0 ? [left] : game.holder(r) ? [r.lock, "lock"] : r.key ? [r.key, "key"] : r.k === "t" ? [0, "turn"] : null;
    }
    function drawPiece(ctx, r, q, o) {
      const c = view.base, mid = r.p[Math.floor(r.p.length / 2)];
      let seal = null;
      if (o.state !== "moving" && mid[3] === o.n && depth(mid) === o.deep) {
        const f = Box.flat(view.size, mid), what = badge(r);
        if (what) seal = [f[0] * c, f[1] * c, ...what];
      }
      // вертушка смотрит то в одну сторону, то в другую; back: путь уже развёрнут началом вперёд
      const head = r.k === "d" ? 3 : r.k === "t" && r.flip !== !!o.back ? 1 : 2;
      BT.Art3[o.ribbons ? "piece" : "arrow"](ctx, q.pts.map(p => [p[0] * c, p[1] * c]), {
        cell: c, color: o.colors[r.c % o.colors.length], seal, bigTips: o.bigTips, state: o.state, t: o.t,
        start: q.start === "tail" && head & 1 ? "bow" : q.start, end: q.end === "bow" && !(head & 2) ? "tail" : q.end,
      });
    }
    // Бумага плоскости лежит только на её клетках. edges: по краям фаска, во внутренних углах мягкая тень
    function paper(c, pl) {
      const b = view.base, f = view.faces[pl.n], e = PAD / b;
      c.save();
      c.beginPath();
      for (const [u, v] of pl.cells) c.rect((u - e) * b, (v - e) * b, (1 + e * 2) * b, (1 + e * 2) * b);
      c.clip();
      BT.Art3.face(c, { w: f.w, h: f.h, cell: b, ch: level.ch, n: pl.n });
      c.restore();
    }
    // Цвет там, где стрелка уже снята
    function reveal(c, pl) {
      const b = view.base, e = PAD / b;
      for (const [u, v, cell] of pl.cells) {
        const i = owners.get(Box.key(cell));
        if (i === undefined ? !game.won : !game.ribbons[i].gone) continue;
        c.fillStyle = BT.tint(level, cell);
        c.globalAlpha = 0.9;
        c.fillRect((u - e) * b, (v - e) * b, (1 + e * 2) * b, (1 + e * 2) * b);
        c.globalAlpha = 0.2;
        c.strokeStyle = "#fff";
        c.lineWidth = 1;
        c.strokeRect(u * b + 1, v * b + 1, b - 2, b - 2);
      }
      c.globalAlpha = 1;
    }
    function edges(c, pl) {
      if (!figure) return;
      const b = view.base;
      c.save();
      for (const [u, v, cell] of pl.cells) for (const d of Box.around(pl.n)) {
        const to = Box.step(view.size, cell, d);
        if (to.c[3] === pl.n) continue;
        const [du, dv] = Box.flatDir(pl.n, d), inner = to.d === pl.n;
        const x = (u + 0.5 + du / 2) * b, y = (v + 0.5 + dv / 2) * b;
        if (inner) {
          const g = c.createLinearGradient(x, y, x - du * b * 0.55, y - dv * b * 0.55);
          g.addColorStop(0, "rgba(48,25,72,.34)"); g.addColorStop(1, "rgba(48,25,72,0)");
          c.fillStyle = g;
          c.fillRect(u * b, v * b, b, b);
        } else {
          for (const [ink, w, k] of [["rgba(72,46,110,.5)", 1.4, 0], ["rgba(255,250,232,.8)", 1.1, 1.5]]) {
            c.strokeStyle = ink; c.lineWidth = w;
            c.beginPath();
            c.moveTo(x - du * k - dv * b / 2, y - dv * k - du * b / 2);
            c.lineTo(x - du * k + dv * b / 2, y - dv * k + du * b / 2);
            c.stroke();
          }
        }
      }
      c.restore();
    }
    // Рисунок плоскости вместе со стрелками, которые сейчас лежат спокойно
    function sheet(pl, o) {
      const list = pl.list.filter(r => o.idle(r));
      const sig = pl.list.filter(r => r.gone).length + (game.won ? "!" : "") + "|" + o.bigTips + "|" + o.ribbons + "|" + list.map(r => r.i + ":" + badge(r) + r.flip).join();
      if (pl.top && pl.sig === sig) return pl.top;
      const b = view.base, w = Math.ceil(((pl.u1 - pl.u0) * b + PAD * 2) * res), h = Math.ceil(((pl.v1 - pl.v0) * b + PAD * 2) * res);
      const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
      const aim = c => c.setTransform(res, 0, 0, res, (PAD - pl.u0 * b) * res, (PAD - pl.v0 * b) * res);
      if (!pl.top) pl.top = make();
      const c = pl.top.getContext("2d");
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      aim(c);
      paper(c, pl);
      reveal(c, pl);
      edges(c, pl);
      for (const r of list) for (const run of tracks[r.i]) {
        if (run.n !== pl.n || run.deep !== pl.deep) continue;
        const q = cut(run, 0, r.p.length - 1);
        if (q) drawPiece(c, r, q, { ...o, n: pl.n, deep: pl.deep, state: "idle", t: 0 });
      }
      pl.sig = sig;
      return pl.top;
    }

    // Готовый рисунок внешней стороны n для крышки и стенок, когда коробка открывается
    const dress = o => (g, n, w, h) => {
      const e = PAD / view.base;
      g.drawImage(sheet(planes.find(p => p.n === n), o), -e, -e, w + e * 2, h + e * 2);
    };

    // live: стрелки в движении { r, runs, a, b, state, shift, alpha, air }
    // o.apart от 0 до 1: фигура рассыпана на кубики (сборка в начале, рассыпание в конце)
    function paint(ctx, dpr, o) {
      update();
      const b = view.base, plain = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const place = (n, deep, unit, dx = 0, dy = 0) => {
        const f = view.faces[n], m = f.m;
        ctx.setTransform(dpr * m[0] / unit, dpr * m[1] / unit, dpr * m[2] / unit, dpr * m[3] / unit,
          dpr * (m[4] + f.deep[0] * deep + dx), dpr * (m[5] + f.deep[1] * deep + dy));
      };
      const parts = new Map();
      const live = (q, run, clip) => {
        let part = parts.get(run);
        if (part === undefined) { part = cut(run, q.a, q.b); parts.set(run, part); }
        if (!part) return;
        ctx.save();
        place(run.n, run.deep, b);
        if (clip) { ctx.beginPath(); ctx.rect(clip[0] * b, clip[1] * b, clip[2] * b, clip[3] * b); ctx.clip(); }
        if (q.shift) ctx.translate(q.shift * b, 0);
        ctx.globalAlpha = q.alpha === undefined ? 1 : q.alpha;
        drawPiece(ctx, q.r, part, { ...o, n: run.n, deep: run.deep, back: q.back, state: q.state });
        ctx.restore();
      };
      const s = view.size, apart = o.apart || 0, wide = view.wide * view.cell / 2;
      const low = Math.max(...view.faces.filter(f => f.front > 0).flatMap(f => f.corners.map(p => p[1])));
      plain();
      ctx.globalAlpha = 1 - apart;
      BT.Art3.ground(ctx, view.cx, low, wide * (figure ? 0.82 : 1), level.ch);
      ctx.globalAlpha = 1;
      const flying = (q, run) => q.air && run === q.runs[q.runs.length - 1];
      if (figure || apart > 0) paintCubes(ctx, dpr, o, { place, live, flying, plain, apart });
      else {
        for (const q of o.live) for (const run of q.runs) if (view.faces[run.n].front <= 0) live(q, run);
        const seen = view.faces.filter(f => f.front > 0.015);
        for (const f of seen) {
          const img = sheet(planes.find(p => p.n === f.n), o), e = PAD / b;
          place(f.n, 0, 1);
          ctx.drawImage(img, -e, -e, f.w + e * 2, f.h + e * 2);
          for (const q of o.live) for (const run of q.runs) if (run.n === f.n && !flying(q, run)) live(q, run);
          plain();
          BT.Art3.shade(ctx, f.corners, f.light);
        }
        plain();
        for (const f of seen) BT.Art3.rim(ctx, f.corners, level.ch);
        for (const q of o.live) for (const run of q.runs) if (flying(q, run) && view.faces[run.n].front > 0) live(q, run);
      }
      plain();
    }

    // Кубик за кубиком: ближний закрывает дальний. Стрелки в движении рисуются вместе со своими клетками.
    function paintCubes(ctx, dpr, o, k) {
      const { place, live, flying, plain, apart } = k, s = view.size, b = view.base;
      const at = new Map();
      for (const q of o.live) for (const run of q.runs) for (const [id, i] of run.cells) {
        if (i + 1 < q.a || i - 1 > q.b) continue;
        if (!at.has(id)) at.set(id, []);
        at.get(id).push([q, run]);
      }
      // часть полёта за пределами фигуры: на дальней стороне рисуем до фигуры, на ближней после
      const outside = near => {
        for (const q of o.live) for (const run of q.runs) {
          if (!flying(q, run) || q.b < run.edge) continue;
          // вылетела за край n: если этот край смотрит на нас, она ближе всей фигуры
          const f = view.faces[run.n], P = run.pts, A = P[P.length - 2], B = P[P.length - 1], du = Math.sign(Math.round((B[0] - A[0]) * 10)), dv = Math.sign(Math.round((B[1] - A[1]) * 10));
          const n = du > 0 ? U[run.n] : du < 0 ? U[run.n] ^ 1 : dv > 0 ? V[run.n] : V[run.n] ^ 1;
          if ((view.faces[n].front > 0) !== near) continue;
          const far = 60;
          live(q, run, du > 0 ? [f.w, -far, far * 2, far * 2] : du < 0 ? [-far * 2, -far, far * 2, far * 2] : dv > 0 ? [-far, f.h, far * 2, far * 2] : [-far, -far * 2, far * 2, far * 2]);
        }
      };
      outside(false);
      const dirs = [0, 1, 2, 3, 4, 5].filter(n => view.faces[n].front > 0.015);
      const range = (len, up) => Array.from({ length: len }, (_, i) => (up ? i : len - 1 - i));
      const X = range(s[0], view.faces[0].front > 0), Y = range(s[1], view.faces[2].front > 0), Z = range(s[2], view.faces[4].front > 0);
      const e = Math.min(PAD - 1, 0.75) / view.cell;
      for (const x of X) for (const y of Y) for (const z of Z) {
        let dx = 0, dy = 0;
        if (apart) {
          // кубики разлетаются от середины, у каждого свой размах
          const v = rot(x + 0.5 - s[0] / 2, y + 0.5 - s[1] / 2, z + 0.5 - s[2] / 2), h = ((x * 73 + y * 151 + z * 283) % 97) / 97;
          const far = apart * apart * (1.2 + h * 1.9);
          dx = v[0] * view.cell * far; dy = -v[1] * view.cell * far + apart * apart * view.cell * (h - 0.35) * 5;
          ctx.globalAlpha = Math.max(0, Math.min(1, (1 - apart) * 1.6 - h * 0.35));
          if (ctx.globalAlpha === 0) continue;
        }
        for (const n of dirs) {
          const id = slot(x, y, z, n), c = index.get(id), moving = apart ? null : at.get(id), f = view.faces[n];
          if (c) {
            const pl = c.pl, img = sheet(pl, o), q = b * res;
            place(n, pl.deep, 1, dx, dy);
            ctx.drawImage(img, (c.u - pl.u0 - e) * q + PAD * res, (c.v - pl.v0 - e) * q + PAD * res, (1 + e * 2) * q, (1 + e * 2) * q, c.u - e, c.v - e, 1 + e * 2, 1 + e * 2);
          }
          if (moving) {
            const [u, v] = Box.flat(s, [x, y, z, n]);
            for (const [q, run] of moving) live(q, run, [u - 0.5 - e, v - 0.5 - e, 1 + e * 2, 1 + e * 2]);
          }
          const shade = f.light - 0.72;
          if (c && Math.abs(shade) > 0.01) {
            place(n, c.pl.deep, 1, dx, dy);
            ctx.fillStyle = shade < 0 ? "rgba(48,25,57," + (-shade * 0.36).toFixed(3) + ")" : "rgba(255,244,203," + (shade * 0.24).toFixed(3) + ")";
            ctx.fillRect(c.u, c.v, 1, 1);
          }
        }
      }
      ctx.globalAlpha = 1;
      outside(true);
      plain();
    }

    /* ───── касания ───── */
    // Ближняя к нам клетка под точкой экрана или null
    function hit(x, y) {
      let best = null, near = -Infinity;
      for (const pl of planes) {
        const f = view.faces[pl.n];
        if (f.front < 0.03) continue;
        const [a, b, c, d] = f.m, e = f.m[4] + f.deep[0] * pl.deep, g = f.m[5] + f.deep[1] * pl.deep, det = a * d - b * c;
        const u = ((x - e) * d - (y - g) * c) / det, v = ((y - g) * a - (x - e) * b) / det;
        if (u < pl.u0 || v < pl.v0 || u >= pl.u1 || v >= pl.v1) continue;
        const s = view.size, A = DIR[U[pl.n]], B = DIR[V[pl.n]], N = DIR[pl.n], p = [0, 1, 2].map(k => N[k] * (s[k] / 2 - pl.deep) + A[k] * (u - f.w / 2) + B[k] * (v - f.h / 2));
        const z = rot(p[0], p[1], p[2])[2];
        if (z <= near) continue;
        const uu = Math.floor(u), vv = Math.floor(v), c1 = pl.grid || (pl.grid = new Map(pl.cells.map(q => [q[0] + q[1] * 64, q[2]])));
        const cell = c1.get(uu + vv * 64);
        if (cell) { best = cell; near = z; }
      }
      return best;
    }
    const owner = c => { const i = c && game.grid.get(Box.key(c)); return i === undefined || i === null ? -1 : i; };
    function pick(x, y) {
      const i = owner(hit(x, y));
      if (i >= 0) return i;
      // палец попал рядом: прощаем совсем небольшой промах, чтобы не снять чужую стрелку
      const near = Math.min(9, view.cell * 0.28);
      for (const r of [near / 2, near]) for (let k = 0; k < 12; k++) {
        const j = owner(hit(x + Math.cos(k * Math.PI / 6) * r, y + Math.sin(k * Math.PI / 6) * r));
        if (j >= 0) return j;
      }
      return -1;
    }
    const where = c => {
      const q = Box.flat(view.size, c), f = view.faces[c[3]], p = f.at(q[0], q[1]), k = depth(c);
      return [p[0] + f.deep[0] * k, p[1] + f.deep[1] * k];
    };
    // Куда на экране смотрит наконечник, длина 1
    function heading(c, d) {
      const f = view.faces[c[3]], [du, dv] = Box.flatDir(c[3], d), x = f.m[0] * du + f.m[2] * dv, y = f.m[1] * du + f.m[3] * dv, l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    }
    const visible = c => { const p = where(c), h = view.faces[c[3]].front > 0.05 && hit(p[0], p[1]); return !!h && Box.key(h) === Box.key(c); };
    // Точка на стрелке, куда удобно нажать: вокруг неё та же стрелка. strict: только такая, иначе сойдёт любая видимая.
    function spot(i, inside, strict) {
      const r = game.ribbons[i];
      if (!r || r.gone) return null;
      update();
      let any = null;
      const gap = Math.min(7, view.cell * 0.24);
      const list = r.p.filter(c => view.faces[c[3]].front > 0.2).sort((a, b) => view.faces[b[3]].front - view.faces[a[3]].front);
      for (const c of list) {
        const q = where(c);
        if (!inside(q[0], q[1]) || !visible(c)) continue;
        any = any || q;
        if ([0, 1, 2, 3, 4, 5].every(k => owner(hit(q[0] + Math.cos(k * Math.PI / 3) * gap, q[1] + Math.sin(k * Math.PI / 3) * gap)) === i)) return q;
      }
      return strict ? null : any;
    }
    // Поворот, при котором стрелку видно лучше всего: сначала сторона с наконечником, ближайший к нынешнему
    function angles(i, inside) {
      const now = { yaw: view.yaw, pitch: view.pitch }, p = game.ribbons[i].p, turn = Math.PI * 2;
      const sides = [...new Set(p.map(c => c[3]).reverse())], list = [];
      for (const n of sides) {
        if (n === 2 || n === 3) for (const dy of [0, 0.8, -0.8, 1.6, 3.1]) for (const e of [1.05, 1.35, 0.7]) list.push({ yaw: now.yaw + dy, pitch: n === 2 ? e : -e });
        else for (const e of [0.36, -0.36, 0, 0.8, -0.8]) for (const dy of [-0.38, 0.38, 0, -0.75, 0.75]) {
          const want = [-Math.PI / 2, Math.PI / 2, 0, 0, 0, Math.PI][n] + dy;
          list.push({ yaw: want + Math.round((now.yaw - want) / turn) * turn, pitch: e });
        }
      }
      let found = null, some = null;
      for (const a of list) {
        Object.assign(view, a);
        if (spot(i, inside, true)) { found = a; break; }
        if (!some && spot(i, inside)) some = a;
      }
      // стрелка в глубокой выемке: обходим фигуру кругом, начиная с ближних поворотов
      if (!found) {
        const round = [];
        for (let y = -15; y <= 16; y++) for (let e = -6; e <= 6; e++) round.push({ yaw: now.yaw + y * turn / 32, pitch: e * 0.2, far: Math.abs(y) * turn / 32 + Math.abs(e * 0.2 - now.pitch) });
        for (const { yaw, pitch } of round.sort((a, b) => a.far - b.far)) {
          Object.assign(view, { yaw, pitch });
          if (spot(i, inside, true)) { found = { yaw, pitch }; break; }
          if (!some && spot(i, inside)) some = { yaw, pitch };
        }
      }
      found = found || some || list[0];
      Object.assign(view, now);
      update();
      return found;
    }

    return Object.assign(view, { project, update, track, setGame, setScale, release, paint, dress, pick, spot, angles, where, heading, visible });
  }

  BT.View3 = { create };
})();
