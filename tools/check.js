// Независимая проверка уровней на коробках и фигурах из кубиков.
//   node tools/check.js [all|levels|daily|shapes|locks|figures] [с какого] [сколько] [--rows]
// shapes: только геометрия, фигуры и проверка самой проверки на испорченных уровнях (это же идёт в начале любого прогона).
// locks: уровни с замками и вертушками прямо из Gen.make (по умолчанию 200). figures: Gen.figure для каждой фигуры.
// По умолчанию все BT.LEVELS и 200 ежедневных. --rows печатает строку на каждый ежедневный, замковый и редкий.
// Долго: пускать частями одновременно, например «locks 1 50», «locks 51 50».
// Своя геометрия и свой решатель: Box.step, Box.between, Box.ray и Gen.solve здесь только сверяются, ответы берутся не из них.
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const DAYS = 200, FIRST_DAY = Date.UTC(2026, 11, 30), ORDERS = 20, MIN_FILL = 0.9, MIN_FILL_SHAPE = 0.85, MAX_SIDE = 16;

// ---------- загрузка ----------
globalThis.window = globalThis;
// Уровни обязаны зависеть только от номера или даты
Math.random = () => { throw new Error("Math.random запрещён"); };
function load(...names) {
  for (const f of names) {
    const file = path.join(ROOT, "game", f + ".js");
    if (["glyphs", "shapes2"].includes(f) && !fs.existsSync(file)) { console.log(f + ".js пока нет"); continue; }
    delete require.cache[file];
    require(file);
  }
  return globalThis.BT;
}
let seed = 1;
const random = n => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return Math.floor(seed / 0x80000000 * n); };

// ---------- поверхность: клетка это точка в пространстве ----------
// Координаты удвоены: центр кубика 2x плюс нормаль, то есть середина грани. На одну точку приходится не больше одной грани.
// Соседи по стороне на расстоянии 2; через внешнее ребро и во внутреннем углу на расстоянии корень из 2.
const NORMAL = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const at = P => ((P[0] + 2) * 64 + P[1] + 2) * 64 + P[2] + 2;
const point = c => add([2 * c[0], 2 * c[1], 2 * c[2]], NORMAL[c[3]]);

const inBox = (size, q) => q.every((v, i) => v >= 0 && v < size[i]);
const surfaces = new Map();
// mask: кубики фигуры, у коробки его нет
function surface(size, mask, title) {
  const name = size.join("x") + (mask ? ":" + mask.join("") : "");
  if (surfaces.has(name)) return surfaces.get(name);
  const list = [], byPoint = new Map();
  const solid = q => inBox(size, q) && (!mask || mask[q[0] + size[0] * (q[1] + size[1] * q[2])] === 1);
  for (let x = 0; x < size[0]; x++) for (let y = 0; y < size[1]; y++) for (let z = 0; z < size[2]; z++) {
    if (!solid([x, y, z])) continue;
    NORMAL.forEach((v, n) => {
      if (solid(add([x, y, z], v))) return; // снаружи сосед-кубик, грань не видна
      const cell = { id: list.length, c: [x, y, z, n], P: point([x, y, z, n]), n };
      list.push(cell);
      byPoint.set(at(cell.P), cell);
    });
  }
  const body = size.slice(); // то же тело, каким его даёт Box.body
  if (mask) body.mask = mask;
  const S = { size, mask, body, solid, title: title || size.join("x"), list, find: c => byPoint.get(at(point(c))), atPoint: P => byPoint.get(at(P)) };
  for (const cell of list) cell.next = NORMAL.map(v => (dot(v, NORMAL[cell.n]) ? null : follow(S, cell, v)));
  for (const cell of list) cell.near = cell.next.filter(Boolean).map(s => s.q);
  surfaces.set(name, S);
  return S;
}
// Куда попадёшь из клетки по направлению v и куда смотришь дальше
function follow(S, a, v) {
  const N = NORMAL[a.n], up = S.atPoint(add(add(a.P, N), v));
  if (up) return { q: up, dir: N }; // впереди стенка, идём по ней вверх
  const flat = S.atPoint(add(a.P, v, 2));
  if (flat && flat.n === a.n) return { q: flat, dir: v };
  return { q: S.atPoint(add(add(a.P, N, -1), v)), dir: N.map(k => -k) }; // внешнее ребро, спуск
}
const adjacent = (a, b) => a.near.includes(b);
// Куда смотрит наконечник: путь от прошлой клетки, прижатый к плоскости стороны
function heading(head, prev) {
  const N = NORMAL[head.n], v = add(head.P, prev.P, -1), w = add(v, N, -dot(v, N));
  return w.map(Math.sign);
}
// Полёт прямо до края: клетка или null над просветом. wall: дальше кубик на уровне стрелки.
function rayOf(S, head, dir) {
  const out = [], N = NORMAL[head.n], axis = dir.findIndex(k => k !== 0);
  out.wall = false;
  for (let P = add(head.P, dir, 2); P[axis] >= 0 && P[axis] <= 2 * (S.size[axis] - 1); P = add(P, dir, 2)) {
    // грань между воздухом над прошлой клеткой и кубиком над этой
    if (S.atPoint(add(add(P, dir, -1), N))) { out.wall = true; break; }
    const q = S.atPoint(P);
    out.push(q && q.n === head.n ? q : null);
  }
  return out;
}

// ---------- сами фигуры ----------
// Возвращает { errors, notes, S }. S нет, если фигуру нельзя даже прочитать.
function checkShape(name, f) {
  const errors = [], notes = [], bad = t => errors.push("фигура " + name + ": " + t);
  if (!f || typeof f !== "object") { bad("такой нет в BT.Shapes"); return { errors, notes }; }
  const size = f.size, m = f.mask;
  if (!Array.isArray(size) || size.length !== 3 || !size.every(v => Number.isInteger(v) && v >= 1 && v <= MAX_SIDE)) { bad("размер " + size + ", ось от 1 до " + MAX_SIDE); return { errors, notes }; }
  const [a, b, c] = size;
  if (!(m instanceof Uint8Array) || m.length !== a * b * c) { bad("маска не Uint8Array длины " + a * b * c + ": " + (m && m.length)); return { errors, notes }; }
  if (m.some(v => v > 1)) { bad("в маске не только 0 и 1"); return { errors, notes }; }
  const total = m.reduce((s, v) => s + v, 0);
  if (!total) { bad("пустая"); return { errors, notes }; }

  const S = surface(size, m, name), solid = S.solid, where = q => "[" + q + "]";
  // заливка по граням из клетки start; рамка pad нужна для воздуха снаружи
  const flood = (start, ok, pad) => {
    const code = q => ((q[0] + 1) * 32 + q[1] + 1) * 32 + q[2] + 1, seen = new Set([code(start)]), queue = [start];
    for (let i = 0; i < queue.length; i++) for (const v of NORMAL) {
      const q = add(queue[i], v);
      if (q.every((k, j) => k >= -pad && k < size[j] + pad) && ok(q) && !seen.has(code(q))) { seen.add(code(q)); queue.push(q); }
    }
    return { count: queue.length, has: q => seen.has(code(q)) };
  };
  const all = [];
  for (let z = 0; z < c; z++) for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) all.push([x, y, z]);
  const cubes = all.filter(solid), one = flood(cubes[0], solid, 0);
  if (one.count !== total) bad("распалась: из " + where(cubes[0]) + " по граням доступно " + one.count + " кубиков из " + total);
  const air = flood([-1, -1, -1], q => !solid(q), 1), hole = all.filter(q => !solid(q) && !air.has(q));
  if (hole.length) bad("закрытая полость, кубиков воздуха " + hole.length + ", например " + where(hole[0]));

  // толщина: в каждую сторону подряд не меньше двух кубиков
  const thin = cubes.filter(q => [0, 2, 4].some(n => !solid(add(q, NORMAL[n])) && !solid(add(q, NORMAL[n ^ 1]))));
  if (thin.length) bad("тоньше 2 кубиков в " + thin.length + " местах, например " + where(thin[0]));

  // касания: два кубика по диагонали, а оба общих соседа пустые
  const edges = [], corners = [];
  for (const q of cubes) for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) for (const s of [0, 1]) {
      const u = NORMAL[i * 2], v = NORMAL[j * 2 + s], o = add(add(q, u), v);
      if (solid(o) && !solid(add(q, u)) && !solid(add(q, v))) edges.push(where(q) + " и " + where(o));
    }
  }
  S.touch = edges.length > 0; // там расстояние между гранями уже ни о чём не говорит
  if (edges.length) bad("касание только ребром в " + edges.length + " местах, например " + edges[0]);
  for (const q of cubes) for (const sy of [2, 3]) for (const sz of [4, 5]) {
    const v = [NORMAL[0], NORMAL[sy], NORMAL[sz]], sum = k => v.reduce((p, w, i) => (k >> i & 1 ? add(p, w) : p), q);
    if (solid(sum(7)) && [1, 2, 3, 4, 5, 6].every(k => !solid(sum(k)))) corners.push(where(q));
  }
  if (corners.length) notes.push("касание только вершиной в " + corners.length + " местах, например " + corners[0]);
  const block = q => [0, 1].some(i => [2, 3].some(j => [4, 5].some(k => [1, 2, 3, 4, 5, 6, 7].every(b => solid([i, j, k].reduce((o, n, u) => (b >> u & 1 ? add(o, NORMAL[n]) : o), q))))));
  const loose = cubes.filter(q => !block(q));
  if (loose.length && !thin.length) notes.push("вне целых блоков 2x2x2 кубиков " + loose.length + ", например " + where(loose[0]));
  if ([0, 1, 2].some(i => [0, size[i] - 1].some(k => !cubes.some(q => q[i] === k)))) notes.push("по краю размера есть пустой слой");
  return { errors, notes, S };
}

// ---------- сверка box.js со своей геометрией ----------
const same3 = (a, b) => a.every((k, i) => k + 0 === b[i] + 0);
function crossCheckBox(S, pairs) {
  const Box = globalThis.BT.Box, { size, body } = S, out = [], show = c => "[" + c + "]";
  const bad = t => { if (out.length < 5) out.push("box.js " + S.title + ": " + t); };
  const cells = Box.cells(body), text = l => l.map(String).sort().join(" ");
  if (text(cells) !== text(S.list.map(q => q.c))) bad("cells: " + cells.length + " клеток против " + S.list.length);
  if (new Set(S.list.map(q => Box.key(q.c))).size !== S.list.length) bad("key повторяется у разных клеток");
  for (let x = -1; x <= size[0]; x++) for (let y = -1; y <= size[1]; y++) for (let z = -1; z <= size[2]; z++) {
    if (Box.inside(body, x, y, z) !== S.solid([x, y, z])) bad("inside " + show([x, y, z]) + ", а должно быть " + S.solid([x, y, z]));
  }
  // длина стороны n вдоль v и место клетки на рисунке, от самого края размера
  const along = v => size[v.findIndex(k => k !== 0)];
  const place = (c, v) => dot(c, v) + (v.some(k => k < 0) ? along(v) - 1 : 0) + 0.5;
  NORMAL.forEach((N, n) => {
    const u = NORMAL[Box.U[n]], v = NORMAL[Box.V[n]], out3 = [u[2] * v[1] - u[1] * v[2], u[0] * v[2] - u[2] * v[0], u[1] * v[0] - u[0] * v[1]];
    if (!same3(Box.DIR[n], N)) bad("DIR " + n);
    if (!same3(out3, N)) bad("рисунок стороны " + n + " зеркальный или не в её плоскости");
    if (String(Box.faceSize(body, n)) !== String([along(u), along(v)])) bad("faceSize " + n + " = " + Box.faceSize(body, n));
    const dirs = Box.around(n);
    if (dirs.length !== 4 || new Set(dirs).size !== 4 || dirs.some(d => dot(NORMAL[d], N))) bad("around(" + n + ") = " + dirs);
    for (const d of dirs) if (!same3(Box.flatDir(n, d), [dot(NORMAL[d], u), dot(NORMAL[d], v)])) bad("flatDir " + n + " " + d + " = " + Box.flatDir(n, d));
  });
  for (const a of S.list) {
    const p = Box.flat(body, a.c), wantP = [place(a.c, NORMAL[Box.U[a.n]]), place(a.c, NORMAL[Box.V[a.n]])];
    if (String(p) !== String(wantP)) bad("flat " + show(a.c) + " = " + p + ", нужно " + wantP);
    if (new Set(a.near).size !== 4 || a.near.includes(a)) bad("у " + show(a.c) + " не четыре разных соседа");
    for (const d of Box.around(a.n)) {
      const v = NORMAL[d], want = a.next[d], s = Box.step(body, a.c, d);
      if (String(s.c) !== String(want.q.c) || !same3(NORMAL[s.d], want.dir)) bad("step " + show(a.c) + " " + d + " = " + show(s.c) + " и дальше " + s.d + ", нужно " + show(want.q.c) + " и дальше " + NORMAL.findIndex(k => same3(k, want.dir)));
      const ray = Box.ray(body, a.c, d), mine = rayOf(S, a, v), over = mine.filter(Boolean).map(q => String(q.c));
      if (ray.map(String).join() !== over.join()) bad("ray " + show(a.c) + " " + d + ": " + ray.length + " клеток против " + over.length);
      if (ray.wall !== mine.wall) bad("ray " + show(a.c) + " " + d + ": стенка " + ray.wall + ", а должно быть " + mine.wall);
      const far = place(a.c, NORMAL[d ^ 1]) - 0.5;
      if (Box.reach(body, a.c, d) !== far || (!mine.wall && mine.length !== far)) bad("reach " + show(a.c) + " " + d + " = " + Box.reach(body, a.c, d) + ", нужно " + far);
    }
    for (const b of S.list) {
      const w = add(a.P, b.P, -1), far = dot(w, w);
      if (!pairs && far > 8) continue; // на больших телах только ближние пары
      const d = Box.between(body, a.c, b.c), yes = adjacent(a, b);
      if ((d >= 0) !== yes) { bad("between " + show(a.c) + " " + show(b.c) + " = " + d + ", а соседние: " + yes); continue; }
      // второй свой способ: соседство по расстоянию
      if (!S.touch && (far === 2 || (far === 4 && a.n === b.n)) !== yes) bad("соседи по расстоянию и по шагам расходятся: " + show(a.c) + " " + show(b.c));
      // наконечник a, прошлая клетка b: Engine летит в сторону between ^ 1
      if (yes && !same3(NORMAL[d ^ 1], heading(a, b))) bad("направление от " + show(b.c) + " к " + show(a.c) + ": " + (d ^ 1) + ", нужно " + heading(a, b));
    }
  }
  return out;
}
const boxSeen = new Set();
function crossCheckOnce(S) {
  if (boxSeen.has(S)) return [];
  boxSeen.add(S);
  return crossCheckBox(S, S.list.length <= 700);
}
// Все коробки до 5x5x5 и несколько больших
function crossCheckAll() {
  const out = [];
  let boxes = 0, cells = 0;
  const run = s => { boxes++; const S = surface(s); cells += S.list.length; out.push(...crossCheckOnce(S)); };
  for (let a = 1; a <= 5; a++) for (let b = 1; b <= 5; b++) for (let c = 1; c <= 5; c++) run([a, b, c]);
  for (const s of [[8, 6, 7], [9, 3, 2], [2, 11, 5], [16, 1, 4], [4, 16, 3], [3, 4, 16]]) run(s);
  return { out, boxes, cells };
}

// ---------- решатель ----------
class Field {
  constructor(L) {
    const f = L.shape === undefined ? null : globalThis.BT.Shapes[L.shape];
    const S = f ? surface(f.size, f.mask, L.shape) : surface(L.size), n = L.ribbons.length;
    const owner = this.owner = new Int32Array(S.list.length).fill(-1);
    this.L = L; this.S = S; this.n = n;
    this.body = L.ribbons.map((r, i) => r.p.map(c => { const q = S.find(c); owner[q.id] = i; return q; }));
    // ends[i]: у каждого наконечника направление, луч и кто на нём лежит
    this.ends = this.body.map((b, i) => {
      const z = b.length - 1, tips = [[b[z], b[z - 1]]];
      if (L.ribbons[i].k === "d" || L.ribbons[i].k === "t") tips.push([b[0], b[1]]);
      return tips.map(([head, prev]) => {
        const dir = heading(head, prev), cells = rayOf(S, head, dir), way = cells.map(q => (q ? owner[q.id] : -1));
        return { dir, way, wall: cells.wall, by: [...new Set(way.filter(o => o >= 0))] };
      });
    });
    this.holds = this.body.map(() => []); // holds[i]: каким концам мешает лента i
    this.ends.forEach((es, i) => es.forEach((e, k) => e.by.forEach(o => this.holds[o].push([i, k]))));
    this.kind = L.ribbons.map(r => r.k);
    this.keyOf = L.ribbons.map(r => (r.k === "l" ? L.ribbons.findIndex(o => o.key === r.lock) : -1)); // кто держит ключ
    // turns[i]: какие вертушки повернёт уход ленты i; соседство по начальной раскладке
    this.turns = this.body.map((b, i) => [...new Set(b.flatMap(q => q.near.map(a => owner[a.id])))].filter(o => o >= 0 && o !== i && this.kind[o] === "t"));
    this.reset();
  }
  reset() {
    this.flip = new Uint8Array(this.n); // 1: вертушка смотрит через начало
    this.gone = new Uint8Array(this.n);
    this.removed = 0;
    this.wait = this.ends.map(es => es.map(e => e.by.length + (e.wall ? 1 : 0))); // стенку не снять никогда
    return this;
  }
  seal(i) { const r = this.L.ribbons[i]; return r.k === "s" ? Math.max(0, r.seal - this.removed) : 0; }
  locked(i) { return this.keyOf[i] >= 0 && !this.gone[this.keyOf[i]]; }
  // Как в игре. sure: вертушке нужны оба свободных конца, noLock: замок этой ленты не считаем.
  ready(i, sure, noLock) {
    if (this.gone[i] || this.seal(i) || (i !== noLock && this.locked(i))) return false;
    const w = this.wait[i];
    return this.kind[i] !== "t" ? w.some(k => k === 0) : sure ? w.every(k => k === 0) : w[this.flip[i]] === 0;
  }
  moves(except = -1) { const m = []; for (let i = 0; i < this.n; i++) if (i !== except && this.ready(i)) m.push(i); return m; }
  take(i) { this.gone[i] = 1; this.removed++; for (const o of this.turns[i]) this.flip[o] ^= 1; for (const [o, k] of this.holds[i]) this.wait[o][k]--; }
  // Осторожный жадный проход: за волну снимаем всё, что доступно при любом повороте вертушек. except не трогаем.
  // Такая доступность от лишних снятий не пропадает, поэтому снялось всё здесь, значит, снимется при любом порядке.
  greedy(except = -1, noLock = -1) {
    this.reset();
    for (let waves = 0; ; waves++) {
      const m = [];
      for (let i = 0; i < this.n; i++) if (i !== except && this.ready(i, true, noLock)) m.push(i);
      if (!m.length) return waves;
      m.forEach(i => this.take(i));
    }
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
  let S;
  if ("shape" in L) {
    const f = checkShape(L.shape, (globalThis.BT.Shapes || {})[L.shape]);
    errors.push(...f.errors);
    if (!f.S) return end();
    S = f.S;
    if (String(L.size) !== String(S.size)) { bad("размер " + L.size + ", а у фигуры " + L.shape + " " + S.size); return end(); }
    const b = globalThis.BT.Box.body(L);
    if (String([...b]) !== String(S.size) || String(b.mask) !== String(S.mask)) bad("Box.body отдаёт не ту фигуру");
  } else {
    S = surface(L.size);
    if (globalThis.BT.Box.body(L).mask) bad("Box.body даёт коробке маску");
  }

  const owner = new Map(), n = L.ribbons.length;
  let broken = false; // с такими лентами играть нельзя
  const stop = t => { bad(t); broken = true; };
  L.ribbons.forEach((r, i) => {
    const name = "лента " + i + ": ";
    if (!r || typeof r !== "object") { stop(name + "не объект"); return; }
    if (!Number.isInteger(r.c) || r.c < 0 || r.c > 5) bad(name + "оттенок " + r.c);
    if (r.k !== undefined && !["d", "s", "l", "t"].includes(r.k)) bad(name + "вид " + r.k);
    if (r.k === "s" ? !(Number.isInteger(r.seal) && r.seal >= 1) : r.seal !== undefined) bad(name + "сургуч " + r.seal + " у вида " + r.k);
    for (const [f, on, what] of [["lock", r.k === "l", "замок "], ["key", r.key !== undefined, "ключ "]]) {
      if (on ? ![1, 2, 3].includes(r[f]) : r[f] !== undefined) bad(name + what + r[f] + " у вида " + r.k);
    }
    if (r.key !== undefined && r.k !== undefined) bad(name + "с ключом, но не обычная: " + r.k);
    if (!Array.isArray(r.p) || r.p.length < 2) { stop(name + "короче 2"); return; }
    let prev = null;
    r.p.forEach((c, j) => {
      if (!Array.isArray(c) || c.length !== 4 || !c.every(Number.isInteger) || c[3] < 0 || c[3] > 5) { stop(name + "клетка " + j + " записана неверно: " + JSON.stringify(c)); prev = null; return; }
      const cube = c.slice(0, 3);
      if (!inBox(L.size, cube)) { stop(name + "вне размера [" + c + "]"); prev = null; return; }
      if (!S.solid(cube)) { stop(name + "клетка [" + c + "] в пустоте, кубика там нет"); prev = null; return; }
      const q = S.find(c);
      if (!q || q.n !== c[3]) { stop(name + "клетка [" + c + "] не на поверхности своей стороны"); prev = null; return; }
      if (owner.has(q)) stop(name + "наложение на ленту " + owner.get(q) + " в [" + c + "]");
      owner.set(q, i);
      if (prev && !adjacent(prev, q)) stop(name + "разрыв между [" + prev.c + "] и [" + c + "]");
      prev = q;
    });
  });
  for (const k of [1, 2, 3]) {
    const keys = L.ribbons.filter(r => r && r.key === k).length, locks = L.ribbons.filter(r => r && r.k === "l" && r.lock === k).length;
    if (keys !== locks || keys > 1) stop("номер " + k + ": ключей " + keys + ", замков " + locks);
  }
  if (broken) return end();
  crossCheckOnce(S).forEach(bad);

  const F = new Field(L);
  F.ends.forEach((es, i) => es.forEach((e, k) => { if (e.wall) bad("лента " + i + ": наконечник" + (k ? " в начале" : "") + " смотрит в стенку"); }));
  F.ends.forEach((es, i) => es.forEach((e, k) => { if (e.by.includes(i)) bad("лента " + i + ": лежит на своём луче" + (k ? " (начало)" : "")); }));
  L.ribbons.forEach((r, i) => {
    if (r.k !== "s") return;
    F.greedy(i);
    if (F.removed < r.seal) bad("лента " + i + ": сургуч " + r.seal + " недостижим, без неё снимается " + F.removed);
  });
  // Пустой замок: пока ключ на месте, запертая всё равно никогда не могла бы уйти сама
  F.keyOf.forEach((key, i) => {
    if (key < 0) return;
    F.greedy(key, i);
    if (!F.gone[i]) bad("лента " + i + ": замок " + L.ribbons[i].lock + " ничего не меняет");
  });
  const waves = F.greedy();
  const solved = F.removed === n;
  if (!solved) bad("тупик: не снять " + (n - F.removed) + " из " + n + " (" + [...F.gone].map((g, i) => (g ? -1 : i)).filter(i => i >= 0).slice(0, 8) + ")");

  // Случайные порядки через движок. В первом сверяем каждый ответ probe.
  let sum = 0, steps = 0;
  // Вертушки: held держала, глядя не туда, хотя другой конец свободен;
  // other обычная стрелка на её месте ушла бы раньше или другим концом
  const turns = F.kind.map((k, i) => (k === "t" ? i : -1)).filter(i => i >= 0), held = new Set(), other = new Set();
  const special = turns.length > 0 || F.keyOf.some(k => k >= 0), engine = !special || engineKnows();
  if (!engine) bad("движок пока не знает замков и вертушек");
  const Game = globalThis.BT.Engine.Game;
  seed = 12345;
  for (let k = 0; k < ORDERS && errors.length < 20; k++) {
    F.reset();
    const g = engine ? new Game(L) : null, before = errors.length;
    for (let m = F.moves(); m.length; ) {
      sum += m.length; steps++;
      if (g && k === 0) compare(F, g, m, bad);
      for (const o of turns) {
        if (F.gone[o]) continue;
        const w = F.wait[o], f = F.flip[o];
        if (w[f] && !w[1 - f]) { held.add(o); if (f) other.add(o); }
      }
      const i = m[random(m.length)];
      if (F.flip[i]) other.add(i);
      if (g) {
        const res = g.tap(i);
        if (res.type !== "go") { bad("движок не пускает ленту " + i + " после " + F.removed + " снятых: " + res.type); break; }
        const flips = F.turns[i].filter(o => !F.gone[o]), unlocks = F.keyOf.map((q, o) => (q === i ? o : -1)).filter(o => o >= 0 && !F.gone[o]), list = v => [...(v || [])].sort((a, b) => a - b).join();
        if (special && list(res.flipped) !== list(flips)) bad("движок: уход ленты " + i + " повернул " + list(res.flipped) + ", а должен " + list(flips));
        if (special && list(res.unlocked) !== list(unlocks)) bad("движок: уход ленты " + i + " отпер " + list(res.unlocked) + ", а должен " + list(unlocks));
      }
      F.take(i);
      const next = F.moves();
      if (m.some(o => o !== i && F.kind[o] !== "t" && !next.includes(o))) bad("снятие ленты " + i + " закрыло путь другой");
      m = next;
    }
    if (errors.length > before) break;
    if (solved && F.removed !== n) bad("застряли: порядок " + k + ", осталось " + (n - F.removed));
    if (!g) continue;
    if (solved && (!g.won || g.left !== 0 || g.mistakes !== 0 || g.lives !== globalThis.BT.Engine.LIVES)) bad("движок: порядок " + k + " не доведён до чистой победы");
    if (!solved && (g.won || g.hint() !== -1)) bad("движок видит ход там, где тупик");
  }

  if (solved) for (const i of turns) {
    if (!held.has(i)) bad("лента " + i + ": вертушка ни разу никого не заставила ждать");
    else if (!other.has(i)) bad("лента " + i + ": вертушка ничего не меняет");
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
  const need = S.mask ? MIN_FILL_SHAPE : MIN_FILL;
  if (fill < need) bad("заполнено " + (fill * 100).toFixed(1) + "%, нужно " + need * 100 + "%");
  const avg = steps ? sum / steps : 0;
  return end({
    size: L.size.join("x"), shape: L.shape || "", ch: L.ch, n, fill: fill * 100, waves, avg, same: same.size,
    edge: F.body.filter(b => b.some(q => q.n !== b[0].n)).length / n * 100,
    d: L.ribbons.filter(r => r.k === "d").length, s: L.ribbons.filter(r => r.k === "s").length,
    l: L.ribbons.filter(r => r.k === "l").length, t: turns.length,
    // Чем меньше ходов открыто при том же числе лент, тем труднее
    hard: avg ? Math.max(0, n * Math.log2((n + 1) / 2 / avg)) + waves : 0,
  });
}

// Есть ли в движке замки и вертушки
const engineKnows = () => new globalThis.BT.Engine.Game(TINY()).probe(1).type === "locked";
// 0 с ключом, 1 заперта, 2 вертушка между двумя соседками 0 и 3
const TINY = () => ({ id: 1, ch: 0, size: [6, 2, 2], ribbons: [
  { c: 0, key: 1, p: [[1, 1, 0, 2], [0, 1, 0, 2]] },
  { c: 1, k: "l", lock: 1, p: [[0, 0, 1, 4], [0, 1, 1, 4]] },
  { c: 2, k: "t", p: [[2, 1, 0, 2], [3, 1, 0, 2]] },
  { c: 3, p: [[4, 1, 0, 2], [4, 1, 1, 2]] }] });

// Каждый ответ probe и подсказка против своего решателя
function compare(F, g, moves, bad) {
  const DIR = globalThis.BT.Box.DIR, can = new Set(moves);
  for (let i = 0; i < F.n; i++) {
    const res = g.probe(i), seal = F.seal(i);
    const want = F.gone[i] ? "none" : seal ? "sealed" : F.locked(i) ? "locked" : can.has(i) ? "go" : "blocked";
    const here = "движок, лента " + i + " после " + F.removed + " снятых: ";
    if (res.type !== want) { bad(here + res.type + ", а должно быть " + want); continue; }
    if (want === "sealed" && res.left !== seal) bad(here + "под сургучом ещё " + res.left + ", а должно быть " + seal);
    if (want === "locked" && res.holder !== F.keyOf[i]) bad(here + "ключ у " + res.holder + ", а должен быть у " + F.keyOf[i]);
    if (want !== "go" && want !== "blocked") continue;
    if (F.kind[i] === "t" && (!!res.fromStart !== !!F.flip[i] || !!g.ribbons[i].flip !== !!F.flip[i])) { bad(here + "вертушка смотрит не тем концом"); continue; }
    const e = F.ends[i][res.fromStart ? 1 : 0];
    const stop = e ? e.way.findIndex(o => o >= 0 && !F.gone[o]) : -2, wall = stop === -1 && e.wall;
    // way[k] в k + 1 шагах, просветы тоже шаги; у стенки движок отвечает «мешаю себе сама, 0 шагов»
    const free = wall ? 0 : stop < 0 ? e && e.way.length : stop, by = wall ? i : stop < 0 ? -1 : e.way[stop];
    if (!e || res.free !== free || res.blocker !== by || (want === "go") !== (stop === -1 && !wall) || String(DIR[res.d]) !== String(e.dir)) {
      bad(here + "сторона " + res.d + ", свободно " + res.free + ", мешает " + res.blocker + ", а должно быть " + (e && e.dir) + ", " + free + ", " + by);
    }
  }
  if (F.removed % 10 === 0) {
    const h = g.hint();
    if (moves.length ? !can.has(h) : h !== -1) bad("движок: подсказка на недоступную ленту " + h);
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

  // Замок и вертушка, посчитано вручную
  if (!engineKnows()) { out.push("движок: замков и вертушек пока нет"); return out; }
  g = new Game(TINY());
  t("запертая не снимается и жизнь не тратит", g.tap(1).type === "locked" && g.probe(1).holder === 0 && g.lives === 5 && g.left === 4);
  t("вертушка сначала смотрит концом, мешает 3", g.probe(2).type === "blocked" && g.probe(2).blocker === 3 && !g.ribbons[2].flip);
  let r = g.tap(0);
  t("ключ отпирает и поворачивает соседнюю вертушку", String(r.unlocked) === "1" && String(r.flipped) === "2" && g.ribbons[2].flip);
  t("вертушка улетает через начало", g.probe(2).type === "go" && g.probe(2).fromStart && g.probe(2).d === 1);
  r = g.tap(3);
  t("второй сосед поворачивает обратно", String(r.flipped) === "2" && !g.ribbons[2].flip && g.probe(2).type === "go" && !g.probe(2).fromStart);
  t("не соседка вертушку не трогает", !(g.tap(1).flipped || []).length && !g.ribbons[2].flip);
  if (g.restore) {
    const h = new Game(TINY());
    t("restore ставит вертушку как была", h.restore({ moves: [0], mistakes: 1, hints: 0 }) === true && h.ribbons[2].flip && h.lives === 4 && h.probe(1).type !== "locked");
    t("restore не верит чужим ходам", new Game(TINY()).restore({ moves: [1], mistakes: 0, hints: 0 }) === false);
  }
  return out;
}

// ---------- фигуры и движок без готовых уровней ----------
// Случайные ленты на теле S. fair: каждая следующая не смотрит на прошлые, значит снять можно всё в обратном порядке.
function randomLevel(S, shape, fair) {
  const owner = new Map(), ribbons = [];
  for (let t = 0; t < S.list.length * 6; t++) {
    let q = S.list[random(S.list.length)];
    const p = [], len = 2 + random(5);
    while (q && !owner.has(q) && !p.includes(q)) {
      p.push(q);
      const free = q.near.filter(b => !owner.has(b) && !p.includes(b));
      q = p.length < len && free.length ? free[random(free.length)] : null;
    }
    if (p.length < 2) continue;
    const z = p.length - 1, look = (h, b) => rayOf(S, h, heading(h, b)), end = look(p[z], p[z - 1]), start = look(p[0], p[1]);
    if (fair && (end.wall || end.some(b => owner.has(b) || p.includes(b)))) continue;
    p.forEach(b => owner.set(b, 1));
    const r = { c: random(6), p: p.map(b => b.c.slice()) };
    if (!random(4) && !(fair && (start.wall || start.some(b => p.includes(b))))) r.k = "d";
    else if (!fair && !random(6)) { r.k = "s"; r.seal = 1 + random(4); }
    ribbons.push(r);
  }
  if (fair && ribbons.length > 3) { delete ribbons[0].k; ribbons[0].k = "s"; ribbons[0].seal = 3; }
  const L = { id: 1, ch: 0, size: S.size.slice(), ribbons };
  if (shape) L.shape = shape;
  return L;
}
// Движок на случайных лентах: стенки, просветы и свои же клетки на пути тоже встречаются
function playShape(S, shape, times) {
  const out = [], bad = t => { if (out.length < 5) out.push("фигура " + shape + ", " + t); };
  seed = 777;
  for (let k = 0; k < times; k++) {
    const L = randomLevel(S, shape, k % 2 === 1), F = new Field(L), g = new globalThis.BT.Engine.Game(L);
    for (let m = F.moves(); ; m = F.moves()) {
      compare(F, g, m, bad);
      if (!m.length || out.length) break;
      const i = m[random(m.length)], res = g.tap(i);
      if (res.type !== "go") { bad("движок не пускает ленту " + i + ": " + res.type); break; }
      F.take(i);
    }
    if (!out.length && g.won !== (F.removed === F.n)) bad("победа у движка " + g.won + ", снято " + F.removed + " из " + F.n);
  }
  return out;
}
function checkAllShapes(errors) {
  const all = globalThis.BT.Shapes || {}, names = Object.keys(all);
  if (names.length) console.log("\nФигуры: " + names.length);
  for (const name of names) {
    const { errors: e, notes, S } = checkShape(name, all[name]);
    if (S) e.push(...crossCheckOnce(S), ...playShape(S, name, 4));
    errors.push(...e);
    console.log("  " + name.padEnd(14) + (S ? S.size.join("x").padEnd(10) + "кубиков " + pad(S.mask.reduce((a, b) => a + b, 0), 4) + ", клеток " + pad(S.list.length, 4) : "не читается") +
      (e.length ? "  ОШИБКА" : "") + (notes.length ? "  замечание: " + notes.join("; ") : ""));
  }
}

// ---------- проверка самой проверки ----------
function shapeOf(size, f) {
  const mask = new Uint8Array(size[0] * size[1] * size[2]);
  for (let z = 0; z < size[2]; z++) for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) if (f(x, y, z)) mask[x + size[0] * (y + size[1] * z)] = 1;
  return { size, mask };
}
const mid = (v, a, b) => v >= a && v <= b;
const GOOD = {
  notch: () => shapeOf([7, 6, 4], (x, y) => y < 2 || !mid(x, 2, 4)),
  ring: () => shapeOf([8, 7, 3], (x, y) => !(mid(x, 3, 4) && mid(y, 2, 4))),
  stairs: () => shapeOf([6, 6, 4], (x, y) => y < 6 - 2 * (x >> 1)),
  towers: () => shapeOf([9, 6, 3], (x, y) => y < 2 || x < 3 || (x > 5 && y < 4)),
  pit: () => shapeOf([6, 5, 6], (x, y, z) => !(mid(x, 2, 3) && mid(z, 2, 3) && y > 1)),
  cross: () => shapeOf([6, 6, 6], (x, y, z) => mid(x, 2, 3) + mid(y, 2, 3) + mid(z, 2, 3) >= 2),
  long: () => shapeOf([16, 4, 16], (x, y, z) => !(mid(x, 6, 9) && y > 1) && !(mid(z, 5, 7) && y < 2 && x > 11)),
};
const BAD = [
  ["распалась", /распалась/, () => shapeOf([6, 3, 3], x => !mid(x, 2, 3))],
  ["ребром", /касание только ребром/, () => shapeOf([4, 4, 2], (x, y) => x >> 1 === y >> 1)],
  ["ребром при связной", /касание только ребром/, () => shapeOf([4, 4, 4], (x, y, z) => z < 2 || x >> 1 === y >> 1)],
  ["тонкая", /тоньше 2/, () => shapeOf([5, 5, 3], (x, y) => y < 2 || x === 2)],
  ["тонкая пластина", /тоньше 2/, () => shapeOf([5, 5, 1], () => true)],
  ["полость", /закрытая полость/, () => shapeOf([6, 6, 6], (x, y, z) => !(mid(x, 2, 3) && mid(y, 2, 3) && mid(z, 2, 3)))],
  ["ось 17", /размер/, () => shapeOf([17, 2, 2], () => true)],
  ["короткая маска", /маска/, () => ({ size: [3, 3, 3], mask: new Uint8Array(26).fill(1) })],
  ["маска массивом", /маска/, () => ({ size: [2, 2, 2], mask: [1, 1, 1, 1, 1, 1, 1, 1] })],
  ["число 2", /0 и 1/, () => ({ size: [2, 2, 2], mask: new Uint8Array(8).fill(2) })],
  ["пустая", /пустая/, () => ({ size: [2, 2, 2], mask: new Uint8Array(8) })],
];

function selfTest() {
  const BT = globalThis.BT, Box = BT.Box, saved = BT.Shapes, out = [], t = (name, ok) => { if (!ok) out.push("проверка проверки: " + name); };
  let broken = 0, caught = 0, fuzz = 0;
  const trap = (name, list, re) => { broken++; if (list.some(e => re.test(e))) caught++; else out.push("проверка проверки: не поймано «" + name + "»" + (list.length ? ", ответ: " + list[0] : "")); };
  const names = Object.keys(GOOD), Sh = BT.Shapes = {};
  const copy = L => JSON.parse(JSON.stringify(L)), noFill = L => verify(L, 1).errors.filter(e => !/заполнено/.test(e));
  try {
    for (const n of names) {
      Sh[n] = GOOD[n]();
      const { errors, S } = checkShape(n, Sh[n]);
      out.push(...errors, ...crossCheckOnce(S), ...playShape(S, n, 6));
      out.push(...noFill(randomLevel(S, n, true)).map(e => "исправный уровень на " + n + ": " + e));
    }
    for (const [n, re, make] of BAD) trap("фигура: " + n, checkShape(n, make()).errors, re);

    // Случайные фигуры из блоков 2x2x2, годные по правилам
    seed = 99;
    for (let k = 0; k < 400 && fuzz < 40; k++) {
      const size = [0, 0, 0].map(() => 4 + random(3)), at2 = [];
      for (let i = 0; i < 9; i++) at2.push(size.map(v => random(v - 1)));
      const f = shapeOf(size, (x, y, z) => at2.some(b => mid(x - b[0], 0, 1) && mid(y - b[1], 0, 1) && mid(z - b[2], 0, 1)));
      const keep = seed, r = checkShape("случайная " + k, f);
      if (!r.errors.length) { fuzz++; Sh["f" + k] = f; out.push(...crossCheckOnce(r.S), ...playShape(r.S, "f" + k, 2)); }
      seed = keep;
    }
    t("случайных фигур только " + fuzz, fuzz >= 20);

    // Посчитано вручную на выемке 7x6x4: две стрелки через просвет в три кубика и одна на дне у стенки
    const face = (x0, x1) => [[x0, 5, 3, 4], [x1, 5, 3, 4]], floor = [[2, 1, 0, 2], [3, 1, 0, 2]];
    const level = (...ps) => ({ id: 1, ch: 0, size: [7, 6, 4], shape: "notch", ribbons: ps.map(p => ({ c: 0, p })) });
    const ask = (L, i) => { const r = new BT.Engine.Game(L).probe(i); return [r.type, r.d, r.free, r.blocker].join(); };
    t("через просвет мешает другая", ask(level(face(0, 1), [[5, 4, 3, 4], [5, 5, 3, 4]]), 0) === "blocked,0,3,1");
    t("через просвет свободно", ask(level(face(0, 1)), 0) === "go,0,5,-1");
    t("стенка не пускает", ask(level(floor), 0) === "blocked,0,0,0");
    t("вверх по стенке из угла", ask(level([[4, 1, 0, 2], [5, 2, 0, 1]]), 0) === "go,2,3,-1");

    // Испорченные уровни
    trap("тупик через просвет", verify(level(face(0, 1), face(6, 5)), 1).errors, /тупик/);
    trap("наконечник в стенку", verify(level(floor), 1).errors, /наконечник смотрит в стенку/);
    const two = level(floor.slice().reverse()); // конец тоже в стенку, поэтому берём ленту с дна наружу
    two.ribbons = [{ c: 0, k: "d", p: [[3, 1, 0, 2], [2, 1, 0, 2], [2, 1, 1, 2], [2, 1, 2, 2]] }];
    trap("начало двусторонней в стенку", verify(two, 1).errors, /наконечник в начале смотрит в стенку/);
    trap("клетка в просвете", verify(level([[1, 5, 3, 4], [2, 5, 3, 4]]), 1).errors, /в пустоте/);
    trap("клетка на скрытой грани", verify(level([[1, 1, 3, 4], [1, 1, 3, 2]]), 1).errors, /не на поверхности/);
    trap("прыжок через просвет", verify(level([[1, 5, 3, 4], [5, 5, 3, 4]]), 1).errors, /разрыв/);
    trap("срезан внутренний угол", verify(level([[3, 1, 0, 2], [5, 2, 0, 1]]), 1).errors, /разрыв/);
    trap("клетка за размером", verify(level([[6, 5, 3, 4], [7, 5, 3, 4]]), 1).errors, /вне размера/);
    const S = surface(Sh.notch.size, Sh.notch.mask), base = randomLevel(S, "notch", true);
    const spoil = (name, re, f) => { const L = copy(base); f(L); trap(name, verify(L, 1).errors, re); };
    spoil("неизвестная фигура", /такой нет/, L => { L.shape = "нет такой"; });
    spoil("чужой размер", /а у фигуры/, L => { L.size = [7, 6, 5]; });
    spoil("фигура забыта", /./, L => { delete L.shape; });
    spoil("наложение", /наложение/, L => { L.ribbons.push(copy(L.ribbons[1])); });
    spoil("мало лент", /заполнено .* нужно 85%/, L => { L.ribbons.length = 4; });
    spoil("сургуч", /недостижим/, L => { L.ribbons[0].seal = 999; });
    spoil("вид", /вид x/, L => { L.ribbons[1].k = "x"; });
    // Замки и вертушки: 0 с ключом, 1 заперта, 2 вертушка
    const tiny = f => { const L = TINY(); f(L.ribbons); return verify(L, 1).errors; }, clean = tiny(() => {}).filter(e => !/заполнено/.test(e));
    if (clean.length) out.push("исправный уровень с замком и вертушкой: " + clean[0]);
    trap("замок без ключа", tiny(q => { delete q[0].key; }), /ключей 0, замков 1/);
    trap("ключ без замка", tiny(q => { delete q[1].k; delete q[1].lock; }), /ключей 1, замков 0/);
    trap("два ключа", tiny(q => { q[3].key = 1; }), /ключей 2/);
    trap("номер 4", tiny(q => { q[0].key = q[1].lock = 4; }), /замок 4/);
    trap("ключ у вертушки", tiny(q => { delete q[0].key; q[2].key = 1; }), /не обычная/);
    trap("ключ под своим замком", tiny(q => { delete q[0].key; q[1].key = 1; }), /тупик|не обычная/);
    trap("ключ ждёт запертую", tiny(q => { q[0].p = [[1, 1, 0, 2], [2, 1, 0, 2]]; q[1].p = [[4, 1, 0, 2], [4, 1, 1, 2]]; q.length = 2; }), /тупик/);
    trap("пустой замок", tiny(q => { q[1].p = [[4, 1, 0, 2], [3, 1, 0, 2]]; q.splice(2); }), /замок 1 ничего не меняет/);
    trap("вертушка без соседок", tiny(q => { q[0].p = [[0, 0, 0, 5], [1, 0, 0, 5]]; q[2].p = [[2, 1, 1, 2], [3, 1, 1, 2]]; q.length = 3; }), /вертушка/);
    trap("вертушка началом в стенку", verify({ ...two, ribbons: [{ ...two.ribbons[0], k: "t" }] }, 1).errors, /наконечник в начале смотрит в стенку/);
    const box = randomLevel(surface([4, 4, 4]), undefined, true);
    box.ribbons.length = 4;
    trap("полупустая коробка", verify(box, 1).errors, /заполнено .* нужно 90%/);
    Sh.bad = BAD[2][2]();
    trap("уровень на негодной фигуре", verify({ id: 1, ch: 0, size: [4, 4, 4], shape: "bad", ribbons: [{ c: 0, p: [[0, 0, 0, 3], [1, 0, 0, 3]] }] }, 1).errors, /ребром/);

    // Испорченный box.js: сверка геометрии и движок обязаны это увидеть
    const old = { ...Box }, spoilt = (name, put) => {
      Object.assign(Box, put);
      try { trap("box.js: " + name, crossCheckBox(S, false), /box\.js/); trap("движок: " + name, playShape(S, "notch", 6), /движок/); } finally { Object.assign(Box, old); }
    };
    const calm = { ...old };
    spoilt("полёт обрывается у просвета", { ray: (s, c, d) => { const w = calm.ray(s, c, d), a = d >> 1, k = w.findIndex((q, i) => Math.abs(q[a] - c[a]) !== i + 1), o = k < 0 ? w : w.slice(0, k); o.wall = w.wall; return o; } });
    spoilt("стенка не видна", { ray: (s, c, d) => { const w = calm.ray(s, c, d); w.wall = false; return w; } });
    spoilt("внутренний угол забыт", { between: (s, a, b) => { const d = calm.between(s, a, b); return a[3] !== b[3] && String(a.slice(0, 3)) !== String(b.slice(0, 3)) ? (d < 0 ? d : d ^ 1) : d; } });
  } catch (e) { out.push("проверка проверки упала: " + e.stack.split("\n").slice(0, 3).join(" ")); }
  BT.Shapes = saved;
  return { out, shapes: names.length, fuzz, broken, caught };
}

// ---------- таблица ----------
const pad = (v, k) => String(v).padStart(k);
const HEAD = pad("№", 12) + pad("гл", 4) + pad("размер", 9) + pad("фигура", 12) + pad("лент", 6) + pad("запол", 8) + pad("волн", 6) + pad("ходов", 7) + pad("ребро", 7) + pad("двуст", 7) + pad("сург", 6) + pad("замк", 6) + pad("верт", 6) + pad("оттен", 7) + pad("сложн", 8);
const row = (id, m) => pad(id, 12) + pad(m.ch + 1, 4) + pad(m.size, 9) + pad(m.shape || "-", 12) + pad(m.n, 6) + pad(m.fill.toFixed(1) + "%", 8) + pad(m.waves, 6) + pad(m.avg.toFixed(1), 7) +
  pad(m.edge.toFixed(0) + "%", 7) + pad(m.d, 7) + pad(m.s, 6) + pad(m.l, 6) + pad(m.t, 6) + pad(m.same, 7) + pad(m.hard.toFixed(1), 8);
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
// Какие фигуры встретились и сколько раз
function shapesUsed(rows) {
  const count = new Map();
  rows.forEach(r => r.m.shape && count.set(r.m.shape, (count.get(r.m.shape) || 0) + 1));
  console.log(count.size ? "Уровни на фигурах: " + [...count].map(([k, v]) => k + (v > 1 ? " x" + v : "")).join(", ") : "Уровней на фигурах нет");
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
  const s = selfTest();
  errors.push(...s.out);
  console.log("Проверка проверки: своих фигур " + s.shapes + ", случайных " + s.fuzz + ", испорченного поймано " + s.caught + " из " + s.broken);
  checkAllShapes(errors);
  return true;
}
// ---------- план подарков ----------
// Первые 60: фигуры на своих местах, ровное начало, без замков и вертушек
const PLACES = { 5: "letter_l", 15: "letter_a", 25: "letter_r", 35: "letter_i", 45: "letter_s", 55: "letter_a", 10: ["heart_s", "heart"], 20: "tree", 30: "star", 40: "house", 50: "y2027", 60: "heart_big" };
function planFirst(LV) {
  const out = [], bad = t => out.push("план первых 60: " + t), shapes = LV.filter(L => L.shape).length;
  if (shapes < 42) bad("фигур " + shapes + ", нужно не меньше 42");
  for (const [n, want] of Object.entries(PLACES)) if (LV[n - 1] && ![].concat(want).includes(LV[n - 1].shape)) bad(n + " это " + (LV[n - 1].shape || "коробка") + ", нужно " + [].concat(want).join(" или "));
  LV.forEach((L, i) => {
    const n = L.ribbons.length, a = LV[i - 1];
    if (L.ribbons.some(r => r.k === "l" || r.k === "t" || r.key)) bad((i + 1) + " уже с замком или вертушкой");
    if (i < 9 && n > 26) bad((i + 1) + ": стрелок " + n + ", в первой главе не больше 26");
    if (!a) return;
    if ((a.shape || "") === (L.shape || "")) bad(i + " и " + (i + 1) + " подряд " + (L.shape || "коробки"));
    const m = a.ribbons.length, k = Math.max(n, m) / Math.min(n, m);
    if (k > 1.6 && !(i % 10 === 0 && n < m)) bad("с " + i + " на " + (i + 1) + " стрелок было " + m + ", стало " + n + ", разница в " + k.toFixed(2) + " раза");
  });
  return out;
}
// После 60-го: rows это [{ id, m }] подряд
function planNext(rows) {
  const out = [], bad = t => out.push("план после 60: " + t);
  for (const { id, m } of rows) {
    const want = id === 61 ? [1, 1, 0, 0] : id < 65 ? [0, 3, 0, 0] : id === 65 ? [0, 3, 1, 1] : [0, 3, 0, 4];
    if (m.l < want[0] || m.l > want[1] || m.t < want[2] || m.t > want[3]) bad(id + ": замков " + m.l + ", вертушек " + m.t);
  }
  const late = rows.filter(r => r.id > 65);
  if (late.length >= 15) {
    const none = late.filter(r => !r.m.l && !r.m.t).length, figures = late.filter(r => r.m.shape).length / late.length;
    if (none > late.length / 3) bad("совсем без замков и вертушек " + none + " из " + late.length);
    if (figures < 0.6) bad("фигур " + (figures * 100).toFixed(0) + "%, нужно две из трёх");
  }
  return out;
}

function rangeArgs(args, count) {
  const v = args.map(Number);
  if (v.some(k => !Number.isInteger(k) || k < 1)) { console.log("Итого: неверные параметры: " + args.join(" ") + ", ошибок 1"); process.exit(1); }
  return [v[0] || count[0], v[1] || count[1]];
}

const FIGURES = ["shapes", "glyphs", "shapes2"];
// Уровни с замками и вертушками всех размеров: номер задаёт всё
function lockLevel(k) {
  const names = ["heart_s", "heart", "heart_big", "tree", "star", "house", "gift", "bow", "snowman", "mitten", "cup", "tulip", "letter_l", "butterfly", "cat", "y2027"];
  const o = { id: k, seed: "locks/" + k, ch: k % 6, locks: k % 4, turns: Math.floor(k / 4) % 5, dbl: k % 3, seals: Math.floor(k / 3) % 3, maxLen: 6 + k % 4, deep: k % 3, tries: 2 };
  if (!o.locks && !o.turns) o.locks = o.turns = 1;
  if (k % 3) o.shape = names[Math.floor(k / 3) % names.length]; else o.size = [4 + k % 4, 4 + k % 5, 4 + Math.floor(k / 4) % 3];
  return { o, L: globalThis.BT.Gen.choose(o, 2, 110) };
}
function checkLocks(from, count, rowsToo, fail, late) {
  const rows = [], ms = [];
  let less = 0, asked = 0, got = 0;
  if (rowsToo) console.log("\n" + HEAD);
  for (let k = from; k < from + count; k++) {
    if (late()) { fail("замки " + k, ["за 55 с не успели, запускайте частями"]); break; }
    const t = performance.now(), { o, L } = lockLevel(k);
    ms.push(performance.now() - t);
    const { errors: e, stat: m } = verify(L, k);
    if (!globalThis.BT.Gen.solve(L, 1).ok) e.push("Gen.solve считает, что тупик");
    fail("замки " + k, e);
    if (!m) continue;
    if (!m.l && !m.t) fail("замки " + k, ["ни замка, ни вертушки"]);
    asked += o.locks + o.turns; got += m.l + m.t;
    if (m.l + m.t < o.locks + o.turns) less++;
    rows.push({ id: k, m });
    if (rowsToo) console.log(row(k, m));
  }
  console.log("\nС замками и вертушками: уровней " + rows.length + ", прохождений " + rows.length * ORDERS + ", замков " + rows.reduce((a, r) => a + r.m.l, 0) + ", вертушек " + rows.reduce((a, r) => a + r.m.t, 0) +
    "; просили " + asked + ", поместилось " + got + ", неполных уровней " + less);
  summary(rows.map(r => r.m));
  if (ms.length) console.log("  сборка          среднее " + (ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(0) + " мс, худшее " + Math.max(...ms).toFixed(0) + " мс (два варианта)");
  return rows.length;
}
// Редкие и подарочные фигуры: все из BT.Shapes и даты
function checkFigures(from, count, rowsToo, fail, late) {
  const BT = globalThis.BT, names = Object.keys(BT.Shapes).filter(n => !/^w:/.test(n)), rows = [], ms = [];
  if (BT.Word) names.push("w:14", "w:88", "w:1402", "w:3112", "w:0808");
  BT.Gen.figure({ id: "warm", shape: "heart", ch: 0 }); // прогрев, чтобы мерить не загрузку
  if (rowsToo) console.log("\n" + HEAD);
  names.slice(from - 1, from - 1 + count).forEach((shape, i) => {
    if (late()) return fail("фигура " + shape, ["за 55 с не успели, запускайте частями"]);
    const id = (BT.RARE || []).includes(shape) ? "r-" + shape : "g-check" + i, args = { id, shape, ch: i % 6 };
    let L;
    const t = performance.now();
    try { L = BT.Gen.figure(args); } catch (e) { return fail(id + " " + shape, ["не собралась: " + e.message]); }
    ms.push({ shape, v: performance.now() - t });
    const { errors: e, stat: m } = verify(L, id);
    if (L.shape !== shape || L.ch !== i % 6) e.push("фигура " + L.shape + ", глава " + L.ch);
    if (JSON.stringify(BT.Gen.figure(args)) !== JSON.stringify(L)) e.push("второй вызов дал другой уровень");
    if (ms[ms.length - 1].v > 120) e.push("сборка " + ms[ms.length - 1].v.toFixed(0) + " мс, можно 120");
    fail(id + " " + shape, e);
    if (m) { rows.push({ id: shape.slice(0, 11), m }); if (rowsToo) console.log(row(shape.slice(0, 11), m)); }
  });
  console.log("\nGen.figure: " + rows.length);
  summary(rows.map(r => r.m));
  if (ms.length) { const w = ms.reduce((a, b) => (b.v > a.v ? b : a)); console.log("  сборка          среднее " + (ms.reduce((a, b) => a + b.v, 0) / ms.length).toFixed(0) + " мс, худшее " + w.v.toFixed(0) + " мс (" + w.shape + ")"); }
  return rows.length;
}
// Подарок дня в праздники и в день знакомства, look без сборки
function checkFeasts() {
  const BT = globalThis.BT, out = [], keep = [BT.FOR, BT.Word], look = d => BT.Gen.dailyLook(d).shape, t = (d, want) => { if (look(d) !== want) out.push(d + ": фигура " + look(d) + ", нужна " + want); };
  BT.FOR = undefined;
  for (const [d, s] of [["2026-12-31", "y2027"], ["2027-01-01", "y2027"], ["2027-12-31", "tree"], ["2028-01-01", "tree"], ["2027-02-14", "heart"], ["2027-03-08", "tulip"]]) t(d, s);
  const plain = look("2027-09-05");
  BT.FOR = { met: "2025-09-05" };
  BT.Word = { use: w => (w === "0509" ? "star" : null) };
  t("2027-09-05", "star"); t("2031-09-05", "star");
  if (BT.Gen.daily("2027-09-05").shape !== "star") out.push("день знакомства: daily не та фигура");
  for (const met of ["", "05.09.2025", null]) { BT.FOR = { met }; t("2027-09-05", plain); }
  [BT.FOR, BT.Word] = keep;
  return out.map(e => "подарок дня, " + e);
}

function main() {
  const t0 = performance.now(), errors = [], args = process.argv.slice(2).filter(a => !a.startsWith("--"));
  const rowsToo = process.argv.includes("--rows");
  const what = ["all", "levels", "daily", "shapes", "locks", "figures"].includes(args[0]) ? args.shift() : "all";
  const [from, count] = rangeArgs(args, [1, Infinity]);
  const fail = (id, list) => list.forEach(t => errors.push(id + ": " + t));
  if (!prepare(errors, what === "shapes" ? ["box", "engine", ...FIGURES] : ["box", "engine", ...FIGURES, "gen", "levels"])) return finish(errors, "проверка не началась", t0);
  const BT = globalThis.BT;
  if (what === "shapes") return finish(errors, "фигур " + Object.keys(BT.Shapes || {}).length, t0);
  const late = () => performance.now() - t0 > 55000;
  if (what === "locks") return finish(errors, "уровней " + checkLocks(from, count === Infinity ? 200 : count, rowsToo, fail, late) + " по " + ORDERS + " прохождений", t0);
  if (what === "figures") return finish(errors, "фигур " + checkFigures(from, count, rowsToo, fail, late), t0);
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
    if (rows.length === LV.length) errors.push(...planFirst(LV));
    console.log(jumps.length ? "\nСкачки сложности:\n" + jumps.join("\n") : "\nСкачков сложности нет");
    shapesUsed(rows);
    warnSame(rows);
  }

  if (what !== "levels") {
    const rows = [], times = [], seen = new Map();
    errors.push(...checkFeasts());
    if (rowsToo) console.log("\n" + HEAD);
    // без параметров 200 дней; второй раз собираем каждый десятый
    for (let k = from - 1; k < (count === Infinity ? DAYS : from - 1 + count); k++) {
      const date = new Date(FIRST_DAY + k * 864e5).toISOString().slice(0, 10);
      const t = performance.now();
      if (t - t0 > 55000) { errors.push("за 55 с дошли только до дня " + k + ", запускайте частями: daily " + (k + 1) + " 50"); break; }
      let L = null;
      days++;
      try { L = BT.Gen.daily(date); } catch (e) { fail(date, ["не собрался: " + e.message]); continue; }
      times.push(performance.now() - t);
      const text = JSON.stringify(L), { errors: e, stat: m } = verify(L), body = JSON.stringify(L && L.ribbons);
      const { ch, shape, size } = BT.Gen.dailyLook(date);
      if (ch !== L.ch || shape !== L.shape || String(size) !== String(L.size)) e.push("dailyLook обещает другое: " + JSON.stringify({ ch, shape, size }));
      if (seen.has(body)) e.push("повтор дня " + seen.get(body));
      seen.set(body, date);
      if (k % 10 === 0 && JSON.stringify(BT.Gen.daily(date)) !== text) e.push("второй вызов дал другой уровень");
      fail(date, e);
      if (m) { rows.push({ id: date, m }); if (rowsToo) console.log(row(date, m)); }
    }
    console.log("\nЕжедневные: " + days);
    summary(rows.map(r => r.m));
    if (times.length) console.log("  сборка          среднее " + (times.reduce((a, b) => a + b, 0) / times.length).toFixed(0) + " мс, худшее " + Math.max(...times).toFixed(0) + " мс");
    shapesUsed(rows);
    warnSame(rows);
  }
  if (!done && !days) errors.push("в этом диапазоне нечего проверять");
  finish(errors, "уровней " + done + ", ежедневных " + days, t0);
}

module.exports = { FIGURES, planNext, load, verify, surface, adjacent, checkShape, crossCheckAll, engineRules, selfTest, prepare, rangeArgs, finish, summary, shapesUsed, warnSame, jump, row, HEAD };
if (require.main === module) main();
