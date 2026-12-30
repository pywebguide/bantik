// Сохранение игры. Прогресс лежит в localStorage под ключом bantik-v1.
// Если хранилище запрещено или переполнено, всё живёт в памяти до закрытия страницы.
(function (root) {
  "use strict";
  var BT = root.BT = root.BT || {};
  var KEY = "bantik-v1";
  var DEFAULTS = { music: true, sound: true, bigTips: false, ribbons: false };

  // levels: { "1": 1 } пройден, { "1": 2 } золотой бантик. daily так же, по датам.
  var levels = {}, daily = {}, seen = {};
  // Объект настроек всегда один и тот же, ссылку на него можно хранить.
  var settings = { music: true, sound: true, bigTips: false, ribbons: false };

  function storage() {
    // Само обращение к localStorage может бросить ошибку
    try { return root.localStorage || null; } catch (e) { return null; }
  }
  function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function levelKey(id) {
    var n = Number(id);
    return Number.isInteger(n) && n >= 1 && n <= 99999 ? String(n) : null;
  }
  function dateKey(d) {
    var s = String(d).replace(/^d-/, "");
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  }

  // Берём из сохранённого только то, что похоже на правду
  function cleanMarks(src, toKey) {
    var out = {};
    if (!isObj(src)) return out;
    Object.keys(src).forEach(function (k) {
      var key = toKey(k);
      if (key && (src[k] === 1 || src[k] === 2)) out[key] = src[k];
    });
    return out;
  }
  function cleanSeen(src) {
    var out = {};
    if (!isObj(src)) return out;
    Object.keys(src).forEach(function (k) {
      if (k !== "__proto__" && src[k]) out[k] = 1;
    });
    return out;
  }

  function load() {
    var data = null, st = storage();
    try {
      var raw = st && st.getItem(KEY);
      if (raw) data = JSON.parse(raw);
    } catch (e) { data = null; }
    if (!isObj(data)) data = {};
    levels = cleanMarks(data.levels, levelKey);
    daily = cleanMarks(data.daily, dateKey);
    seen = cleanSeen(data.seen);
    var s = isObj(data.settings) ? data.settings : {};
    Object.keys(DEFAULTS).forEach(function (k) {
      settings[k] = typeof s[k] === "boolean" ? s[k] : DEFAULTS[k];
    });
    return Store;
  }

  // true, если записалось на диск
  function save() {
    try {
      var st = storage();
      if (!st) return false;
      st.setItem(KEY, JSON.stringify({ v: 1, levels: levels, daily: daily, seen: seen, settings: settings }));
      return true;
    } catch (e) { return false; }
  }

  function mark(map, key, gold) {
    if (!key) return;
    // Золото не теряется, если потом пройти уровень обычно
    map[key] = Math.max(has(map, key) ? map[key] : 0, gold ? 2 : 1);
    save();
  }

  function byId(list, id) {
    return (list || []).filter(function (x) { return x.id === id; })[0] || null;
  }

  var Store = {
    settings: settings,
    load: load,
    save: save,
    // Можно передать и id подарка дня ("d-2026-12-30"), он уйдёт в свой список
    done: function (id, gold) {
      if (typeof id === "string" && id.slice(0, 2) === "d-") return Store.markDaily(id, gold);
      mark(levels, levelKey(id), gold);
    },
    isDone: function (id) { var k = levelKey(id); return !!k && has(levels, k); },
    isGold: function (id) { var k = levelKey(id); return !!k && levels[k] === 2; },
    // Открыт первый уровень, уже пройденный и следующий за пройденным
    isOpen: function (id) {
      var k = levelKey(id);
      if (!k) return false;
      return +k === 1 || has(levels, k) || has(levels, String(+k - 1));
    },
    // Номер первого непройденного уровня. Последнего нет: дальше подарки бесконечные.
    current: function () {
      var i = 1;
      while (has(levels, String(i))) i++;
      return i;
    },
    hasItem: function (itemId) { var it = byId(BT.ITEMS, itemId); return !!it && Store.isDone(it.level); },
    hasNote: function (noteId) { var n = byId(BT.NOTES, noteId); return !!n && Store.isDone(n.level); },
    dailyDone: function (date) { var k = dateKey(date); return !!k && has(daily, k); },
    markDaily: function (date, gold) { mark(daily, dateKey(date), gold); },
    dailyCount: function () { return Object.keys(daily).length; },
    seen: function (key) { return has(seen, String(key)); },
    markSeen: function (key) {
      key = String(key);
      if (key === "__proto__") return;
      seen[key] = 1;
      save();
    },
    // Стирает прогресс. Настройки звука и вида остаются как были.
    reset: function () {
      levels = {}; daily = {}; seen = {};
      save();
    }
  };

  BT.Store = Store;
  load();
  if (typeof module !== "undefined" && module.exports) module.exports = Store;
})(typeof window !== "undefined" ? window : globalThis);
