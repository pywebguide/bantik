// Сборка levels.js: node tools/build-levels.js
// Для каждого уровня перебирает сотни вариантов и берёт лучший по числам.
"use strict";
const fs = require("fs"), path = require("path");
const Gen = require("../gen.js");

const TRIES = +process.argv[2] || 900;

// Сложность глав: от первого уровня к последнему. Начало новой главы чуть легче конца прошлой.
const CURVE = [[5, 24], [22, 40], [37, 57], [53, 74], [70, 92], [86, 125]];
const SHAPES = {
  4: "house", 7: "heart", 10: "bow",
  13: "mandarin", 15: "candy", 18: "star", 20: "fir",
  23: "fish", 25: "boat", 28: "cup",
  31: "crown", 33: "butterfly", 35: "tulip", 38: "snowman",
  41: "bell", 43: "leaf", 47: "mitten",
  51: "rocket", 52: "crescent", 60: "bigheart",
};
// Поля без формы, по 10 на главу (на местах с формой размер не нужен)
const SIZES = [
  "5x5 5x6 6x6 - 6x7 6x8 - 7x8 7x8 -",
  "7x8 7x9 - 7x9 - 8x9 8x9 - 8x10 -",
  "8x9 8x10 - 8x10 - 8x11 9x10 - 9x11 9x12",
  "- 9x11 - 9x11 - 9x12 9x12 - 9x13 9x13",
  "- 9x12 - 9x13 10x12 10x12 - 10x13 10x13 10x13",
  "- - 10x13 10x13 10x14 10x14 11x13 11x14 11x15 -",
].map(s => s.split(" "));

const log2 = Math.log2;
function difficulty(n, res) { // сколько надо высматривать свободную ленту плюс глубина
  return n * log2((n + 1) / 2 / res.avgMoves) + res.waves;
}

function pick(id, prev) {
  const ch = Math.floor((id - 1) / 10), k = (id - 1) % 10;
  const target = CURVE[ch][0] + (CURVE[ch][1] - CURVE[ch][0]) * k / 9;
  const mask = SHAPES[id] ? Gen.MASKS[SHAPES[id]] : null;
  const [w, h] = mask ? [0, 0] : SIZES[ch][k].split("x").map(Number);
  const dbl = ch < 1 ? 0 : k === 0 && ch === 1 ? 1 : 1 + Math.round((ch + k / 3) / 2);
  const seals = ch < 2 ? 0 : k < 3 && ch === 2 ? 1 : 1 + Math.round((ch - 2 + k / 4) / 2.5);
  const colors = id <= 3 ? 5 : 6;
  const lens = id <= 2 ? [[3, 6], [4, 6], [4, 7]] : [[3, 5], [3, 7], [3, 9], [4, 8], [4, 10], [2, 5]];
  let best = null;
  for (let t = 0; t < TRIES; t++) {
    const [minLen, maxLen] = lens[t % lens.length];
    const level = Gen.make({
      id, seed: "bantik/" + id + "/" + t, ch, w, h, mask, minLen, maxLen, dbl, seals, colors,
      fill: 0.95, tries: 2, deep: [1, 0.4, 2][t % 3],
    });
    const n = level.ribbons.length;
    if (id === 1 && n > 5) continue;
    if (level.ribbons.filter(r => r.k === "d").length !== dbl) continue;
    if (level.ribbons.filter(r => r.k === "s").length !== seals) continue;
    const res = Gen.solve(level);
    if (!res.ok || res.avgMoves < (ch === 0 ? 1.7 : 1.5)) continue;
    const m = measure(level);
    if (m.start < 2 || m.fill < 0.9) continue;
    let d = difficulty(n, res);
    // близкие варианты меряем точнее, иначе порядок уровней решает шум
    if (Math.abs(d - target) > 12) continue;
    d = difficulty(n, Gen.solve(level, 150));
    // внутри главы только труднее, начало главы чуть легче конца прошлой
    if (prev && (k ? d < prev + 1 : d > prev * 0.97 || d < prev * 0.8)) continue;
    const cost = Math.abs(d - target) + m.empty * 0.5 + m.holes * 0.7 + m.same * 0.8 + m.pairs * 0.4
      + m.straight / n * 3 - m.kinds * 0.25 - res.waves / n * 2;
    if (!best || cost < best.cost) best = { cost, level, d, target };
  }
  if (!best) throw new Error("Уровень " + id + ": подходящего варианта нет");
  return best;
}

function measure(level) {
  const { w, h, mask, ribbons } = level;
  const g = Array.from({ length: h }, () => new Array(w).fill(-1));
  ribbons.forEach((r, i) => r.p.forEach(([x, y]) => { g[y][x] = i; }));
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && (!mask || mask[y][x] === "#");
  let area = 0, empty = 0, holes = 0, start = 0;
  const same = new Set();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    area++;
    const near = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => [x + a, y + b]).filter(q => inside(q[0], q[1]));
    if (g[y][x] < 0) { empty++; if (near.every(q => g[q[1]][q[0]] >= 0)) holes++; continue; }
    for (const [a, b] of near) {
      const u = g[y][x], v = g[b][a];
      if (v > u && ribbons[u].c === ribbons[v].c) same.add(u + "-" + v);
    }
  }
  const free = (a, b) => {
    const dx = a[0] - b[0], dy = a[1] - b[1];
    for (let x = a[0] + dx, y = a[1] + dy; x >= 0 && y >= 0 && x < w && y < h; x += dx, y += dy) if (g[y][x] >= 0) return false;
    return true;
  };
  for (const { p, k } of ribbons) {
    const n = p.length;
    if (k !== "s" && (free(p[n - 1], p[n - 2]) || (k === "d" && free(p[0], p[1])))) start++;
  }
  const line = p => p.every(q => q[0] === p[0][0]) || p.every(q => q[1] === p[0][1]);
  return {
    fill: 1 - empty / area, empty, holes, start, same: same.size,
    pairs: ribbons.filter(r => r.p.length === 2).length,
    straight: ribbons.filter(r => line(r.p)).length,
    kinds: new Set(ribbons.map(r => r.p.length)).size,
  };
}

const rows = [], t0 = Date.now();
let prev = 0;
for (let id = 1; id <= 60; id++) {
  const b = pick(id, prev);
  prev = b.d;
  rows.push("  " + JSON.stringify(b.level));
  console.log(id, "цель", b.target.toFixed(1), "вышло", b.d.toFixed(1), "цена", b.cost.toFixed(1));
}
fs.writeFileSync(path.join(__dirname, "..", "levels.js"),
  "// 60 уровней, 6 глав по 10. Файл собран командой node tools/build-levels.js, руками не править.\n" +
  "(function (root) {\n\"use strict\";\nconst BT = (root.BT = root.BT || {});\nBT.LEVELS = [\n" + rows.join(",\n") +
  "\n];\nif (typeof module !== \"undefined\" && module.exports) module.exports = BT.LEVELS;\n" +
  "})(typeof window !== \"undefined\" ? window : globalThis);\n");
console.log("levels.js готов за", ((Date.now() - t0) / 1000).toFixed(0), "с");
