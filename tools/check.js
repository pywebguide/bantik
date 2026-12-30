// Независимая проверка уровней: node tools/check.js [--show]
// Правила здесь написаны заново по CONTRACT.md, решатель из gen.js только сверяется с ними.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const dir = path.join(__dirname, "..");
const errors = [];
const fail = (id, text) => errors.push(id + ": " + text);

// Загружаем как браузер: обычные скрипты и общий window.BT. Math.random под запретом.
const box = { console };
box.window = box;
vm.createContext(box);
vm.runInContext('Math.random = () => { throw new Error("Math.random запрещён"); };', box);
for (const f of ["gen.js", "levels.js", "engine.js"]) {
  const p = path.join(dir, f);
  if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, "utf8"), box, { filename: f });
}
const BT = box.BT;

const CHECKS_DAILY = 400, FIRST_DAY = Date.UTC(2026, 11, 30);

function endClear(cells, L, tip, back, self) {
  const sx = tip[0] - back[0], sy = tip[1] - back[1];
  let [x, y] = [tip[0] + sx, tip[1] + sy];
  for (; x > -1 && y > -1 && x < L.w && y < L.h; x += sx, y += sy) {
    const who = cells.get(x + ":" + y);
    if (who !== undefined && (self === undefined || who === self)) return false;
  }
  return true;
}

// Состояние поля: что можно снять сейчас
function state(L) {
  const cells = new Map(), alive = new Set();
  L.ribbons.forEach((r, i) => { alive.add(i); r.p.forEach(q => cells.set(q[0] + ":" + q[1], i)); });
  const st = {
    alive, gone: 0,
    ready(i) {
      const r = L.ribbons[i], z = r.p.length - 1;
      if (r.k === "s" && st.gone < r.seal) return false;
      return endClear(cells, L, r.p[z], r.p[z - 1]) || (r.k === "d" && endClear(cells, L, r.p[0], r.p[1]));
    },
    take(i) { alive.delete(i); st.gone++; L.ribbons[i].p.forEach(q => cells.delete(q[0] + ":" + q[1])); },
    moves(except) { return [...alive].filter(i => i !== except && st.ready(i)); },
  };
  return st;
}
// Сколько лент снимется, если одну не трогать
function clearedWithout(L, except) {
  const st = state(L);
  for (let m; (m = st.moves(except)).length;) m.forEach(i => st.take(i));
  return st.gone;
}

function check(L, id, ch) {
  const before = errors.length, bad = t => fail(id, t);
  if (!L || typeof L !== "object") { bad("уровня нет"); return null; }
  if (L.id !== id) bad("id " + L.id);
  if (ch === null ? !(Number.isInteger(L.ch) && L.ch >= 0 && L.ch <= 5) : L.ch !== ch) bad("глава " + L.ch);
  if (!Number.isInteger(L.w) || !Number.isInteger(L.h) || L.w < 2 || L.h < 2 || L.w > 11 || L.h > 15) bad("размер " + L.w + "x" + L.h);
  if (L.mask !== null && !(Array.isArray(L.mask) && L.mask.length === L.h && L.mask.every(s => typeof s === "string" && s.length === L.w && /^[#.]+$/.test(s)))) bad("маска");
  if (!Array.isArray(L.ribbons) || !L.ribbons.length) { bad("нет лент"); return null; }
  if (errors.length > before) return null;

  const inBox = (x, y) => x >= 0 && y >= 0 && x < L.w && y < L.h && (!L.mask || L.mask[y][x] === "#");
  const owner = new Map();
  L.ribbons.forEach((r, i) => {
    const name = "лента " + i + " ";
    if (!Number.isInteger(r.c) || r.c < 0 || r.c > 5) bad(name + "цвет " + r.c);
    if (r.k !== undefined && !["n", "d", "s"].includes(r.k)) bad(name + "вид " + r.k);
    if (r.k === "s" ? !(Number.isInteger(r.seal) && r.seal >= 1 && r.seal < L.ribbons.length) : r.seal !== undefined) bad(name + "сургуч " + r.seal);
    if (!Array.isArray(r.p) || r.p.length < 2) { bad(name + "короче 2"); return; }
    r.p.forEach((q, j) => {
      if (!Array.isArray(q) || q.length !== 2 || !q.every(Number.isInteger)) { bad(name + "точка " + j); return; }
      if (!inBox(q[0], q[1])) bad(name + "вне коробки " + q);
      const key = q[0] + ":" + q[1];
      if (owner.has(key)) bad(name + "пересекает ленту " + owner.get(key) + " в " + key);
      owner.set(key, i);
      if (j && Math.abs(q[0] - r.p[j - 1][0]) + Math.abs(q[1] - r.p[j - 1][1]) !== 1) bad(name + "разрыв у точки " + j);
    });
  });
  if (errors.length > before) return null;

  L.ribbons.forEach((r, i) => {
    const z = r.p.length - 1;
    const endOk = endClear(owner, L, r.p[z], r.p[z - 1], i), startOk = endClear(owner, L, r.p[0], r.p[1], i);
    if (!endOk) bad("лента " + i + " упирается в себя");
    if (r.k === "d" && !endOk && !startOk) bad("двусторонняя " + i + " не уходит ни с одного конца");
    if (r.k === "s" && clearedWithout(L, i) < r.seal) bad("сургуч " + i + " недостижим");
  });

  // проходимость и волны
  const st = state(L), first = st.moves().length;
  let waves = 0;
  for (let m; (m = st.moves()).length; waves++) m.forEach(i => st.take(i));
  if (st.alive.size) bad("не проходится, осталось " + st.alive.size);

  // порядок из Gen.solve должен работать и здесь
  const res = BT.Gen.solve(L), again = state(L);
  if (!res.ok || res.waves !== waves) bad("Gen.solve расходится: ok " + res.ok + ", волн " + res.waves + " против " + waves);
  for (const i of res.order) { if (!again.alive.has(i) || !again.ready(i)) { bad("порядок Gen.solve неверен"); break; } again.take(i); }
  if (again.alive.size) bad("порядок Gen.solve неполный");

  // игра движком: последняя доступная лента, без промахов
  if (BT.Engine) {
    const game = new BT.Engine.Game(L);
    for (let go = true; go && !game.won;) {
      go = false;
      for (let i = L.ribbons.length - 1; i >= 0; i--) if (game.probe(i).type === "go") { game.tap(i); go = true; break; }
    }
    if (!game.won) bad("движок не доходит до конца");
  }

  // среднее число ходов по своим прохождениям: у 60 уровней точнее, там важен порядок
  let sum = 0, steps = 0, s = 12345;
  for (let k = 0; k < (ch === null ? 20 : 300); k++) {
    const play = state(L);
    for (let m; (m = play.moves()).length;) {
      sum += m.length; steps++;
      s = (s * 1103515245 + 12345) % 2147483648;
      play.take(m[Math.floor(s / 2147483648 * m.length)]);
    }
  }
  const n = L.ribbons.length, avg = sum / steps;
  let area = 0, empty = 0, holes = 0;
  const same = new Set();
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
    if (!inBox(x, y)) continue;
    area++;
    const near = [[x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1]].filter(q => inBox(q[0], q[1])).map(q => owner.get(q[0] + ":" + q[1]));
    const me = owner.get(x + ":" + y);
    if (me === undefined) { empty++; if (near.every(v => v !== undefined)) holes++; continue; }
    for (const v of near) if (v !== undefined && v > me && L.ribbons[v].c === L.ribbons[me].c) same.add(me + "-" + v);
  }
  if (empty / area > 0.15) bad("заполнено только " + Math.round(100 - empty / area * 100) + " %");
  return {
    n, waves, avg, first, holes, same: same.size, fill: 100 - empty / area * 100,
    d: L.ribbons.filter(r => r.k === "d").length, s: L.ribbons.filter(r => r.k === "s").length,
    hard: n * Math.log2((n + 1) / 2 / avg) + waves,
  };
}

// ---------- 60 уровней ----------
const LV = BT.LEVELS || [];
if (LV.length !== 60) fail("levels.js", "уровней " + LV.length + ", нужно 60");
const pad = (v, k) => String(v).padStart(k);
console.log("  ур гл  поле форма лент волн ходов старт двуст сург запол дыр цвет сложность");
let prev = null;
const seenLevels = new Set(), perCh = [0, 0, 0, 0, 0, 0];
LV.forEach((L, i) => {
  const id = i + 1, ch = Math.floor(i / 10), m = check(L, id, ch);
  if (!m) { prev = null; return; }
  const body = JSON.stringify(L.ribbons);
  if (seenLevels.has(body)) fail(id, "повтор другого уровня");
  seenLevels.add(body);
  if (L.mask) perCh[ch]++;
  if (m.d && ch < 1) fail(id, "двусторонняя раньше главы 2");
  if (m.s && ch < 2) fail(id, "сургуч раньше главы 3");
  if (id === 11 && !m.d) fail(id, "глава 2 начинается без двусторонней");
  if (id === 21 && !m.s) fail(id, "глава 3 начинается без сургуча");
  if (id === 1 && (m.n < 4 || m.n > 5)) fail(id, "на первом уровне лент " + m.n);
  if (prev && id % 10 !== 1 && m.hard < prev.hard) fail(id, "легче предыдущего внутри главы");
  if (prev && id % 10 === 1 && (m.hard >= prev.hard || m.hard < prev.hard * 0.75)) fail(id, "начало главы должно быть чуть легче конца прошлой");
  prev = m;
  console.log(pad(id, 4), pad(ch + 1, 2), pad(L.w + "x" + L.h, 5), pad(L.mask ? "да" : "", 5), pad(m.n, 4), pad(m.waves, 4), pad(m.avg.toFixed(2), 5),
    pad(m.first, 5), pad(m.d, 5), pad(m.s, 4), pad(m.fill.toFixed(0) + "%", 5), pad(m.holes, 3), pad(m.same, 4), pad(m.hard.toFixed(1), 9));
  if (process.argv.includes("--show")) show(L);
});
perCh.forEach((k, c) => { if (k < 3 || k > 4) fail("глава " + (c + 1), "уровней с формой " + k); });

function show(L) {
  const ab = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const g = Array.from({ length: L.h }, (_, y) => Array.from({ length: L.w }, (_, x) => (L.mask && L.mask[y][x] === "." ? " " : "·")));
  L.ribbons.forEach((r, i) => r.p.forEach(q => { g[q[1]][q[0]] = ab[i % ab.length]; }));
  console.log(g.map(r => "        " + r.join(" ")).join("\n"));
}

// ---------- ежедневные ----------
const times = [], stat = [], days = new Set();
for (let i = 0; i < CHECKS_DAILY; i++) {
  const date = new Date(FIRST_DAY + i * 864e5).toISOString().slice(0, 10), id = "d-" + date;
  const t = process.hrtime.bigint();
  let L = null;
  try { L = BT.Gen.daily(date); } catch (e) { fail(id, e.message); }
  times.push(Number(process.hrtime.bigint() - t) / 1e6);
  const m = check(L, id, null);
  if (m) stat.push(m);
  const text = JSON.stringify(L);
  if (text !== JSON.stringify(BT.Gen.daily(date))) fail(id, "второй вызов дал другой уровень");
  const body = L && JSON.stringify(L.ribbons);
  if (days.has(body)) fail(id, "повтор другого дня");
  days.add(body);
}
const slow = Math.max(...times);
if (slow > 150) fail("ежедневные", "генерация до " + slow.toFixed(0) + " мс, можно 150");
const span = f => { const v = stat.map(f); return Math.min(...v).toFixed(1) + ".." + Math.max(...v).toFixed(1) + ", среднее " + (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1); };
console.log("\nЕжедневные: " + stat.length + " из " + CHECKS_DAILY + " проверены");
if (stat.length) {
  console.log("  лент " + span(m => m.n) + "\n  волн " + span(m => m.waves) + "\n  ходов " + span(m => m.avg) + "\n  сложность " + span(m => m.hard) + "\n  заполнение % " + span(m => m.fill));
}
console.log("  время: среднее " + (times.reduce((a, b) => a + b, 0) / times.length).toFixed(1) + " мс, худшее " + slow.toFixed(1) + " мс");

console.log(errors.length ? "\nОШИБОК: " + errors.length + "\n" + errors.slice(0, 60).join("\n") : "\nОШИБОК: 0. Все " + LV.length + " уровней и " + stat.length + " ежедневных в порядке.");
process.exitCode = errors.length ? 1 : 0;
