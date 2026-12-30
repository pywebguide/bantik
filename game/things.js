// Вещицы из подарков кубиками и их готовые картинки для комнаты.
// BT.Things.get(id) → { size, cubes: [[x, y, z, цвет, цвета сторон?]], on }, BT.Things.figure(shape) → то же из BT.Shapes.
// BT.Things.sprite(id | shape, px, turn) → холст px на px настоящих точек (умножай на devicePixelRatio сам).
//   Имя ищется сначала среди вещиц, потом среди фигур; "shape:mitten" всегда берёт фигуру.
//   У холста есть foot: [x, y] середина основания на полу и unit: полширины клетки, всё в точках холста.
// x вправо, y вверх, z к зрителю (лицо вещи). Цвет вида #rrggbbaa это стекло.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const ISO = { x: 1, y: 0.5, up: 1.2 }; // клетка на экране: полширины, полвысоты ромба, высота кубика

  // ---------- лепка ----------
  const INK = "#573933", RED = "#d04a45", PINE = "#3a8571", LEAF = "#8fb56c", BLUE = "#4d82a8", SKY = "#aed9d7", GOLD = "#efb03c";
  const IVORY = "#fff2d6", PINK = "#f2a08a", BRASS = "#c08345", DARK = "#3b4b58", FIRE = "#f27f30", WHITE = "#ffffff";

  class Clay {
    constructor() { this.map = new Map(); }
    // Цвет: строка, функция (x, y, z) → цвет или null, чтобы вырезать; undefined оставляет как было
    put(x, y, z, col) {
      const k = x + "," + y + "," + z, old = this.map.get(k);
      const c = typeof col === "function" ? col(x, y, z, old && old[3]) : col;
      if (c === null) this.map.delete(k); else if (c) this.map.set(k, [x, y, z, c]);
    }
    box(x, y, z, w, h, d, col) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) this.put(x + i, y + j, z + k, col);
      return this;
    }
    // Стопка кругов: радиусы этажей снизу вверх, ось через (cx, cz)
    turn(cx, y0, cz, radii, col) {
      radii.forEach((r, j) => {
        for (let x = Math.floor(cx - r); x < cx + r; x++) for (let z = Math.floor(cz - r); z < cz + r; z++) {
          if ((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= r * r) this.put(x, y0 + j, z, col);
        }
      });
      return this;
    }
    ball(cx, cy, cz, rx, ry, rz, col) {
      for (let x = Math.floor(cx - rx); x < cx + rx; x++) for (let y = Math.floor(cy - ry); y < cy + ry; y++) for (let z = Math.floor(cz - rz); z < cz + rz; z++) {
        if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 + ((z + 0.5 - cz) / rz) ** 2 <= 1) this.put(x, y, z, col);
      }
      return this;
    }
    // Рисунок спереди буквами, строки сверху вниз, толщина d от z0
    pic(rows, pal, z0, d, x0, y0) {
      rows.forEach((row, r) => [...row].forEach((ch, i) => {
        if (pal[ch]) this.box((x0 || 0) + i, (y0 || 0) + rows.length - 1 - r, z0, 1, 1, d, pal[ch]);
      }));
      return this;
    }
    // Перекрасить готовое
    paint(fn) {
      for (const c of this.map.values()) c[3] = fn(c[0], c[1], c[2], c[3]) || c[3];
      return this;
    }
    done(on) {
      const all = [...this.map.values()], lo = [0, 1, 2].map(i => Math.min(...all.map(c => c[i])));
      const size = [0, 1, 2].map(i => Math.max(...all.map(c => c[i])) - lo[i] + 1);
      return { size, cubes: all.map(c => [c[0] - lo[0], c[1] - lo[1], c[2] - lo[2], c[3]]), on };
    }
  }
  const clay = () => new Clay();

  const MAKE = {
    kettle: () => clay()
      .turn(7.5, 0, 4.5, [3.6, 4.3, 4.6, 4.6, 4.2, 3.4], (x, y) => (y === 1 ? IVORY : PINE))
      .turn(7.5, 6, 4.5, [2.6], GOLD).turn(7.5, 7, 4.5, [1.2], RED)
      .box(2, 2, 4, 2, 2, 1, PINE).box(1, 3, 4, 2, 2, 1, PINE).box(0, 5, 4, 2, 1, 1, PINE).box(0, 6, 4, 1, 1, 1, GOLD)
      .box(3, 5, 4, 1, 4, 1, BRASS).box(11, 5, 4, 1, 4, 1, BRASS).box(4, 9, 4, 1, 1, 1, BRASS).box(10, 9, 4, 1, 1, 1, BRASS).box(5, 10, 4, 5, 1, 1, INK)
      .done("top"),
    mitten: () => clay().pic([
      "....RRRR..",
      "...RRRRRR.",
      "...RRRRRRR",
      "...RRRRRRR",
      "RR.RRRRRRR",
      "RRRRRRRRRR",
      "RRRRRRRRRR",
      ".RRRRRRRRR",
      "..RRRRRRRR",
      "...RRRRRRR",
    ], { R: RED }, 1, 3, 0, 3).pic([
      "I.I.I",
      ".III.",
      "IIIII",
      ".III.",
      "I.I.I",
    ], { I: IVORY }, 1, 3, 4, 5).box(2, 0, 0, 9, 3, 5, x => (x % 2 ? IVORY : "#f6e0bd")).done("top"),
    candle: () => clay()
      .turn(6.5, 0, 6.5, [5, 6.4], PINE).turn(6.5, 1, 6.5, [5.2], null).turn(6.5, 1, 6.5, [3.6, 3.6, 3.6, 3.6, 3.6, 3.6], GOLD)
      .paint((x, y, z, c) => (c === GOLD && (y > 5 || y > 5 - (x * 5 + z * 3) % 4) ? IVORY : c))
      .box(6, 7, 6, 1, 1, 1, INK)
      .turn(6.5, 8, 6.5, [1.2, 1.6, 1.2, 0.6, 0.6], FIRE).box(6, 8, 7, 1, 2, 1, "#ffe9a0").box(7, 8, 6, 1, 2, 1, "#ffe9a0")
      .done("top"),
    cactus: () => clay()
      .turn(6.5, 0, 6.5, [2.6, 3.2, 3.2, 4.1], (x, y) => (y === 3 ? PINK : y === 1 && (x + 1) % 2 ? IVORY : RED))
      .turn(6.5, 3, 6.5, [3.2], "#7a4a35").turn(6.5, 4, 6.5, [2.2, 2.2, 2.2, 2.2, 2.2, 2.2, 2.2, 1.6], PINE)
      .box(2, 6, 6, 3, 1, 1, PINE).box(1, 6, 6, 1, 4, 1, PINE).box(9, 7, 6, 2, 1, 1, PINE).box(11, 7, 6, 1, 4, 1, PINE)
      .paint((x, y, z, c) => (c === PINE && x > 3 && x < 9 && (x === 6 || z === 6) && y % 2 ? LEAF : c))
      .box(5, 12, 6, 3, 1, 1, PINK).box(6, 12, 5, 1, 1, 3, PINK).box(6, 12, 6, 1, 2, 1, GOLD).done("floor"),
    camera: () => clay()
      .box(0, 0, 1, 13, 8, 4, (x, y) => (y > 1 && y < 6 ? PINE : IVORY))
      .box(4, 8, 1, 5, 2, 4, GOLD).box(1, 8, 2, 2, 1, 2, RED).box(10, 8, 2, 2, 1, 2, DARK)
      .pic([".BBB.", "BBBBB", "BBBBB", "BBBBB", ".BBB."], { B: BRASS }, 5, 2, 4, 1)
      .pic(["DDD", "DWD", "DDD"], { D: BLUE, W: WHITE }, 6, 1, 5, 2).pic(["K.K"], { K: DARK }, 6, 1, 5, 2).pic(["K"], { K: DARK }, 6, 1, 7, 4)
      .box(5, 8, 4, 3, 1, 1, WHITE).box(3, 2, 1, 7, 4, 1, SKY).done("top"),
    lighthouse: () => clay()
      .turn(5.5, 0, 5.5, [5.4], (x, y, z) => ((x + z * 2) % 5 ? BLUE : IVORY)).turn(5.5, 1, 5.5, [3.9], BRASS)
      .turn(5.5, 2, 5.5, [3, 3, 2.6, 2.6, 2.2, 2.2, 2.2], (x, y) => (y >> 1 & 1 ? RED : IVORY))
      .turn(5.5, 9, 5.5, [3], DARK).turn(5.5, 10, 5.5, [1.6, 1.6], "#ffd966").turn(5.5, 12, 5.5, [2.6, 1.6], RED).done("top"),
    snowglobe: () => clay()
      .turn(6.5, 0, 6.5, [5.2, 4.6, 4.6], (x, y) => (y === 1 ? GOLD : RED))
      .ball(6.5, 8, 6.5, 6, 5.6, 6, "#cfeef560").turn(6.5, 3, 6.5, [3.9, 4.6], WHITE)
      .turn(6.5, 5, 6.5, [2.8, 2.2, 2.6, 1.6, 1.6, 0.6], (x, y) => (y % 2 ? PINE : LEAF)).box(6, 11, 6, 1, 1, 1, GOLD)
      .box(3, 9, 8, 1, 1, 1, WHITE).box(9, 9, 5, 1, 1, 1, WHITE).box(8, 7, 9, 1, 1, 1, WHITE).box(4, 11, 6, 1, 1, 1, WHITE).box(9, 6, 9, 1, 1, 1, WHITE)
      .done("top"),
    umbrella: () => clay()
      .turn(7, 8, 7, [6.9, 6.4, 5.2, 3.4], (x, y, z) => (Math.floor((Math.atan2(z - 6.5, x - 6.5) / Math.PI + 1) * 4 + 0.5) % 2 ? PINK : RED))
      .turn(7, 8, 7, [5.8], null).box(6, 1, 6, 2, 11, 2, INK).box(6, 12, 6, 2, 1, 2, GOLD)
      .box(6, 0, 6, 2, 2, 5, GOLD).box(6, 2, 9, 2, 1, 2, GOLD).done("floor"),
    radio: () => clay()
      .box(0, 0, 0, 13, 8, 4, RED).box(0, 0, 0, 13, 1, 4, BRASS)
      .pic([".III.", "BBBBB", "IIIII", "BBBBB", ".III."], { I: IVORY, B: BRASS }, 3, 1, 1, 2)
      .box(7, 5, 3, 5, 2, 1, IVORY).box(10, 5, 3, 1, 2, 1, PINE).box(7, 2, 3, 2, 2, 2, GOLD).box(10, 2, 3, 2, 2, 2, GOLD)
      .box(6, 8, 1, 1, 2, 1, INK).box(11, 8, 1, 1, 2, 1, INK).box(6, 10, 1, 6, 1, 1, INK)
      .box(1, 8, 1, 1, 5, 1, DARK).box(1, 13, 1, 1, 1, 1, GOLD).done("top"),
    lemon: () => clay()
      .ball(6.5, 4, 4, 5, 4, 4, "#f8cc3a").box(0, 3, 3, 2, 2, 2, "#e9b327").box(11, 3, 3, 2, 2, 2, "#e9b327")
      .box(7, 8, 3, 1, 2, 1, BRASS).box(3, 9, 2, 4, 1, 2, LEAF).box(2, 9, 2, 1, 1, 1, LEAF).box(8, 9, 3, 3, 1, 2, PINE).box(11, 9, 4, 1, 1, 1, PINE)
      .done("top"),
    teacup: () => clay()
      .turn(6.5, 0, 6.5, [4.6, 6.4], SKY).turn(6.5, 1, 6.5, [5.2], (x, y, z, c) => "#c9e8e5")
      .turn(6.5, 2, 6.5, [2.6, 3.6, 4.2, 4.6, 4.6, 4.6], (x, y) => (y === 4 ? PINE : y === 7 ? GOLD : IVORY))
      .turn(6.5, 6, 6.5, [3.6, 3.6], null).turn(6.5, 6, 6.5, [3.6], "#a5572f")
      .box(11, 6, 6, 2, 1, 1, IVORY).box(12, 4, 6, 1, 2, 1, IVORY).box(10, 3, 6, 3, 1, 1, IVORY)
      .done("top"),
    shell: () => clay().pic([
      "....PRPIPRP....".slice(1, 14),
      "..RPPRPIPRPPR..".slice(1, 14),
      ".IPRPRPIPRPRPI.".slice(1, 14),
      ".PIPRPRIRPRPIP.".slice(1, 14),
      ".RPIPRPIPRPIPR.".slice(1, 14),
      "..RPIPRIRPIPR..".slice(1, 14),
      "...RPIRIRIPR...".slice(1, 14),
      "....RPIRIPR....".slice(1, 14),
      ".....RPIPR.....".slice(1, 14),
      "....IIIIIII....".slice(1, 14),
      "....IIIIIII....".slice(1, 14),
    ], { P: PINK, R: RED, I: IVORY }, 1, 3).done("top"),
    key: () => clay().pic([
      "..GGGGG..",
      ".GGGGGGG.",
      "GGG...GGG",
      "GG.....GG",
      "GG.....GG",
      "GGG...GGG",
      ".GGGGGGG.",
      "..RRRRR..",
      "...GGG...",
      "...GGG...",
      "...GGGGGG",
      "...GGG.GG",
      "...GGGGG.",
      "...GGG...",
    ], { G: GOLD, R: RED }, 0, 2).done("top"),
    boat: () => clay()
      .pic([".BBBBBBBBBBB.", "BBBBBBBBBBBBB"], { B: BLUE }, 0, 7)
      .done("top"),
    lamp: () => clay()
      .turn(6.5, 0, 6.5, [3.6], BRASS).turn(6.5, 1, 6.5, [1.6, 2.6, 2.6, 2.2, 1.6], PINE).turn(6.5, 6, 6.5, [1.2], GOLD)
      .turn(6.5, 7, 6.5, [6.2, 5.6, 5.2, 4.6, 4.2, 3.6], (x, y, z) => ((x + z) % 4 < 1 ? IVORY : "#f6bd4c"))
      .turn(6.5, 12, 6.5, [2.6], "#fff6c8").done("floor"),
    bell: () => clay()
      .turn(6.5, 0, 6.5, [1.6], BRASS).turn(6.5, 1, 6.5, [5.4, 4.6, 4.2, 4.2, 3.6, 3.6, 2.6], (x, y) => (y === 2 ? IVORY : GOLD))
      .pic(["RRR...RRR", "RRRRRRRRR", "RRR.R.RRR", ".RR...RR."], { R: RED }, 5, 3, 2, 8).done("top"),
    pear: () => clay()
      .ball(5.5, 4, 5.5, 5, 4.4, 5, "#bcc957").ball(5.5, 8.5, 5.5, 3, 3.4, 3, "#c6d266")
      .box(5, 11, 5, 1, 3, 1, BRASS).box(6, 12, 5, 3, 1, 2, PINE).box(8, 13, 5, 2, 1, 1, PINE).done("top"),
    book: () => clay()
      .box(0, 0, 0, 14, 1, 10, PINE).box(1, 1, 1, 12, 1, 8, IVORY).box(2, 2, 1, 4, 1, 8, IVORY).box(8, 2, 1, 4, 1, 8, IVORY)
      .box(10, 1, 9, 1, 1, 1, RED).done("top"),
    skates: () => clay().done("top"),
    telescope: () => clay().done("floor"),
  };

  // Паруса и всё, что удобнее собрать по шагам
  MAKE.boat = () => {
    const c = clay();
    for (let x = 0; x < 14; x++) for (let z = 0; z < 8; z++) if (Math.min(x, 13 - x) + Math.min(z, 7 - z) > 1) c.put(x, 0, z, (x + 2 * z) % 6 ? "#6aa2c4" : IVORY);
    for (let y = 1; y < 4; y++) for (let x = 3 - y; x < 11 + y; x++) for (let z = 2; z < 6; z++) {
      if (!((x === 3 - y || x === 10 + y) && (z === 2 || z === 5))) c.put(x, y, z, y === 3 ? IVORY : RED);
    }
    c.box(3, 3, 3, 8, 1, 2, BRASS).box(6, 4, 3, 1, 10, 1, INK);
    for (let i = 0; i < 8; i++) c.box(6 - Math.ceil((8 - i) * 0.68), 5 + i, 3, Math.ceil((8 - i) * 0.68), 1, 1, IVORY);
    for (let i = 0; i < 7; i++) c.box(7, 5 + i, 3, Math.ceil((7 - i) * 0.72), 1, 1, SKY);
    return c.box(7, 12, 3, 3, 2, 1, RED).done("top");
  };
  MAKE.skates = () => {
    const c = clay();
    const one = (x, z, main, trim) => c
      .box(x, 0, z + 1, 10, 1, 1, DARK).box(x + 9, 1, z + 1, 1, 1, 1, DARK).box(x + 1, 1, z + 1, 1, 1, 1, DARK).box(x + 6, 1, z + 1, 1, 1, 1, DARK)
      .box(x, 2, z, 9, 1, 3, trim).box(x, 3, z, 9, 2, 3, main).box(x, 5, z, 6, 1, 3, main).box(x, 6, z, 5, 3, 3, main).box(x, 9, z, 5, 2, 3, trim)
      .box(x + 4, 7, z + 1, 1, 1, 1, trim).box(x + 5, 5, z + 1, 1, 1, 1, trim).box(x + 7, 4, z + 1, 1, 1, 1, trim);
    one(2, 0, SKY, BLUE);
    one(0, 4, IVORY, RED);
    return c.done("top");
  };
  MAKE.telescope = () => {
    const c = clay(), cz = 5;
    // Труба ступеньками вверх вправо
    for (let x = 0; x < 14; x++) {
      const y = 7 + (x >> 1), r = x > 11 ? 2 : x > 5 ? 2 : 1, col = x > 11 || x < 2 ? PINE : x > 5 ? GOLD : BLUE;
      c.box(x, y - (r > 1 ? 1 : 0), cz - (r > 1 ? 1 : 0), 1, r > 1 ? 3 : 2, r > 1 ? 3 : 2, col);
    }
    return c.done("floor");
  };

  // ---------- запас описаний ----------
  const made = new Map();
  function get(id) {
    if (!Object.prototype.hasOwnProperty.call(MAKE, id)) return null;
    if (!made.has(id)) made.set(id, MAKE[id]());
    return made.get(id);
  }

  // Фигура подарка: только кубики, у которых видна хоть одна сторона
  const DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const figures = new WeakMap(); // ключ это сама запись BT.Shapes, поэтому замена фигуры не даст старую картинку
  function figure(name) {
    const S = BT.Shapes, f = S && Object.prototype.hasOwnProperty.call(S, name) ? S[name] : null;
    if (!f) return null;
    if (figures.has(f)) return figures.get(f);
    const [a, b, c] = f.size, level = { shape: name, size: f.size, ch: 0, ribbons: [] }, cubes = [];
    const has = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < a && y < b && z < c && f.mask[x + a * (y + b * z)] === 1;
    for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) for (let z = 0; z < c; z++) {
      if (!has(x, y, z)) continue;
      const cols = DIR.map((d, n) => (has(x + d[0], y + d[1], z + d[2]) ? null : BT.tint(level, [x, y, z, n])));
      const main = cols[4] || cols[0] || cols[1] || cols[5] || cols[2] || cols[3];
      if (!main) continue;
      const cube = [x, y, z, main];
      if (cols.some(q => q && q !== main)) cube.push(cols.map(q => q || main));
      cubes.push(cube);
    }
    const out = { size: f.size.slice(), cubes, on: /^letter_/.test(name) ? "wall" : "top" };
    figures.set(f, out);
    return out;
  }

  // ---------- картинка ----------
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const blend = (c, to, k) => "rgb(" + c.map((v, i) => Math.round(v + (to[i] - v) * k)) + ")";
  const LIGHT = [255, 253, 246], SHADE = [62, 28, 92];
  const tones = new Map();
  // Три тона граней (верх, лицо слева, бок справа), у каждого пара чуть разных клеток, и светлая кромка
  function tone(hex) {
    let t = tones.get(hex);
    if (!t) {
      const c = rgb(hex);
      t = {
        top: [blend(c, LIGHT, 0.26), blend(c, LIGHT, 0.2)],
        left: [blend(c, SHADE, 0.05), blend(c, SHADE, 0.085)],
        right: [blend(c, SHADE, 0.25), blend(c, SHADE, 0.285)],
        edge: blend(c, LIGHT, 0.62), rim: blend(c, LIGHT, 0.36),
      };
      if (tones.size > 400) tones.clear();
      tones.set(hex, t);
    }
    return t;
  }

  // Поворот на четверть: лицо смотрит влево вниз, потом вправо вниз, потом назад
  const spin = (t, a, c, x, z) => (t === 0 ? [x, z] : t === 1 ? [z, a - 1 - x] : t === 2 ? [a - 1 - x, c - 1 - z] : [c - 1 - z, x]);
  const FACES = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0]]; // какие стороны вещи видны справа, сверху и слева

  // Общие границы на все повороты: при повороте вещь не меняет размер. Отсчёт от середины основания.
  const frames = new WeakMap();
  function frame(th) {
    let f = frames.get(th);
    if (f) return f;
    const [a, , c] = th.size;
    f = { w: 1, top: 0, bottom: 1 };
    for (const [x, y, z] of th.cubes) {
      const u = x + 0.5 - a / 2, v = z + 0.5 - c / 2, far = Math.max(Math.abs(u - v), Math.abs(u + v));
      f.w = Math.max(f.w, far + 1);
      f.top = Math.min(f.top, -(y + 1) * ISO.up - far / 2 - 0.5);
      f.bottom = Math.max(f.bottom, far / 2 + 0.5 - y * ISO.up);
    }
    frames.set(th, f);
    return f;
  }

  function draw(g, th, px, turn) {
    const [a, b, c] = th.size, A = turn & 1 ? c : a, C = turn & 1 ? a : c, f = frame(th);
    const u = Math.min(px / (2 * f.w + 2.6), px / (f.bottom - f.top + 2)), X = u * ISO.x, Y = u * ISO.y, H = u * ISO.up;
    const cx = px / 2, cy = (px - (f.bottom + f.top) * u) / 2;
    // Экранное место угла (x, y, z)
    const ox = cx + (C - A) / 2 * X, oy = cy - (A + C) / 2 * Y;
    const grid = new Array(A * b * C), at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= A || y >= b || z >= C ? undefined : grid[x + A * (y + b * z)]);
    const low = new Set(), all = new Set();
    for (const q of th.cubes) {
      const [x, z] = spin(turn, a, c, q[0], q[2]);
      grid[x + A * (q[1] + b * z)] = q;
      all.add(x + A * z);
      if (q[1] < 2) low.add(x + A * z);
    }

    // Мягкая тень: след вещи, расплывающийся вправо вниз
    const stain = (set, grow, dx, alpha) => {
      g.beginPath();
      for (const k of set) {
        const x = k % A + dx, z = (k - k % A) / A, sx = ox + (x - z) * X, sy = oy + (x + z) * Y, e = grow * u;
        g.moveTo(sx, sy - e / 2); g.lineTo(sx + X + e, sy + Y); g.lineTo(sx, sy + 2 * Y + e / 2); g.lineTo(sx - X - e, sy + Y); g.closePath();
      }
      g.fillStyle = "rgba(76,40,110," + alpha + ")";
      g.fill();
    };
    stain(all, 0.2, 0.5, 0.05);
    for (const grow of [1.2, 0.85, 0.5, 0.15]) stain(low, grow, 0.35, 0.06);

    // Параллелограмм грани; p, q доли вдоль двух её рёбер от угла (sx, sy)
    let sx, sy, ux, uy, vx, vy;
    const quad = (p0, q0, p1, q1, e) => {
      const m = e || 0, l = m * 0.5;
      g.beginPath();
      const pt = (p, q, dx, dy) => [sx + p * ux + q * vx + dx, sy + p * uy + q * vy + dy];
      const A1 = pt(p0, q0, 0, 0), B1 = pt(p1, q0, 0, 0), C1 = pt(p1, q1, 0, 0), D1 = pt(p0, q1, 0, 0);
      const mx = (A1[0] + C1[0]) / 2, my = (A1[1] + C1[1]) / 2, grow = P => [P[0] + Math.sign(P[0] - mx) * m, P[1] + Math.sign(P[1] - my) * l];
      let k = 0;
      for (const P of [A1, B1, C1, D1]) { const G = m ? grow(P) : P; if (k++) g.lineTo(G[0], G[1]); else g.moveTo(G[0], G[1]); }
      g.closePath();
      g.fill();
    };
    const DIM = "rgba(58,24,88,0.13)", E = Math.max(0.09, 0.8 / u), seam = 0.4, glass = [[], [], []];
    const see = FACES[turn];
    const clear = q => !q || q[3].length > 7;

    for (let y = 0; y < b; y++) for (let z = 0; z < C; z++) for (let x = 0; x < A; x++) {
      const q = grid[x + A * (y + b * z)];
      if (!q) continue;
      const n0 = at(x + 1, y, z), n2 = at(x, y + 1, z), n4 = at(x, y, z + 1);
      const bx = ox + (x - z) * X, by = oy + (x + z) * Y - y * H; // дальний нижний угол кубика
      if (q[3].length > 7) { // стекло ляжет сверху одним слоем
        if (!n0) glass[0].push(bx, by);
        if (!n2) glass[1].push(bx, by);
        if (!n4) glass[2].push(bx, by);
        continue;
      }
      const odd = (x + y + z) & 1, face = i => tone(q[4] ? q[4][see[i]] : q[3]);
      if (clear(n4)) { // лицо слева: вправо к ближнему ребру, вниз
        const t = face(2);
        sx = bx - X; sy = by + Y - H; ux = X; uy = Y; vx = 0; vy = H;
        g.fillStyle = t.left[odd]; quad(0, 0, 1, 1, seam);
        g.fillStyle = DIM;
        if (!clear(at(x, y - 1, z + 1)) || (y === 0 && 0)) quad(0, 0.7, 1, 1);
        if (!clear(at(x - 1, y, z + 1))) quad(0, 0, 0.3, 1);
        if (clear(n0) && clear(at(x + 1, y, z + 1))) { g.fillStyle = t.rim; quad(1 - E, 0, 1, 1); }
      }
      if (clear(n0)) { // бок справа: от ближнего ребра вправо вдаль, вниз
        const t = face(0);
        sx = bx; sy = by + 2 * Y - H; ux = X; uy = -Y; vx = 0; vy = H;
        g.fillStyle = t.right[odd]; quad(0, 0, 1, 1, seam);
        g.fillStyle = DIM;
        if (!clear(at(x + 1, y - 1, z))) quad(0, 0.7, 1, 1);
        if (!clear(at(x + 1, y, z - 1))) quad(0.7, 0, 1, 1);
      }
      if (clear(n2)) { // верх: вдоль x вправо вниз, вдоль z влево вниз
        const t = face(1);
        sx = bx; sy = by - H; ux = X; uy = Y; vx = -X; vy = Y;
        g.fillStyle = t.top[odd]; quad(0, 0, 1, 1, seam);
        g.fillStyle = DIM;
        if (!clear(at(x - 1, y + 1, z))) quad(0, 0, 0.3, 1);
        if (!clear(at(x, y + 1, z - 1))) quad(0, 0, 1, 0.3);
        g.fillStyle = t.edge;
        if (clear(n0) && clear(at(x + 1, y + 1, z))) quad(1 - E, 0, 1, 1);
        if (clear(n4) && clear(at(x, y + 1, z + 1))) quad(0, 1 - E, 1, 1);
      }
    }

    if (glass[1].length) {
      const side = [
        [(p, x, y) => { p.moveTo(x, y + 2 * Y); p.lineTo(x + X, y + Y); p.lineTo(x + X, y + Y - H); p.lineTo(x, y + 2 * Y - H); }, "rgba(120,170,205,0.34)"],
        [(p, x, y) => { p.moveTo(x, y - H); p.lineTo(x + X, y + Y - H); p.lineTo(x, y + 2 * Y - H); p.lineTo(x - X, y + Y - H); }, "rgba(240,252,255,0.38)"],
        [(p, x, y) => { p.moveTo(x - X, y + Y - H); p.lineTo(x, y + 2 * Y - H); p.lineTo(x, y + 2 * Y); p.lineTo(x - X, y + Y); }, "rgba(184,224,238,0.3)"],
      ];
      side.forEach(([trace, color], i) => {
        g.beginPath();
        for (let k = 0; k < glass[i].length; k += 2) { trace(g, glass[i][k], glass[i][k + 1]); g.closePath(); }
        g.fillStyle = color;
        g.fill();
      });
    }
    return { foot: [cx, cy], unit: u };
  }

  // ---------- запас картинок ----------
  const MOST = 8e6, sprites = new Map(); // не больше 8 млн точек, это около 32 МБ
  let weight = 0;
  const STUB = { size: [2, 2, 2], cubes: [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1, i >> 1 & 1, i >> 2, "#c9b3e2"]), on: "top" };

  function sprite(name, px, turn) {
    name = String(name);
    px = Math.max(8, Math.min(1024, Math.round(px) || 64));
    turn = ((Math.round(turn) || 0) % 4 + 4) % 4;
    const th = (name.startsWith("shape:") ? figure(name.slice(6)) : get(name) || figure(name)) || STUB;
    const key = name + "|" + px + "|" + turn, old = sprites.get(key);
    if (old && old.th === th) {
      sprites.delete(key); // недавние держим в конце
      sprites.set(key, old);
      return old.cv;
    }
    const cv = root.document.createElement("canvas");
    cv.width = cv.height = px;
    Object.assign(cv, draw(cv.getContext("2d"), th, px, turn));
    if (old) weight -= px * px;
    sprites.delete(key);
    sprites.set(key, { cv, th });
    weight += px * px;
    // Лишние просто забываем: холст может быть ещё на экране
    for (const [k, s] of sprites) {
      if (weight <= MOST || k === key) break;
      sprites.delete(k);
      weight -= s.cv.width * s.cv.height;
    }
    return cv;
  }
  function clear() {
    for (const s of sprites.values()) s.cv.width = s.cv.height = 0; // Safari отдаёт память только так
    sprites.clear();
    weight = 0;
  }

  BT.Things = { ISO, get, figure, sprite, clear, ids: Object.keys(MAKE) };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Things;
})(typeof window !== "undefined" ? window : globalThis);
