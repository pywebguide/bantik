// Правила «Бантика» на объёмной коробке: чистая логика без рисования. Работает в браузере и в node.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const Box = BT.Box;
  const LIVES = 5; // жизней на один подарок

  class Game {
    constructor(level) {
      this.level = level;
      this.size = Box.body(level);
      this.ribbons = level.ribbons.map((r, i) => ({ i, c: r.c, p: r.p, k: r.k || "n", seal: r.seal || 0, key: r.key || 0, lock: r.lock || 0, flip: false, gone: false }));
      this.moves = []; // снятые по порядку: по ним подарок можно продолжить
      this.mistakes = 0;
      this.hints = 0;
      this.grid = new Map();
      for (const r of this.ribbons) for (const c of r.p) this.grid.set(Box.key(c), r.i);
      // вертушка поворачивает, когда уходит любая из тех, с кем она соседствует в начале
      for (const r of this.ribbons) if (r.k === "t") {
        r.near = new Set();
        for (const c of r.p) for (const d of Box.around(c[3])) {
          const o = this.grid.get(Box.key(Box.step(this.size, c, d).c));
          if (o !== undefined && o !== r.i) r.near.add(o);
        }
      }
    }
    get removed() { return this.moves.length; }
    get left() { return this.ribbons.length - this.removed; }
    get lives() { return Math.max(0, LIVES - this.mistakes); }
    get won() { return this.left === 0; }
    get lost() { return this.lives === 0 && !this.won; }
    get gold() { return this.won && this.mistakes === 0 && this.hints === 0; }

    sealLeft(r) { return r.k === "s" ? Math.max(0, r.seal - this.removed) : 0; }

    // Стрелка с ключом, которая держит замок, или null
    holder(r) { return r.k === "l" ? this.ribbons.find(o => o.key === r.lock && !o.gone) || null : null; }

    // Лента улетает прямо, через край той стороны, где лежит бантик. Мешает всё, что лежит до края.
    ray(r, fromStart) {
      const p = r.p, head = fromStart ? p[0] : p[p.length - 1], prev = fromStart ? p[1] : p[p.length - 2];
      const d = Box.between(this.size, head, prev) ^ 1;
      const way = Box.ray(this.size, head, d);
      for (let k = 0; k < way.length; k++) {
        const other = this.grid.get(Box.key(way[k]));
        if (other !== undefined) return { d, free: Math.abs(way[k][d >> 1] - head[d >> 1]) - 1, blocker: other, fromStart: !!fromStart };
      }
      // стенка впереди: такого конца в уровнях быть не должно, но улететь туда нельзя
      if (way.wall) return { d, free: 0, blocker: r.i, fromStart: !!fromStart };
      return { d, free: Box.reach(this.size, head, d), blocker: -1, fromStart: !!fromStart };
    }

    probe(i) {
      const r = this.ribbons[i];
      if (!r || r.gone) return { type: "none" };
      if (this.sealLeft(r) > 0) return { type: "sealed", left: this.sealLeft(r) };
      const holder = this.holder(r);
      if (holder) return { type: "locked", holder: holder.i };
      const end = this.ray(r, r.flip);
      if (end.blocker < 0) return { type: "go", ...end };
      if (r.k === "d") {
        const start = this.ray(r, true);
        if (start.blocker < 0) return { type: "go", ...start };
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
        this.moves.push(i);
        for (const c of r.p) this.grid.delete(Box.key(c));
        res.flipped = this.ribbons.filter(o => !o.gone && o.near && o.near.has(i)).map(o => { o.flip = !o.flip; return o.i; });
        res.unlocked = r.key ? this.ribbons.filter(o => !o.gone && o.k === "l" && o.lock === r.key).map(o => o.i) : [];
        res.won = this.won;
      } else if (res.type === "blocked") {
        this.mistakes++;
      }
      return res;
    }

    // Продолжить с того же места на новой игре. false: список не от этого подарка, игру надо создать заново
    restore(run) {
      if (!run || !Array.isArray(run.moves) || run.moves.length >= this.ribbons.length) return false;
      for (const i of run.moves) if (this.tap(i).type !== "go") return false;
      this.mistakes = Math.min(LIVES - 1, Math.max(0, run.mistakes | 0));
      this.hints = Math.max(0, run.hints | 0);
      return true;
    }

    // Подсказка: из доступных лент та, что откроет больше всего других.
    hint() {
      let best = -1, bestScore = -1;
      for (const r of this.ribbons) {
        if (r.gone || this.probe(r.i).type !== "go") continue;
        let score = r.key ? 3 : 0;
        for (const o of this.ribbons) {
          if (o.gone || o === r || this.sealLeft(o) > 0 || this.holder(o)) continue;
          if (this.ray(o, o.flip).blocker === r.i) score++;
          if (o.k === "d" && this.ray(o, true).blocker === r.i) score++;
        }
        if (score > bestScore) { bestScore = score; best = r.i; }
      }
      if (best >= 0) this.hints++;
      return best;
    }
  }

  BT.Engine = { Game, LIVES };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Engine;
})(typeof window !== "undefined" ? window : globalThis);
