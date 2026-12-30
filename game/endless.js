// Бесконечные подарки: после готовых уровней каждый следующий собирается по своему номеру.
// Номер задаёт всё, поэтому подарок 137 всегда одинаковый и его можно переиграть.
// В каждой десятке три коробки и семь фигур, последний подарок большой, первый и пятый лёгкие.
// Замки начинаются с 61-го подарка, вертушки с 65-го.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const cache = new Map();
  // Пропорции коробок: куб, высокая, плоская, длинная, широкая башня
  const FORMS = [[0, 0, 0], [-1, 2, -1], [1, -2, 1], [2, 0, -1], [0, 1, -1], [1, -1, 0], [-1, 1, 0]];
  const BIG = ["tree", "house", "gift", "heart_big", "snowman", "y2027"];
  const SMALL = ["fish", "flower", "cake", "apple", "mushroom", "icecream", "candy", "heart_s"];
  // 17 фигур по пять на десятку: одна и та же вернётся через три десятки с лишним. Редких нет, они награда календаря.
  const MID = ["bunny", "heart", "car", "star", "cat", "cherry", "mitten", "plane", "tulip", "moon", "dog", "bow", "polaroid", "butterfly", "hamster", "cup", "bird"];
  const PLACE = { 2: 0, 3: 1, 5: 2, 6: 3, 8: 4 }; // места средних фигур в десятке
  // Замки и вертушки по местам в десятке: сначала поменьше, потом побольше
  const LOCKS = [[1, 0, 1, 2, 0, 1, 0, 2, 1, 2], [1, 1, 2, 1, 0, 2, 1, 1, 3, 3]];
  const TURNS = [[0, 1, 1, 0, 1, 1, 2, 1, 2, 2], [1, 2, 1, 3, 2, 2, 4, 2, 1, 3]];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function plan(n, first) {
    const k = n - first, step = k % 10, ten = Math.floor(k / 10), ch = ten % 6;
    const grow = Math.min(1, k / 80); // к сто сороковому подарку сложность выходит на полную
    const more = ten > 1 && ten % 3 ? 1 : 0;
    const o = { ch, locks: LOCKS[more][step], turns: k < 4 ? 0 : TURNS[more][step], tries: 2 };
    if (step === 0) return { ...o, shape: SMALL[ten % SMALL.length], maxLen: 8, deep: 0.5, wish: 30 };
    if (step === 9) return { ...o, shape: BIG[ten % BIG.length], maxLen: 8, dbl: 3, seals: 2 + ten % 2, deep: 2, wish: 150 + grow * 40 };
    if (step in PLACE) {
      return {
        ...o, shape: MID[(ten * 5 + PLACE[step]) % MID.length], maxLen: 8 + (ten + step) % 3, dbl: 1 + (ten + step) % 3, seals: (ten + step) % 4,
        deep: 1 + grow, wish: 95 + grow * 45 + step * 4,
      };
    }
    const easy = step === 4, base = easy ? 4 + ten % 2 : 5 + Math.round(grow * 0.8 + (step > 5 ? 0.6 : 0));
    const form = FORMS[(k * 3 + ten) % FORMS.length];
    return {
      ...o, size: form.map((f, i) => clamp(base + f, 3, i === 1 ? 10 : 8)), maxLen: easy ? 6 : 8,
      dbl: easy ? ten % 2 : 1 + (ten + step) % 3, seals: easy ? 0 : (ten + step) % 3, deep: easy ? 0.5 : 2, tries: 3,
      cross: 0.3 + (n % 4) * 0.07, wish: easy ? 30 : 90 + grow * 45 + step * 4, // к какой сложности тянемся
    };
  }

  function build(n, first) {
    const { wish, ...o } = plan(n, first);
    return BT.Gen.choose({ ...o, id: n, seed: "endless5/" + n, minLen: 3 }, 6, wish);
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
