// Бесконечные подарки: после готовых уровней каждый следующий собирается по своему номеру.
// Номер задаёт всё, поэтому подарок 137 всегда одинаковый и его можно переиграть.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const cache = new Map();

  function plan(n, first) {
    const k = n - first, step = k % 10, ch = Math.floor(k / 10) % 6;
    const grow = Math.min(1, k / 80); // к сотому с лишним подарку сложность выходит на полную
    if (step === 9) return { ch, w: 14, h: 20, mask: null, maxLen: 9, dbl: 3, seals: 3, wish: 99 };
    const easy = step === 0 || step === 4;
    const names = Object.keys(BT.Gen.MASKS);
    const shaped = step === 2 || step === 4 || step === 7;
    const mask = shaped ? BT.Gen.MASKS[names[(k * 5 + Math.floor(k / 10)) % names.length]] : null;
    const w = easy ? 8 : 9 + Math.round(grow * 2) + (step > 5 ? 1 : 0);
    const h = w + 2 + (step % 3) + (easy ? 0 : Math.round(grow));
    return { ch, w, h, mask, maxLen: easy ? 6 : 8, dbl: easy ? 1 : 2, seals: easy ? 0 : 1 + (step % 3), wish: easy ? 7 : 99 };
  }

  function build(n, first) {
    const o = plan(n, first);
    let best = null, bestScore = -Infinity;
    for (let v = 0; v < 5 || (!best && v < 60); v++) {
      const level = BT.Gen.make({
        id: n, seed: "endless/" + n + "/" + v, ch: o.ch, w: o.w, h: o.h, mask: o.mask,
        fill: 0.95, minLen: 3, maxLen: o.maxLen, dbl: o.dbl, seals: o.seals,
      });
      const res = BT.Gen.solve(level);
      if (!res.ok) continue;
      const waves = Array.isArray(res.waves) ? res.waves.length : res.waves;
      // чем больше волн, тем хитрее; у лёгких подарков держимся около wish
      const score = -Math.abs(Math.min(o.wish, 99) - waves);
      if (score > bestScore) { bestScore = score; best = level; }
    }
    if (!best) throw new Error("не собрался подарок " + n);
    best.id = n;
    best.ch = o.ch;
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
