// Правила «Бантика»: чистая логика без рисования. Работает и в браузере, и в node.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});

  const key = (x, y) => x + "," + y;
  const LIVES = 5; // жизней на один подарок

  class Game {
    constructor(level) {
      this.level = level;
      this.w = level.w;
      this.h = level.h;
      this.ribbons = level.ribbons.map((r, i) => ({
        i, c: r.c, p: r.p.map(q => [q[0], q[1]]), k: r.k || "n", seal: r.seal || 0, gone: false,
      }));
      this.removed = 0;
      this.mistakes = 0;
      this.hints = 0;
      this.grid = new Map();
      for (const r of this.ribbons) for (const [x, y] of r.p) this.grid.set(key(x, y), r.i);
    }

    get left() { return this.ribbons.length - this.removed; }
    get lives() { return Math.max(0, LIVES - this.mistakes); }
    get lost() { return this.lives === 0 && !this.won; }
    get won() { return this.left === 0; }
    get gold() { return this.won && this.mistakes === 0 && this.hints === 0; }

    sealLeft(r) { return r.k === "s" ? Math.max(0, r.seal - this.removed) : 0; }

    // Луч от конца ленты до края поля. Возвращает направление, число клеток до края и первую помеху.
    ray(r, fromStart) {
      const n = r.p.length;
      const head = fromStart ? r.p[0] : r.p[n - 1];
      const prev = fromStart ? r.p[1] : r.p[n - 2];
      const dx = head[0] - prev[0], dy = head[1] - prev[1];
      let x = head[0] + dx, y = head[1] + dy, free = 0;
      while (x >= 0 && y >= 0 && x < this.w && y < this.h) {
        const other = this.grid.get(key(x, y));
        if (other !== undefined) return { dx, dy, free, blocker: other, fromStart: !!fromStart };
        x += dx; y += dy; free++;
      }
      return { dx, dy, free, blocker: -1, fromStart: !!fromStart };
    }

    // Что случится при касании: "go", "blocked" или "sealed". Состояние не меняет.
    probe(i) {
      const r = this.ribbons[i];
      if (!r || r.gone) return { type: "none" };
      if (this.sealLeft(r) > 0) return { type: "sealed", left: this.sealLeft(r) };
      const end = this.ray(r, false);
      if (end.blocker < 0) return { type: "go", ...end };
      if (r.k === "d") {
        const start = this.ray(r, true);
        if (start.blocker < 0) return { type: "go", ...start };
        // показываем ту сторону, где лента может сдвинуться дальше
        if (start.free > end.free) return { type: "blocked", ...start };
      }
      return { type: "blocked", ...end };
    }

    tap(i) {
      if (this.lost) return { type: "none" };
      const res = this.probe(i);
      if (res.type === "go") {
        const r = this.ribbons[i];
        r.gone = true;
        this.removed++;
        for (const [x, y] of r.p) this.grid.delete(key(x, y));
        res.won = this.won;
      } else if (res.type === "blocked") {
        this.mistakes++;
      }
      return res;
    }

    // Подсказка: из доступных лент та, что откроет больше всего других.
    hint() {
      let best = -1, bestScore = -1;
      for (const r of this.ribbons) {
        if (r.gone || this.probe(r.i).type !== "go") continue;
        let score = 0;
        for (const o of this.ribbons) {
          if (o.gone || o === r || this.sealLeft(o) > 0) continue;
          if (this.ray(o, false).blocker === r.i) score++;
          if (o.k === "d" && this.ray(o, true).blocker === r.i) score++;
        }
        if (score > bestScore) { bestScore = score; best = r.i; }
      }
      if (best >= 0) this.hints++;
      return best;
    }

    // Ближайшая лента к точке касания в клетках (центр клетки = целое число).
    pick(gx, gy, reach) {
      let best = -1, bestD = reach === undefined ? 0.8 : reach;
      for (const r of this.ribbons) {
        if (r.gone) continue;
        for (let k = 1; k < r.p.length; k++) {
          const d = distToSegment(gx, gy, r.p[k - 1], r.p[k]);
          if (d < bestD) { bestD = d; best = r.i; }
        }
      }
      return best;
    }
  }

  function distToSegment(x, y, a, b) {
    const vx = b[0] - a[0], vy = b[1] - a[1];
    const len = vx * vx + vy * vy;
    const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / len)) : 0;
    return Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy);
  }

  // Кусок ломаной между расстояниями s0 и s1: так лента ползёт вслед за наконечником.
  function slice(pts, s0, s1) {
    const out = [];
    let acc = 0;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!len) continue;
      const from = Math.max(s0, acc), to = Math.min(s1, acc + len);
      if (from <= to) {
        const at = s => [a[0] + (b[0] - a[0]) * (s - acc) / len, a[1] + (b[1] - a[1]) * (s - acc) / len];
        const p = at(from), q = at(to), last = out[out.length - 1];
        if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 1e-6) out.push(p);
        if (to > from) out.push(q);
      }
      acc += len;
    }
    return out;
  }

  BT.Engine = { Game, slice, LIVES };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Engine;
})(typeof window !== "undefined" ? window : globalThis);
