// Геометрия объёмной коробки. Клетка поверхности: [x, y, z, n], где x,y,z кубик внутри коробки, n сторона.
// Стороны и направления: 0 +x, 1 -x, 2 +y (верх), 3 -y, 4 +z, 5 -z. Противоположная: n ^ 1.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  // Оси рисунка на стороне: u вправо, v вниз, если смотреть на сторону снаружи
  const U = [5, 4, 0, 0, 0, 1], V = [3, 3, 4, 5, 3, 3];

  const key = c => c[0] | (c[1] << 4) | (c[2] << 8) | (c[3] << 12);
  const inside = (s, x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < s[0] && y < s[1] && z < s[2];

  // Шаг по поверхности. Дошли до ребра: переходим на соседнюю сторону.
  function step(s, c, d) {
    const v = DIR[d], x = c[0] + v[0], y = c[1] + v[1], z = c[2] + v[2];
    return inside(s, x, y, z) ? { c: [x, y, z, c[3]], d } : { c: [c[0], c[1], c[2], d], d: c[3] ^ 1 };
  }
  // Четыре направления вдоль стороны
  const around = n => [0, 1, 2, 3, 4, 5].filter(d => d >> 1 !== n >> 1);
  // Каким шагом попасть из a в b (или -1)
  function between(s, a, b) {
    const kb = key(b);
    for (const d of around(a[3])) if (key(step(s, a, d).c) === kb) return d;
    return -1;
  }
  // Клетки от наконечника до ребра своей стороны, без самого наконечника
  function ray(s, c, d) {
    const out = [];
    for (let q = step(s, c, d); q.c[3] === c[3]; q = step(s, q.c, q.d)) out.push(q.c);
    return out;
  }
  function cells(s) {
    const out = [];
    for (let n = 0; n < 6; n++) {
      const a = n >> 1, at = n & 1 ? 0 : s[a] - 1;
      for (let x = 0; x < s[0]; x++) for (let y = 0; y < s[1]; y++) for (let z = 0; z < s[2]; z++) {
        const c = [x, y, z, n];
        if (c[a] === at) out.push(c);
      }
    }
    return out;
  }
  // Размер стороны в клетках: [по u, по v]
  const faceSize = (s, n) => [s[U[n] >> 1], s[V[n] >> 1]];
  // Место центра клетки на рисунке стороны, в клетках от левого верхнего угла
  function flat(s, c) {
    const n = c[3], on = d => (d & 1 ? s[d >> 1] - 1 - c[d >> 1] : c[d >> 1]) + 0.5;
    return [on(U[n]), on(V[n])];
  }
  // Направление d на рисунке стороны n: [du, dv]
  const flatDir = (n, d) => [d === U[n] ? 1 : d === (U[n] ^ 1) ? -1 : 0, d === V[n] ? 1 : d === (V[n] ^ 1) ? -1 : 0];

  BT.Box = { DIR, U, V, key, step, around, between, ray, cells, faceSize, flat, flatDir };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Box;
})(typeof window !== "undefined" ? window : globalThis);
