// Настоящие цвета фигур: они проступают там, где стрелка уже снята. BT.tint(level, [x, y, z, n]) → цвет.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const RED = "#e2335f", GOLD = "#f3b02a", GREEN = "#36a866", WOOD = "#9a6238", PLUM = "#4a3275", LILAC = "#8f62d8", MILK = "#fffaf2", PINK = "#ef5a8c";
  const spot = (x, y, z) => (x * 73 + y * 151 + z * 283) % 11;
  // Коробки: полосатая обёртка своей главы
  const WRAP = [["#ec8f4e", "#f5ad72"], ["#f59b2c", "#fab95c"], ["#4c88cb", "#74a7df"], ["#b768c6", "#cf90d9"], ["#37ab82", "#66c6a3"], ["#5c6bd3", "#8390e6"]];
  const heart = (x, y, z, n, s) => (y > s[1] - 4 && x === 2 && n === 4 ? "#ff8fab" : RED);
  const PAINT = {
    heart_s: heart, heart, heart_big: heart,
    tree: (x, y, z, n) => y < 2 ? WOOD : y > 11 ? GOLD : n === 2 ? "#dff3e4" : spot(x, y, z) === 3 ? RED : spot(x, y, z) === 7 ? GOLD : GREEN,
    star: (x, y, z, n) => (n === 4 ? GOLD : "#f6c04e"),
    house: (x, y, z, n) => n === 4 && z < 6 && y < 3 ? WOOD : x > 6 && x < 9 && (z === 2 || z === 3) && y > 6 ? "#a8604c" : y > 3 ? "#d2473f" : "#f6d79f",
    gift: (x, y, z) => y > 5 ? RED : (x > 2 && x < 6) || (z > 2 && z < 6) ? GOLD : LILAC,
    bow: (x, y, z) => (x > 4 && x < 9 && y > 2 && y < 7 ? "#c4224d" : RED),
    snowman: (x, y, z) => y > 8 ? PLUM : (y === 7 || y === 8) && z > 6 ? "#f48a2a" : y === 5 ? RED : MILK,
    mitten: (x, y, z, n) => y < 3 ? MILK : y === 6 || y === 7 ? (x % 2 ? MILK : RED) : RED,
    cup: (x, y, z, n) => n === 2 && y === 3 ? "#7b4a2d" : y === 4 ? MILK : "#2fa6a0",
    tulip: (x, y) => (y > 6 ? PINK : GREEN),
    letter_l: (x, y) => (y > 6 ? PINK : y > 3 ? RED : "#c4224d"),
    y2027: (x, y) => (y > 7 ? LILAC : GOLD),
    butterfly: (x, y, z) => x > 5 && x < 8 ? PLUM : spot(x, y, 0) === 4 ? GOLD : y > 4 ? LILAC : PINK,
    cat: (x, y, z, n) => z === 6 || (y < 2 && z === 5) ? MILK : y > 9 && n === 4 ? PINK : (y === 2 || y === 8) && n !== 4 ? "#dc7f26" : "#f5a44c",
  };
  BT.tint = (level, c) => {
    const own = level.shape && BT.Shapes[level.shape], f = own && (PAINT[level.shape] || own.tint || (() => RED));
    return f ? f(c[0], c[1], c[2], c[3], BT.Box.body(level)) : WRAP[level.ch % 6][(c[0] + c[1] + c[2]) % 4 < 2 ? 0 : 1];
  };
})(typeof window !== "undefined" ? window : globalThis);
