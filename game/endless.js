// Бесконечные подарки: после готовых уровней каждый следующий собирается по своему номеру.
// Номер задаёт всё, поэтому подарок 137 всегда одинаковый и его можно переиграть.
// Фигуры чередуются с коробками, каждый десятый подарок большая фигура.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const cache = new Map();
  // Пропорции коробок: куб, высокая, плоская, длинная, широкая башня
  const FORMS = [[0, 0, 0], [-1, 2, -1], [1, -2, 1], [2, 0, -1], [0, 1, -1], [1, -1, 0], [-1, 1, 0]];
  const BIG = ["tree", "gift", "heart_big", "house", "snowman", "y2027"];
  const MID = ["cup", "heart", "cat", "bow", "star", "tulip", "butterfly", "mitten", "heart_s", "letter_l"];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function plan(n, first) {
    const k = n - first, step = k % 10, ten = Math.floor(k / 10), ch = ten % 6;
    const grow = Math.min(1, k / 80); // к сто сороковому подарку сложность выходит на полную
    if (step === 9) return { ch, shape: BIG[ten % BIG.length], maxLen: 8, dbl: 3, seals: 3, deep: 2, tries: 2, wish: Infinity };
    if (step % 2) {
      return {
        ch, shape: MID[(ten * 4 + (step >> 1)) % MID.length], maxLen: 8 + (ten + step) % 3, dbl: 2 + ten % 2, seals: 1 + (step >> 1) % 3,
        deep: 1 + grow, tries: 2, wish: 100 + grow * 50 + step * 4,
      };
    }
    const easy = step === 0 || step === 4;
    const base = easy ? 4 + ten % 2 : 5 + Math.round(grow * 0.8 + (step > 5 ? 0.6 : 0));
    const form = FORMS[(k * 3 + ten) % FORMS.length];
    return {
      ch, size: form.map((f, i) => clamp(base + f, 3, i === 1 ? 10 : 8)), maxLen: easy ? 6 : 8,
      dbl: easy ? 1 : 2 + (ten + step / 2) % 2, seals: easy ? 0 : 1 + step % 3, deep: easy ? 0.5 : 2, tries: 3,
      cross: 0.3 + (n % 4) * 0.07, wish: easy ? 30 : Infinity, // к какой сложности тянемся
    };
  }

  function build(n, first) {
    const { wish, ...o } = plan(n, first);
    return BT.Gen.choose({ ...o, id: n, seed: "endless4/" + n, minLen: 3 }, 6, wish);
  }

  // Как подарок выглядит на карте, без сборки самого уровня
  BT.levelLook = n => n <= BT.LEVELS.length ? BT.LEVELS[n - 1] : { ...plan(n, BT.LEVELS.length + 1), id: n };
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
