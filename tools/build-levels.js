// Сборка levels.js: node tools/build-levels.js [сколько вариантов на уровень]
// План ниже: фигура или коробка и сколько в ней стрелок. Из вариантов берётся ближайший к плану и самый опрятный.
// Уровни считаются в нескольких потоках, результат от их числа не зависит.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");
for (const f of ["box", "shapes", "shapes2", "glyphs", "engine", "gen"]) require("../game/" + f + ".js");
const BT = globalThis.BT, { Gen, Box } = BT;

const TRIES = +process.argv[2] || (workerData && workerData.tries) || 1500;

// Сложность (Gen.hard) по главам: начало, девятый подарок, десятый. Начало главы легче конца прошлой.
const CURVE = [[4, 28, 36], [24, 60, 76], [44, 86, 100], [62, 108, 124], [80, 128, 150], [98, 150, 175]];
// Что собирать и сколько стрелок, по 10 на главу. Коробка a x b x c, b высота. Буквы имени на пятых местах.
// Редких фигур (BT.RARE) здесь нет: они награда календаря.
const PLAN = [
  "3x3x3:7 flower:11 4x3x4:14 mushroom:18 letter_l:25 candy:22 3x5x4:20 fish:23 apple:25 heart_s:30",
  "4x4x4:22 icecream:32 cake:38 5x4x5:30 letter_a:46 polaroid:42 4x7x4:34 hamster:48 moon:52 tree:64",
  "5x5x5:36 bird:50 car:54 4x7x5:42 letter_r:58 cup:62 6x5x6:48 tulip:62 butterfly:68 star:66",
  "5x6x5:44 heart:58 cherry:64 7x4x7:52 letter_i:68 dog:74 6x6x6:56 bow:72 snowman:77 house:74",
  "6x5x7:52 mitten:68 bunny:72 5x8x5:50 letter_s:66 plane:70 7x6x6:58 cat:76 gift:78 y2027:88",
  "6x7x6:56 hamster:62 bird:66 8x4x8:58 letter_a:74 butterfly:78 7x7x6:62 cup:80 dog:86 heart_big:88",
].join(" ").split(" ").map(s => ({ form: s.split(":")[0], want: +s.split(":")[1] }));

// Подходящие варианты уровня, лучшие впереди
function options(id) {
  const ch = Math.floor((id - 1) / 10), k = (id - 1) % 10, [from, to, last] = CURVE[ch], { form, want } = PLAN[id - 1];
  const target = k === 9 ? last : from + (to - from) * k / 8, shape = BT.Shapes[form] ? form : undefined;
  const size = shape ? undefined : form.split("x").map(Number);
  const dbl = ch < 1 ? 0 : 1 + Math.round((ch - 1 + k / 4) / 2);
  const seals = ch < 2 ? 0 : 1 + Math.round((ch - 2 + k / 4) / 2);
  // Средняя длина стрелки получается из числа клеток и нужного числа стрелок
  const mean = Box.cells(Box.body(shape ? { shape, size: BT.Shapes[shape].size } : { size })).length * 0.98 / want;
  const lens = [1.3, 1.5, 1.7, 1.9, 2.2, 2.6].map((f, i) => [mean > 9 ? 4 + i % 3 : i % 3 === 2 && mean > 5 ? 4 : 3, Math.max(5, Math.round(mean * f))]);
  const deeps = [1, 2, 0, 4, 0.5, 3, -0.5, 6];
  const found = [];
  for (let t = 0; t < TRIES; t++) {
    const [minLen, maxLen] = lens[t % lens.length];
    const level = Gen.make({
      id, seed: "bantik5/" + id + "/" + t, ch, size, shape, minLen, maxLen, dbl, seals, fill: 0.98, tries: 2,
      cross: shape ? 0.45 : Math.min(0.5, 0.15 + id * 0.01), calm: id <= 5 && !shape,
      deep: deeps[Math.floor(t / lens.length) % deeps.length], colors: id <= 2 ? 5 : 6,
    });
    const n = level.ribbons.length, st = Gen.stats(level);
    if (id === 1 && (n < 6 || n > 8) || id < 10 && n > 26) continue;
    if (Math.abs(n - want) > Math.max(2, want * 0.15) || st.fill < 0.96) continue;
    if (level.ribbons.filter(r => r.k === "d").length !== dbl || level.ribbons.filter(r => r.k === "s").length !== seals) continue;
    let res = Gen.solve(level, 6);
    if (!res.ok || Math.abs(Gen.hard(level, res) - target) > 30) continue;
    res = Gen.solve(level, 40); // близкие варианты меряем точнее
    const hard = Gen.hard(level, res), m = look(level);
    if (m.start < 2 || res.avgMoves < 1.8) continue; // иначе остаётся искать единственную ленту
    const cost = Math.abs(hard - target) + Math.abs(n - want) + m.same * 3 + m.pairs * 1.5 + (1 - st.fill) * 200 + m.straight / n * 3 - m.kinds * 0.25 - res.waves / n * 4;
    found.push({ cost, level, n, hard, target, res, st, m });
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

// Цена соседства: спад внутри главы и скачок дорогие, слишком разное число стрелок нельзя
function step(a, b, start) {
  const k = Math.max(a.n, b.n) / Math.min(a.n, b.n);
  if (start) return b.n < a.n && b.hard < a.hard * 0.9 ? 0 : Infinity;
  if (k > 1.6) return Infinity;
  const up = b.hard - a.hard;
  return Math.max(0, -up) * 2 + (up > 8 ? Math.max(0, up - a.hard * 0.3) * 3 : 0);
}
// Из вариантов складываем самую дешёвую цепочку
function chain(all) {
  all.forEach((list, i) => {
    if (!list.length) throw new Error("Уровень " + (i + 1) + " (" + PLAN[i].form + "): подходящего варианта нет");
    for (const b of list) {
      b.sum = i ? Infinity : b.cost;
      for (const a of i ? all[i - 1] : []) {
        const sum = a.sum + b.cost + step(a, b, i % 10 === 0);
        if (sum < b.sum) { b.sum = sum; b.from = a; }
      }
    }
    if (list.every(b => b.sum === Infinity)) throw new Error("Уровень " + (i + 1) + ": не встаёт в цепочку");
  });
  const out = [];
  for (let b = all[all.length - 1].reduce((x, y) => (y.sum < x.sum ? y : x)); b; b = b.from) out.unshift(b);
  return out;
}

function write(best) {
  best.forEach((b, i) => console.log(String(i + 1).padStart(2), (b.level.shape || b.level.size.join("x")).padEnd(9), "стрелок", b.n, "план", PLAN[i].want, "цель", b.target.toFixed(0), "вышло", b.hard.toFixed(1),
    "волн", b.res.waves, "ходов", b.res.avgMoves, "заполнено", b.st.fill.toFixed(3), "переходов", b.st.cross.toFixed(2), "соседи одного оттенка", b.m.same, "коротышек", b.m.pairs));
  // Клетка в файле это четыре знака: x, y, z в системе 36 и сторона. Так файл вдвое меньше.
  const pack = L => JSON.stringify({ ...L, ribbons: L.ribbons.map(r => ({ ...r, p: r.p.map(q => q.map(v => v.toString(36)).join("")).join("") })) });
  fs.writeFileSync(path.join(__dirname, "..", "game", "levels.js"),
    "// 60 уровней, 6 глав по 10. Файл собран командой node tools/build-levels.js, руками не править.\n" +
    "// p: клетки стрелки от хвоста к наконечнику, по четыре знака (x, y, z в системе 36, сторона). При загрузке становятся массивами.\n" +
    "(function (root) {\n\"use strict\";\nconst BT = (root.BT = root.BT || {});\nBT.LEVELS = [\n" + best.map(b => "  " + pack(b.level)).join(",\n") +
    "\n];\nfor (const L of BT.LEVELS) for (const r of L.ribbons) r.p = r.p.match(/.{4}/g).map(q => [...q].map(v => parseInt(v, 36)));\n" +
    "if (typeof module !== \"undefined\" && module.exports) module.exports = BT.LEVELS;\n" +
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
      const none = all.map((l, i) => (l.length ? "" : i + 1 + " " + PLAN[i].form)).filter(Boolean);
      if (none.length) console.log("Нет вариантов: " + none.join(", "));
      write(chain(all));
      console.log("levels.js готов за", ((Date.now() - t0) / 1000).toFixed(0), "с");
    });
    give();
  }
}
