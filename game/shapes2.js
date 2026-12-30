// Ещё фигуры из кубиков: маленькие, средние и редкие. Дополняет BT.Shapes, грузить после shapes.js.
// У каждой есть tint(x, y, z, n) → цвет клетки. x вправо, y вверх, z к зрителю.
// Правила те же: целые блоки 2x2x2, нет касаний ребром или углом, нет полостей, ось до 16.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  if (!BT.Shapes && typeof require === "function") require("./shapes.js");

  // Лепка с красками: ink это буква из набора pal, у кубика свой цвет, у отдельной стороны может быть другой
  class Clay {
    constructor(pal) { this.pal = pal; this.set = new Map(); this.dyes = []; }
    box(x, y, z, w, h, d, ink) {
      for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) for (let k = z; k < z + d; k++) this.set.set(i + "," + j + "," + k, [i, j, k, ink]);
      return this;
    }
    cut(x, y, z, w, h, d) {
      for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) for (let k = z; k < z + d; k++) this.set.delete(i + "," + j + "," + k);
      return this;
    }
    // Брусок со снятыми рёбрами: кругленький
    egg(x, y, z, w, h, d, ink) {
      const end = (i, n) => (i === 0 || i === n - 1 ? 1 : 0);
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) {
        if (end(i, w) + end(j, h) + end(k, d) < 2) this.box(x + i, y + j, z + k, 1, 1, 1, ink);
      }
      return this;
    }
    // Рисунок спереди буквами красок, точка пусто; левый нижний угол в (x0, y0), вглубь d от z0
    front(rows, z0, d, x0, y0) {
      rows.forEach((row, r) => [...row].forEach((ch, i) => {
        if (ch !== ".") this.box((x0 || 0) + i, (y0 || 0) + rows.length - 1 - r, z0, 1, 1, d, ch);
      }));
      return this;
    }
    // Точёное тело вокруг оси через ноль: [ширина, краска] этажами снизу вверх, у широких срезаны углы
    turn(y0, floors, cut) {
      floors.forEach(([w, ink], j) => {
        const c = w > 5 ? cut || 0 : 0, h = w >> 1;
        for (let i = 0; i < w; i++) for (let k = 0; k < w; k++) {
          if (Math.min(i, w - 1 - i) + Math.min(k, w - 1 - k) >= c) this.box(i - h, y0 + j, k - h, 1, 1, 1, ink);
        }
      });
      return this;
    }
    // Раскраска сторон: f(x, y, z, n, ink) → буква или ничего. Последняя главнее.
    dye(f) { this.dyes.push(f); return this; }
    // Пятно на стороне n: клетки бруска
    dot(n, ink, x, y, z, w, h, d) {
      return this.dye((i, j, k, m) => m === n && i >= x && i < x + (w || 1) && j >= y && j < y + (h || 1) && k >= z && k < z + (d || 1) ? ink : 0);
    }
    done(title) {
      const all = [...this.set.values()], lo = [0, 1, 2].map(i => Math.min(...all.map(c => c[i])));
      const size = [0, 1, 2].map(i => Math.max(...all.map(c => c[i])) - lo[i] + 1), [a, b, c] = size;
      const mask = new Uint8Array(a * b * c), names = Object.keys(this.pal), look = new Uint8Array(mask.length * 6);
      for (const [x, y, z, base] of all) {
        const i = x - lo[0] + a * (y - lo[1] + b * (z - lo[2]));
        mask[i] = 1;
        for (let n = 0; n < 6; n++) {
          let ink = base;
          for (const f of this.dyes) ink = f(x, y, z, n, ink) || ink;
          look[i * 6 + n] = names.indexOf(ink);
        }
      }
      const inks = names.map(k => this.pal[k]);
      return { title, size, mask, tint: (x, y, z, n) => inks[look[(x + a * (y + b * z)) * 6 + n]] };
    }
  }
  const clay = pal => new Clay(pal);
  // Рисунок, похудевший на клетку с каждого края: для выпуклой середины. Хвостики тоньше двух клеток убирает
  const thin = rows => {
    const at = (m, r, i) => (m[r] || "")[i] || ".", on = (m, r, i) => at(m, r, i) !== ".";
    const map = (m, f) => m.map((row, r) => [...row].map((ch, i) => (f(r, i) ? ch : ".")).join(""));
    const core = map(rows, (r, i) => on(rows, r, i) && on(rows, r, i - 1) && on(rows, r, i + 1) && on(rows, r - 1, i) && on(rows, r + 1, i));
    return map(core, (r, i) => [[0, 0], [1, 0], [0, 1], [1, 1]].some(([p, q]) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([u, v]) => on(core, r - p + u, i - q + v))));
  };

  const S = {};

  /* ───── маленькие ───── */

  S.flower = clay({ P: "#ff6fae", Y: "#ffc93a", G: "#3fae62" }).front([
    "PP.PP",
    "PPYPP",
    ".YYY.",
    "PPYPP",
    "PPGPP",
    "..GG.",
    ".GGG.",
    ".GGG.",
  ], 0, 2).done("Цветочек");

  S.mushroom = clay({ R: "#e8383f", W: "#fff6e6", S: "#f3dcb8" })
    .turn(0, [[3, "S"], [3, "S"], [5, "R"], [5, "R"], [3, "R"]])
    .dye((x, y, z, n) => y === 2 && n === 3 ? "W" : y > 1 && n !== 3 && ((n === 2 && x === 0 && z === 0) || (n >> 1 === 0 && ((y === 3 && z === 1) || (y === 2 && z === -1))) || (n >> 1 === 2 && ((y === 3 && x === -1) || (y === 2 && x === 1)))) ? "W" : 0)
    .done("Грибок");

  S.candy = clay({ A: "#ff4f86", B: "#fff3f7", S: "#e3c9a0" }).front([
    ".AAAB.",
    "ABBBBA",
    "ABAABA",
    "ABABBA",
    ".AAAA.",
    "..SS..",
    "..SS..",
    "..SS..",
    "..SS..",
  ], 0, 2).done("Леденец");

  S.fish = clay({ O: "#ff8a2b", W: "#fffaf0", K: "#2c2340", F: "#f2601f" }).front([
    "FF.OWOO.",
    "FFOOWOOO",
    "FFOOWOOO",
    "FF.OWOO.",
  ], 1, 2).front([
    "OWOO",
    "OWOO",
  ], 0, 4, 3, 1).dot(4, "K", 6, 2, 3).dot(5, "K", 6, 2, 0).done("Рыбка");

  S.apple = clay({ R: "#e5323e", L: "#ff7d76", S: "#7a4a2b", G: "#5cbf4a" })
    .egg(0, 0, 0, 6, 5, 4, "R").box(2, 5, 1, 2, 2, 2, "S").box(4, 5, 1, 2, 2, 2, "G").dot(4, "L", 1, 3, 3).done("Яблоко");

  /* ───── средние ───── */

  S.dog = clay({ B: "#d9924c", W: "#fff2dc", E: "#8a4f2c", K: "#2f2238", R: "#e8344e", Y: "#ffc93a" })
    .box(0, 2, 0, 9, 4, 5, "B").box(0, 0, 0, 2, 2, 2, "W").box(0, 0, 3, 2, 2, 2, "W").box(7, 0, 0, 2, 2, 2, "W").box(7, 0, 3, 2, 2, 2, "W")
    .box(7, 5, 0, 5, 6, 5, "B").box(12, 6, 1, 2, 2, 3, "W").box(8, 7, -1, 2, 4, 1, "E").box(8, 7, 5, 2, 4, 1, "E").box(0, 6, 1, 2, 3, 3, "B")
    .dye((x, y, z, n, ink) => y === 5 && x > 6 && n !== 2 ? "R" : y === 8 && x < 2 ? "W" : x === 13 && y === 7 && z === 2 ? "K" :
      x === 11 && y === 9 && (z === 0 || z === 4) && (n === 0 || n > 3) ? "K" : n === 3 && ink === "B" ? "W" : 0)
    .done("Щенок");

  S.bunny = clay({ W: "#fff7f4", P: "#ff9fbd", K: "#3b2647", O: "#ff8a2b", G: "#46b25d", S: "#eadff0" })
    .box(0, 0, 0, 6, 4, 5, "W").egg(-1, 4, 0, 8, 5, 6, "W").box(0, 9, 2, 2, 5, 2, "W").box(4, 9, 2, 2, 5, 2, "W")
    .box(0, 0, 5, 2, 2, 1, "S").box(4, 0, 5, 2, 2, 1, "S").box(2, 1, -1, 2, 2, 1, "S")
    .dye((x, y, z, n) => n === 4 && y > 8 && y < 13 ? "P" : n === 4 && z === 5 && y > 4 ? (y === 7 && (x === 1 || x === 4) ? "K" : y === 6 && (x === 2 || x === 3) ? "P" : y === 5 && (x === 0 || x === 5) ? "P" : 0) : 0)
    .done("Зайка");

  const BIRD = [
    "......KKKK..",
    ".....KKKKKK.",
    ".....KKKKKKY",
    "....GGRRRKKY",
    "...GGGRRRRR.",
    "..GGGGRRRRR.",
    ".GGGGGRRRRR.",
    "KKKGGRRRRR..",
    "KKK..RRRR...",
  ];
  S.bird = clay({ K: "#2b2745", G: "#7f93c4", R: "#f2463c", Y: "#ffb52e", W: "#ffffff" })
    .front(BIRD, 1, 3, 0, 1).front(thin(BIRD), 0, 5, 0, 1).box(6, 0, 1, 2, 1, 3, "Y")
    .dye((x, y, z, n) => (n === 4 || n === 5) && x === 8 && y === 8 ? "W" : 0).done("Снегирь");

  S.hamster = clay({ O: "#f2a344", C: "#fff1d8", P: "#ff8fa8", K: "#33223c", N: "#b9733a", D: "#6f3d1f" })
    .egg(0, 0, 0, 8, 7, 6, "O").box(0, 6, 2, 2, 2, 2, "O").box(6, 6, 2, 2, 2, 2, "O").box(3, 1, 6, 2, 2, 1, "N")
    .box(-1, 1, 2, 1, 3, 3, "C").box(8, 1, 2, 1, 3, 3, "C")
    .dye((x, y, z, n, ink) => ink === "N" ? (y === 2 ? "D" : 0) : ink === "C" ? 0 : y === 6 && n === 2 && (x === 3 || x === 4) ? "N" : n !== 4 ? 0 : y > 6 ? "P" : z < 5 ? "O" : y === 5 ? (x === 2 || x === 5 ? "K" : 0) :
      y === 4 ? (x === 3 || x === 4 ? "P" : "C") : y === 2 && (x === 2 || x === 5) ? "P" : "C")
    .done("Хомячок");

  S.moon = clay({ Y: "#ffd24a", B: "#6f86e8", W: "#fff8f0", K: "#5a3b6b", P: "#ff9a8a" }).front([
    "...YYY......",
    "..YYYY......",
    ".YYYY.......",
    "YYYYY.......",
    "YYYYY.......",
    "YYYYY.......",
    "YYYYYY....YY",
    "YYYYYYY..YYY",
    ".YYYYYYYYYYY",
    ".YYYYYYYYYY.",
    "..YYYYYYYY..",
    "....YYYY....",
  ], 0, 3).dye((x, y, z, n) => y === 11 ? "W" : y > 7 ? "B" : n < 4 ? 0 : y === 6 && (x === 1 || x === 3) ? "K" : y === 5 && (x === 0 || x === 4) ? "P" : y === 4 && x === 2 ? "K" : 0)
    .done("Месяц");

  S.icecream = clay({ C: "#e9a657", D: "#c97f38", P: "#ff86b0", M: "#fff3df", R: "#e2263f" })
    .turn(0, [[2, "C"], [2, "C"], [2, "C"], [4, "C"], [4, "C"], [4, "C"], [6, "P"], [6, "P"], [6, "P"], [4, "M"], [4, "M"], [2, "R"], [2, "R"]], 1)
    .dye((x, y, z, n, ink) => ink === "C" && (x + y + z) & 1 ? "D" : 0).done("Мороженое");

  S.cake = clay({ B: "#ff9cc0", W: "#fffaf2", C: "#b8693f", L: "#8fd3f0", F: "#ffb52e", R: "#e8304a" })
    .turn(0, [[8, "C"], [8, "C"], [8, "B"], [6, "C"], [6, "W"], [2, "L"], [2, "L"], [2, "F"]], 1)
    .dye((x, y, z, n) => y === 1 && n !== 3 && (n > 3 ? x : z) & 1 ? "B" : y === 3 && (n > 3 ? x : z) & 1 ? "W" : 0).done("Тортик");

  S.car = clay({ R: "#e93a4d", B: "#bfe6fa", K: "#352b45", H: "#cfc7dc", Y: "#ffd447", W: "#fff6ee" }).front([
    "..RRRRRR...",
    ".RRRRRRRR..",
    "RRRRRRRRRRR",
    "RRRRRRRRRRR",
    "RRRRRRRRRRR",
  ], 1, 5, 0, 1)
    .box(1, 0, 0, 3, 3, 2, "K").box(1, 0, 5, 3, 3, 2, "K").box(7, 0, 0, 3, 3, 2, "K").box(7, 0, 5, 3, 3, 2, "K")
    .dye((x, y, z, n) => y === 1 && (x === 2 || x === 8) && n > 3 ? "H" : 0)
    .dye((x, y, z, n) => y > 3 && n !== 2 && n !== 3 && !(n > 3 && (x === 1 || x === 4 || x === 8)) ? "B" : y === 3 && n === 0 && (z === 1 || z === 5) ? "Y" : 0)
    .done("Машинка");

  S.plane = clay({ W: "#fbfaff", B: "#3f8fe8", R: "#ff5c6c", K: "#294a86" })
    .egg(0, 3, 5, 14, 4, 4, "W").box(6, 4, 0, 3, 2, 14, "B").box(0, 6, 6, 2, 4, 2, "R").box(0, 4, 3, 2, 2, 8, "R")
    .dye((x, y, z, n) => n > 3 && y === 5 && x > 2 && x < 12 && x & 1 && (z === 5 || z === 8) ? "K" : x === 13 ? "R" : x === 12 && y === 6 ? "K" : 0)
    .done("Самолёт");

  S.polaroid = clay({ P: "#ff8fb4", W: "#fff8f0", K: "#33284a", B: "#6fb7ee", R: "#e8304a", Y: "#ffd447", G: "#cbbfdc" })
    .box(0, 0, 0, 10, 6, 4, "P").box(3, 0, 4, 4, 4, 2, "G").box(4, 6, 1, 4, 1, 2, "W").box(1, 6, 1, 2, 1, 2, "R")
    .dye((x, y, z, n, ink) => ink === "P" && y > 3 ? "W" : 0).dot(4, "K", 3, 0, 5, 4, 4).dot(4, "B", 4, 1, 5, 2, 2).dot(4, "Y", 8, 4, 3, 1, 1)
    .done("Полароид");

  S.cherry = clay({ R: "#dc1f3f", L: "#ff8a94", S: "#7f9a3a", G: "#43b04f" }).egg(0, 0, 0, 5, 5, 5, "R").egg(7, 0, 0, 5, 5, 5, "R").front([
    "....SSGGGG..",
    "....SSGGGGG.",
    "....SSSGGGG.",
    "...SSSSSS...",
    "..SSS..SSS..",
    "..SS....SS..",
    "..SS....SS..",
  ], 1, 2, 0, 5).dot(4, "L", 1, 3, 4).dot(4, "L", 8, 3, 4).done("Вишенки");

  /* ───── редкие ───── */

  S.crown = clay({ Y: "#ffc62e", O: "#f0a01c", R: "#c2185b", V: "#8e44d6", E: "#22b894", B: "#3b8df0" })
    .box(0, 0, 0, 10, 3, 10, "Y").box(2, 2, 2, 6, 1, 6, "R")
    .box(0, 3, 0, 2, 3, 2, "Y").box(8, 3, 0, 2, 3, 2, "Y").box(0, 3, 8, 2, 3, 2, "Y").box(8, 3, 8, 2, 3, 2, "Y")
    .box(4, 3, 0, 2, 2, 2, "Y").box(4, 3, 8, 2, 2, 2, "Y").box(0, 3, 4, 2, 2, 2, "Y").box(8, 3, 4, 2, 2, 2, "Y")
    .dye((x, y, z, n) => { const u = n > 3 ? x : z; return n === 2 || n === 3 ? 0 : y === 0 ? "O" : y === 1 && u % 3 === 1 ? ["R", "E", "B"][(u / 3 | 0) % 3] : 0; })
    .done("Корона");

  S.diamond = clay({ A: "#5cc8f5", B: "#9be4ff", C: "#3aa0ea", D: "#d9f6ff", E: "#b7a4ff" })
    .turn(0, [[2, "C"], [4, "C"], [6, "C"], [8, "A"], [10, "A"], [10, "B"], [8, "D"]], 2)
    .dye((x, y, z, n) => { const u = n > 3 ? x : z; return n === 2 ? (y > 5 && x > -3 && x < 2 && z > -3 && z < 2 ? "D" : "B") : ["A", "B", "E", "C", "D"][((u + 10 >> 1) + y + n) % 5]; })
    .done("Бриллиант");

  S.rocket = clay({ W: "#fbf7ff", R: "#f0405a", B: "#53b9f2", F: "#ffb02e", O: "#ff7a2b", K: "#5a4a7a" })
    .turn(0, [[2, "O"], [2, "F"], [4, "K"], [6, "W"], [6, "W"], [6, "W"], [6, "W"], [6, "W"], [6, "W"], [6, "R"], [4, "R"], [4, "R"], [2, "R"], [2, "R"]], 1)
    .box(3, 1, -1, 2, 4, 2, "R").box(-5, 1, -1, 2, 4, 2, "R").box(-1, 1, 3, 2, 4, 2, "R").box(-1, 1, -5, 2, 4, 2, "R")
    .dye((x, y, z, n) => { const u = n > 3 ? x : z; return n !== 2 && n !== 3 && (y === 6 || y === 7) && (u === -1 || u === 0) ? "B" : 0; }).done("Ракета");

  S.swan = clay({ W: "#ffffff", S: "#dfe6fb", O: "#ff8a2b", K: "#2f2540", Y: "#ffc62e", P: "#ffc4d6" })
    .egg(0, 0, 0, 11, 4, 6, "W").front([
      "..WWWW..",
      "..WWWWOO",
      "..WWWWOO",
      "..WW....",
      "..WWW...",
      "...WW...",
      "...WWW..",
      "...WWWW.",
      "...WWWW.",
      "..WWWWW.",
    ], 2, 2, 5, 2).box(1, 3, 0, 6, 3, 2, "W").box(1, 3, 4, 6, 3, 2, "W").box(-1, 5, 0, 4, 2, 2, "S").box(-1, 5, 4, 4, 2, 2, "S")
    .box(8, 12, 2, 2, 1, 2, "Y").dye((x, y, z, n) => n > 3 && x === 10 && y === 10 ? "K" : 0).done("Лебедь");

  S.castle = clay({ W: "#f3dcf5", V: "#cfa9e6", B: "#5b6be0", Y: "#ffd24a", K: "#7a3f63", P: "#ff7fae" })
    .box(2, 0, 1, 10, 4, 5, "W").box(0, 0, 3, 4, 6, 4, "W").box(10, 0, 3, 4, 6, 4, "W").box(4, 0, 0, 6, 9, 4, "V")
    .box(0, 6, 3, 4, 2, 4, "B").box(1, 8, 4, 2, 2, 2, "B").box(10, 6, 3, 4, 2, 4, "B").box(11, 8, 4, 2, 2, 2, "B")
    .box(4, 9, 0, 6, 2, 4, "P").box(5, 11, 0, 4, 2, 4, "P").box(6, 13, 1, 2, 2, 2, "Y")
    .dot(4, "K", 6, 0, 5, 2, 3).dot(4, "Y", 1, 4, 6, 2, 1).dot(4, "Y", 11, 4, 6, 2, 1).dot(4, "Y", 6, 6, 3, 2, 2).done("Замок");

  S.dino = clay({ G: "#4fbf6b", D: "#2f9a58", C: "#e6f5b0", O: "#ff9a3c", K: "#2c2340", P: "#ff9db0" })
    .egg(3, 2, 0, 8, 5, 5, "G").box(4, 0, 0, 2, 3, 2, "D").box(4, 0, 3, 2, 3, 2, "D").box(8, 0, 0, 2, 3, 2, "D").box(8, 0, 3, 2, 3, 2, "D")
    .box(0, 3, 1, 4, 2, 3, "G").box(-2, 3, 1, 3, 2, 2, "G").box(9, 5, 1, 2, 7, 3, "G").box(9, 10, 1, 5, 3, 3, "G")
    .box(4, 7, 1, 2, 1, 3, "O").box(7, 7, 1, 2, 1, 3, "O")
    .dye((x, y, z, n) => n > 3 && y === 12 && x === 12 ? "K" : n !== 2 && y === 2 && x > 3 && x < 10 ? "C" : 0).done("Динозаврик");

  S.guitar = clay({ B: "#f08a3c", D: "#c25a22", K: "#4b2a2a", N: "#7a4630", W: "#fff0d6", Y: "#ffd24a" }).front([
    "..DDDD..",
    "..DDDD..",
    "...NN...",
    "...NN...",
    "...NN...",
    "...NN...",
    "...NN...",
  ], 1, 2, 0, 9).front([
    ".BB..BB.",
    "BBBBBBBB",
    "BBBKKBBB",
    ".BBKKBB.",
    ".BBBBBB.",
    "BBBBBBBB",
    "BBBWWBBB",
    "BBBBBBBB",
    ".BBBBBB.",
  ], 0, 3).box(3, 7, 1, 2, 2, 2, "N").dye((x, y, z, n, ink) => ink === "B" && n < 4 ? "D" : 0).done("Гитара");

  S.balloon = clay({ R: "#f2455f", O: "#ff9f38", Y: "#ffd84a", B: "#48a8f0", V: "#9a63e0", W: "#a8683a", F: "#ff8a1f" })
    .turn(0, [[4, "W"], [4, "W"], [2, "F"], [2, "F"], [4, "R"], [6, "R"], [8, "R"], [8, "R"], [8, "R"], [8, "R"], [6, "R"], [4, "R"]], 1)
    .dye((x, y, z, n, ink) => { if (ink !== "R") return 0; const u = n > 3 ? x : n < 2 ? z : x; return ["V", "R", "O", "Y", "Y", "O", "R", "V"][u + 4]; }).done("Воздушный шар");

  BT.Shapes = Object.assign(BT.Shapes || {}, S);
  // Редкие в порядке выдачи
  BT.RARE = ["crown", "diamond", "rocket", "swan", "castle", "dino", "guitar", "balloon"];
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);
