// Бесконечные подарки после готовых 60: node tools/check-endless.js [сколько] [с какого] [--rows]
// Правила и геометрия из check.js, там же план замков и вертушек (planNext). Каждый уровень собирается дважды: второй раз с пустым запасом и в обратном порядке.
// Долго: пускать частями одновременно, например «100 61», «100 161», «100 261».
"use strict";
const C = require("./check.js");

const t0 = performance.now(), errors = [];
const [N, asked] = C.rangeArgs(process.argv.slice(2).filter(a => !a.startsWith("--")), [100, 0]);
const LIMIT = 27000; // вторая сборка займёт примерно столько же
const rowsToo = process.argv.includes("--rows");

function main() {
  if (!C.prepare(errors, ["box", "engine", ...C.FIGURES, "gen", "levels", "endless"])) return C.finish(errors, "проверка не началась", t0);
  const ready = globalThis.BT.LEVELS.length, first = asked || ready + 1;
  if (ready !== 60) errors.push("levels.js: уровней " + ready + ", нужно 60");
  if (first <= ready) { errors.push("начинать нужно после " + ready); return C.finish(errors, "проверка не началась", t0); }

  const texts = new Map(), seen = new Map(), rows = [];
  let sum = 0, built = 0, worst = 0, worstId = 0;
  const build = n => {
    const t = performance.now(), L = globalThis.BT.levelAt(n), ms = performance.now() - t;
    sum += ms; built++;
    if (ms > worst) { worst = ms; worstId = n; }
    return L;
  };
  if (rowsToo) console.log("\n" + C.HEAD);
  for (let n = first; n < first + N; n++) {
    let L;
    // не укладываемся в минуту: останавливаемся и говорим, где
    if (performance.now() - t0 > LIMIT) { errors.push("за " + LIMIT / 1000 + " с дошли только до " + (n - 1) + ", запускайте частями поменьше"); break; }
    try { L = build(n); } catch (e) { errors.push(n + ": не собрался: " + e.message); continue; }
    texts.set(n, JSON.stringify(L));
    const { errors: e, stat: m } = C.verify(L, n), body = JSON.stringify(L && L.ribbons);
    if (seen.has(body)) e.push("повтор подарка " + seen.get(body));
    seen.set(body, n);
    e.forEach(t => errors.push(n + ": " + t));
    if (m) { rows.push({ id: n, m }); if (rowsToo) console.log(C.row(n, m)); }
  }

  // Повторяемость: файлы загружаются заново, запас пуст
  C.load("gen", "endless");
  for (const n of [...texts.keys()].reverse()) {
    try { if (JSON.stringify(build(n)) !== texts.get(n)) errors.push(n + ": вторая сборка дала другой уровень"); }
    catch (e) { errors.push(n + ": вторая сборка упала: " + e.message); }
  }

  console.log("\nПодарки " + first + ".." + (first + N - 1));
  C.summary(rows.map(r => r.m));
  // Средние по месту в десятке: видно, где лёгкие, а где трудные
  console.log("\n  место в десятке: лент, волн, ходов, сложность");
  for (let k = 0; k < 10; k++) {
    const g = rows.filter(r => (r.id - ready - 1) % 10 === k).map(r => r.m), av = f => (g.reduce((a, m) => a + f(m), 0) / g.length).toFixed(1).padStart(7);
    if (g.length) console.log("  " + String(k + 1).padStart(15) + ":" + av(m => m.n) + av(m => m.waves) + av(m => m.avg) + av(m => m.hard));
  }
  const got = f => rows.reduce((a, r) => a + r.m[f], 0);
  console.log("Замков " + got("l") + ", вертушек " + got("t") + ", уровней с ними " + rows.filter(r => r.m.l || r.m.t).length + " из " + rows.length);
  errors.push(...C.planNext(rows));
  C.shapesUsed(rows);
  C.warnSame(rows);
  if (built) console.log("Сборка: среднее " + (sum / built).toFixed(0) + " мс, худшее " + worst.toFixed(0) + " мс (подарок " + worstId + ")");
  C.finish(errors, "подарков " + rows.length + " из " + N + ", собраны дважды " + texts.size, t0);
}
main();
