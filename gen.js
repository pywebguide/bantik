// Генератор уровней «Бантика» на объёмной коробке. Работает и в браузере, и в node. Нужен box.js.
// Ленты кладём в обратном порядке снятия: у каждой новой путь от наконечника до края стороны свободен,
// поэтому уровень проходим по построению. Случайность только своя, по seed: результат повторяется.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  if (!BT.Box && typeof require === "function") require("./box.js");

  // ---------- случайные числа ----------
  function hash(s) {
    s = String(s);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function rng(seed) {
    let a = hash(seed);
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---------- таблицы поверхности ----------
  // Клетки по номерам. Для клетки i и направления d: next сосед, turn направление после шага, ray клетки до края.
  const nets = new Map();
  function netOf(size) {
    const name = size.join("x");
    if (nets.has(name)) return nets.get(name);
    const Box = BT.Box, cells = Box.cells(size), N = cells.length, id = new Map();
    cells.forEach((c, i) => id.set(Box.key(c), i));
    const net = {
      N, cells, id, face: cells.map(c => c[3]), dirs: [],
      next: new Int16Array(N * 6).fill(-1), turn: new Int8Array(N * 6).fill(-1), ray: new Array(N * 6),
    };
    cells.forEach((c, i) => {
      net.dirs.push(Box.around(c[3]));
      for (const d of net.dirs[i]) {
        const s = Box.step(size, c, d);
        net.next[i * 6 + d] = id.get(Box.key(s.c));
        net.turn[i * 6 + d] = s.d;
        net.ray[i * 6 + d] = Box.ray(size, c, d).map(q => id.get(Box.key(q)));
      }
    });
    if (nets.size > 12) nets.clear();
    nets.set(name, net);
    return net;
  }
  // Луч наконечника a, если соседняя с ним клетка ленты b
  function tipRay(net, a, b) {
    for (const d of net.dirs[a]) if (net.next[a * 6 + d] === b) return net.ray[a * 6 + (d ^ 1)];
    return null;
  }

  // ---------- решатель ----------
  // Лента внутри генератора: { p: номера клеток, k, seal, r1, r2 }, r1 и r2 лучи наконечника и начала.
  function aim(net, r) {
    const p = r.p, n = p.length;
    r.r1 = tipRay(net, p[n - 1], p[n - 2]);
    r.r2 = tipRay(net, p[0], p[1]);
  }
  function load(level) {
    const net = netOf(level.size), key = BT.Box.key;
    const list = level.ribbons.map(r => ({ p: r.p.map(c => net.id.get(key(c))), k: r.k, seal: r.seal || 0 }));
    for (const r of list) aim(net, r);
    return { net, list };
  }
  function gridOf(net, list) {
    const g = new Int16Array(net.N).fill(-1);
    list.forEach((r, i) => { for (const q of r.p) g[q] = i; });
    return g;
  }
  function open(g, ray) {
    for (let i = 0; i < ray.length; i++) if (g[ray[i]] >= 0) return false;
    return true;
  }
  const canGo = (g, r, removed) => !(r.k === "s" && removed < r.seal) && (open(g, r.r1) || (r.k === "d" && open(g, r.r2)));
  const lift = (g, r) => { for (const q of r.p) g[q] = -1; };

  // Снимаем волнами: волна = всё, что доступно одновременно.
  function peel(net, list) {
    const g = gridOf(net, list), order = [], waveOf = new Array(list.length).fill(-1);
    let left = list.map((_, i) => i), waves = 0;
    while (left.length) {
      const now = left.filter(i => canGo(g, list[i], order.length));
      if (!now.length) break;
      for (const i of now) { lift(g, list[i]); waveOf[i] = waves; order.push(i); }
      waves++;
      left = left.filter(i => waveOf[i] < 0);
    }
    return { ok: left.length === 0, order, waves, waveOf };
  }

  // avgMoves: среднее число доступных ходов по нескольким повторяемым прохождениям.
  function solve(level, runs) {
    const { net, list } = load(level), res = peel(net, list);
    runs = runs || 16;
    let sum = 0, cnt = 0;
    for (let k = 0; res.ok && k < runs; k++) {
      const rnd = rng("play" + k), g = gridOf(net, list), left = list.map((_, i) => i);
      for (let removed = 0; left.length; removed++) {
        const now = left.filter(i => canGo(g, list[i], removed));
        sum += now.length; cnt++;
        const i = now[Math.floor(rnd() * now.length)];
        lift(g, list[i]);
        left.splice(left.indexOf(i), 1);
      }
    }
    return { ok: res.ok, order: res.order, waves: res.waves, avgMoves: cnt ? Math.round(sum / cnt * 100) / 100 : 0 };
  }

  // ---------- укладка ----------
  const crosses = (net, p) => p.some((q, i) => i > 0 && net.face[q] !== net.face[p[i - 1]]);

  function lay(o, net, rnd) {
    const { N, next, turn, face, dirs } = net;
    const g = new Int16Array(N).fill(-1), used = new Int32Array(N), list = [];
    let mark = 0, over = 0; // over: сколько лент уже переходит через ребро
    // Можно ли ленте перейти с клетки a на b. calm: видимые стороны не связываем с невидимыми.
    const pass = (a, b) => face[a] === face[b] || (o.cross > 0 && !(o.calm && (face[a] ^ face[b]) & 1));
    const degree = i => {
      let n = 0;
      for (const d of dirs[i]) { const j = next[i * 6 + d]; if (g[j] < 0 && used[j] !== mark && pass(i, j)) n++; }
      return n;
    };

    // Тело растёт от наконечника назад, свой луч не трогает, жмётся к занятым клеткам.
    const grow = (head, d, ray, len, want) => {
      mark++;
      let at = next[head * 6 + (d ^ 1)], dir = turn[head * 6 + (d ^ 1)], went = face[at] !== face[head];
      if (g[at] >= 0 || !pass(head, at) || (went && !want)) return null;
      const path = [head, at];
      used[head] = used[at] = mark;
      while (path.length < len) {
        let best = -1, bestS = -1e9;
        for (const e of dirs[at]) {
          const j = next[at * 6 + e];
          if (g[j] >= 0 || used[j] === mark || ray.includes(j)) continue;
          const jump = face[j] !== face[at];
          if (jump && (!want || !pass(at, j))) continue;
          const s = -degree(j) * 1.1 + (e === dir ? 0.5 : 0) + (jump ? (went ? -1 : 2.5) : 0) + rnd() * 2.2;
          if (s > bestS) { bestS = s; best = e; }
        }
        if (best < 0) break;
        const j = next[at * 6 + best];
        if (face[j] !== face[at]) went = true;
        dir = turn[at * 6 + best];
        at = j;
        path.push(at); used[at] = mark;
      }
      if (path.length < o.minLen) return null;
      let lonely = 0;
      for (const q of path) for (const e of dirs[q]) {
        const j = next[q * 6 + e];
        if (g[j] >= 0 || used[j] === mark) continue;
        const dg = degree(j);
        if (dg === 0) lonely += 1; else if (dg === 1) lonely += 0.12;
      }
      return { p: path.reverse(), lonely, went };
    };

    for (;;) {
      const heads = [];
      for (let i = 0; i < N; i++) {
        if (g[i] >= 0) continue;
        for (const d of dirs[i]) {
          if (g[next[i * 6 + (d ^ 1)]] >= 0) continue;
          const ray = net.ray[i * 6 + d];
          if (open(g, ray)) heads.push({ i, d, ray, s: ray.length * o.deep + rnd() * 5 });
        }
      }
      if (!heads.length) break;
      heads.sort((a, b) => b.s - a.s);
      const want = o.cross > 0 && over < o.cross * (list.length + 1);
      let best = null, bestS = -1e9;
      for (let i = 0, tried = 0; i < heads.length && (tried < 9 || !best); i++, tried++) {
        const q = heads[i], len = o.minLen + Math.floor(rnd() * (o.maxLen - o.minLen + 1));
        const got = grow(q.i, q.d, q.ray, len, want);
        if (!got) continue;
        const s = q.s + Math.min(got.p.length, len) * 0.35 - got.lonely * 7 + (want && got.went ? 5 : 0);
        if (s > bestS) { bestS = s; best = got; }
      }
      if (!best) break;
      for (const q of best.p) g[q] = list.length;
      if (best.went) over++;
      const r = { p: best.p };
      aim(net, r);
      list.push(r);
    }
    const empty = fillHoles(o, net, list, g, pass, rnd);
    shuffle(list, rnd); // порядок в массиве не должен выдавать решение
    return { list, fill: 1 - empty / N };
  }

  // Оставшиеся клетки: дорастить хвост соседа, завести петлю в тело, вставить короткую ленту
  // или разрезать соседа и отдать клетку его половине. Каждую правку проверяет решатель.
  function fillHoles(o, net, list, g, pass, rnd) {
    const { N, next, face, dirs } = net, top = o.maxLen + 3;
    const near = i => dirs[i].map(d => next[i * 6 + d]);
    let over = list.filter(r => crosses(net, r.p)).length;
    // Меняем ленту v на новые пути; не вышло, возвращаем как было
    const swap = (v, paths) => {
      const old = list[v], size = list.length;
      paths.forEach((p, k) => {
        const r = { p };
        aim(net, r);
        if (k === 0 && v < size) list[v] = r; else list.push(r);
      });
      if (!peel(net, list).ok) {
        list.length = size;
        if (old) list[v] = old;
        return false;
      }
      if (old) for (const q of old.p) g[q] = -1;
      paths.forEach((p, k) => { for (const q of p) g[q] = k === 0 ? v : size + k - (v < size ? 1 : 0); });
      over = list.filter(r => crosses(net, r.p)).length;
      return true;
    };
    for (let round = 0, moved = true; moved && round < 12; round++) {
      moved = false;
      const holes = [];
      for (let i = 0; i < N; i++) if (g[i] < 0) holes.push(i);
      for (const x of shuffle(holes, rnd)) {
        if (g[x] >= 0) continue;
        const ways = [];
        const add = (cost, v, paths) => {
          if (paths.some(p => p.length < 2 || p.some((q, i) => i > 0 && !pass(q, p[i - 1])))) return;
          // лишние переходы через ребро дороже, чем нужные
          const now = paths.filter(p => crosses(net, p)).length - (v < list.length && crosses(net, list[v].p) ? 1 : 0);
          if (now > 0 && over + now > o.cross * list.length + 1) cost += 4;
          if (now < 0) cost += 1;
          ways.push({ s: cost + rnd(), v, paths });
        };
        for (const a of near(x)) {
          const v = g[a];
          if (v < 0) {
            if (o.minLen <= 3) { add(6, list.length, [[x, a]]); add(6, list.length, [[a, x]]); }
            for (const b of near(a)) { // петля: ...c, b... превращается в ...c, x, a, b...
              if (g[b] < 0) continue;
              const p = list[g[b]].p, i = p.indexOf(b);
              if (p.length + 2 > top) continue;
              for (const c of near(x)) {
                if (i > 0 && p[i - 1] === c) add(1 + p.length / 10, g[b], [[...p.slice(0, i), x, a, ...p.slice(i)]]);
                if (i < p.length - 1 && p[i + 1] === c) add(1 + p.length / 10, g[b], [[...p.slice(0, i + 1), a, x, ...p.slice(i + 1)]]);
              }
            }
            continue;
          }
          const p = list[v].p, i = p.indexOf(a);
          if (i === 0 && p.length < top) add(p.length / 10, v, [[x, ...p]]);
          if (i === p.length - 1 && p.length < top) add(2 + p.length / 10, v, [[...p, x]]);
          const least = Math.min(3, o.minLen);
          if (i >= least && p.length - i + 1 >= least) {
            const rest = p.slice(0, i), half = [x, ...p.slice(i)];
            add(4, v, [half, rest]);
            add(4, v, [half, rest.slice().reverse()]);
          }
          if (i + 2 >= least && p.length - i - 1 >= least) {
            const rest = p.slice(i + 1), half = [...p.slice(0, i + 1), x];
            add(4, v, [rest, half]);
            add(4, v, [rest, half.slice().reverse()]);
          }
        }
        ways.sort((a, b) => a.s - b.s);
        for (const w of ways) if (swap(w.v, w.paths)) { moved = true; break; }
      }
    }
    let empty = 0;
    for (let i = 0; i < N; i++) if (g[i] < 0) empty++;
    return empty;
  }

  // ---------- украшение: двусторонние, сургуч, цвета ----------
  function addDoubles(net, list, count, rnd) {
    const ids = shuffle(list.map((_, i) => i), rnd).filter(i => {
      const r = list[i];
      return r.p.length >= 3 && !r.r2.some(q => r.p.includes(q)); // начало не упирается в своё тело
    });
    // лучше те, что не свободны сразу: тогда второй конец надо заметить
    const wave = peel(net, list).waveOf;
    ids.sort((a, b) => (wave[b] > 0) - (wave[a] > 0));
    for (const i of ids.slice(0, count)) list[i].k = "d";
  }
  function addSeals(net, list, count, rnd) {
    const n = list.length;
    // печать что-то меняет, если без неё лента ушла бы раньше
    const matters = i => {
      const r = list[i], now = peel(net, list);
      r.k = undefined;
      const was = peel(net, list);
      r.k = "s";
      return now.ok && now.waveOf[i] > was.waveOf[i];
    };
    for (let made = 0; made < count; made++) {
      const done = shuffle(list.map((_, i) => i), rnd).some(i => {
        const r = list[i];
        if (r.k || r.p.length < 3) return false;
        r.k = "s"; r.seal = Math.max(2, Math.round(n * (0.25 + rnd() * 0.4)));
        // новая печать не должна обесценить прежние
        if (list.every((q, j) => q.k !== "s" || matters(j))) return true;
        r.k = undefined; r.seal = 0;
        return false;
      });
      if (!done) break;
    }
  }
  function paint(net, list, colors, rnd) {
    const g = gridOf(net, list), n = list.length;
    const touch = list.map(() => new Map());
    for (let i = 0; i < net.N; i++) for (const d of net.dirs[i]) {
      const u = g[i], v = g[net.next[i * 6 + d]];
      if (u >= 0 && v >= 0 && u !== v) touch[u].set(v, (touch[u].get(v) || 0) + 1);
    }
    const col = new Array(n).fill(-1), used = new Array(colors).fill(0);
    const ids = shuffle(list.map((_, i) => i), rnd).sort((a, b) => touch[b].size - touch[a].size);
    for (let round = 0; round < 6; round++) for (const i of ids) {
      const bad = new Array(colors).fill(0);
      touch[i].forEach((v, j) => { if (col[j] >= 0) bad[col[j]] += v; });
      if (col[i] >= 0) used[col[i]]--;
      let best = 0, bestS = 1e9;
      for (let c = 0; c < colors; c++) {
        const s = bad[c] * 100 + used[c] + rnd() * 0.5;
        if (s < bestS) { bestS = s; best = c; }
      }
      col[i] = best; used[best]++;
    }
    return col;
  }

  // ---------- сборка ----------
  // Ещё можно задать: deep насколько тянет к длинным лучам (больше значит запутаннее),
  // colors число оттенков, calm не связывать лентами видимые спереди стороны (+x, +y, +z) с остальными.
  function make(opts) {
    const o = {
      seed: 1, ch: 0, size: [4, 4, 4], fill: 0.96, minLen: 3, maxLen: 7, dbl: 0, seals: 0, cross: 0.35,
      tries: 6, deep: 1, colors: 6, calm: false,
    };
    for (const k in opts) if (opts[k] !== undefined) o[k] = opts[k];
    o.minLen = Math.max(2, o.minLen);
    o.maxLen = Math.max(o.minLen, o.maxLen);
    const net = netOf(o.size);
    let best = null;
    for (let t = 0; t < o.tries; t++) {
      const got = lay(o, net, rng(o.seed + "/" + t));
      if (!best || got.fill > best.fill) best = got;
      if (best.fill >= o.fill) break;
    }
    const rnd = rng(o.seed + "/look"), list = best.list;
    if (o.dbl) addDoubles(net, list, o.dbl, rnd);
    if (o.seals) addSeals(net, list, o.seals, rnd);
    const col = paint(net, list, Math.min(6, o.colors), rnd);
    return {
      id: o.id === undefined ? "g-" + o.seed : o.id, ch: o.ch, size: o.size.slice(),
      ribbons: list.map((r, i) => {
        const out = { c: col[i], p: r.p.map(q => net.cells[q].slice()) };
        if (r.k) out.k = r.k;
        if (r.k === "s") out.seal = r.seal;
        return out;
      }),
    };
  }

  // Доля занятых клеток и доля лент, переходящих через ребро
  function stats(level) {
    const [a, b, c] = level.size;
    let used = 0, over = 0;
    for (const r of level.ribbons) {
      used += r.p.length;
      if (r.p.some(q => q[3] !== r.p[0][3])) over++;
    }
    return { fill: used / (2 * (a * b + b * c + a * c)), cross: over / level.ribbons.length };
  }
  // Сложность: сколько надо высматривать свободную ленту плюс глубина. Лёгкие от 5, самые трудные за 100.
  function hard(level, res) {
    const n = level.ribbons.length;
    return n * Math.log2((n + 1) / 2 / res.avgMoves) + res.waves;
  }

  // Подарок дня: размер зависит от даты, из нескольких вариантов берём самый запутанный.
  function daily(date) {
    const rnd = rng("day/" + date), side = () => 4 + Math.floor(rnd() * 4);
    let size;
    do size = [side(), side() + (rnd() < 0.3 ? 1 : 0), side()];
    while (size[0] * size[1] + size[1] * size[2] + size[0] * size[2] < 60 || size[0] * size[1] + size[1] * size[2] + size[0] * size[2] > 125);
    const o = {
      id: "d-" + date, ch: Math.floor(rnd() * 6), size, minLen: 3, maxLen: 6 + Math.floor(rnd() * 3), deep: 2,
      dbl: 1 + Math.floor(rnd() * 3), seals: Math.floor(rnd() * 3), cross: 0.3 + rnd() * 0.2, tries: 3,
    };
    let best = null, bestS = -1e9;
    for (let v = 0; v < 4; v++) {
      o.seed = "day/" + date + "/" + v;
      const level = make(o), res = solve(level, 4);
      if (!res.ok) continue;
      const s = hard(level, res) - Math.max(0, 0.96 - stats(level).fill) * 500;
      if (s > bestS) { bestS = s; best = level; }
    }
    return best;
  }

  BT.Gen = { make, solve, daily, stats, hard };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Gen;
})(typeof window !== "undefined" ? window : globalThis);
