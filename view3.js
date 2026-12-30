// Вид объёмной коробки: поворот, проекция, касания, рисование. Правила в engine.js, краски в art3.js.
// Проекция параллельная, поэтому каждая сторона это готовый рисунок, который растягивает setTransform.
(function () {
  "use strict";
  const BT = window.BT, Box = BT.Box;
  const { DIR, U, V } = Box;
  const LIGHT = [-0.36, 0.74, 0.57]; // свет сверху слева, в осях экрана
  const NEAR = 22; // точек от ленты, на которые палец может промахнуться

  function create() {
    const view = { yaw: -0.6, pitch: 0.5, cx: 0, cy: 0, cell: 30, base: 30, size: [3, 3, 3], faces: [] };
    let game = null, level = null, res = 1, tracks = [], onFace = [], table = [], sheets = [];
    let cosY = 1, sinY = 0, cosP = 1, sinP = 0;

    const rot = (x, y, z) => {
      const x1 = x * cosY + z * sinY, z1 = z * cosY - x * sinY;
      return [x1, y * cosP - z1 * sinP, y * sinP + z1 * cosP];
    };
    const project = p => {
      const r = rot(p[0], p[1], p[2]);
      return [view.cx + r[0] * view.cell, view.cy - r[1] * view.cell];
    };

    // Для каждой стороны: насколько она повёрнута к нам, освещение, углы и матрица рисунка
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
        view.faces[n] = { n, w, h, m, at, front: nr[2], light: Math.max(0, Math.min(1, 0.35 + lit * 0.65)), corners: [at(0, 0), at(w, 0), at(w, h), at(0, h)] };
      }
    }

    // Путь ленты кусками по сторонам: точки [u, v, s], где s расстояние от хвоста в клетках.
    // out: на сколько клеток продолжить путь за наконечник, прямо, в плоскости его стороны.
    function track(p, out) {
      const s = view.size, runs = [];
      let run = null;
      const half = (c, to, i) => {
        const q = Box.flat(s, c), f = Box.flatDir(c[3], Box.between(s, c, to));
        return [q[0] + f[0] / 2, q[1] + f[1] / 2, i];
      };
      p.forEach((c, i) => {
        if (!run || run.n !== c[3]) {
          if (run) run.pts.push(half(p[i - 1], c, i - 0.5));
          const first = !run;
          run = { n: c[3], pts: [] };
          runs.push(run);
          if (!first) run.pts.push(half(c, p[i - 1], i - 0.5));
        }
        const q = Box.flat(s, c);
        run.pts.push([q[0], q[1], i]);
      });
      if (out) {
        const L = p.length - 1, q = Box.flat(s, p[L]), f = Box.flatDir(p[L][3], Box.between(s, p[L], p[L - 1]) ^ 1);
        run.pts.push([q[0] + f[0] * out, q[1] + f[1] * out, L + out]);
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
      game = g; level = g.level; view.size = level.size;
      tracks = g.ribbons.map(r => track(r.p, 0));
      onFace = [0, 1, 2, 3, 4, 5].map(n => g.ribbons.filter(r => r.p.some(c => c[3] === n)));
      table = [0, 1, 2, 3, 4, 5].map(() => new Map());
      for (const c of Box.cells(level.size)) {
        const q = Box.flat(level.size, c);
        table[c[3]].set(Math.floor(q[0]) + Math.floor(q[1]) * 64, Box.key(c));
      }
      release();
      update();
    }
    function release() {
      for (const s of sheets) for (const c of [s.paper, s.top]) if (c) c.width = c.height = 1;
      sheets = [0, 1, 2, 3, 4, 5].map(() => ({ paper: null, top: null, sig: "" }));
    }
    function setScale(base, dpr) {
      if (base === view.base && dpr === res) return;
      view.base = base; res = dpr;
      release();
    }

    /* ───── рисование ───── */
    function drawPiece(ctx, r, q, o) {
      const c = view.base, flip = o.flip;
      const mid = r.p[Math.floor(r.p.length / 2)];
      let seal = null;
      if (o.sealLeft > 0 && mid[3] === o.n) {
        const f = Box.flat(view.size, mid);
        seal = [f[0] * c, f[1] * c, o.sealLeft];
      }
      const both = r.k === "d";
      BT.Art3[o.ribbons ? "piece" : "arrow"](ctx, q.pts.map(p => [p[0] * c, p[1] * c]), {
        cell: c, color: o.colors[r.c % o.colors.length], seal, bigTips: o.bigTips, state: o.state, t: o.t,
        start: q.start === "tail" && (both || flip === "tail") ? "bow" : q.start, end: q.end,
      });
    }
    // Рисунок стороны вместе с лентами, которые сейчас лежат спокойно
    function sheet(n, o) {
      const s = sheets[n], f = view.faces[n], list = onFace[n].filter(r => o.idle(r));
      const sig = o.bigTips + "|" + o.ribbons + "|" + list.map(r => r.i + ":" + game.sealLeft(r)).join();
      if (s.top && s.sig === sig) return s.top;
      const w = Math.round(f.w * view.base * res), h = Math.round(f.h * view.base * res);
      const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
      if (!s.paper) {
        s.paper = make();
        const c = s.paper.getContext("2d");
        c.setTransform(res, 0, 0, res, 0, 0);
        BT.Art3.face(c, { w: f.w, h: f.h, cell: view.base, ch: level.ch, n });
      }
      if (!s.top) s.top = make();
      const c = s.top.getContext("2d");
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(s.paper, 0, 0);
      for (const r of list) for (const run of tracks[r.i]) {
        if (run.n !== n) continue;
        c.setTransform(res, 0, 0, res, 0, 0);
        const q = cut(run, 0, r.p.length - 1);
        if (q) drawPiece(c, r, q, { n, sealLeft: game.sealLeft(r), state: "idle", t: 0, bigTips: o.bigTips, ribbons: o.ribbons, colors: o.colors });
      }
      s.sig = sig;
      return s.top;
    }

    // live: ленты в движении { r, runs, a, b, state, shift, alpha, air }
    function paint(ctx, dpr, o) {
      update();
      const place = f => ctx.setTransform(dpr * f.m[0] / view.base, dpr * f.m[1] / view.base, dpr * f.m[2] / view.base, dpr * f.m[3] / view.base, dpr * f.m[4], dpr * f.m[5]);
      const plain = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const live = (q, run) => {
        const part = cut(run, q.a, q.b);
        if (!part) return;
        ctx.save();
        place(view.faces[run.n]);
        if (q.shift) ctx.translate(q.shift * view.base, 0);
        ctx.globalAlpha = q.alpha === undefined ? 1 : q.alpha;
        drawPiece(ctx, q.r, part, { n: run.n, sealLeft: game.sealLeft(q.r), state: q.state, t: o.t, bigTips: o.bigTips, ribbons: o.ribbons, colors: o.colors });
        ctx.restore();
      };
      const flying = (q, run) => q.air && run === q.runs[q.runs.length - 1];
      const s = view.size, wide = Math.hypot(s[0], s[2]) * view.cell / 2;
      const low = Math.max(...view.faces.filter(f => f.front > 0).flatMap(f => f.corners.map(p => p[1])));
      plain();
      BT.Art3.ground(ctx, view.cx, low, wide, level.ch);
      for (const q of o.live) for (const run of q.runs) if (view.faces[run.n].front <= 0) live(q, run);
      const seen = view.faces.filter(f => f.front > 0.015);
      for (const f of seen) {
        const img = sheet(f.n, o), e = 0.5 / view.cell; // полточки внахлёст, чтобы на рёбрах не было щели
        ctx.setTransform(dpr * f.m[0], dpr * f.m[1], dpr * f.m[2], dpr * f.m[3], dpr * f.m[4], dpr * f.m[5]);
        ctx.drawImage(img, -e, -e, f.w + e * 2, f.h + e * 2);
        for (const q of o.live) for (const run of q.runs) if (run.n === f.n && !flying(q, run)) live(q, run);
        plain();
        BT.Art3.shade(ctx, f.corners, f.light);
      }
      plain();
      for (const f of seen) BT.Art3.rim(ctx, f.corners, level.ch);
      for (const q of o.live) for (const run of q.runs) if (flying(q, run) && view.faces[run.n].front > 0) live(q, run);
      plain();
    }

    /* ───── касания ───── */
    function pick(x, y) {
      for (const f of view.faces) {
        if (f.front < 0.08) continue;
        const [a, b, c, d, e, g] = f.m, det = a * d - b * c;
        const u = ((x - e) * d - (y - g) * c) / det, v = ((y - g) * a - (x - e) * b) / det;
        if (u < 0 || v < 0 || u >= f.w || v >= f.h) continue;
        const i = game.grid.get(table[f.n].get(Math.floor(u) + Math.floor(v) * 64));
        if (i !== undefined) return i;
      }
      // под пальцем пусто: ближайшая лента рядом
      let best = -1, bestD = NEAR;
      for (const r of game.ribbons) {
        if (r.gone) continue;
        for (const run of tracks[r.i]) {
          const f = view.faces[run.n];
          if (f.front < 0.15) continue;
          for (let k = 1; k < run.pts.length; k++) {
            const A = f.at(run.pts[k - 1][0], run.pts[k - 1][1]), B = f.at(run.pts[k][0], run.pts[k][1]);
            const dx = B[0] - A[0], dy = B[1] - A[1], l = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / l));
            const dist = Math.hypot(x - A[0] - dx * t, y - A[1] - dy * t);
            if (dist < bestD) { bestD = dist; best = r.i; }
          }
        }
      }
      return best;
    }
    const where = c => { const q = Box.flat(view.size, c); return view.faces[c[3]].at(q[0], q[1]); };
    // Видимая точка ленты, по которой точно попадёшь в неё, или null
    function spot(i, inside) {
      const r = game.ribbons[i];
      if (!r || r.gone) return null;
      update();
      const list = r.p.filter(c => view.faces[c[3]].front > 0.2).sort((a, b) => view.faces[b[3]].front - view.faces[a[3]].front);
      for (const c of list) {
        const q = where(c);
        if (inside(q[0], q[1]) && pick(q[0], q[1]) === i) return q;
      }
      return null;
    }
    // Поворот, при котором сторона с бантиком ленты смотрит на нас, ближайший к нынешнему
    function angles(i) {
      const p = game.ribbons[i].p, n = p[p.length - 1][3];
      if (n === 2 || n === 3) return { yaw: view.yaw, pitch: n === 2 ? 1.1 : -1.1 };
      const want = [-Math.PI / 2, Math.PI / 2, 0, 0, 0, Math.PI][n] - 0.38, round = Math.PI * 2;
      return { yaw: want + Math.round((view.yaw - want) / round) * round, pitch: 0.36 };
    }

    return Object.assign(view, { project, update, track, setGame, setScale, release, paint, pick, spot, angles, where });
  }

  BT.View3 = { create };
})();
