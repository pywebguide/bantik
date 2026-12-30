// Бесконечные подарки: после готовых уровней каждый следующий собирается по своему номеру.
// Номер задаёт всё, поэтому подарок 137 всегда одинаковый и его можно переиграть.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const cache = new Map();
  // Пропорции коробок: куб, высокая, плоская, длинная, широкая башня
  const FORMS = [[0, 0, 0], [-1, 2, -1], [1, -2, 1], [2, 0, -1], [0, 1, -1], [1, -1, 0], [-1, 1, 0]];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function plan(n, first) {
    const k = n - first, step = k % 10, ten = Math.floor(k / 10), ch = ten % 6;
    const grow = Math.min(1, k / 80); // к сто сороковому подарку сложность выходит на полную
    if (step === 9) {
      const side = 7 + Math.round(grow);
      return { ch, size: [side, side + 1 + ten % 2, 7 + (ten + 1) % 2], maxLen: 9, dbl: 3, seals: 3, wish: Infinity };
    }
    const easy = step === 0 || step === 4;
    const base = easy ? 4 + ten % 2 : 5 + Math.round(grow * 0.8 + (step > 5 ? 0.6 : 0));
    const form = FORMS[(k * 3 + ten) % FORMS.length];
    const size = form.map((f, i) => clamp(base + f, 3, i === 1 ? 10 : 8));
    return {
      ch, size, maxLen: easy ? 6 : 8, dbl: easy ? 1 : 2 + step % 2, seals: easy ? 0 : 1 + step % 3,
      wish: easy ? 30 : Infinity, // к какой сложности тянемся
    };
  }

  function build(n, first) {
    const o = plan(n, first);
    let best = null, bestScore = -Infinity;
    for (let v = 0; v < 4 || (!best && v < 40); v++) {
      const level = BT.Gen.make({
        id: n, seed: "endless3/" + n + "/" + v, ch: o.ch, size: o.size, fill: 0.96, minLen: 3, maxLen: o.maxLen,
        dbl: o.dbl, seals: o.seals, cross: 0.3 + (n % 4) * 0.07, deep: o.wish < Infinity ? 0.5 : 2, tries: 3,
      });
      const res = BT.Gen.solve(level, 4);
      if (!res.ok) continue;
      const hard = BT.Gen.hard(level, res);
      const score = (o.wish < Infinity ? -Math.abs(o.wish - hard) : hard) - Math.max(0, 0.96 - BT.Gen.stats(level).fill) * 500;
      if (score > bestScore) { bestScore = score; best = level; }
    }
    if (!best) throw new Error("не собрался подарок " + n);
    return best;
  }

  BT.levelAt = function (n) {
    const ready = BT.LEVELS.length;
    if (n <= ready) return BT.LEVELS[n - 1];
    if (!cache.has(n)) {
      if (cache.size > 20) cache.clear();
      cache.set(n, build(n, ready + 1));
    }
    return cache.get(n);
  };
})(typeof window !== "undefined" ? window : globalThis);
