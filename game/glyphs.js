// Буквы имени и даты из кубиков, в пару к letter_l и y2027 из shapes.js (грузить после него).
// BT.Shapes.letter_a, letter_r, letter_i, letter_s и BT.Word.use("1402") или use("w:1402") → "w:1402"; null, если это не 2 и не 4 цифры.
// tint(x, y, z, n, size) → цвет клетки. Правила фигур те же, что в shapes.js.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  if (!BT.Shapes && typeof require === "function") require("./shapes.js");
  const S = BT.Shapes;

  // Пустая фигура size; front рисует рядами сверху вниз (левый нижний угол x0, y0), box ставит брусок
  function block(size) {
    const [a, b, c] = size, mask = new Uint8Array(a * b * c);
    const box = (x, y, z, w, h, d) => {
      for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) for (let k = z; k < z + d; k++) mask[i + a * (j + b * k)] = 1;
    };
    const front = (rows, x0, y0, z0, d) => rows.forEach((row, r) => [...row].forEach((ch, i) => {
      if (ch === "X") box(x0 + i, y0 + rows.length - 1 - r, z0, 1, 1, d);
    }));
    return { size, mask, box, front };
  }

  // ---------- буквы: рост 11, толщина 4, штрих 3, как у Л ----------
  // Три оттенка полосами сверху вниз; вместе имя идёт от розового к сиреневому
  function letter(title, tones, rows) {
    const f = block([rows[0].length, rows.length, 4]);
    f.front(rows, 0, 0, 0, 4);
    return { title, size: f.size, mask: f.mask, tint: (x, y) => tones[y > 6 ? 0 : y > 3 ? 1 : 2] };
  }

  S.letter_a = letter("Буква А", ["#f272ae", "#e24c96", "#bb2f7a"], [
    "...XXXXX...",
    "...XXXXX...",
    "..XXX.XXX..",
    "..XXX.XXX..",
    ".XXX...XXX.",
    ".XXX...XXX.",
    ".XXXXXXXXX.",
    "XXXXXXXXXXX",
    "XXXX...XXXX",
    "XXX.....XXX",
    "XXX.....XXX",
  ]);

  S.letter_r = letter("Буква Р", ["#e67fcb", "#d058b3", "#a83b91"], [
    "XXXXXXXXX.",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    "XXX....XXX",
    "XXX....XXX",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    "XXXXXXXXX.",
    "XXX.......",
    "XXX.......",
    "XXX.......",
  ]);

  S.letter_i = letter("Буква И", ["#d08ae2", "#b562cc", "#8f45aa"], [
    "XXX.....XXX",
    "XXX....XXXX",
    "XXX...XXXXX",
    "XXX..XXXXXX",
    "XXX.XXXXXXX",
    "XXXXXXXXXXX",
    "XXXXXXX.XXX",
    "XXXXXX..XXX",
    "XXXXX...XXX",
    "XXXX....XXX",
    "XXX.....XXX",
  ]);

  S.letter_s = letter("Буква С", ["#b890f0", "#9969dd", "#7548ba"], [
    ".XXXXXXXX.",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    "XXX....XXX",
    "XXX.......",
    "XXX.......",
    "XXX.......",
    "XXX....XXX",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    ".XXXXXXXX.",
  ]);

  // ---------- цифры 6 на 8, штрих 2 ----------
  const DIGITS = [
    [".XXXX.", "XXXXXX", "XX..XX", "XX..XX", "XX..XX", "XX..XX", "XXXXXX", ".XXXX."],
    ["..XX..", "XXXX..", "XXXX..", "..XX..", "..XX..", "..XX..", "XXXXXX", "XXXXXX"],
    ["XXXXX.", "XXXXXX", "....XX", ".XXXXX", "XXXXX.", "XX....", "XXXXXX", "XXXXXX"],
    ["XXXXX.", "XXXXXX", "....XX", "..XXXX", "..XXXX", "....XX", "XXXXXX", "XXXXX."],
    ["XX..XX", "XX..XX", "XX..XX", "XXXXXX", "XXXXXX", "....XX", "....XX", "....XX"],
    ["XXXXXX", "XXXXXX", "XX....", "XXXXX.", "XXXXXX", "....XX", "XXXXXX", "XXXXX."],
    [".XXXXX", "XXXXXX", "XX....", "XXXXX.", "XXXXXX", "XX..XX", "XXXXXX", ".XXXX."],
    ["XXXXXX", "XXXXXX", "....XX", "...XXX", "...XX.", "..XXX.", "..XX..", "..XX.."],
    [".XXXX.", "XXXXXX", "XX..XX", ".XXXX.", ".XXXX.", "XX..XX", "XXXXXX", ".XXXX."],
    [".XXXX.", "XXXXXX", "XX..XX", "XXXXXX", ".XXXXX", "....XX", "XXXXXX", "XXXXX."],
  ];
  // Высокая цифра (10 рядов) для пары: просветы становятся 2 на 2
  const tall = rows => rows.flatMap((row, r) => (r === 2 || r === 5 ? [row, row] : [row]));
  const LILAC = "#8f62d8", GOLD = "#f3b02a", ROSE = "#ef5a8c", PLUM = "#5b3a8c";

  // Две цифры стоят на подставке
  function pair(d) {
    const f = block([14, 12, 4]);
    f.box(0, 0, 0, 14, 2, 4);
    d.forEach((n, i) => f.front(tall(DIGITS[n]), i * 8, 2, 1, 2));
    return { title: d.join(""), size: f.size, mask: f.mask, tint: (x, y) => (y < 2 ? PLUM : x < 7 ? ROSE : GOLD) };
  }
  // Две над двумя: нижние на шаг ближе, сзади всё держит балка, как у y2027
  function square(d) {
    const f = block([14, 16, 4]);
    d.forEach((n, i) => f.front(DIGITS[n], i % 2 * 8, i < 2 ? 8 : 0, i < 2 ? 0 : 2, 2));
    f.box(0, 6, 0, 14, 2, 2);
    return { title: d.slice(0, 2).join("") + "." + d.slice(2).join(""), size: f.size, mask: f.mask, tint: (x, y, z) => (y > 7 ? LILAC : z < 2 ? PLUM : GOLD) };
  }

  function use(text) {
    text = String(text).replace(/^w:/, "");
    if (!/^(\d\d|\d{4})$/.test(text)) return null;
    const name = "w:" + text;
    // В перечень Object.keys(BT.Shapes) даты не попадают: подарки дня не должны от них зависеть
    if (!S[name]) Object.defineProperty(S, name, { value: (text.length === 2 ? pair : square)([...text].map(Number)), enumerable: false });
    return name;
  }

  BT.Word = { use };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Word;
})(typeof window !== "undefined" ? window : globalThis);
