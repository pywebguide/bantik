// Генератор уровней «Бантика» на коробках и фигурах из кубиков. Работает и в браузере, и в node.
// Нужен box.js, а для фигур и shapes.js.
// Ленты кладём в обратном порядке снятия: у каждой новой путь от наконечника свободен и не упирается в стенку,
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
  // Клетки по номерам. Для клетки i и направления d: next сосед, turn направление после шага,
  // ray клетки до края или null, если впереди стенка фигуры и лететь туда нельзя.
  const nets = new Map();
  function netOf(level) {
    const name = level.shape || level.size.join("x");
    if (nets.has(name)) return nets.get(name);
    const Box = BT.Box, size = Box.body(level), cells = Box.cells(size), N = cells.length, id = new Map();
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
        const way = Box.ray(size, c, d);
        net.ray[i * 6 + d] = way.wall ? null : way.map(q => id.get(Box.key(q)));
      }
    });
    // tight: клетка в углу, откуда вылететь почти некуда; её лучше закрыть телом ленты
    net.tight = cells.map((_, i) => Math.max(0, 3 - net.dirs[i].filter(d => net.ray[i * 6 + d]).length));
    if (nets.size > 24) nets.clear();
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
  // У запертой ещё by: номер ленты с ключом. У вертушки near: номера соседок по начальной раскладке.
  function aim(net, r) {
    const p = r.p, n = p.length;
    r.r1 = tipRay(net, p[n - 1], p[n - 2]);
    r.r2 = tipRay(net, p[0], p[1]);
  }
  function load(level) {
    const net = netOf(level), key = BT.Box.key;
    const list = level.ribbons.map(r => ({ p: r.p.map(c => net.id.get(key(c))), k: r.k, seal: r.seal || 0 }));
    for (const r of list) aim(net, r);
    level.ribbons.forEach((r, i) => {
      if (r.k === "l") list[i].by = level.ribbons.findIndex(o => o.key === r.lock);
    });
    if (list.some(r => r.k === "t")) {
      const g = gridOf(net, list);
      list.forEach((r, i) => { if (r.k === "t") r.near = nearOf(net, g, list, i); });
    }
    return { net, list };
  }
  // Соседки ленты i: хоть одна клетка в одном шаге
  function nearOf(net, g, list, i) {
    const out = new Set();
    for (const q of list[i].p) for (const d of net.dirs[q]) {
      const v = g[net.next[q * 6 + d]];
      if (v >= 0 && v !== i) out.add(v);
    }
    return [...out];
  }
  function gridOf(net, list) {
    const g = new Int16Array(net.N).fill(-1);
    list.forEach((r, i) => { for (const q of r.p) g[q] = i; });
    return g;
  }
  function open(g, ray) {
    if (!ray) return false;
    for (let i = 0; i < ray.length; i++) if (g[ray[i]] >= 0) return false;
    return true;
  }
  const lies = (g, list, i) => g[list[i].p[0]] === i; // ещё на фигуре
  // Вертушку считаем доступной, только когда свободны оба конца: тогда лишнее снятие никогда не запирает
  // то, что уже доступно, и при любом порядке ход есть всегда.
  const canGo = (g, r, removed, list) => !(r.k === "s" && removed < r.seal) && !(r.k === "l" && lies(g, list, r.by)) &&
    (r.k === "t" ? open(g, r.r1) && open(g, r.r2) : open(g, r.r1) || (r.k === "d" && open(g, r.r2)));
  // А так в самой игре: вертушка летит туда, куда смотрит сейчас
  const flipped = (g, list, r) => r.near.reduce((n, j) => n + !lies(g, list, j), 0) % 2 === 1;
  const goes = (g, r, removed, list) => (r.k === "t" ? open(g, flipped(g, list, r) ? r.r2 : r.r1) : canGo(g, r, removed, list));
  const lift = (g, r) => { for (const q of r.p) g[q] = -1; };

  // Снимаем волнами: волна = всё, что доступно одновременно.
  function peel(net, list) {
    const g = gridOf(net, list), order = [], waveOf = new Array(list.length).fill(-1);
    let left = list.map((_, i) => i), waves = 0;
    while (left.length) {
      const now = left.filter(i => canGo(g, list[i], order.length, list));
      if (!now.length) break;
      for (const i of now) { lift(g, list[i]); waveOf[i] = waves; order.push(i); }
      waves++;
      left = left.filter(i => waveOf[i] < 0);
    }
    return { ok: left.length === 0, order, waves, waveOf };
  }

  // Быстрый ответ, снимается ли всё (без печатей и двусторонних): лента ждёт того, кто первым лежит на её луче.
  function clears(list, g) {
    const n = list.length, at = new Int32Array(n), wait = list.map(() => []), gone = new Uint8Array(n), todo = [];
    let left = n;
    const look = i => {
      const ray = list[i].r1;
      if (!ray) return;
      for (let k = at[i]; k < ray.length; k++) {
        const v = g[ray[k]];
        if (v >= 0 && !gone[v]) { at[i] = k; if (v !== i) wait[v].push(i); return; }
      }
      gone[i] = 1; left--; todo.push(i);
    };
    for (let i = 0; i < n; i++) look(i);
    while (todo.length) for (const i of wait[todo.pop()]) look(i);
    return left === 0;
  }

  // avgMoves: среднее число доступных ходов по нескольким повторяемым прохождениям.
  function solve(level, runs) {
    const { net, list } = load(level), res = peel(net, list);
    runs = runs || 16;
    let sum = 0, cnt = 0;
    for (let k = 0; res.ok && k < runs; k++) {
      const rnd = rng("play" + k), g = gridOf(net, list), left = list.map((_, i) => i);
      for (let removed = 0; left.length; removed++) {
        const now = left.filter(i => goes(g, list[i], removed, list));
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
      if (g[at] >= 0 || !pass(head, at) || (went && !want) || ray.includes(at)) return null;
      const path = [head, at];
      used[head] = used[at] = mark;
      while (path.length < len) {
        let best = -1, bestS = -1e9;
        for (const e of dirs[at]) {
          const j = next[at * 6 + e];
          if (g[j] >= 0 || used[j] === mark || ray.includes(j)) continue;
          const jump = face[j] !== face[at];
          if (jump && (!want || !pass(at, j))) continue;
          const s = -degree(j) * 1.1 + (e === dir ? 0.5 : 0) + (jump ? (went ? o.wrap[1] : o.wrap[0]) : 0) + net.tight[j] * 1.2 + rnd() * 2.2;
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
          if (open(g, ray)) heads.push({ i, d, ray, s: Math.min(ray.length, 8) * o.deep + rnd() * 5 });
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
      const old = list[v], size = list.length, own = k => (k === 0 ? v : size + k - (v < size ? 1 : 0));
      paths.forEach((p, k) => {
        const r = { p };
        aim(net, r);
        if (k === 0 && v < size) list[v] = r; else list.push(r);
      });
      if (old) for (const q of old.p) g[q] = -1;
      paths.forEach((p, k) => { for (const q of p) g[q] = own(k); });
      if (!clears(list, g)) {
        for (const p of paths) for (const q of p) g[q] = -1;
        list.length = size;
        if (old) { list[v] = old; for (const q of old.p) g[q] = v; }
        return false;
      }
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
      return r.p.length >= 3 && r.r2 && !r.r2.some(q => r.p.includes(q)); // начало не смотрит ни в стенку, ни в своё тело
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
  // Лента i под печатью или замком: без них она ушла бы раньше
  function delays(net, list, i, now) {
    const r = list[i], k = r.k;
    r.k = undefined;
    const was = peel(net, list);
    r.k = k;
    return now.waveOf[i] > was.waveOf[i];
  }
  // Вертушки в десяти повторяемых прохождениях: в скольких держала, глядя не туда (другой конец был свободен),
  // и в скольких обычная стрелка на её месте ушла бы раньше или другим концом.
  function turnsWork(net, list) {
    const ids = [];
    list.forEach((r, i) => { if (r.k === "t") ids.push(i); });
    if (!ids.length) return true;
    const held = new Map(ids.map(i => [i, 0])), other = new Map(held);
    for (let k = 0; k < 10; k++) {
      const rnd = rng("turn" + k), g = gridOf(net, list), left = list.map((_, i) => i), seen = new Set(), kept = new Set();
      for (let removed = 0; left.length; removed++) {
        for (const i of ids) {
          if (!lies(g, list, i)) continue;
          const r = list[i], a = open(g, r.r1), b = open(g, r.r2);
          if (a === b) continue;
          const f = flipped(g, list, r);
          if (f ? a : b) kept.add(i);
          if (f && a) seen.add(i);
        }
        const now = left.filter(i => goes(g, list[i], removed, list)), i = now[Math.floor(rnd() * now.length)];
        if (list[i].k === "t" && flipped(g, list, list[i])) seen.add(i);
        lift(g, list[i]);
        left.splice(left.indexOf(i), 1);
      }
      for (const i of seen) other.set(i, other.get(i) + 1);
      for (const i of kept) held.set(i, held.get(i) + 1);
    }
    return ids.every(i => held.get(i) >= 4 && other.get(i) >= 4);
  }
  // Всё снимается, и ни одно препятствие не стоит для красоты
  function allWork(net, list) {
    const now = peel(net, list);
    return now.ok && list.every((r, i) => (r.k !== "s" && r.k !== "l") || delays(net, list, i, now)) && turnsWork(net, list);
  }
  function addTurns(net, list, count, rnd) {
    const g = gridOf(net, list);
    const ids = shuffle(list.map((_, i) => i), rnd).filter(i => {
      const r = list[i];
      return !r.k && r.p.length >= 3 && r.r1 && r.r2 && !r.r2.some(q => r.p.includes(q)) && r.r1.length + r.r2.length > 0;
    });
    let made = 0;
    for (const i of ids) {
      if (made >= count) break;
      const r = list[i];
      r.k = "t"; r.near = nearOf(net, g, list, i);
      if (allWork(net, list)) made++; else { r.k = undefined; delete r.near; }
    }
  }
  // Запираем то, что без замка ушло бы не позже ключа
  function addLocks(net, list, count, rnd) {
    for (let n = 1; n <= Math.min(3, count); n++) {
      const wave = peel(net, list).waveOf, pairs = [];
      const free = list.map((_, i) => i).filter(i => !list[i].k && !list[i].key && list[i].p.length >= 3);
      for (const i of free) for (const j of free) {
        if (i !== j && wave[i] <= wave[j]) pairs.push({ i, j, s: Math.min(3, wave[j] - wave[i]) + rnd() * 4 });
      }
      pairs.sort((a, b) => b.s - a.s);
      const done = pairs.slice(0, 60).some(({ i, j }) => {
        const r = list[i];
        r.k = "l"; r.by = j; r.lock = n;
        if (allWork(net, list)) { list[j].key = n; return true; }
        r.k = undefined; delete r.by; delete r.lock;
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
      seed: 1, ch: 0, size: [4, 4, 4], fill: 0.96, minLen: 3, maxLen: 7, dbl: 0, seals: 0, locks: 0, turns: 0, cross: 0.35,
      tries: 6, deep: 1, colors: 6, calm: false, wrap: [2.5, -1],
    };
    // У фигур стороны мелкие и ступеньками: без частых переходов через ребро их не заполнить
    if (opts.shape && !BT.Shapes[opts.shape]) throw new Error("нет фигуры " + opts.shape);
    if (opts.shape) Object.assign(o, { size: BT.Shapes[opts.shape].size, fill: 0.95, cross: 0.45, wrap: [0.8, -0.3] });
    for (const k in opts) if (opts[k] !== undefined && !(k === "size" && opts.shape)) o[k] = opts[k];
    o.minLen = Math.max(2, o.minLen);
    o.maxLen = Math.max(o.minLen, o.maxLen);
    const net = netOf(o);
    let best = null;
    for (let t = 0; t < o.tries; t++) {
      const got = lay(o, net, rng(o.seed + "/" + t));
      if (!best || got.fill > best.fill) best = got;
      if (best.fill >= o.fill) break;
    }
    const rnd = rng(o.seed + "/look"), list = best.list;
    if (o.dbl) addDoubles(net, list, o.dbl, rnd);
    if (o.seals) addSeals(net, list, o.seals, rnd);
    // Свои случайные числа: замки и вертушки не меняют ни раскладку, ни цвета
    if (o.turns) addTurns(net, list, o.turns, rng(o.seed + "/turns"));
    if (o.locks) addLocks(net, list, o.locks, rng(o.seed + "/locks"));
    const col = paint(net, list, Math.min(6, o.colors), rnd);
    const level = { id: o.id === undefined ? "g-" + o.seed : o.id, ch: o.ch, size: o.size.slice() };
    if (o.shape) level.shape = o.shape;
    level.ribbons = list.map((r, i) => {
      const out = { c: col[i], p: r.p.map(q => net.cells[q].slice()) };
      if (r.k) out.k = r.k;
      if (r.k === "s") out.seal = r.seal;
      if (r.k === "l") out.lock = r.lock;
      if (r.key) out.key = r.key;
      return out;
    });
    return level;
  }

  // Доля занятых клеток и доля лент, переходящих через ребро
  function stats(level) {
    let used = 0, over = 0;
    for (const r of level.ribbons) {
      used += r.p.length;
      if (r.p.some(q => q[3] !== r.p[0][3])) over++;
    }
    return { fill: used / netOf(level).N, cross: over / level.ribbons.length };
  }
  // Сложность: сколько надо высматривать свободную ленту плюс глубина. Лёгкие от 5, самые трудные за 100.
  function hard(level, res) {
    const n = level.ribbons.length;
    return n * Math.log2((n + 1) / 2 / res.avgMoves) + res.waves;
  }

  // Из count вариантов берём ближайший к сложности wish (Infinity: самый трудный). Недобор заполнения, замков и вертушек и коротышки дорого стоят.
  function choose(o, count, wish) {
    let best = null, bestS = -Infinity;
    for (let v = 0; v < count || (!best && v < 40); v++) {
      const level = make(Object.assign({}, o, { seed: o.seed + "/" + v })), res = solve(level, 4);
      if (!res.ok) continue;
      const h = hard(level, res), short = level.ribbons.filter(r => r.p.length < 3).length;
      const lack = (o.locks || 0) + (o.turns || 0) && (o.locks || 0) + (o.turns || 0) - level.ribbons.filter(r => r.k === "l" || r.k === "t").length;
      const s = (wish < Infinity ? -Math.abs(wish - h) : h) - short * 12 - Math.max(0, 0.96 - stats(level).fill) * 500 - lack * 60;
      if (s > bestS) { bestS = s; best = level; }
    }
    if (!best) throw new Error("не собрался подарок " + o.id);
    return best;
  }

  // Подарок дня: всё зависит только от даты "ГГГГ-ММ-ДД". В праздники своя фигура, в другие дни фигура или коробка.
  const FEASTS = { "12-31": "tree", "01-01": "tree", "02-14": "heart", "03-08": "tulip" };
  // Список постоянный. Его порядок и длина решают, что выпадет в каждый день: допишешь фигуру, и поменяются прошлые дни.
  const DAILY = ["heart_s", "heart", "heart_big", "tree", "star", "house", "gift", "bow", "snowman", "mitten", "cup", "tulip", "letter_l", "butterfly", "cat"];
  // День знакомства BT.FOR.met: каждый год в этот день фигура из цифр ДДММ
  function metShape(day) {
    const m = /^\d{4}-(\d\d)-(\d\d)$/.exec((BT.FOR && BT.FOR.met) || "");
    return m && day.slice(5, 10) === m[1] + "-" + m[2] && BT.Word ? BT.Word.use(m[2] + m[1]) : null;
  }
  function dailyPlan(date) {
    const day = String(date), rnd = rng("day/" + day), feast = metShape(day) || { "2026-12-31": "y2027", "2027-01-01": "y2027" }[day] || FEASTS[day.slice(5, 10)];
    const o = { id: "d-" + day, seed: "day/" + day, ch: Math.floor(rnd() * 6), minLen: 3, dbl: 1 + Math.floor(rnd() * 3), seals: Math.floor(rnd() * 3) };
    if (feast || rnd() < 0.5) {
      o.shape = feast || DAILY[Math.floor(rnd() * DAILY.length)];
      o.maxLen = 8 + Math.floor(rnd() * 3);
      o.deep = 0.6;
      o.tries = 2;
      return { o, wish: feast ? 80 : 100 };
    }
    const side = () => 4 + Math.floor(rnd() * 4), half = s => s[0] * s[1] + s[1] * s[2] + s[0] * s[2];
    do o.size = [side(), side() + (rnd() < 0.3 ? 1 : 0), side()]; while (half(o.size) < 60 || half(o.size) > 125);
    o.maxLen = 6 + Math.floor(rnd() * 3);
    o.deep = 2;
    o.cross = 0.3 + rnd() * 0.2;
    o.tries = 3;
    return { o, wish: Infinity };
  }
  function daily(date) {
    const { o, wish } = dailyPlan(date);
    return choose(o, 6, wish);
  }
  // Как выглядит подарок дня, без сборки: { ch, size, shape? }
  function dailyLook(date) {
    const { ch, shape, size } = dailyPlan(date).o;
    return shape ? { ch, shape, size: BT.Shapes[shape].size.slice() } : { ch, size };
  }

  // Редкая фигура ("r-crown") или подарок ("g-..."): зависит только от аргументов. Замков и вертушек нет:
  // подарок могут открыть раньше, чем они встретятся в игре.
  function figure({ id, shape, ch, wish }) {
    if (/^w:/.test(shape) && !BT.Shapes[shape] && BT.Word) BT.Word.use(shape.slice(2));
    if (!BT.Shapes[shape]) throw new Error("нет фигуры " + shape);
    const N = netOf({ shape }).N;
    const o = { id, seed: "figure/" + id + "/" + shape, ch: ch || 0, shape, minLen: 3, maxLen: 9, deep: 0.6, tries: 1, dbl: 2, seals: 1 };
    // чем больше фигура, тем меньше вариантов: сборка должна быть незаметной
    return choose(o, Math.max(1, Math.min(6, Math.floor(1200 / N))), wish === undefined ? 90 : wish);
  }

  BT.Gen = { make, solve, choose, daily, dailyLook, figure, stats, hard };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Gen;
})(typeof window !== "undefined" ? window : globalThis);
