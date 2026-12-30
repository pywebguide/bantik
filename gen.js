// Генератор уровней «Бантика». Работает и в браузере, и в node.
// Ленты кладём в обратном порядке снятия: у каждой новой путь от наконечника до края свободен,
// поэтому уровень проходим по построению. Случайность только своя, по seed: результат повторяется.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];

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

  // ---------- решатель ----------
  function gridOf(level) {
    const g = new Int16Array(level.w * level.h).fill(-1);
    level.ribbons.forEach((r, i) => { for (const q of r.p) g[q[1] * level.w + q[0]] = i; });
    return g;
  }
  function rayFree(g, w, h, a, b) { // a наконечник, b соседняя с ним точка
    const dx = a[0] - b[0], dy = a[1] - b[1];
    let x = a[0] + dx, y = a[1] + dy;
    while (x >= 0 && y >= 0 && x < w && y < h) {
      if (g[y * w + x] >= 0) return false;
      x += dx; y += dy;
    }
    return true;
  }
  function canGo(g, level, i, removed) {
    const r = level.ribbons[i], p = r.p, n = p.length;
    if (r.k === "s" && removed < r.seal) return false;
    if (rayFree(g, level.w, level.h, p[n - 1], p[n - 2])) return true;
    return r.k === "d" && rayFree(g, level.w, level.h, p[0], p[1]);
  }
  function lift(g, w, r) { for (const q of r.p) g[q[1] * w + q[0]] = -1; }

  // Снимаем волнами: волна = всё, что доступно одновременно.
  function peel(level) {
    const g = gridOf(level), order = [], waveOf = new Array(level.ribbons.length).fill(-1);
    let left = level.ribbons.map((_, i) => i), waves = 0;
    while (left.length) {
      const now = left.filter(i => canGo(g, level, i, order.length));
      if (!now.length) break;
      for (const i of now) { lift(g, level.w, level.ribbons[i]); waveOf[i] = waves; order.push(i); }
      waves++;
      left = left.filter(i => waveOf[i] < 0);
    }
    return { ok: left.length === 0, order, waves, waveOf };
  }

  // Среднее число доступных ходов по нескольким повторяемым прохождениям.
  function solve(level, runs) {
    const res = peel(level);
    runs = runs || 16;
    let sum = 0, cnt = 0;
    for (let k = 0; res.ok && k < runs; k++) {
      const rnd = rng("play" + k), g = gridOf(level);
      let left = level.ribbons.map((_, i) => i), removed = 0;
      while (left.length) {
        const now = left.filter(i => canGo(g, level, i, removed));
        sum += now.length; cnt++;
        const i = now[Math.floor(rnd() * now.length)];
        lift(g, level.w, level.ribbons[i]);
        left = left.filter(j => j !== i);
        removed++;
      }
    }
    return { ok: res.ok, order: res.order, waves: res.waves, avgMoves: cnt ? Math.round(sum / cnt * 100) / 100 : 0 };
  }

  // ---------- укладка ----------
  function lay(o, rnd) {
    const w = o.w, h = o.h, N = w * h;
    const g = new Int16Array(N).fill(-1); // -1 свободно, -2 вне коробки
    let total = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (o.mask && o.mask[y][x] !== "#") g[y * w + x] = -2; else total++;
    }
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -2 : g[y * w + x]);
    const degree = (x, y, used) => {
      let n = 0;
      for (let d = 0; d < 4; d++) {
        const a = x + DX[d], b = y + DY[d];
        if (at(a, b) === -1 && !used.has(b * w + a)) n++;
      }
      return n;
    };
    const ribbons = [];

    // Клетки луча или null, если он упирается в ленту.
    const rayCells = (x, y, d) => {
      const out = new Set();
      let a = x + DX[d], b = y + DY[d];
      while (a >= 0 && b >= 0 && a < w && b < h) {
        if (g[b * w + a] >= 0) return null;
        out.add(b * w + a);
        a += DX[d]; b += DY[d];
      }
      return out;
    };

    // Тело растёт от наконечника назад, луч не трогает, жмётся к занятым клеткам.
    const grow = (x, y, d, ray, len) => {
      const path = [[x, y]], used = new Set([y * w + x]);
      let px = x - DX[d], py = y - DY[d], dir = (d + 2) % 4;
      if (at(px, py) !== -1) return null;
      path.push([px, py]); used.add(py * w + px);
      while (path.length < len) {
        let best = -1, bestS = -1e9;
        for (let e = 0; e < 4; e++) {
          const a = px + DX[e], b = py + DY[e], k = b * w + a;
          if (at(a, b) !== -1 || used.has(k) || ray.has(k)) continue;
          const s = -degree(a, b, used) * 1.1 + (e === dir ? o.straight : 0) + rnd() * 2.2;
          if (s > bestS) { bestS = s; best = e; }
        }
        if (best < 0) break;
        px += DX[best]; py += DY[best]; dir = best;
        path.push([px, py]); used.add(py * w + px);
      }
      if (path.length < o.minLen) return null;
      let lonely = 0;
      const seen = new Set();
      for (const q of path) for (let e = 0; e < 4; e++) {
        const a = q[0] + DX[e], b = q[1] + DY[e], k = b * w + a;
        if (at(a, b) !== -1 || used.has(k) || seen.has(k)) continue;
        seen.add(k);
        const dg = degree(a, b, used);
        if (dg === 0) lonely += 1; else if (dg === 1) lonely += 0.12;
      }
      return { path: path.reverse(), lonely };
    };

    for (;;) {
      const heads = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (g[y * w + x] !== -1) continue;
        for (let d = 0; d < 4; d++) {
          if (at(x - DX[d], y - DY[d]) !== -1) continue;
          const ray = rayCells(x, y, d);
          if (!ray) continue;
          let inside = 0;
          for (const k of ray) if (g[k] === -1) inside++;
          heads.push({ x, y, d, ray, s: inside * o.deep + rnd() * 5 });
        }
      }
      if (!heads.length) break;
      heads.sort((a, b) => b.s - a.s);
      let best = null, bestS = -1e9;
      for (let i = 0, tried = 0; i < heads.length && (tried < 9 || !best); i++, tried++) {
        const q = heads[i];
        const len = o.minLen + Math.floor(rnd() * (o.maxLen - o.minLen + 1));
        const got = grow(q.x, q.y, q.d, q.ray, len);
        if (!got) continue;
        const s = q.s + Math.min(got.path.length, len) * 0.35 - got.lonely * 7;
        if (s > bestS) { bestS = s; best = got; }
      }
      if (!best) break;
      for (const c of best.path) g[c[1] * w + c[0]] = ribbons.length;
      ribbons.push({ c: 0, p: best.path });
    }

    const level = { w, h, ribbons };
    fillHoles(level, g, o, rnd);
    let empty = 0;
    for (let i = 0; i < N; i++) if (g[i] === -1) empty++;
    // порядок в массиве перемешиваем, чтобы он не выдавал решение
    shuffle(ribbons, rnd);
    return { ribbons, fill: 1 - empty / total, empty };
  }

  // Оставшиеся клетки: дорастить хвост соседа или вставить короткую ленту. Каждую правку проверяет решатель.
  function fillHoles(level, g, o, rnd) {
    const w = o.w, h = o.h, list = level.ribbons;
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -2 : g[y * w + x]);
    for (let pass = 0, moved = true; moved && pass < 12; pass++) {
      moved = false;
      const cells = [];
      for (let i = 0; i < g.length; i++) if (g[i] === -1) cells.push(i);
      for (const k of shuffle(cells, rnd)) {
        if (g[k] !== -1) continue;
        const x = k % w, y = (k - x) / w;
        const opts = [];
        for (let e = 0; e < 4; e++) {
          const a = x + DX[e], b = y + DY[e], v = at(a, b);
          if (v === -1) { opts.push([5 + rnd(), -1, a, b]); opts.push([5 + rnd(), -2, a, b]); }
          else if (v >= 0) {
            const p = list[v].p;
            if (p[0][0] === a && p[0][1] === b && p.length < o.maxLen + 3) opts.push([p.length / 10 + rnd(), v, a, b]);
          }
        }
        opts.sort((a, b) => a[0] - b[0]);
        for (const q of opts) {
          if (q[1] >= 0) {
            list[q[1]].p.unshift([x, y]); g[k] = q[1];
            if (peel(level).ok) { moved = true; break; }
            list[q[1]].p.shift(); g[k] = -1;
          } else if (o.minLen <= 3) {
            const p = q[1] === -1 ? [[x, y], [q[2], q[3]]] : [[q[2], q[3]], [x, y]];
            list.push({ c: 0, p });
            if (peel(level).ok) {
              g[k] = g[q[3] * w + q[2]] = list.length - 1; moved = true; break;
            }
            list.pop();
          }
        }
      }
    }
  }

  // ---------- украшение: двусторонние, сургуч, цвета ----------
  function selfHit(p) { // упирается ли начало ленты в собственное тело
    const dx = p[0][0] - p[1][0], dy = p[0][1] - p[1][1];
    return p.some((q, i) => i > 0 && (dx ? q[1] === p[0][1] && (q[0] - p[0][0]) * dx > 0 : q[0] === p[0][0] && (q[1] - p[0][1]) * dy > 0));
  }
  function addDoubles(level, count, rnd) {
    const ids = shuffle(level.ribbons.map((_, i) => i).filter(i => level.ribbons[i].p.length >= 3 && !selfHit(level.ribbons[i].p)), rnd);
    // лучше те, что не свободны сразу: тогда второй конец надо заметить
    const wave = peel(level).waveOf;
    ids.sort((a, b) => (wave[b] > 0) - (wave[a] > 0));
    for (const i of ids.slice(0, count)) level.ribbons[i].k = "d";
  }
  function addSeals(level, count, rnd) {
    const n = level.ribbons.length;
    for (let made = 0; made < count; made++) {
      const base = peel(level), cand = shuffle(level.ribbons.map((_, i) => i), rnd);
      let done = false;
      for (const i of cand) {
        const r = level.ribbons[i];
        if (r.k || r.p.length < 3) continue;
        const N = Math.max(2, Math.round(n * (0.25 + rnd() * 0.4)));
        r.k = "s"; r.seal = N;
        const now = peel(level);
        // печать должна что-то менять: лента уходит позже, чем ушла бы без неё
        if (now.ok && now.waveOf[i] > base.waveOf[i]) { done = true; break; }
        delete r.k; delete r.seal;
      }
      if (!done) break;
    }
  }
  function paint(level, colors, rnd) {
    const g = gridOf(level), n = level.ribbons.length, w = level.w, h = level.h;
    const touch = Array.from({ length: n }, () => new Map());
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let e = 0; e < 2; e++) {
      const a = x + DX[e], b = y + DY[e];
      if (a >= w || b >= h) continue;
      const u = g[y * w + x], v = g[b * w + a];
      if (u < 0 || v < 0 || u === v) continue;
      touch[u].set(v, (touch[u].get(v) || 0) + 1);
      touch[v].set(u, (touch[v].get(u) || 0) + 1);
    }
    const col = new Array(n).fill(-1), used = new Array(colors).fill(0);
    const ids = shuffle(level.ribbons.map((_, i) => i), rnd).sort((a, b) => touch[b].size - touch[a].size);
    for (let pass = 0; pass < 4; pass++) for (const i of ids) {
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
    level.ribbons.forEach((r, i) => { r.c = col[i]; });
  }

  // ---------- сборка ----------
  function make(opts) {
    const o = {
      seed: 1, ch: 0, w: 7, h: 9, mask: null, fill: 0.93, minLen: 3, maxLen: 7, dbl: 0, seals: 0,
      deep: 1, straight: 0.5, colors: 6, tries: 8,
    };
    for (const k in opts) if (opts[k] !== undefined) o[k] = opts[k];
    if (o.mask) { o.h = o.mask.length; o.w = o.mask[0].length; }
    o.minLen = Math.max(2, o.minLen);
    o.maxLen = Math.max(o.minLen, o.maxLen);
    let best = null;
    for (let t = 0; t < o.tries; t++) {
      const got = lay(o, rng(o.seed + "/" + t));
      if (!best || got.fill > best.fill) best = got;
      if (best.fill >= o.fill) break;
    }
    const rnd = rng(o.seed + "/look");
    const level = { id: o.id === undefined ? "g-" + o.seed : o.id, ch: o.ch, w: o.w, h: o.h, mask: o.mask || null, ribbons: best.ribbons };
    if (o.dbl) addDoubles(level, o.dbl, rnd);
    if (o.seals) addSeals(level, o.seals, rnd);
    paint(level, Math.min(6, o.colors), rnd);
    return level;
  }

  // Подарок дня: размер и форма зависят от даты, из нескольких вариантов берём самый запутанный.
  function daily(date) {
    const rnd = rng("day/" + date), names = Object.keys(MASKS);
    const mask = rnd() < 0.4 ? MASKS[names[Math.floor(rnd() * names.length)]] : null;
    const w = 8 + Math.floor(rnd() * 3), h = w + 1 + Math.floor(rnd() * 3), ch = Math.floor(rnd() * 6);
    const o = {
      id: "d-" + date, ch, w, h, mask, fill: 0.93, minLen: 3, maxLen: 6 + Math.floor(rnd() * 3),
      dbl: 1 + Math.floor(rnd() * 3), seals: Math.floor(rnd() * 3), tries: 4,
    };
    let best = null, bestS = -1e9;
    for (let v = 0; v < 4; v++) {
      o.seed = "day/" + date + "/" + v;
      const level = make(o), res = peel(level);
      if (!res.ok) continue;
      let used = 0, area = 0;
      for (const r of level.ribbons) used += r.p.length;
      for (let y = 0; y < level.h; y++) for (let x = 0; x < level.w; x++) if (!mask || mask[y][x] === "#") area++;
      const s = res.waves - Math.max(0, 0.93 - used / area) * 200;
      if (s > bestS) { bestS = s; best = level; }
    }
    return best;
  }

  // ---------- формы коробок ----------
  const MASKS = {
    heart: [".##...##.", "####.####", "#########", "#########", ".#######.", "..#####..", "...###...", "....#...."],
    house: ["....#....", "...###...", "..#####..", ".#######.", "#########", ".#######.", ".###.###.", ".###.###.", ".###.###."],
    bow: ["###.....###", "####...####", "###########", "###########", "####...####", "###.###.###", "...##.##...", "..##...##..", ".##.....##."],
    mandarin: [".....###.", "....####.", "....##...", "..#####..", ".#######.", "#########", "#########", "#########", ".#######.", "..#####.."],
    candy: ["#...###...#", "##.#####.##", "###########", "###########", "###########", "##.#####.##", "#...###...#"],
    star: [".....#.....", ".....#.....", "....###....", "....###....", "###########", ".#########.", "..#######..", "..#######..", ".####.####.", ".###...###.", "##.......##"],
    fir: [".....#.....", "....###....", "...#####...", "..#######..", "....###....", "...#####...", "..#######..", ".#########.", "...#####...", "..#######..", ".#########.", "###########", "....###....", "....###...."],
    cup: ["########...", "##########.", "########.##", "########.##", "########.##", "##########.", ".######....", ".######....", "..####.....", "########..."],
    fish: ["....###....", "..######..#", ".#######.##", "###########", "###########", ".#######.##", "..######..#", "....###...."],
    boat: [".....#.....", ".....##....", ".....###...", "..##.####..", ".###.#####.", "####.######", "####.######", ".....#.....", "###########", ".#########.", "..#######.."],
    tulip: ["#...#...#", "##.###.##", "#########", "#########", "#########", ".#######.", "..#####..", "....#....", "##..#..##", "###.#.###", ".#######.", "..#####..", "....#...."],
    butterfly: [".##.....##.", "####...####", "#####.#####", "###########", ".#########.", "..#######..", ".####.####.", ".####.####.", "..##...##.."],
    crown: ["#....#....#", "##..###..##", "###.###.###", "###########", "###########", "###########", ".#########.", ".#########."],
    mitten: ["..####.....", ".######....", "########...", "########...", "########.##", "########.##", "###########", "##########.", "#########..", "########...", ".######....", "########...", "########..."],
    leaf: [".....#.....", "....###....", "...#####...", "..#######..", ".####.####.", "#####.#####", "#####.#####", "#####.#####", "#####.#####", "#####.#####", ".####.####.", "..###.###..", "...#####...", ".....#.....", ".....#....."],
    teapot: ["....##.....", "..######...", "#.#######..", "###########", ".########.#", "..#######.#", "..#########", "..######...", "...####...."],
    snowman: ["...###...", "..#####..", "..#####..", "...###...", "..#####..", ".#######.", ".#######.", "..#####..", ".#######.", "#########", "#########", "#########", ".#######."],
    crescent: [".....#####.", "...######..", "..######...", ".######....", ".#####.....", "######.....", "######.....", "######.....", "######.....", "######.....", ".######....", ".#######..#", "..#########", "...#######.", ".....####.."],
    rocket: [".....#.....", "....###....", "...#####...", "...#####...", "..#######..", "..###.###..", "..##...##..", "..###.###..", "..#######..", ".#########.", "###########", "###########", "##.#####.##", "#...###...#"],
    bell: [".....#.....", "...#####...", "..#######..", "..#######..", ".#########.", ".#########.", ".#########.", ".#########.", "###########", "###########", "....###....", "....###...."],
    bigheart: ["..##...##..", ".####.####.", "###########", "###########", "###########", "###########", "###########", "###########", "###########", ".#########.", ".#########.", "..#######..", "...#####...", "....###....", ".....#....."],
  };

  BT.Gen = { make, solve, daily, MASKS };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Gen;
})(typeof window !== "undefined" ? window : globalThis);
