// Независимая проверка уровней на объёмной коробке.
//   node tools/check.js [all|levels|daily] [с какого] [сколько] [--rows]
// По умолчанию все BT.LEVELS и 200 ежедневных. --rows печатает строку на каждый ежедневный.
// Своя геометрия и свой решатель: Box.step, Box.between, Box.ray и Gen.solve здесь только сверяются, ответы берутся не из них.
"use strict";
const path = require("path");
const ROOT = path.join(__dirname, "..");
const DAYS = 200, FIRST_DAY = Date.UTC(2026, 11, 30), ORDERS = 20, MIN_FILL = 0.9;

// ---------- загрузка ----------
globalThis.window = globalThis;
// Уровни обязаны зависеть только от номера или даты
Math.random = () => { throw new Error("Math.random запрещён"); };
function load(...names) {
  for (const f of names) {
    const file = path.join(ROOT, f + ".js");
    delete require.cache[file];
    require(file);
  }
  return globalThis.BT;
}
let seed = 1;
const random = n => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return Math.floor(seed / 0x80000000 * n); };

// ---------- поверхность: клетка это точка в пространстве ----------
// Координаты удвоены: центр кубика 2x плюс нормаль. Клетки одной стороны соседние на расстоянии 2,
// через ребро на расстоянии корень из 2 (кубик тот же, нормали перпендикулярны).
const NORMAL = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const at = P => ((P[0] + 2) * 64 + P[1] + 2) * 64 + P[2] + 2;
const point = c => add([2 * c[0], 2 * c[1], 2 * c[2]], NORMAL[c[3]]);

const surfaces = new Map();
function surface(size) {
  const name = size.join("x");
  if (surfaces.has(name)) return surfaces.get(name);
  const list = [], byPoint = new Map();
  const solid = q => q.every((v, i) => v >= 0 && v < size[i]);
  for (let x = 0; x < size[0]; x++) for (let y = 0; y < size[1]; y++) for (let z = 0; z < size[2]; z++) {
    NORMAL.forEach((v, n) => {
      if (solid(add([x, y, z], v))) return; // снаружи сосед-кубик, грань не видна
      const cell = { id: list.length, c: [x, y, z, n], P: point([x, y, z, n]), n };
      list.push(cell);
      byPoint.set(at(cell.P), cell);
    });
  }
  const S = { size, list, find: c => byPoint.get(at(point(c))), atPoint: P => byPoint.get(at(P)) };
  for (const cell of list) {
    cell.near = [];
    for (const v of NORMAL) {
      if (dot(v, NORMAL[cell.n])) continue;
      const flat = S.atPoint(add(cell.P, v, 2));
      const over = S.atPoint(add(add(cell.P, NORMAL[cell.n], -1), v));
      cell.near.push(flat && flat.n === cell.n ? flat : over);
    }
  }
  surfaces.set(name, S);
  return S;
}
function adjacent(a, b) {
  const v = add(a.P, b.P, -1), far = dot(v, v);
  return far === 2 || (far === 4 && a.n === b.n);
}
// Куда смотрит наконечник: путь от прошлой клетки, прижатый к плоскости стороны
function heading(head, prev) {
  const N = NORMAL[head.n], v = add(head.P, prev.P, -1), w = add(v, N, -dot(v, N));
  return w.map(Math.sign);
}
function rayOf(S, head, dir) {
  const out = [];
  for (let P = add(head.P, dir, 2), q; (q = S.atPoint(P)) && q.n === head.n; P = add(P, dir, 2)) out.push(q);
  return out;
}

// ---------- сверка box.js со своей геометрией ----------
const boxSeen = new Set();
function crossCheckBox(size, pairs) {
  const name = size.join("x"), out = [], Box = globalThis.BT.Box;
  if (boxSeen.has(name)) return out;
  boxSeen.add(name);
  const S = surface(size), show = c => "[" + c + "]";
  const bad = t => { if (out.length < 5) out.push("box.js " + name + ": " + t); };
  const cells = Box.cells(size), text = l => l.map(String).sort().join(" ");
  if (text(cells) !== text(S.list.map(q => q.c))) bad("cells: " + cells.length + " клеток против " + S.list.length);
  if (new Set(S.list.map(q => Box.key(q.c))).size !== S.list.length) bad("key повторяется у разных клеток");
  for (const a of S.list) {
    const dirs = Box.around(a.n);
    if (dirs.length !== 4 || dirs.some(d => dot(Box.DIR[d], NORMAL[a.n]))) bad("around(" + a.n + ") = " + dirs);
    const got = new Set();
    for (const d of dirs) {
      const v = NORMAL[d], flat = S.atPoint(add(a.P, v, 2)), same = flat && flat.n === a.n;
      const want = same ? flat : S.atPoint(add(add(a.P, NORMAL[a.n], -1), v));
      const wantDir = same ? v : NORMAL[a.n].map(k => -k);
      const s = Box.step(size, a.c, d);
      got.add(String(s.c));
      if (String(s.c) !== String(want.c) || NORMAL[s.d].some((k, i) => k + 0 !== wantDir[i] + 0)) bad("step " + show(a.c) + " " + d + " = " + show(s.c) + " и дальше " + s.d + ", нужно " + show(want.c) + " и дальше " + NORMAL.findIndex(k => k.every((q, i) => q + 0 === wantDir[i] + 0)));
      const ray = Box.ray(size, a.c, d), mine = rayOf(S, a, v).map(q => q.c);
      if (ray.map(String).join() !== mine.map(String).join()) bad("ray " + show(a.c) + " " + d + ": " + ray.length + " клеток против " + mine.length);
      // рисунок стороны: шаг вправо на поле это шаг вправо по клеткам
      if (Box.flat && same) {
        const p = Box.flat(size, a.c), q = Box.flat(size, want.c), f = Box.flatDir(a.n, d);
        if (q[0] - p[0] !== f[0] || q[1] - p[1] !== f[1]) bad("flat и flatDir расходятся в " + show(a.c) + " " + d);
      }
    }
    if (got.size !== 4) bad("у " + show(a.c) + " не четыре разных соседа");
    for (const b of pairs ? S.list : a.near) {
      const d = Box.between(size, a.c, b.c), yes = a !== b && adjacent(a, b);
      if ((d >= 0) !== yes) { bad("between " + show(a.c) + " " + show(b.c) + " = " + d + ", а соседние: " + yes); continue; }
      if (!yes) continue;
      // наконечник a, прошлая клетка b: Engine летит в сторону between ^ 1
      const h = heading(a, b);
      if (NORMAL[d ^ 1].some((k, i) => k !== h[i])) bad("направление от " + show(b.c) + " к " + show(a.c) + ": " + (d ^ 1) + ", нужно " + h);
    }
  }
  return out;
}
// Все коробки до 5x5x5 и несколько больших
function crossCheckAll() {
  const out = [];
  let boxes = 0, cells = 0;
  const run = s => { boxes++; cells += surface(s).list.length; out.push(...crossCheckBox(s, true)); };
  for (let a = 1; a <= 5; a++) for (let b = 1; b <= 5; b++) for (let c = 1; c <= 5; c++) run([a, b, c]);
  for (const s of [[8, 6, 7], [9, 3, 2], [2, 11, 5], [16, 1, 4], [4, 16, 3], [3, 4, 16]]) run(s);
  return { out, boxes, cells };
}

// ---------- решатель ----------
class Field {
  constructor(L) {
    const S = surface(L.size), n = L.ribbons.length;
    const owner = this.owner = new Int32Array(S.list.length).fill(-1);
    this.L = L; this.S = S; this.n = n;
    this.body = L.ribbons.map((r, i) => r.p.map(c => { const q = S.find(c); owner[q.id] = i; return q; }));
    // ends[i]: у каждого наконечника направление, луч и кто на нём лежит
    this.ends = this.body.map((b, i) => {
      const z = b.length - 1, tips = [[b[z], b[z - 1]]];
      if (L.ribbons[i].k === "d") tips.push([b[0], b[1]]);
      return tips.map(([head, prev]) => {
        const dir = heading(head, prev), way = rayOf(S, head, dir).map(q => owner[q.id]);
        return { dir, way, by: [...new Set(way.filter(o => o >= 0))] };
      });
    });
    this.holds = this.body.map(() => []); // holds[i]: каким концам мешает лента i
    this.ends.forEach((es, i) => es.forEach((e, k) => e.by.forEach(o => this.holds[o].push([i, k]))));
    this.reset();
  }
  reset() {
    this.gone = new Uint8Array(this.n);
    this.removed = 0;
    this.wait = this.ends.map(es => es.map(e => e.by.length));
    return this;
  }
  seal(i) { const r = this.L.ribbons[i]; return r.k === "s" ? Math.max(0, r.seal - this.removed) : 0; }
  ready(i) { return !this.gone[i] && !this.seal(i) && this.wait[i].some(k => k === 0); }
  moves(except = -1) { const m = []; for (let i = 0; i < this.n; i++) if (i !== except && this.ready(i)) m.push(i); return m; }
  take(i) { this.gone[i] = 1; this.removed++; for (const [o, k] of this.holds[i]) this.wait[o][k]--; }
  // Жадный проход: за волну снимаем всё доступное. except не трогаем.
  greedy(except) {
    this.reset();
    let waves = 0;
    for (let m; (m = this.moves(except)).length; waves++) m.forEach(i => this.take(i));
    return waves;
  }
}

// ---------- проверка одного уровня ----------
// Возвращает { errors, stat }. id: какой номер должен быть (undefined, если любой).
function verify(L, id) {
  const errors = [], bad = t => errors.push(t), end = stat => ({ errors, stat: stat || null });
  if (!L || typeof L !== "object") { bad("уровня нет"); return end(); }
  if (id !== undefined ? L.id !== id : L.id === undefined || L.id === "") bad("id " + L.id);
  if (!Number.isInteger(L.ch) || L.ch < 0 || L.ch > 5) bad("глава " + L.ch);
  // больше 16 нельзя: Box.key хранит координату в четырёх битах
  if (!Array.isArray(L.size) || L.size.length !== 3 || !L.size.every(v => Number.isInteger(v) && v >= 1 && v <= 16)) { bad("размер " + L.size); return end(); }
  if (!Array.isArray(L.ribbons) || !L.ribbons.length) { bad("нет лент"); return end(); }

  const S = surface(L.size), owner = new Map(), n = L.ribbons.length;
  let broken = false; // с такими лентами играть нельзя
  const stop = t => { bad(t); broken = true; };
  L.ribbons.forEach((r, i) => {
    const name = "лента " + i + ": ";
    if (!r || typeof r !== "object") { stop(name + "не объект"); return; }
    if (!Number.isInteger(r.c) || r.c < 0 || r.c > 5) bad(name + "оттенок " + r.c);
    if (r.k !== undefined && r.k !== "d" && r.k !== "s") bad(name + "вид " + r.k);
    if (r.k === "s" ? !(Number.isInteger(r.seal) && r.seal >= 1) : r.seal !== undefined) bad(name + "сургуч " + r.seal + " у вида " + r.k);
    if (!Array.isArray(r.p) || r.p.length < 2) { stop(name + "короче 2"); return; }
    let prev = null;
    r.p.forEach((c, j) => {
      if (!Array.isArray(c) || c.length !== 4 || !c.every(Number.isInteger) || c[3] < 0 || c[3] > 5) { stop(name + "клетка " + j + " записана неверно: " + JSON.stringify(c)); prev = null; return; }
      if (c.slice(0, 3).some((v, a) => v < 0 || v >= L.size[a])) { stop(name + "вне коробки [" + c + "]"); prev = null; return; }
      const q = S.find(c);
      if (!q || q.n !== c[3]) { stop(name + "клетка [" + c + "] не на поверхности своей стороны"); prev = null; return; }
      if (owner.has(q)) stop(name + "наложение на ленту " + owner.get(q) + " в [" + c + "]");
      owner.set(q, i);
      if (prev && !adjacent(prev, q)) stop(name + "разрыв между [" + prev.c + "] и [" + c + "]");
      prev = q;
    });
  });
  if (broken) return end();
  if (globalThis.BT.Box) crossCheckBox(L.size, false).forEach(bad);

  const F = new Field(L);
  F.ends.forEach((es, i) => es.forEach((e, k) => { if (e.by.includes(i)) bad("лента " + i + ": лежит на своём луче" + (k ? " (начало)" : "")); }));
  L.ribbons.forEach((r, i) => {
    if (r.k !== "s") return;
    F.greedy(i);
    if (F.removed < r.seal) bad("лента " + i + ": сургуч " + r.seal + " недостижим, без неё снимается " + F.removed);
  });
  const waves = F.greedy();
  const solved = F.removed === n;
  if (!solved) bad("тупик: не снять " + (n - F.removed) + " из " + n + " (" + [...F.gone].map((g, i) => (g ? -1 : i)).filter(i => i >= 0).slice(0, 8) + ")");

  // Случайные порядки через движок. В первом сверяем каждый ответ probe.
  let sum = 0, steps = 0;
  const Game = globalThis.BT.Engine.Game;
  seed = 12345;
  for (let k = 0; k < ORDERS && errors.length < 20; k++) {
    F.reset();
    const g = new Game(L), before = errors.length;
    for (let m = F.moves(); m.length; ) {
      sum += m.length; steps++;
      if (k === 0) compare(F, g, m, bad);
      const i = m[random(m.length)], res = g.tap(i);
      if (res.type !== "go") { bad("движок не пускает ленту " + i + " после " + F.removed + " снятых: " + res.type); break; }
      F.take(i);
      const next = F.moves();
      if (m.some(o => o !== i && !next.includes(o))) bad("снятие ленты " + i + " закрыло путь другой");
      m = next;
    }
    if (errors.length > before) break;
    if (solved && (!g.won || g.left !== 0 || g.mistakes !== 0 || g.lives !== globalThis.BT.Engine.LIVES)) bad("движок: порядок " + k + " не доведён до чистой победы");
    if (!solved && (g.won || g.hint() !== -1)) bad("движок видит ход там, где тупик");
  }

  // Заполнение и соседи одного оттенка
  let filled = 0;
  const same = new Set();
  for (const q of S.list) {
    const me = F.owner[q.id];
    if (me < 0) continue;
    filled++;
    for (const b of q.near) {
      const o = F.owner[b.id];
      if (o > me && L.ribbons[o].c === L.ribbons[me].c) same.add(me + "-" + o);
    }
  }
  const fill = filled / S.list.length;
  if (fill < MIN_FILL) bad("заполнено " + (fill * 100).toFixed(1) + "%, нужно " + MIN_FILL * 100 + "%");
  const avg = steps ? sum / steps : 0;
  return end({
    size: L.size.join("x"), ch: L.ch, n, fill: fill * 100, waves, avg, same: same.size,
    edge: F.body.filter(b => b.some(q => q.n !== b[0].n)).length / n * 100,
    d: L.ribbons.filter(r => r.k === "d").length, s: L.ribbons.filter(r => r.k === "s").length,
    // Чем меньше ходов открыто при том же числе лент, тем труднее
    hard: avg ? Math.max(0, n * Math.log2((n + 1) / 2 / avg)) + waves : 0,
  });
}

// Каждый ответ probe и подсказка против своего решателя
function compare(F, g, moves, bad) {
  const DIR = globalThis.BT.Box.DIR, can = new Set(moves);
  for (let i = 0; i < F.n; i++) {
    const res = g.probe(i), seal = F.seal(i);
    const want = F.gone[i] ? "none" : seal ? "sealed" : can.has(i) ? "go" : "blocked";
    const here = "движок, лента " + i + " после " + F.removed + " снятых: ";
    if (res.type !== want) { bad(here + res.type + ", а должно быть " + want); continue; }
    if (want === "sealed" && res.left !== seal) bad(here + "под сургучом ещё " + res.left + ", а должно быть " + seal);
    if (want !== "go" && want !== "blocked") continue;
    const e = F.ends[i][res.fromStart ? 1 : 0];
    const stop = e ? e.way.findIndex(o => o >= 0 && !F.gone[o]) : -2;
    const free = stop < 0 ? e && e.way.length : stop, by = stop < 0 ? -1 : e.way[stop];
    if (!e || res.free !== free || res.blocker !== by || (want === "go") !== (stop === -1) || String(DIR[res.d]) !== String(e.dir)) {
      bad(here + "сторона " + res.d + ", свободно " + res.free + ", мешает " + res.blocker + ", а должно быть " + (e && e.dir) + ", " + free + ", " + by);
    }
  }
  if (F.removed % 10 === 0) {
    const h = g.hint();
    if (!can.has(h)) bad("движок: подсказка на недоступную ленту " + h);
  }
}

// Жизни, сургуч и проигрыш на крошечном уровне: B мешает A, C под сургучом
function engineRules() {
  const out = [], { Game, LIVES } = globalThis.BT.Engine;
  const t = (name, ok) => { if (!ok) out.push("движок: " + name); };
  const L = { id: 1, ch: 0, size: [4, 2, 2], ribbons: [
    { c: 0, p: [[0, 1, 0, 2], [1, 1, 0, 2]] },
    { c: 1, p: [[3, 1, 0, 2], [3, 1, 1, 2]] },
    { c: 2, p: [[0, 1, 1, 4], [0, 0, 1, 4]], k: "s", seal: 2 }] };
  let g = new Game(L);
  t("жизней должно быть 5", LIVES === 5 && g.lives === 5);
  t("сургуч держит и жизнь не тратит", g.tap(2).type === "sealed" && g.lives === 5);
  t("промах тратит одну жизнь", g.tap(0).type === "blocked" && g.lives === 4 && g.left === 3);
  t("порядок 1, 0, 2 выигрывает", [1, 0, 2].every(i => g.tap(i).type === "go") && g.won && !g.lost);
  t("снятая лента не нажимается", g.tap(1).type === "none" && g.lives === 4);
  g = new Game(L);
  for (let k = 0; k < 5; k++) g.tap(0);
  t("пять промахов это проигрыш, дальше нажатия не работают", g.lost && g.lives === 0 && g.tap(1).type === "none");
  return out;
}

// ---------- таблица ----------
const pad = (v, k) => String(v).padStart(k);
const HEAD = pad("№", 12) + pad("гл", 4) + pad("размер", 9) + pad("лент", 6) + pad("запол", 8) + pad("волн", 6) + pad("ходов", 7) + pad("ребро", 7) + pad("двуст", 7) + pad("сург", 6) + pad("оттен", 7) + pad("сложн", 8);
const row = (id, m) => pad(id, 12) + pad(m.ch + 1, 4) + pad(m.size, 9) + pad(m.n, 6) + pad(m.fill.toFixed(1) + "%", 8) + pad(m.waves, 6) + pad(m.avg.toFixed(1), 7) +
  pad(m.edge.toFixed(0) + "%", 7) + pad(m.d, 7) + pad(m.s, 6) + pad(m.same, 7) + pad(m.hard.toFixed(1), 8);
// Скачок: больше чем на 35% и на 8 очков от прошлого уровня
function jump(prev, m) {
  if (!prev || Math.abs(m.hard - prev.hard) < 8 || Math.abs(m.hard - prev.hard) < prev.hard * 0.35) return "";
  return (m.hard > prev.hard ? "вверх" : "вниз") + " с " + prev.hard.toFixed(1) + " до " + m.hard.toFixed(1);
}
function summary(stats) {
  const span = (name, f, k = 1) => {
    const v = stats.map(f), mid = v.reduce((a, b) => a + b, 0) / v.length;
    console.log("  " + name.padEnd(16) + "от " + Math.min(...v).toFixed(k) + " до " + Math.max(...v).toFixed(k) + ", среднее " + mid.toFixed(1));
  };
  if (!stats.length) return;
  span("лент", m => m.n, 0); span("заполнение %", m => m.fill); span("волн", m => m.waves, 0);
  span("ходов", m => m.avg); span("через ребро %", m => m.edge); span("сложность", m => m.hard);
}
function warnSame(rows) {
  const w = rows.filter(r => r.m.same);
  if (w.length) console.log("Предупреждение: соседние ленты одного оттенка в " + w.length + " уровнях, пар " + w.reduce((a, r) => a + r.m.same, 0) + ": " + w.slice(0, 12).map(r => r.id + " (" + r.m.same + ")").join(", ") + (w.length > 12 ? " ..." : ""));
}
// Последние строки и код выхода одинаковые в обоих скриптах
function finish(errors, text, t0) {
  if (errors.length) console.log("\nОшибки:\n" + errors.slice(0, 80).map(e => "  " + e).join("\n") + (errors.length > 80 ? "\n  и ещё " + (errors.length - 80) : ""));
  console.log("\nИтого: " + text + ", ошибок " + errors.length + ", время " + ((performance.now() - t0) / 1000).toFixed(1) + " с");
  process.exitCode = errors.length ? 1 : 0;
}
// Общее начало: файлы игры, сверка геометрии и правил
function prepare(errors, names) {
  try { load(...names); } catch (e) { errors.push("загрузка: " + e.message); return false; }
  const g = crossCheckAll();
  errors.push(...g.out, ...engineRules());
  console.log("Геометрия box.js: коробок " + g.boxes + ", клеток " + g.cells + ", расхождений " + g.out.length);
  return true;
}
function rangeArgs(args, count) {
  const v = args.map(Number);
  if (v.some(k => !Number.isInteger(k) || k < 1)) { console.log("Итого: неверные параметры: " + args.join(" ") + ", ошибок 1"); process.exit(1); }
  return [v[0] || count[0], v[1] || count[1]];
}

function main() {
  const t0 = performance.now(), errors = [], args = process.argv.slice(2).filter(a => !a.startsWith("--"));
  const rowsToo = process.argv.includes("--rows");
  const what = ["all", "levels", "daily"].includes(args[0]) ? args.shift() : "all";
  const [from, count] = rangeArgs(args, [1, Infinity]);
  const fail = (id, list) => list.forEach(t => errors.push(id + ": " + t));
  if (!prepare(errors, ["box", "engine", "gen", "levels"])) return finish(errors, "проверка не началась", t0);
  const BT = globalThis.BT;
  let done = 0, days = 0;

  if (what !== "daily") {
    const LV = BT.LEVELS || [], seen = new Map(), rows = [], jumps = [];
    if (LV.length !== 60) errors.push("levels.js: уровней " + LV.length + ", нужно 60");
    console.log("\n" + HEAD);
    let prev = null;
    LV.forEach((L, k) => {
      const id = k + 1;
      if (id < from || id >= from + count) return;
      const { errors: e, stat: m } = verify(L, id), body = JSON.stringify(L && L.ribbons);
      done++;
      if (seen.has(body)) e.push("повтор уровня " + seen.get(body));
      seen.set(body, id);
      fail("уровень " + id, e);
      if (!m) { console.log(pad(id, 12) + "  не разобран"); prev = null; return; }
      const j = jump(prev, m);
      if (j) jumps.push("  уровень " + id + ": " + j);
      console.log(row(id, m) + (j ? "  скачок " + (m.hard > prev.hard ? "вверх" : "вниз") : "") + (e.length ? "  ОШИБКА" : ""));
      rows.push({ id, m });
      prev = m;
    });
    console.log(jumps.length ? "\nСкачки сложности:\n" + jumps.join("\n") : "\nСкачков сложности нет");
    warnSame(rows);
  }

  if (what !== "levels") {
    const rows = [], times = [], seen = new Map();
    if (rowsToo) console.log("\n" + HEAD);
    // без параметров 200 дней; второй раз собираем каждый десятый
    for (let k = from - 1; k < (count === Infinity ? DAYS : from - 1 + count); k++) {
      const date = new Date(FIRST_DAY + k * 864e5).toISOString().slice(0, 10);
      const t = performance.now();
      let L = null;
      days++;
      try { L = BT.Gen.daily(date); } catch (e) { fail(date, ["не собрался: " + e.message]); continue; }
      times.push(performance.now() - t);
      const text = JSON.stringify(L), { errors: e, stat: m } = verify(L), body = JSON.stringify(L && L.ribbons);
      if (seen.has(body)) e.push("повтор дня " + seen.get(body));
      seen.set(body, date);
      if (k % 10 === 0 && JSON.stringify(BT.Gen.daily(date)) !== text) e.push("второй вызов дал другой уровень");
      fail(date, e);
      if (m) { rows.push({ id: date, m }); if (rowsToo) console.log(row(date, m)); }
    }
    console.log("\nЕжедневные: " + days);
    summary(rows.map(r => r.m));
    if (times.length) console.log("  сборка          среднее " + (times.reduce((a, b) => a + b, 0) / times.length).toFixed(0) + " мс, худшее " + Math.max(...times).toFixed(0) + " мс");
    warnSame(rows);
  }
  if (!done && !days) errors.push("в этом диапазоне нечего проверять");
  finish(errors, "уровней " + done + ", ежедневных " + days, t0);
}

module.exports = { load, verify, surface, adjacent, crossCheckAll, engineRules, prepare, rangeArgs, finish, summary, warnSame, jump, row, HEAD };
if (require.main === module) main();
