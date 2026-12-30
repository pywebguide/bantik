// Бесконечные подарки: каждый проходится правилами игры, повторяется по номеру, собирается быстро.
// Запуск: node tools/check-endless.js [сколько]
globalThis.window = globalThis;
for (const f of ["gen", "levels", "endless", "engine"]) require("../" + f + ".js");
const { Game } = BT.Engine, N = Number(process.argv[2]) || 500, first = BT.LEVELS.length + 1;
let bad = 0, worst = 0, holes = 0; const rows = {}, same = new Set();
for (let n = first; n < first + N; n++) {
  const t = performance.now(), l = BT.levelAt(n), ms = performance.now() - t;
  worst = Math.max(worst, ms);
  const text = JSON.stringify(l);
  if (same.has(text.replace(/"id":\d+/, ""))) { bad++; console.log("повтор", n); }
  same.add(text.replace(/"id":\d+/, ""));
  const cells = new Set(); let err = "";
  for (const r of l.ribbons) r.p.forEach(([x, y], i) => {
    if (x < 0 || y < 0 || x >= l.w || y >= l.h || cells.has(x + "," + y) || (l.mask && l.mask[y][x] !== "#")) err = "клетка " + x + "," + y;
    if (i && Math.abs(x - r.p[i - 1][0]) + Math.abs(y - r.p[i - 1][1]) !== 1) err = "разрыв ленты";
    cells.add(x + "," + y);
  });
  const g = new Game(l); let waves = 0;
  for (;;) { const go = g.ribbons.filter(r => g.probe(r.i).type === "go"); if (!go.length) break; waves++; go.forEach(r => g.tap(r.i)); }
  if (!g.won) err = "не проходится";
  if (l.w > 14 || l.h > 20) err = "велик " + l.w + "x" + l.h;
  if (err) { bad++; console.log(n, err); }
  const k = (n - first) % 10; (rows[k] = rows[k] || []).push([l.ribbons.length, waves]);
}
const av = (a, i) => (a.reduce((s, x) => s + x[i], 0) / a.length).toFixed(1);
for (const k in rows) console.log("шаг", +k + 1, "лент", av(rows[k], 0), "волн", av(rows[k], 1));
console.log("проверено", N, "сбоев", bad, "дольше всего собирался", worst.toFixed(0) + " мс");
process.exit(bad ? 1 : 0);
