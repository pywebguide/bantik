// Сборка levels.js: node tools/build-levels.js [сколько вариантов на уровень]
// Для каждого уровня перебирает варианты и берёт ближайший к нужной сложности и самый опрятный.
// Уровни считаются в нескольких потоках, результат от их числа не зависит.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");
for (const f of ["box", "shapes", "engine", "gen"]) require("../game/" + f + ".js");
const BT = globalThis.BT, { Gen, Box } = BT;

const TRIES = +process.argv[2] || (workerData && workerData.tries) || 400;

// Сложность (Gen.hard) по главам: начало, девятый уровень, десятый. Начало главы легче конца прошлой.
const CURVE = [[4, 28, 40], [22, 52, 70], [38, 74, 95], [55, 98, 130], [75, 128, 168], [95, 160, 190]];
// Размеры коробок a x b x c (b высота) и имена фигур, по 10 на главу
const FORMS = [
  "3x3x3 3x3x3 heart_s 3x4x3 4x3x4 tulip 4x4x3 mitten 4x4x4 heart",
  "4x3x4 cup 4x4x4 letter_l 3x6x3 5x4x4 cat 6x3x5 4x6x4 tree",
  "4x4x4 bow 3x7x3 5x3x6 snowman 6x4x4 4x7x4 butterfly 7x3x6 star",
  "5x4x5 gift 6x3x6 5x5x5 tulip 6x5x4 mitten 7x4x5 5x7x5 house",
  "5x5x5 cup 7x3x7 cat 6x5x6 7x5x5 bow 8x4x6 6x6x6 y2027",
  "5x6x5 butterfly 8x3x7 snowman 6x6x6 8x5x6 gift 7x6x6 7x7x6 heart_big",
].map(s => s.split(" "));

// Подходящие варианты уровня, лучшие впереди
function options(id) {
  const ch = Math.floor((id - 1) / 10), k = (id - 1) % 10, [from, to, last] = CURVE[ch], form = FORMS[ch][k];
  const target = k === 9 ? last : from + (to - from) * k / 8, shape = BT.Shapes[form] ? form : undefined;
  const size = shape ? undefined : form.split("x").map(Number);
  const dbl = ch < 1 ? 0 : 1 + Math.round((ch - 1 + k / 4) / 2);
  const seals = ch < 2 ? 0 : 1 + Math.round((ch - 2 + k / 4) / 2);
  const lens = id <= 2 ? [[5, 9], [4, 9], [6, 8]] : shape && target > 110 ? [[3, 8], [3, 7], [4, 9], [3, 6], [4, 8]] : shape ? [[3, 8], [4, 9], [5, 12], [4, 7], [4, 11], [6, 13]] : [[3, 6], [3, 8], [4, 9], [4, 7], [3, 10]];
  const deeps = shape ? target > 110 ? [2, 4, 1, 3, 6] : [1, 0, 2, -0.5, 4, 0.5, -1] : [1, 0.3, 2, 4, -0.5];
  const found = [];
  for (let t = 0; t < TRIES; t++) {
    const [minLen, maxLen] = lens[t % lens.length];
    const level = Gen.make({
      id, seed: "bantik4/" + id + "/" + t, ch, size, shape, minLen, maxLen, dbl, seals, fill: 0.98, tries: 2,
      cross: shape ? 0.45 : Math.min(0.5, 0.15 + id * 0.01), calm: id <= 5 && !shape,
      deep: deeps[Math.floor(t / lens.length) % deeps.length], colors: id <= 2 ? 5 : 6,
    });
    const n = level.ribbons.length, st = Gen.stats(level);
    if (id === 1 && (n < 6 || n > 8)) continue;
    if (st.fill < 0.96 || level.ribbons.filter(r => r.k === "d").length !== dbl || level.ribbons.filter(r => r.k === "s").length !== seals) continue;
    let res = Gen.solve(level, 6);
    if (!res.ok || Math.abs(Gen.hard(level, res) - target) > 14) continue;
    res = Gen.solve(level, 60); // близкие варианты меряем точнее
    const hard = Gen.hard(level, res), m = look(level);
    if (m.start < 2 || res.avgMoves < 1.8) continue; // иначе остаётся искать единственную ленту
    const cost = Math.abs(hard - target) + m.same * 3 + m.pairs * 1.5 + (1 - st.fill) * 200 + m.straight / n * 3 - m.kinds * 0.25 - res.waves / n * 4;
    found.push({ cost, level, hard, target, res, st, m });
  }
  return found.sort((a, b) => a.cost - b.cost).slice(0, 60);
}

// Как уровень смотрится: соседи одного оттенка, коротышки, прямые, разные длины, свободные сразу
function look(level) {
  const size = Box.body(level), ribbons = level.ribbons, owner = new Map(), same = new Set();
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
  const game = new BT.Engine.Game(level);
  return {
    same: same.size,
    pairs: ribbons.filter(r => r.p.length === 2).length,
    straight: ribbons.filter(straight).length,
    kinds: new Set(ribbons.map(r => r.p.length)).size,
    start: ribbons.filter((r, i) => game.probe(i).type === "go").length,
  };
}

// Из вариантов складываем самую дешёвую цепочку: внутри главы только труднее, начало главы легче конца прошлой
function chain(all) {
  all.forEach((list, i) => {
    if (!list.length) throw new Error("Уровень " + (i + 1) + ": подходящего варианта нет");
    let some = false;
    for (const b of list) {
      b.sum = i ? Infinity : b.cost;
      for (const a of i ? all[i - 1] : []) {
        if (i % 10 ? b.hard > a.hard : b.hard <= a.hard * 0.9) if (a.sum + b.cost < b.sum) { b.sum = a.sum + b.cost; b.from = a; }
      }
      some = some || b.sum < Infinity;
    }
    if (!some) throw new Error("Уровень " + (i + 1) + ": не встаёт в цепочку сложности");
  });
  const out = [];
  for (let b = all[all.length - 1].reduce((x, y) => (y.sum < x.sum ? y : x)); b; b = b.from) out.unshift(b);
  return out;
}

function write(best) {
  best.forEach((b, i) => console.log(String(i + 1).padStart(2), (b.level.shape || b.level.size.join("x")).padEnd(9), "лент", b.level.ribbons.length, "цель", b.target.toFixed(0), "вышло", b.hard.toFixed(1),
    "волн", b.res.waves, "ходов", b.res.avgMoves, "заполнено", b.st.fill.toFixed(3), "переходов", b.st.cross.toFixed(2), "соседи одного оттенка", b.m.same, "коротышек", b.m.pairs));
  fs.writeFileSync(path.join(__dirname, "..", "game", "levels.js"),
    "// 60 уровней, 6 глав по 10. Файл собран командой node tools/build-levels.js, руками не править.\n" +
    "(function (root) {\n\"use strict\";\nconst BT = (root.BT = root.BT || {});\nBT.LEVELS = [\n" + best.map(b => "  " + JSON.stringify(b.level)).join(",\n") +
    "\n];\nif (typeof module !== \"undefined\" && module.exports) module.exports = BT.LEVELS;\n" +
    "})(typeof window !== \"undefined\" ? window : globalThis);\n");
}

if (!isMainThread) {
  parentPort.on("message", id => parentPort.postMessage({ id, list: options(id) }));
} else {
  const t0 = Date.now(), all = new Array(60);
  let next = 60, ready = 0; // с конца: последние уровни самые долгие
  for (let w = 0; w < Math.max(2, Math.min(10, os.cpus().length - 4)); w++) {
    const worker = new Worker(__filename, { workerData: { tries: TRIES } });
    const give = () => (next > 0 ? worker.postMessage(next--) : worker.terminate());
    worker.on("error", e => { throw e; });
    worker.on("message", ({ id, list }) => {
      all[id - 1] = list;
      give();
      if (++ready < 60) return;
      write(chain(all));
      console.log("levels.js готов за", ((Date.now() - t0) / 1000).toFixed(0), "с");
    });
    give();
  }
}
