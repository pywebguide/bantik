// Подарок в главном меню. Время в секундах задаёт общий цикл отрисовки.
(function (root) {
  "use strict";
  const { Art, Art3, Box, View3 } = root.BT;
  const view = View3.create();
  view.size = [5, 5, 5];
  const colors = Art.THEMES[0].ribbons;

  // Боковые грани в порядке поворота. Координаты клеток от левого верхнего угла.
  const sides = [0, 5, 1, 4];
  const arrows = {
    0: [
      [[0,2],[0,0],[1,0]], [[2,0],[4,0],[4,1]], [[1,1],[3,1],[3,2],[4,2]],
      [[2,2],[1,2],[1,3]], [[4,4],[0,4],[0,3]]
    ],
    5: [
      [[2,1],[2,0],[0,0],[0,1]], [[3,0],[3,2],[2,2]], [[4,2],[4,0]],
      [[1,1],[1,2],[0,2],[0,3]], [[4,4],[0,4]]
    ],
    1: [
      [[1,1],[0,1],[0,0],[2,0]], [[4,0],[3,0],[3,1],[2,1]], [[3,2],[4,2],[4,1]],
      [[2,2],[0,2],[0,3],[1,3]], [[0,4],[4,4]]
    ],
    4: [
      [[3,0],[0,0],[0,1]], [[3,2],[4,2],[4,0]], [[2,2],[1,2],[1,1],[3,1]],
      [[0,2],[0,4],[1,4],[1,3]], [[4,4],[2,4]]
    ]
  };
  const departing = [[2,3],[4,3]];
  const ink = {cell: 1, color: colors[5]};
  const glints = [[-.58,-.23,7],[-.52,-.32,3],[-.56,.21,5],[.53,.3,7],[.46,-.44,5]];
  const sheets = [];
  let width, height, scale, trim, star;

  function lid(g) {
    // Две атласные ленты в плоскости крышки.
    g.translate(2.5, 2.5);
    const satin = g.createLinearGradient(0, -.32, 0, .32);
    satin.addColorStop(0, "#8d1938");
    satin.addColorStop(.32, "#e24e62");
    satin.addColorStop(1, "#a7203b");
    for (let i = 0; i < 2; i++) {
      g.rotate(Math.PI / 2);
      g.fillStyle = satin;
      g.fillRect(-2.5, -.32, 5, .64);
      g.fillStyle = "#ffd69c";
      g.fillRect(-2.5, -.27, 5, .024);
      g.fillRect(-2.5, .25, 5, .024);
    }
  }

  // Узел и бирка на одном слое. В этом рисунке 200 единиц на ребро куба.
  function decoration(g) {
    g.lineJoin = g.lineCap = "round";
    function path(d, fill, stroke, line = 1) {
      const p = new Path2D(d);
      if (fill) { g.fillStyle = fill; g.fill(p); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = line; g.stroke(p); }
    }
    path("M0 -31 C60 -8 142 -41 151 4", null, "#8f5029", 3);
    path("M0 -32 C60 -9 142 -42 151 3", null, "#ffe3a2", 1.5);
    g.save();
    g.translate(151, 4);
    g.rotate(-.31);
    const tag = "M-24 2 L-12 -10 H12 L24 2 V60 H-24Z";
    g.translate(1, 3);
    path(tag, "#55243c38");
    g.translate(-1, -3);
    path(tag, "#fff2cf", "#ac6b38", 1.6);
    path("M-20 4 L-10 -6 H10 L20 4 V56 H-20Z", null, "#dda758");
    path("M0 45 C-32 25 -9 13 0 25 C9 13 32 25 0 45Z", "#bf2948", "#8c2038", 1.2);
    path("M-12 29 Q-10 21 -4 25", null, "#ffa18d", 1.8);
    g.beginPath();
    g.arc(0, 0, 3.5, 0, Math.PI * 2);
    g.fillStyle = "#774126";
    g.fill();
    g.restore();
    path("M151 4 Q137 -24 54 -13", null, "#c1813d", 2);
    g.translate(0, -27);
    g.scale(1, .76);
    Art.bow(g, 0, 0, 184);
  }

  function prepare(W, H, dpr) {
    // При смене размера сбрасываем буферы на тех же шести холстах.
    const cell = Math.ceil(view.cell * dpr);
    for (const n of [...sides, 2]) {
      const [w, h] = Box.faceSize(view.size, n);
      const canvas = sheets[n] || (sheets[n] = document.createElement("canvas"));
      canvas.width = w * cell;
      canvas.height = h * cell;
      const g = canvas.getContext("2d");
      Art3.face(g, { w, h, cell, n });
      g.scale(cell, cell);
      if (n === 2) lid(g);
      else {
        g.translate(.5, .5);
        arrows[n].forEach((p, i) => Art3.arrow(g, p, {cell: 1, color: colors[i]}));
      }
    }
    if (!trim) {
      trim = document.createElement("canvas");
      star = new Path2D("M0 -1 Q.12 -.12 .8 0 Q.12 .12 0 1 Q-.12 .12 -.8 0 Q-.12 -.12 0 -1Z");
    }
    const k = cell * view.size[0] / 200;
    trim.width = Math.ceil(300 * k);
    trim.height = Math.ceil(180 * k);
    const g = trim.getContext("2d");
    g.scale(k, k);
    g.translate(100, 90);
    decoration(g);
    width = W;
    height = H;
    scale = dpr;
  }

  function smooth(x) {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
  }

  function face(ctx, f, elapsed) {
    const e = .45 / view.cell; // небольшой нахлёст, чтобы не просвечивали рёбра
    ctx.save();
    ctx.transform(...f.m);
    ctx.drawImage(sheets[f.n], -e, -e, f.w + 2 * e, f.h + 2 * e);
    if (f.n !== 2) {
      ctx.translate(.5, .5);
      if (elapsed > 0 && elapsed < 1.2) {
        const u = elapsed / 1.2;
        ctx.translate(3 * u * u, 0);
        ctx.globalAlpha *= 1 - smooth((u - .62) / .38);
      } else if (elapsed >= 1.2) {
        ctx.globalAlpha *= smooth((elapsed - 1.4) / .5);
      }
      Art3.arrow(ctx, departing, ink);
    }
    ctx.restore();
    Art3.shade(ctx, f.corners, f.light);
  }

  function home(ctx, W, H, t = 0) {
    if (!(W > 0 && H > 0)) return;
    const dpr = ctx.getTransform().a;
    const size = Math.min(W * .66, H * .327, 320);
    const edge = size * .65;
    const phase = (t % 24) * Math.PI / 12;
    const bob = Math.sin(phase * 6);
    view.cx = W * .49;
    view.cy = H * .41 + size * .012 * bob;
    view.cell = edge / 5;
    view.yaw = -.7 - phase;
    view.pitch = .47 + .045 * Math.sin(phase * 3);
    view.update();
    if (width !== W || height !== H || scale !== dpr) prepare(W, H, dpr);

    ctx.save();
    Art.background(ctx, W, H, 0);
    Art3.ground(ctx, view.cx, H * .41 + size * .477, size * (.37 - .02 * bob), 0);
    const visible = view.faces.filter(f => f.front > .01);
    // За четверть оборота одна стрелка выезжает с правой грани и проявляется снова.
    const active = sides[Math.floor(t / 6) % 4];
    const elapsed = t % 6 - 1;
    for (const f of visible) face(ctx, f, f.n === active ? elapsed : 0);
    for (const f of visible) Art3.rim(ctx, f.corners, 0);

    const [x, y] = view.project([0, 2.5, 0]);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(.055 * Math.sin(phase * 4 - .6));
    ctx.scale(edge / 200, edge / 200);
    Art3.ground(ctx, 0, -2, 72, 0);
    ctx.drawImage(trim, -100, -90, 300, 180);
    ctx.restore();
    ctx.fillStyle = "#c18838";
    for (const [u, v, r] of glints) {
      const s = r * (1 + .2 * Math.sin(phase * 9 + u * 30));
      ctx.save();
      ctx.translate(view.cx + u * size, view.cy + v * size);
      ctx.scale(s, s);
      ctx.fill(star);
      ctx.restore();
    }
    ctx.restore();
  }

  root.BT.Menu3 = { home };
})(typeof window !== "undefined" ? window : globalThis);
