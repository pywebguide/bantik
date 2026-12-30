(function (root) {
  "use strict";

  const BT = root.BT = root.BT || {};
  const motion = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)");
  const TAU = Math.PI * 2;
  const TOP = 72, BOTTOM = 76; // свободное место для заголовка и кнопок
  const BOX = 0, WINTER = 1, LOVE = 2, FIELD = 3, NIGHT = 4, TEA = 5, CAT = 6, PARTY = 7;
  const scenes = {
    tree: WINTER, snowman: WINTER, mitten: WINTER, house: WINTER,
    heart_s: LOVE, heart: LOVE, heart_big: LOVE, letter_l: LOVE,
    tulip: FIELD, butterfly: FIELD, star: NIGHT, y2027: NIGHT,
    cup: TEA, cat: CAT, gift: PARTY, bow: PARTY
  };
  // третья версия: новым фигурам те же настроения
  Object.assign(scenes, {
    letter_a: LOVE, letter_r: LOVE, letter_i: LOVE, letter_s: LOVE, cherry: LOVE, polaroid: LOVE,
    flower: FIELD, mushroom: FIELD, apple: FIELD, bunny: FIELD, bird: FIELD, swan: FIELD, dino: FIELD,
    moon: NIGHT, rocket: NIGHT, castle: NIGHT, diamond: NIGHT, plane: NIGHT,
    dog: CAT, hamster: CAT, candy: PARTY, cake: PARTY, icecream: PARTY, balloon: PARTY, crown: PARTY, guitar: PARTY,
  });
  const scene = shape => scenes[shape] || (/^w:/.test(shape || "") ? NIGHT : BOX);
  const unit = (W, H) => Math.min(W, H, 540) / 390;

  function oval(c, x, y, rx, ry, color, a = 0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, a, 0, TAU);
    c.fill();
  }

  function glow(c, x, y, r, color) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  function stroke(c, color, width) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  function sparkle(c, x, y, r, color) {
    c.beginPath();
    c.moveTo(x, y - r);
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4;
      c.quadraticCurveTo(x, y, x + .72 * r * Math.cos(a), y + r * Math.sin(a));
    }
    c.fillStyle = color;
    c.fill();
  }

  function heart(c) {
    c.beginPath();
    c.moveTo(0, 36);
    c.bezierCurveTo(-64, -7, -25, -53, 0, -22);
    c.bezierCurveTo(25, -53, 64, -7, 0, 36);
    c.closePath();
  }

  // Небольшие цветные отсветы на бумаге. У каждой главы свой оттенок сиреневого.
  const washes = ["", "#b0cee8", "#ffb6cc", "#f9c6dd", "#b9b2ee", "#ffd5c5", "#ffcda4", "#fec2cc"];
  function paper(c, W, H, theme, mode, house) {
    const base = theme ? theme.paper : "#efe6f8";
    const accent = washes[mode] || (theme ? theme.box : "#dfc9e2");
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#f8f3fb");
    g.addColorStop(.48, base);
    g.addColorStop(1, "#e4d9f0");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const u = Math.min(W, H);
    glow(c, 0, .32 * H, u * .55, accent + "70");
    glow(c, W, .68 * H, u * .64, accent + "79");
    if (house || mode === TEA) glow(c, W * .43, H * .51, u * .51, house ? "#ffd79885" : "#ffdea960");
    glow(c, W / 2, H * .48, u * .64, "#fffaff91");

    if (mode === LOVE || mode === NIGHT || mode === PARTY) {
      const s = unit(W, H);
      for (let i = 0; i < 14; i++) {
        const p = pool[i];
        const dx = p.x * u * .7, x = i % 2 ? W - dx : dx;
        const y = 80 + p.y * (H - 160), r = (4 + p.k * 14) * s;
        oval(c, x, y, r, r, "#fffcf633");
        stroke(c, "#fffdfa66", .8);
        if (i % 3 === 0) sparkle(c, x + r * .72, y - r * .72, 5 * s, "#ffffffd4");
      }
    }

    // Как на упаковочной бумаге в меню, но без штрихов под стрелками.
    let seed = 107;
    function grain() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < W * H / 90; i++) {
      c.fillStyle = i & 1 ? "#744b8212" : "#ffffff66";
      c.fillRect(grain() * W, grain() * H, 1.4, .8);
    }
  }

  function fir(c, x, y, h) {
    c.save();
    c.translate(x, y);
    c.scale(h, h);
    for (let i = 0; i < 3; i++) {
      const w = .21 + i * .061, b = -.45 + i * .24;
      c.beginPath();
      c.moveTo(0, b - .55);
      c.quadraticCurveTo(w * .35, b - .23, w, b);
      c.quadraticCurveTo(0, b - .07, -w, b);
      c.quadraticCurveTo(-w * .35, b - .23, 0, b - .55);
      c.fillStyle = "#a5b8d8c2";
      c.fill();
      stroke(c, "#ffffffc4", .022);
    }
    c.restore();
  }

  function hills(c, W, H, mode, house) {
    const snow = mode === WINTER, s = unit(W, H), y = H - 74 - 56 * s;
    // За второй грядой остаются видны только верхушки.
    if (snow) {
      for (let i = 0; i < 2; i++) {
        c.save();
        c.translate(i ? W : 0, y + (i ? 13 : 5) * s);
        c.scale(i ? -s : s, s);
        fir(c, 52, 13, 38);
        fir(c, 26, 9, i ? 63 : 72);
        fir(c, 2, 4, 48);
        fir(c, 86, 20, 30);
        if (house) {
          glow(c, 48, -5, 88, "#ffd993b0");
          for (let j = 0; j < 5; j++) {
            const x = 8 + j * 17, h = j % 2 ? -6 : 1;
            glow(c, x, h, 18, "#eea456b5");
            oval(c, x, h, 1.8, 1.8, "#fffbd6");
          }
        }
        c.restore();
      }
    }
    for (let i = 0; i < 2; i++) {
      const top = y + i * s * 47;
      c.beginPath();
      c.moveTo(0, top);
      c.bezierCurveTo(.28 * W, top + s * (i ? 64 : 8), .56 * W, top + s * (i ? -35 : 100),
        W, top + s * (i ? -6 : 12));
      stroke(c, snow ? "#ffffffda" : "#fff7eebd", 2 * s);
      c.lineTo(W, H);
      c.lineTo(0, H);
      c.closePath();
      const g = c.createLinearGradient(0, top, 0, H);
      g.addColorStop(0, snow ? "#fafbfff0" : i ? "#bcdfd4ca" : "#b6cfdab3");
      g.addColorStop(1, "#ddd3ee96");
      c.fillStyle = g;
      c.fill();
    }
    if (!snow) {
      for (let i = 0; i < 24; i++) {
        const f = ((i * 17) % 29) / 29;
        const x = (.015 + f * f * .34) * W;
        const h = (10 + 30 * ((i * 7) % 13) / 13) * s;
        const b = y + (55 + 24 * f - (i % 2) * 10) * s;
        const px = i % 2 ? x : W - x, lean = 5 * s * Math.sin(i);
        c.beginPath();
        c.moveTo(px, b);
        c.quadraticCurveTo(px, b - h * .55, px + lean, b - h);
        stroke(c, "#71ac965c", 1.15 * s);
        oval(c, px + lean * .62 + 3 * s, b - .43 * h, 2 * s, .23 * h, "#80b49e78", .91);
        const color = i % 3 ? "#fffef5e0" : "#ec9ebec4";
        for (let j = -1; j <= 1; j++) {
          oval(c, px + lean + 2.4 * j * s, b - h + Math.abs(j) * 1.6 * s,
            .076 * h, .16 * h, color, .68 * j);
        }
        oval(c, px + lean, b - h + 3 * s, 1.8 * s, 1.5 * s, "#eeb87fca");
      }
    }
  }

  // Петли тонкой нити продолжаются за краем экрана.
  function thread(c, W, H, mode, theme) {
    const s = unit(W, H);
    for (let i = 0; i < 2; i++) {
      c.save();
      c.translate(i ? W : 0, i ? H - 73 - 43 * s : 68 + 56 * s);
      c.scale(i ? -s : s, i ? -s : s);
      const ink = mode === BOX && theme ? theme.boxEdge : "#ba7a42";
      c.beginPath();
      c.moveTo(-6, -43);
      c.bezierCurveTo(39, -20, 45, 34, 19, 21);
      c.bezierCurveTo(1, 12, 39, -15, 46, 18);
      c.quadraticCurveTo(53, 50, -9, 70);
      stroke(c, ink + "56", 1.15);
      sparkle(c, 46, 20, 6, "#d8a65f");
      oval(c, 26, 44, 1.65, 1.65, "#d8a65f");
      if (mode === LOVE) {
        c.translate(52, i ? 35 : 5);
        c.rotate(i ? Math.PI - .38 : .38);
        c.scale(.45, .45);
        heart(c);
        stroke(c, "#d79b807e", 2.8);
      }
      c.restore();
    }
  }

  function yarn(c, W, H) {
    const s = unit(W, H);
    c.save();
    c.translate(34 * s, H - 73 - 36 * s);
    c.scale(s, s);
    c.beginPath();
    c.moveTo(-40, -35);
    c.bezierCurveTo(17, -18, 16, 30, 65, 6);
    c.bezierCurveTo(100, -12, 48, -17, 69, 4);
    c.quadraticCurveTo(81, 16, 108, 4);
    stroke(c, "#cf83976e", 2);
    oval(c, 0, 0, 20, 20, "#eab4c4cc");
    for (let i = -9; i <= 9; i += 6) {
      c.beginPath();
      c.moveTo(-9 + i, -14 - i * .55);
      c.quadraticCurveTo(8 + i, -3, 7 + i, 15 - i * .52);
      stroke(c, "#fff6f6a8", 1.55);
    }
    c.restore();
  }

  // Одна лента спрайтов для всех уровней. В air остаются только координаты и drawImage.
  const S = 96, PEARL = 0, GOLD = 1, ICE = 2, HEART = 3, ROSE = 4, IRIS = 5;
  const CURL = 6, HONEY = 7, CHIP = 8, PAW = 9, STEAM = 10, SALUTE = 11;

  function motif(c, id) {
    if (id === PEARL || id === GOLD) {
      glow(c, 0, 0, 48, id === GOLD ? "#f5bc51e0" : "#a299dc96");
      if (id === GOLD) {
        sparkle(c, 0, 0, 37, "#ce8535");
        sparkle(c, 0, 0, 22, "#fff9d5");
      } else oval(c, 0, 0, 22, 22, "#ffffffed");
    } else if (id === ICE) {
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        c.moveTo(0, 0);
        c.lineTo(0, -41);
        c.moveTo(-10, -31);
        c.lineTo(0, -21);
        c.lineTo(10, -31);
        c.rotate(TAU / 6);
      }
      stroke(c, "#91a4d38c", 8);
      stroke(c, "#ffffff", 5);
    } else if (id === HEART || id === ROSE || id === IRIS) {
      const g = c.createLinearGradient(-15, -34, 20, 32);
      g.addColorStop(0, id === IRIS ? "#e1b6ff" : "#ffaabd");
      g.addColorStop(1, id === IRIS ? "#9556c4" : "#dc4277");
      if (id === HEART) heart(c);
      else {
        c.beginPath();
        c.moveTo(-30, 24);
        c.bezierCurveTo(-27, -14, 3, -43, 32, -20);
        c.quadraticCurveTo(25, 34, -30, 24);
      }
      c.fillStyle = g;
      c.fill();
      stroke(c, "#fff6f4cc", 3);
      if (id === HEART) oval(c, -22, -17, 4, 9, "#ffffffe3", .65);
    } else if (id === CURL || id === HONEY || id === CHIP) {
      c.beginPath();
      c.moveTo(-10, -36);
      if (id === CHIP) c.lineTo(12, 32);
      else {
        c.bezierCurveTo(60, -18, -57, 5, -14, 19);
        c.quadraticCurveTo(8, 24, 12, 38);
      }
      stroke(c, id === CHIP ? "#9858c4" : id === CURL ? "#e05485" : "#dc9421", id === CHIP ? 29 : 14);
      stroke(c, "#fff3d891", 4);
    } else if (id === PAW) {
      const ink = "#bf744f";
      oval(c, 0, 16, 23, 15, ink);
      oval(c, 0, 7, 15, 13, ink);
      for (let j = -3; j <= 3; j += 2) oval(c, j * 10, Math.abs(j) === 1 ? -24 : -10, 8, 11, ink, j * .18);
    } else if (id === STEAM) {
      c.beginPath();
      c.moveTo(4, 44);
      c.bezierCurveTo(29, 10, -31, -6, 7, -45);
      c.bezierCurveTo(-13, -10, 37, 18, 4, 44);
      const g = c.createLinearGradient(0, -45, 0, 44);
      g.addColorStop(0, "#edd1dc19");
      g.addColorStop(.45, "#ffffffff");
      g.addColorStop(1, "#fff7e770");
      c.fillStyle = g;
      c.fill();
      stroke(c, "#c295ac47", 1.5);
    } else {
      for (let i = 0; i < 18; i++) {
        c.rotate(TAU / 18);
        const r = i % 2 ? 30 : 43, color = i % 3 ? "#cf7c30" : "#d45594";
        c.beginPath();
        c.moveTo(0, -9);
        c.quadraticCurveTo(0, -18, 2, -r + 7);
        stroke(c, color, 1.35);
        oval(c, 3, -r, 1.7, 1.7, color);
      }
      sparkle(c, 0, 0, 8, "#fff5d6");
    }
  }

  function makeSheet() {
    const w = (SALUTE + 1) * S;
    const sheet = root.document && root.document.createElement ? root.document.createElement("canvas") :
      typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, S) : null;
    if (!sheet) return null;
    sheet.width = w;
    sheet.height = S;
    const c = sheet.getContext("2d");
    if (!c) return null;
    for (let id = 0; id <= SALUTE; id++) {
      c.save();
      c.translate((id + .5) * S, S / 2);
      c.lineCap = c.lineJoin = "round";
      motif(c, id);
      c.restore();
    }
    return sheet;
  }

  const sheet = makeSheet();

  // Разнесённые фазы вместо симуляции: пауза, смена уровня и пропуск кадров
  // не меняют положения частиц в момент t (секунды).
  const frac = x => x - Math.floor(x);
  const pool = Array.from({ length: 40 }, (_, i) => ({
    x: .046 + .4 * frac(.25 + i * .19927) ** 1.5,
    y: frac(.16 + i * .27521),
    k: frac(.73 + i * .56984),
    a: TAU * frac(.28 + i * .41421)
  }));
  const counts = [9, 30, 15, 18, 22, 5, 8, 19];

  function stamp(c, id, x, y, size, alpha, angle = 0, width = size) {
    if (alpha < .006) return;
    c.globalAlpha = alpha;
    if (angle) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.drawImage(sheet, id * S, 0, S, S, -width / 2, -size / 2, width, size);
      c.restore();
    } else {
      c.drawImage(sheet, id * S, 0, S, S, x - width / 2, y - size / 2, width, size);
    }
  }

  function particles(c, W, H, t, mode, still) {
    const s = unit(W, H), span = H - TOP - BOTTOM;
    const alpha = c.globalAlpha;
    if (mode === NIGHT) {
      for (let j = 0; j < 2; j++) {
        const f = still ? .52 : frac(t / 9 + .18 + .5 * j) * 3;
        if (f < 1) stamp(c, SALUTE, W * (j ? .86 : .15), TOP + span * (j ? .14 : .28) + f * f * 12,
          (j ? 128 : 95) * s * (.22 + f * (2 - f)), alpha * .25 * Math.sin(f * Math.PI), j ? .2 : -.3);
      }
    }
    const wide = W > H && mode !== CAT && mode !== TEA;
    const n = Math.min(still ? 10 : 40, counts[mode] + (wide ? 9 : 0));
    for (let i = 0; i < n; i++) {
      const p = pool[i], side = i & 1 ? -1 : 1;
      const wave = Math.sin(p.a + t * .69);
      if (mode === TEA) {
        const f = frac(.12 + i * .4 + t * .16), h = s * (68 + 39 * f);
        stamp(c, STEAM, W * .5 + s * ((i - 2) * 23 + wave * (4 + 10 * f)),
          TOP + span * (.39 - .29 * f), h, alpha * .79 * Math.sin(Math.PI * f), side * wave * .23, h * (.78 + p.k * .48));
        continue;
      }
      if (mode === CAT) {
        const step = i % 4, left = i < 4;
        const x = (22 + 10 * step + (i % 2) * 16) * s;
        const pulse = .55 + .45 * Math.cos(t * .83 - i * .79);
        stamp(c, PAW, left ? x : W - x, TOP + span * (left ? .78 : .36) - step * 31 * s,
          (22 - step) * s, alpha * .31 * pulse, (left ? 1 : -1) * (.51 - .38 * (i % 2)));
        continue;
      }

      const light = mode === NIGHT || mode === BOX;
      const rate = (mode === WINTER || mode === PARTY ? 17 : 10) + p.k * 9;
      const f = light ? p.y : frac(p.y + (mode === LOVE ? -t : t) * rate / span);
      const x = (side === 1 ? p.x : 1 - p.x) * W + wave * s * (light ? 3 : 12);
      const y = TOP + span * f;
      const edge = Math.min(1, Math.max(Math.abs(x / W - .5) * 3, Math.abs(f - .5) * 2.4));
      const fade = Math.min(1, f * 9, (1 - f) * 9) * (.19 + .81 * edge * edge);
      let id, size, opacity, angle = 0, flip = 1;
      if (mode === WINTER) {
        id = i % 3 ? PEARL : ICE;
        size = id === ICE ? 10 + 9 * p.k : 5 + 11 * p.k;
        opacity = .84;
        if (id === ICE) angle = wave * .6;
      } else if (mode === LOVE && i % 3) {
        id = HEART;
        size = 13 + 17 * p.k;
        opacity = .24 + .22 * p.k;
        angle = .42 * wave;
      } else if (mode === FIELD && i % 5 !== 3) {
        id = i % 3 ? ROSE : IRIS;
        size = 14 + 15 * p.k;
        opacity = .57;
        angle = p.a + side * .54 * t;
        flip = .4 + .6 * Math.abs(wave);
      } else if (mode === PARTY) {
        id = i % 3 === 0 ? CURL : i % 3 === 1 ? HONEY : CHIP;
        size = (i % 3 === 2 ? 9 : 17) + 12 * p.k;
        opacity = .51;
        angle = p.a + wave * 1.1;
        flip = .35 + .65 * Math.abs(wave);
      } else {
        id = i % 3 === 1 ? PEARL : GOLD;
        size = 10 + 17 * p.k;
        opacity = (mode === BOX ? .35 : .64) * (.64 + .36 * Math.sin(t * (1 + p.k) + p.a));
      }
      stamp(c, id, x, y, s * size, alpha * fade * opacity, angle, s * size * flip);
    }
  }

  function back(ctx, W, H, ch, shape) {
    if (!(W > 0 && H > 0)) return;
    const mode = scene(shape);
    const themes = BT.Art && BT.Art.THEMES;
    const theme = themes && (themes[ch] || themes[0]);
    ctx.save();
    paper(ctx, W, H, theme, mode, shape === "house");
    if (mode === WINTER || mode === FIELD) hills(ctx, W, H, mode, shape === "house");
    else if (mode === CAT) yarn(ctx, W, H);
    else if (mode !== NIGHT) thread(ctx, W, H, mode, theme);
    if (sheet && motion && motion.matches && H > TOP + BOTTOM) particles(ctx, W, H, 0, mode, true);
    ctx.restore();
  }

  // Свой прозрачный слой между бумагой и доской. Частоту вызовов задаёт игра.
  function air(ctx, W, H, t, shape) {
    if (!(W > 0 && H > 0)) return false;
    ctx.clearRect(0, 0, W, H);
    if (!sheet || H <= TOP + BOTTOM || (motion && motion.matches)) return false;
    ctx.save();
    particles(ctx, W, H, t, scene(shape), false);
    ctx.restore();
    return true;
  }

  BT.Scene3 = { back, air };
})(typeof window !== "undefined" ? window : globalThis);
