// Фигуры из кубиков: BT.Shapes[имя] = { title, size: [a, b, c], mask }.
// x вправо, y вверх, z к зрителю. Рисунки рядами читаются сверху вниз, "X" это кубик.
// Правила: каждый кубик лежит в целом блоке 2x2x2, нет касаний ребром или углом, нет полостей, ось до 16.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});

  // Лепка: кубики складываются в набор, размер и сдвиг к нулю считаются в конце
  class Clay {
    constructor() { this.set = new Map(); }
    put(x, y, z, on) {
      const k = x + "," + y + "," + z;
      if (on === false) this.set.delete(k); else this.set.set(k, [x, y, z]);
    }
    // Брусок от угла (x, y, z) размером w * h * d; on = false вырезает
    box(x, y, z, w, h, d, on) {
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) this.put(x + i, y + j, z + k, on);
      return this;
    }
    cut(x, y, z, w, h, d) { return this.box(x, y, z, w, h, d, false); }
    // Рисунок вида спереди, вытянутый по z от z0 на d; левый нижний угол в (x0, y0)
    front(rows, z0, d, x0, y0) {
      rows.forEach((row, r) => [...row].forEach((ch, i) => {
        if (ch === "X") this.box((x0 || 0) + i, (y0 || 0) + rows.length - 1 - r, z0, 1, 1, d);
      }));
      return this;
    }
    // Рисунок вида справа (со стороны +x): строка идёт от ближнего края (z1) вдаль
    right(rows, x0, w, z1, y0) {
      rows.forEach((row, r) => [...row].forEach((ch, i) => {
        if (ch === "X") this.box(x0, (y0 || 0) + rows.length - 1 - r, z1 - i, w, 1, 1);
      }));
      return this;
    }
    // Точёное тело: ширины этажей снизу вверх (все одной чётности), ось через ноль, углы широких этажей срезаны на cut
    turn(y0, widths, cut) {
      widths.forEach((w, j) => {
        const c = w > 6 ? cut || 0 : 0, h = w >> 1;
        for (let i = 0; i < w; i++) for (let k = 0; k < w; k++) {
          if (Math.min(i, w - 1 - i) + Math.min(k, w - 1 - k) >= c) this.put(i - h, y0 + j, k - h);
        }
      });
      return this;
    }
    done(title) {
      const all = [...this.set.values()], lo = [0, 1, 2].map(i => Math.min(...all.map(c => c[i])));
      const size = [0, 1, 2].map(i => Math.max(...all.map(c => c[i])) - lo[i] + 1), [a, b, c] = size;
      const mask = new Uint8Array(a * b * c);
      for (const p of all) mask[p[0] - lo[0] + a * (p[1] - lo[1] + b * (p[2] - lo[2]))] = 1;
      return { title, size, mask };
    }
  }
  const clay = () => new Clay();
  // Рисунок, похудевший на клетку с каждого края: для выпуклой середины
  const thin = rows => rows.map((row, r) => [...row].map((ch, i) =>
    ch === "X" && row[i - 1] === "X" && row[i + 1] === "X" && (rows[r - 1] || "")[i] === "X" && (rows[r + 1] || "")[i] === "X" ? "X" : ".").join(""));

  const S = {};

  S.heart_s = clay().front([
    ".XX..XX.",
    "XXXXXXXX",
    "XXXXXXXX",
    ".XXXXXX.",
    "..XXXX..",
    "...XX...",
  ], 0, 3).done("Маленькое сердце");

  const HEART = [
    ".XXXX..XXXX.",
    "XXXXXXXXXXXX",
    "XXXXXXXXXXXX",
    "XXXXXXXXXXXX",
    "XXXXXXXXXXXX",
    ".XXXXXXXXXX.",
    "..XXXXXXXX..",
    "...XXXXXX...",
    "....XXXX....",
    ".....XX.....",
  ];
  S.heart = clay().front(HEART, 1, 2).front(thin(HEART), 0, 4).done("Сердце");

  const BIG = [
    "..XXX....XXX..",
    ".XXXXX..XXXXX.",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    ".XXXXXXXXXXXX.",
    "..XXXXXXXXXX..",
    "...XXXXXXXX...",
    "....XXXXXX....",
    ".....XXXX.....",
    "......XX......",
  ];
  S.heart_big = clay().front(BIG, 1, 3).front(thin(thin(BIG)), 0, 5).done("Большое сердце");

  // Три яруса, у каждого юбка в два этажа шире того, что под ней
  S.tree = clay().turn(0, [4, 4, 8, 8, 6, 4, 6, 6, 4, 2, 4, 4, 2, 2]).done("Ёлка");

  S.star = clay().front([
    "......XX......",
    "......XX......",
    ".....XXXX.....",
    ".....XXXX.....",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    "..XXXXXXXXXX..",
    "...XXXXXXXX...",
    "...XXXXXXXX...",
    "..XXXXXXXXXX..",
    "..XXXX..XXXX..",
    ".XXXX....XXXX.",
    ".XXX......XXX.",
  ], 0, 3).done("Звезда");

  // Двускатная крыша со свесом, труба и дверь в нише
  S.house = clay().front([
    "....XX....",
    "...XXXX...",
    "..XXXXXX..",
    ".XXXXXXXX.",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    ".XXXXXXXX.",
    ".XXXXXXXX.",
    ".XXXXXXXX.",
    ".XXXXXXXX.",
  ], 0, 7).box(7, 5, 2, 2, 5, 2).cut(4, 0, 6, 2, 3, 1).done("Домик");

  // Коробка, крышка со свесом, лента полосой по стенкам и бант с узлом сверху
  S.gift = clay().box(1, 0, 1, 7, 4, 7).box(0, 4, 0, 9, 2, 9)
    .box(3, 0, 0, 3, 4, 9).box(0, 0, 3, 9, 4, 3)
    .front([
      "XX...XX",
      "XXXXXXX",
      "XXXXXXX",
    ], 3, 3, 1, 6).box(3, 6, 2, 3, 2, 5).done("Подарок");

  // Две пышные петли с ямками, выпуклый узел и хвостики
  S.bow = clay().front([
    ".XXX......XXX.",
    "XXXXXX..XXXXXX",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    ".XXXXXXXXXXXX.",
    "....XXXXXX....",
    "...XXX..XXX...",
    "..XXXX..XXXX..",
    "..XXX....XXX..",
  ], 1, 3).cut(2, 6, 3, 2, 2, 1).cut(10, 6, 3, 2, 2, 1).box(5, 4, 0, 4, 4, 5).done("Бантик");

  // Большой шар, голова, шапка ведром и морковка
  S.snowman = clay().turn(0, [6, 8, 8, 8, 6, 4, 6, 6, 6, 4, 4, 4], 1)
    .box(-1, 7, 3, 2, 2, 2).done("Снеговик");

  // Ладонь с большим пальцем и пухлая манжета
  S.mitten = clay().front([
    ".....XXXX.",
    "....XXXXXX",
    "....XXXXXX",
    "....XXXXXX",
    "XX..XXXXXX",
    "XXX.XXXXXX",
    "XXXXXXXXXX",
    ".XXXXXXXXX",
    "..XXXXXXXX",
    "....XXXXXX",
  ], 1, 3, 0, 3).box(3, 0, 0, 8, 3, 5).done("Варежка");

  // Стенки в два кубика, ручка петлёй
  S.cup = clay().turn(0, [6, 8, 8, 8, 8, 8, 8], 1).cut(-2, 4, -2, 4, 3, 4)
    .front([
      "XXXX",
      "XXXX",
      "..XX",
      "..XX",
      "XXXX",
      "XXXX",
    ], -1, 2, 4, 1).done("Кружка");

  // Бутон с тремя лепестками, стебель и два листа
  S.tulip = clay().front([
    "XX..XX..XX",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    ".XXXXXXXX.",
    "..XXXXXX..",
  ], 0, 4, 0, 7).front([
    "....XX....",
    "....XX....",
    "XX..XX..XX",
    "XXX.XX.XXX",
    "XXXXXXXXXX",
    ".XXXXXXXX.",
    "....XX....",
  ], 1, 2).done("Тюльпан");

  S.letter_l = clay().front([
    "....XXXXXXX",
    "....XXXXXXX",
    "...XXXXXXXX",
    "...XXX..XXX",
    "...XXX..XXX",
    "..XXXX..XXX",
    "..XXX...XXX",
    ".XXXX...XXX",
    ".XXX....XXX",
    "XXXX....XXX",
    "XXX.....XXX",
  ], 0, 4).done("Буква Л");

  // Две строки, 20 над 27. Нижняя стоит на шаг ближе, сзади их держит общая балка
  const TWO = ["XXXX", "XXXX", "..XX", "XXXX", "XXXX", "XX..", "XXXX", "XXXX"];
  const NIL = ["XXXXX", "XXXXX", "XX.XX", "XX.XX", "XX.XX", "XX.XX", "XXXXX", "XXXXX"];
  const SEV = ["XXXX", "XXXX", "..XX", "..XX", "..XX", "..XX", "..XX", "..XX"];
  S.y2027 = clay().front(TWO, 0, 2, 0, 8).front(NIL, 0, 2, 6, 8)
    .front(TWO, 2, 2, 0, 0).front(SEV, 2, 2, 6, 0).box(0, 6, 0, 10, 2, 2).done("2027");

  // Крылья, усики и толстенькое тельце
  S.butterfly = clay().front([
    "....XX..XX....",
    "....XXXXXX....",
    "....XXXXXX....",
    ".XX...XX...XX.",
    "XXXX..XX..XXXX",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    ".XXXXXXXXXXXX.",
    "...XXXXXXXX...",
    "..XXXXXXXXXX..",
    ".XXXXXXXXXXXX.",
    ".XXXXX..XXXXX.",
    "..XXX....XXX..",
  ], 1, 2).box(6, 1, 0, 2, 9, 4).done("Бабочка");

  // Сидит мордочкой к зрителю: лапки, щёки, уши, хвост трубой
  S.cat = clay().box(1, 0, 0, 6, 5, 5).box(1, 0, 5, 2, 2, 1).box(5, 0, 5, 2, 2, 1)
    .box(0, 5, 1, 8, 5, 5).box(3, 5, 6, 2, 2, 1).box(0, 10, 2, 2, 2, 2).box(6, 10, 2, 2, 2, 2)
    .box(7, 0, 0, 4, 2, 2).box(9, 2, 0, 2, 4, 2).done("Котик");

  BT.Shapes = S;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);
