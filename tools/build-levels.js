// Сборка levels.js: node tools/build-levels.js [сколько вариантов на уровень]
// Для каждого уровня перебирает варианты и берёт ближайший к нужной сложности и самый опрятный.
"use strict";
const fs = require("fs"), path = require("path");
const Gen = require("../gen.js"), Box = globalThis.BT.Box;

const TRIES = +process.argv[2] || 400;

// Сложность (Gen.hard) по главам: начало, девятый уровень, десятый. Начало главы легче конца прошлой.
const CURVE = [[4, 28, 42], [22, 52, 70], [38, 74, 95], [55, 98, 130], [75, 128, 168], [95, 160, 210]];
// Размеры a x b x c, по 10 на главу; b высота
const SIZES = [
  "3x3x3 3x3x3 4x3x3 3x4x3 4x3x4 3x5x3 4x4x3 5x3x4 4x4x4 4x5x4",
  "4x3x4 3x5x4 4x4x4 5x3x5 3x6x3 5x4x4 4x5x4 6x3x5 4x6x4 5x5x5",
  "4x4x4 5x4x4 3x7x3 5x3x6 4x5x5 6x4x4 4x7x4 5x5x5 7x3x6 5x6x5",
  "5x4x5 4x6x4 6x3x6 5x5x5 4x7x4 6x5x4 5x6x5 7x4x5 5x7x5 6x7x5",
  "5x5x5 5x6x5 7x3x7 4x8x4 6x5x6 7x5x5 5x7x5 8x4x6 6x6x6 6x8x6",
  "5x6x5 6x6x5 8x3x7 5x8x5 6x6x6 8x5x6 5x9x5 7x6x6 7x7x6 7x8x7",
].map(s => s.split(" ").map(q => q.split("x").map(Number)));

function pick(id, prev) {
  const ch = Math.floor((id - 1) / 10), k = (id - 1) % 10, [from, to, last] = CURVE[ch];
  const target = k === 9 ? last : from + (to - from) * k / 8, size = SIZES[ch][k];
  const dbl = ch < 1 ? 0 : 1 + Math.round((ch - 1 + k / 4) / 2);
  const seals = ch < 2 ? 0 : 1 + Math.round((ch - 2 + k / 4) / 2);
  const lens = id <= 2 ? [[5, 9], [4, 9], [6, 8]] : [[3, 6], [3, 8], [4, 9], [4, 7], [3, 10]];
  let best = null;
  for (let t = 0; t < TRIES; t++) {
    const [minLen, maxLen] = lens[t % lens.length];
    const level = Gen.make({
      id, seed: "bantik3/" + id + "/" + t, ch, size, minLen, maxLen, dbl, seals, fill: 0.98, tries: 2,
      cross: Math.min(0.5, 0.15 + id * 0.01), calm: id <= 5, deep: [1, 0.3, 2, 4][t % 4], colors: id <= 2 ? 5 : 6,
    });
    const n = level.ribbons.length, st = Gen.stats(level);
    if (id === 1 && (n < 6 || n > 8)) continue;
    if (st.fill < 0.96 || level.ribbons.filter(r => r.k === "d").length !== dbl || level.ribbons.filter(r => r.k === "s").length !== seals) continue;
    let res = Gen.solve(level);
    if (!res.ok || Math.abs(Gen.hard(level, res) - target) > 14) continue;
    res = Gen.solve(level, 100); // близкие варианты меряем точнее
    const hard = Gen.hard(level, res), m = look(level);
    // внутри главы только труднее, начало главы легче конца прошлой
    if (prev && (k ? hard <= prev : hard > prev * 0.9)) continue;
    if (m.start < 2 || res.avgMoves < 1.8) continue; // иначе остаётся искать единственную ленту
    const cost = Math.abs(hard - target) + m.same * 3 + m.pairs * 1.5 + (1 - st.fill) * 200 + m.straight / n * 3 - m.kinds * 0.25 - res.waves / n * 4;
    if (!best || cost < best.cost) best = { cost, level, hard, target, res, st, m };
  }
  if (!best) throw new Error("Уровень " + id + ": подходящего варианта нет");
  return best;
}

// Как уровень смотрится: соседи одного оттенка, коротышки, прямые, разные длины, свободные сразу
function look(level) {
  const { size, ribbons } = level, owner = new Map(), same = new Set();
  ribbons.forEach((r, i) => r.p.forEach(c => owner.set(Box.key(c), i)));
  ribbons.forEach((r, u) => r.p.forEach(c => {
    for (const d of Box.around(c[3])) {
      const v = owner.get(Box.key(Box.step(size, c, d).c));
      if (v > u && ribbons[v].c === r.c) same.add(u + "-" + v);
    }
  }));
  const straight = r => { // лента без поворотов, в том числе через ребро
    let c = r.p[0], d = Box.between(size, c, r.p[1]);
    return r.p.slice(1).every(q => { const s = Box.step(size, c, d); c = s.c; d = s.d; return Box.key(c) === Box.key(q); });
  };
  const game = new (require("../engine.js").Game)(level);
  return {
    same: same.size,
    pairs: ribbons.filter(r => r.p.length === 2).length,
    straight: ribbons.filter(straight).length,
    kinds: new Set(ribbons.map(r => r.p.length)).size,
    start: ribbons.filter((r, i) => game.probe(i).type === "go").length,
  };
}

const rows = [], t0 = Date.now();
let prev = 0;
for (let id = 1; id <= 60; id++) {
  const b = pick(id, prev);
  prev = b.hard;
  rows.push("  " + JSON.stringify(b.level));
  console.log(String(id).padStart(2), b.level.size.join("x"), "лент", b.level.ribbons.length, "цель", b.target.toFixed(0), "вышло", b.hard.toFixed(1),
    "волн", b.res.waves, "ходов", b.res.avgMoves, "заполнено", b.st.fill.toFixed(3), "переходов", b.st.cross.toFixed(2), "соседи одного оттенка", b.m.same, "коротышек", b.m.pairs);
}
fs.writeFileSync(path.join(__dirname, "..", "levels.js"),
  "// 60 уровней, 6 глав по 10. Файл собран командой node tools/build-levels.js, руками не править.\n" +
  "(function (root) {\n\"use strict\";\nconst BT = (root.BT = root.BT || {});\nBT.LEVELS = [\n" + rows.join(",\n") +
  "\n];\nif (typeof module !== \"undefined\" && module.exports) module.exports = BT.LEVELS;\n" +
  "})(typeof window !== \"undefined\" ? window : globalThis);\n");
console.log("levels.js готов за", ((Date.now() - t0) / 1000).toFixed(0), "с");
