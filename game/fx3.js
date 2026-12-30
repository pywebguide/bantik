(function (root) {
  "use strict";

  const BT = root.BT = root.BT || {};
  const motion = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => motion && motion.matches;
  const LIMIT = 220, TAU = 2 * Math.PI;

  // Весь свет и мелкая графика запекаются один раз, вне игрового кадра.
  const GOLD = 0, LILAC = 1, STAR = 2, HEART = 3, BLUSH = 4, IRIS = 5;
  const RING = 6, WAVE = 7, TRAIL = 8, LABEL = 9, DOT = 10;
  const S = 128, TW = 512, TH = 64;
  const ink = ["#bb641e", "#5a2f96", "#c07623", "#b92762", "#de5684", "#9061c5", "#9350c6", "#d34054"];

  function makeSheet() {
    const sheet = root.document && root.document.createElement ? root.document.createElement("canvas") :
      typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(S * TRAIL, S + TH) : null;
    if (!sheet) return null;
    sheet.width = S * TRAIL;
    sheet.height = S + TH;
    const c = sheet.getContext("2d");
    if (!c || !c.createRadialGradient) return null;

    for (let i = GOLD; i <= WAVE; i++) {
      c.save();
      c.translate(S * (i + .5), S / 2);
      const glow = c.createRadialGradient(0, 0, 0, 0, 0, S / 2);
      if (i === RING || i === WAVE) {
        const red = i === WAVE;
        glow.addColorStop(0, red ? "#ec60711c" : "#ffd68112");
        glow.addColorStop(.51, red ? "#e9516328" : "#c68aed36");
        glow.addColorStop(.62, red ? "#de47667d" : "#ffd481dc");
        glow.addColorStop(.68, red ? "#c6335360" : "#9046cdb8");
      } else {
        glow.addColorStop(0, ink[i] + "ab");
        glow.addColorStop(.48, ink[i] + "48");
      }
      glow.addColorStop(1, ink[i] + "00");
      c.fillStyle = glow;
      c.fillRect(-S / 2, -S / 2, S, S);

      if (i < RING) {
        c.lineJoin = "round";
        c.lineWidth = 5;
        c.strokeStyle = ink[i];
        c.beginPath();
        if (i === GOLD || i === LILAC) {
          c.moveTo(0, -45);
          c.quadraticCurveTo(5, -6, 34, 0);
          c.quadraticCurveTo(5, 6, 0, 45);
          c.quadraticCurveTo(-5, 6, -34, 0);
          c.quadraticCurveTo(-5, -6, 0, -45);
          c.fillStyle = i === GOLD ? "#ffca54" : "#c293ff";
        } else if (i === STAR) {
          for (let j = 0; j < 10; j++) {
            const a = j * Math.PI / 5, r = j % 2 ? 21 : 43;
            c.lineTo(r * Math.sin(a), -r * Math.cos(a));
          }
          c.fillStyle = "#ffcf62";
        } else if (i === HEART) {
          c.moveTo(0, 39);
          c.bezierCurveTo(-69, -6, -31, -56, 0, -25);
          c.bezierCurveTo(31, -56, 69, -6, 0, 39);
          c.fillStyle = "#f66795";
        } else {
          if (i === IRIS) c.scale(-1, 1);
          c.moveTo(-27, 38);
          c.bezierCurveTo(-44, -8, 4, -55, 37, -35);
          c.bezierCurveTo(38, -3, 14, 39, -27, 38);
          c.fillStyle = i === IRIS ? "#d3aff9" : "#ffb5ce";
        }
        c.closePath();
        c.stroke();
        c.fill();
        c.fillStyle = "#fff7d9";
        c.beginPath();
        if (i >= BLUSH) {
          c.moveTo(-27, 38);
          c.quadraticCurveTo(10, 22, 30, -28);
          c.quadraticCurveTo(18, 26, -27, 38);
          c.fillStyle = "#fff1f299";
        } else if (i === HEART) c.arc(-18, -18, 7, 0, TAU);
        else c.arc(0, 0, 9, 0, TAU);
        c.fill();
      }
      c.restore();
    }

    // Две нити на общем сиреневом ореоле. Ось спрайта направлена вправо.
    c.translate(0, S + TH / 2);
    for (const [width, bend, tint, opacity] of [
      [54, 0, "#b271ee", .08], [36, 0, "#b271ee", .14], [21, 0, "#ac65e4", .24],
      [10, -7, "#7031ac", .85], [5, 8, "#e99524", 1], [3, -7, "#fff4cb", 1]
    ]) {
      const g = c.createLinearGradient(0, 0, TW, 0);
      g.addColorStop(0, tint + "00");
      g.addColorStop(.65, tint + "cb");
      g.addColorStop(1, tint);
      c.globalAlpha = opacity;
      c.strokeStyle = g;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(0, -bend);
      c.bezierCurveTo(180, bend * 2, 370, -bend, TW, 0);
      c.stroke();
    }
    return sheet;
  }
  const sheet = makeSheet();

  const pool = Array.from({ length: LIMIT }, () => ({
    kind: 0, x: 0, y: 0, vx: 0, vy: 0, size: 0, age: 0, life: 0,
    angle: 0, bloom: 0, fall: 0, fade: 1, still: false, color: "", text: ""
  }));
  let first = 0, count = 0, lastLabel = null;

  // При переполнении уступают место самые старые частицы.
  function emit(kind, x, y, size, life, delay = 0) {
    const p = pool[(first + count) % LIMIT];
    if (count < LIMIT) count++;
    else first = (first + 1) % LIMIT;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.size = size;
    p.age = -delay;
    p.life = life;
    p.vx = p.vy = p.angle = p.bloom = p.fall = 0;
    p.fade = 1;
    p.still = false;
    p.color = "";
    p.text = "";
    return p;
  }

  function fade(kind, x, y, size, life) {
    const p = emit(kind, x, y, size, life);
    p.still = true;
    return p;
  }

  function launch(x, y, dx, dy, color, combo) {
    if (calm()) {
      fade(RING, x, y, 42, .26);
      fade(GOLD, x, y, 18, .26);
      return;
    }
    const power = Math.min(12, combo || 0);
    const length = 145 + 6 * power;
    const trail = emit(TRAIL, x, y, 26 + power, .31);
    trail.angle = Math.atan2(dy, dx);
    trail.vx = length;
    emit(RING, x, y, 58 + power, .32);

    // Искры остаются на пройденном участке, движутся поперёк следа.
    const n = 7 + power;
    for (let i = 0; i < n; i++) {
      const t = (i + .3) / n * .78;
      const along = length * front(t);
      const heart = i === Math.floor(n * .24) || i === Math.floor(n * .66);
      const side = heart ? (t < .35 ? 1 : -1) : (i % 2 ? 1 : -1);
      const kind = heart ? HEART : i % 4 === 0 ? DOT : i % 3 ? GOLD : LILAC;
      const size = heart ? 16 : kind === DOT ? 2.3 : 9 + Math.random() * 8;
      const p = emit(kind, x + dx * along, y + dy * along, size,
        (heart ? .46 : .25) + Math.random() * .1, t * trail.life);
      const cross = side * (7 + Math.random() * (13 + power));
      p.vx = dx * 10 - dy * cross;
      p.vy = dy * 10 + dx * cross - (heart ? 13 : 3);
      p.fall = 7;
      if (kind === DOT) p.color = color || ink[LILAC];
    }
  }

  function front(t) { return .06 + .94 * t * (1.45 - .45 * t); }

  function combo(n, x, y) {
    if (n < 3) return;
    const special = n === 5 || n === 10 || n === 15;
    if (lastLabel && lastLabel.kind === LABEL) {
      lastLabel.life = Math.min(lastLabel.life, lastLabel.age + .12);
    }
    const quiet = calm();
    if (special && !quiet) {
      const rays = 9 + n / 5 * 2;
      for (let i = 0; i < rays; i++) {
        const angle = TAU * i / rays, r = 38 + 19 * (i % 2) + n;
        const p = emit(i % 3 === 0 ? HEART : i % 2 ? STAR : GOLD, x, y, 15 + i % 4, .62);
        p.vx = r * Math.cos(angle);
        p.vy = r * Math.sin(angle) - 14;
        p.bloom = .38;
        p.fall = 20;
      }
    }
    const p = quiet ? fade(LABEL, x, y, 1, .52) : emit(LABEL, x, y, special ? 1.15 : 1, .79);
    p.text = "×" + n;
    p.color = special ? "#ffdc7a" : "#4d207c";
    lastLabel = p;
  }

  function mistake(x, y) {
    if (calm()) fade(WAVE, x, y, 54, .3);
    else emit(WAVE, x, y, 96, .36);
  }

  function volley(x, y, r, delay, n, tint, inner) {
    if (!inner) emit(RING, x, y, r * 1.95, .46, delay);
    for (let i = 0; i < n; i++) {
      // Шаг по косинусу разрежает точки у выемки и острия сердца.
      const u = 1 - 4 * Math.min(i, n - i) / n;
      const a = Math.acos(u), s = Math.sin(a);
      const kind = i % 9 === 0 ? STAR : i % 7 === 3 ? HEART : i % 4 ? tint : GOLD;
      const p = emit(kind, x, y, Math.min(18, 8 + .1 * r) + Math.random() * 3,
        1.22 + Math.random() * .34, delay);
      p.vx = (i < n / 2 ? r : -r) * s * s * s;
      p.vy = -r * (13 * u - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) / 16;
      p.bloom = .54;
      p.fall = 25 + Math.random() * 36;
    }
  }

  function finale(cx, cy, r, big) {
    if (calm()) {
      fade(HEART, cx, cy, 72, .8);
      fade(GOLD, cx - 31, cy - 10, 23, .72);
      fade(GOLD, cx + 32, cy + 8, 20, .72);
      return;
    }
    const span = Math.max(76, Math.min(r, 190)), duration = big ? 3.35 : 2.85;
    volley(cx - .56 * span, cy - .31 * span, .33 * span, 0, big ? 32 : 26, LILAC);
    volley(cx + .54 * span, cy - .41 * span, .36 * span, .32, big ? 32 : 26, GOLD);
    volley(cx, cy + .1 * span, (big ? .66 : .57) * span, .78, big ? 54 : 48, LILAC);
    if (big) volley(cx, cy + .1 * span, .4 * span, 1.08, 32, GOLD, true);

    for (let i = 0; i < (big ? 28 : 22); i++) {
      const p = emit(i % 3 ? GOLD : LILAC, cx + (Math.random() * 2 - 1) * span,
        cy + (Math.random() - .65) * span, 7 + Math.random() * 8,
        .7 + Math.random() * .45, Math.random() * (duration - 1.2));
      p.vx = Math.random() * 22 - 11;
      p.vy = 24 + Math.random() * 40;
    }
    for (let i = 0; i < (big ? 20 : 14); i++) {
      const delay = .16 + Math.random() * .83;
      const p = emit(i % 3 ? BLUSH : IRIS, cx + (2 * Math.random() - 1) * span,
        cy - (.55 + Math.random() * .6) * span, 15 + Math.random() * 13,
        duration - delay - (i ? Math.random() * .48 : 0), delay);
      p.vx = 12 + Math.random() * 15;
      p.vy = (1.35 + Math.random() * .58) * span;
      p.angle = Math.random() * TAU;
    }
  }

  function label(ctx, p, alpha, W, H) {
    const age = p.age, margin = Math.min(W / 2, 14 + 13 * p.text.length);
    const x = Math.max(margin, Math.min(W - margin, p.x));
    const offset = 35 + (p.still ? 0 : age * 28);
    const y = Math.max(27, Math.min(H - 27, p.y + (p.y < 82 ? offset : -offset)));
    const scale = p.still ? 1 : p.size * (1 - .45 * Math.exp(-12 * age) * Math.cos(23 * age));
    ctx.globalAlpha = alpha * (p.still ? 1 : Math.min(1, (p.life - age) * 3.1));
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.font = "italic bold 34px Georgia, 'Times New Roman', serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = p.color === "#ffdc7a" ? "#67275c" : "#fff8ec";
    ctx.strokeText(p.text, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);
  }

  function paint(ctx, p, alpha, W, H) {
    const t = p.age / p.life, kind = p.kind;
    if (p.still) alpha *= 1 - t * t * (3 - 2 * t);
    if (kind === TRAIL || kind === LABEL) {
      ctx.save();
      try {
        if (kind === LABEL) return label(ctx, p, alpha, W, H);
        const tail = t * t * t, w = (front(t) - tail) * p.vx;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = alpha * (1 - t * t);
        if (sheet) ctx.drawImage(sheet, 0, S, TW, TH, tail * p.vx, -p.size / 2, w, p.size);
        else {
          ctx.fillStyle = ink[LILAC];
          ctx.fillRect(tail * p.vx, -1, w, 2);
        }
      } finally {
        ctx.restore();
      }
      return;
    }

    let x = p.x, y = p.y, size = p.size, width = size;
    if (!p.still) {
      if (kind === RING || kind === WAVE) {
        size *= 1 - .68 * (1 - t) * (1 - t);
        width = size;
        alpha *= (1 - t) * (kind === WAVE ? .82 : 1);
      } else if (kind === BLUSH || kind === IRIS) {
        const phase = p.angle + p.age * 3.3;
        x += p.vx * Math.sin(phase);
        y += p.vy * t * (.7 + .3 * t);
        width *= .72 + .28 * Math.cos(phase);
        alpha *= .86 * Math.min(1, t * 6, (1 - t) * 4);
      } else {
        const u = p.bloom ? Math.min(1, p.age / p.bloom) : t;
        const k = p.bloom ? 1 - (1 - u) ** 3 : t;
        const fall = p.bloom ? Math.max(0, (p.age - p.bloom) / (p.life - p.bloom)) : t;
        x += p.vx * k;
        y += p.vy * k + p.fall * fall * fall;
        alpha *= Math.min(1, t * 10, (1 - t) * 2.5);
        size *= .65 + .35 * Math.min(1, (1 - t) * 2);
        width = size;
      }
    }
    if (x < -size || y < -size || x > W + size || y > H + size || alpha <= 0) return;
    ctx.globalAlpha = alpha;
    if (kind === DOT || !sheet) {
      ctx.fillStyle = kind === DOT ? p.color : ink[kind];
      ctx.fillRect(x - width / 2, y - size / 2, width, size);
    } else {
      ctx.drawImage(sheet, kind * S, 0, S, S, x - width / 2, y - size / 2, width, size);
    }
  }

  function draw(ctx, dt, W, H) {
    if (!count) return;
    const quiet = calm();
    ctx.save();
    try {
      const alpha = ctx.globalAlpha;
      let live = 0;
      for (let i = 0; i < count; i++) {
        const index = (first + i) % LIMIT, p = pool[index];
        if (!p.still && (quiet || p.fade < 1)) {
          // При переключении настройки гасим текущий кадр, будущие залпы отменяем.
          p.fade -= dt * 5;
          if (p.age < 0 || p.fade <= 0) continue;
        } else {
          p.age += dt;
          if (p.age >= p.life) continue;
        }
        // Уплотняем на месте, сохраняя порядок и свободные объекты.
        const dest = (first + live++) % LIMIT;
        if (dest !== index) {
          pool[index] = pool[dest];
          pool[dest] = p;
        }
        if (p.age >= 0) paint(ctx, p, alpha * p.fade, W, H);
      }
      count = live;
    } finally {
      ctx.restore();
    }
  }

  const busy = () => count > 0;
  function clear() { first = count = 0; lastLabel = null; }

  BT.Fx3 = { launch, combo, finale, mistake, draw, busy, clear };
})(typeof window !== "undefined" ? window : globalThis);
