// Геометрия объёмной фигуры из кубиков. Клетка поверхности: [x, y, z, n], где x,y,z кубик, n сторона.
// Размер s это [a, b, c]; у фигуры сложнее коробки к нему приложена маска s.mask (см. Box.body).
// Стороны и направления: 0 +x, 1 -x, 2 +y (верх), 3 -y, 4 +z, 5 -z. Противоположная: n ^ 1.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  // Оси рисунка на стороне: u вправо, v вниз, если смотреть на сторону снаружи
  const U = [5, 4, 0, 0, 0, 1], V = [3, 3, 4, 5, 3, 3];

  const key = c => c[0] | (c[1] << 4) | (c[2] << 8) | (c[3] << 12);
  const inside = (s, x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < s[0] && y < s[1] && z < s[2] &&
    (!s.mask || s.mask[x + s[0] * (y + s[1] * z)] === 1);

  // Имя фигуры, которая точно есть: дату ("w:1402") складываем из цифр, незнакомую заменяем сердцем
  function known(name) {
    // только свои имена: "constructor" и подобные есть у любого объекта
    const has = () => Object.prototype.hasOwnProperty.call(BT.Shapes, name);
    if (!has() && BT.Word && /^w:/.test(name)) BT.Word.use(name);
    return has() ? name : "heart";
  }
  // Тело уровня: размер, а для фигуры ещё и маска кубиков из BT.Shapes[level.shape]
  const bodies = new WeakMap();
  function body(level) {
    if (!level.shape) return level.size;
    let s = bodies.get(level);
    if (!s) {
      const f = BT.Shapes[known(level.shape)];
      s = f.size.slice();
      s.mask = f.mask;
      bodies.set(level, s);
    }
    return s;
  }

  // Шаг по поверхности: прямо, через внешнее ребро или вверх по стенке во внутреннем углу.
  function step(s, c, d) {
    const n = c[3], v = DIR[d], N = DIR[n], x = c[0] + v[0], y = c[1] + v[1], z = c[2] + v[2];
    if (inside(s, x + N[0], y + N[1], z + N[2])) return { c: [x + N[0], y + N[1], z + N[2], d ^ 1], d: n };
    return inside(s, x, y, z) ? { c: [x, y, z, n], d } : { c: [c[0], c[1], c[2], d], d: n ^ 1 };
  }
  // Четыре направления вдоль стороны
  const around = n => [0, 1, 2, 3, 4, 5].filter(d => d >> 1 !== n >> 1);
  // Каким шагом попасть из a в b (или -1)
  function between(s, a, b) {
    const kb = key(b);
    for (const d of around(a[3])) if (key(step(s, a, d).c) === kb) return d;
    return -1;
  }
  // Клетки, над которыми пролетит стрелка из c по направлению d: прямо, в плоскости своей стороны,
  // через просветы тоже. wall: упрётся в стенку фигуры и не улетит никогда.
  function ray(s, c, d) {
    const out = [], n = c[3], v = DIR[d], N = DIR[n];
    out.wall = false;
    for (let x = c[0] + v[0], y = c[1] + v[1], z = c[2] + v[2]; x >= 0 && y >= 0 && z >= 0 && x < s[0] && y < s[1] && z < s[2]; x += v[0], y += v[1], z += v[2]) {
      if (inside(s, x + N[0], y + N[1], z + N[2])) { out.wall = true; break; }
      if (inside(s, x, y, z)) out.push([x, y, z, n]);
    }
    return out;
  }
  // Сколько клеток лететь от c по направлению d до края фигуры
  const reach = (s, c, d) => (d & 1 ? c[d >> 1] : s[d >> 1] - 1 - c[d >> 1]);
  function cells(s) {
    const out = [];
    for (let n = 0; n < 6; n++) {
      const N = DIR[n];
      for (let x = 0; x < s[0]; x++) for (let y = 0; y < s[1]; y++) for (let z = 0; z < s[2]; z++) {
        if (inside(s, x, y, z) && !inside(s, x + N[0], y + N[1], z + N[2])) out.push([x, y, z, n]);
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

  BT.Box = { DIR, U, V, key, inside, known, body, reach, step, around, between, ray, cells, faceSize, flat, flatDir };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Box;
})(typeof window !== "undefined" ? window : globalThis);
