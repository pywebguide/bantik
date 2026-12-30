// Сохранение игры. Прогресс лежит в localStorage под ключом bantik-v1.
// Если хранилище запрещено или переполнено, всё живёт в памяти до закрытия страницы.
(function (root) {
  "use strict";
  var BT = root.BT = root.BT || {};
  var KEY = "bantik-v1";
  var DEFAULTS = { music: true, sound: true, bigTips: false, ribbons: false };

  var MAX_RUNS = 6, MAX_GIFTS = 200, DAY = 86400000;

  // Весь прогресс. levels: { "1": 1 } пройден, { "1": 2 } золотой бантик. daily так же, по датам.
  // seen, rare: { имя: 1 }. room: { вещь: [числа] }. gifts: новые первыми. runs: свежие последними.
  var P = clean(null);
  // disk: что в последний раз видели в хранилище. dirty: в памяти есть то, что не записалось.
  var disk = null, dirty = false;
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
  // Номер дня от 1970 года или null, если такой даты нет в календаре
  function dayNum(s) {
    var m = /^(20\d\d)-(\d\d)-(\d\d)$/.exec(s);
    if (!m) return null;
    var t = Date.UTC(+m[1], m[2] - 1, +m[3]);
    return new Date(t).toISOString().slice(0, 10) === s ? t / DAY : null;
  }
  function dateKey(d) {
    var s = String(d).replace(/^d-/, "");
    return dayNum(s) === null ? null : s;
  }
  function word(v, max) {
    return typeof v === "string" && v.length > 0 && v.length <= max && v !== "__proto__" ? v : null;
  }
  function rareKey(n) {
    var s = String(n).replace(/^r-/, "");
    return /^[a-z0-9_]{1,30}$/i.test(s) && s !== "__proto__" ? s : null;
  }
  function runKey(id) {
    var s = String(id);
    if (/^d-/.test(s)) return dateKey(s) && s;
    if (/^[rg]-[\w:-]{1,40}$/.test(s)) return s;
    return /^\d+$/.test(s) ? levelKey(s) : null;
  }
  function count(v, max) { return Number.isInteger(v) && v >= 0 && v <= max; }

  // Берём из сохранённого только то, что похоже на правду
  function cleanMarks(src, toKey) {
    var out = {};
    if (!isObj(src)) return out;
    Object.keys(src).forEach(function (k) {
      var key = toKey(k);
      if (key && (src[k] === 1 || src[k] === 2)) out[key] = Math.max(out[key] || 0, src[k]);
    });
    return out;
  }
  function cleanFlags(src, toKey, max) {
    var out = {}, n = 0;
    if (!isObj(src)) return out;
    Object.keys(src).forEach(function (k) {
      var key = toKey(k);
      if (key && src[k] && !has(out, key) && n < max) { out[key] = 1; n++; }
    });
    return out;
  }
  function seenKey(k) { return word(k, 60); }
  function cleanRoom(src) {
    var out = {}, n = 0;
    if (!isObj(src)) return out;
    Object.keys(src).forEach(function (k) {
      var a = src[k];
      if (!word(k, 40) || !Array.isArray(a) || a.length > 4 || n >= 200) return;
      if (!a.every(function (x) { return typeof x === "number" && Math.abs(x) <= 1e6; })) return;
      // Тысячных хватает, "|| 0" убирает минус ноль
      out[k] = a.map(function (x) { return Math.round(x * 1000) / 1000 || 0; });
      n++;
    });
    return out;
  }
  function cleanGift(g) {
    if (!isObj(g) || !word(g.id, 40) || /\s/.test(g.id) || typeof g.text !== "string") return null;
    var at = typeof g.at === "number" && g.at >= 0 && g.at <= 1e14 ? Math.round(g.at) : word(g.at, 40) || 0;
    var out = {
      id: g.id,
      from: typeof g.from === "string" ? Array.from(g.from).slice(0, 30).join("") : "",
      text: Array.from(g.text).slice(0, 600).join(""),
      shape: typeof g.shape === "string" && /^[\w:-]{1,40}$/.test(g.shape) ? g.shape : "heart",
      at: at
    };
    if (g.open === true || g.open === 1) out.open = true;
    return out;
  }
  function giftTime(g) { return typeof g.at === "number" ? g.at : Date.parse(g.at) || 0; }
  function findGift(list, id) { return list.filter(function (g) { return g.id === id; })[0] || null; }
  // Новые первыми, без повторов, не больше 200
  function cleanGifts(src) {
    var out = [], byKey = new Map();
    if (!Array.isArray(src)) return out;
    src.forEach(function (raw) {
      var g = cleanGift(raw), old = g && byKey.get(g.id);
      if (!g) return;
      if (old) { if (g.open) old.open = true; return; }
      byKey.set(g.id, g); out.push(g);
    });
    out.sort(function (a, b) { return giftTime(b) - giftTime(a); });
    return out.slice(0, MAX_GIFTS);
  }
  function cleanRun(id, r) {
    var key = runKey(id);
    if (!key || !isObj(r) || !Array.isArray(r.moves) || r.moves.length > 5000) return null;
    // Одна испорченная стрелка портит всё прохождение, поэтому целиком или никак
    if (!r.moves.every(function (m) { return count(m, 99999); }) || new Set(r.moves).size !== r.moves.length) return null;
    return {
      id: key, moves: r.moves.slice(),
      mistakes: count(r.mistakes, 999) ? r.mistakes : 0,
      hints: count(r.hints, 99999) ? r.hints : 0,
      sig: typeof r.sig === "number" && isFinite(r.sig) ? r.sig : word(r.sig, 200) || ""
    };
  }
  function cleanRuns(src) {
    var out = [];
    if (!Array.isArray(src)) return out;
    src.forEach(function (r) {
      var x = isObj(r) && cleanRun(r.id, r);
      if (x) out = without(out, x.id).concat(x);
    });
    return out.slice(-MAX_RUNS);
  }
  function without(runs, id) { return runs.filter(function (r) { return r.id !== id; }); }

  function clean(d) {
    if (!isObj(d)) d = {};
    return {
      levels: cleanMarks(d.levels, levelKey),
      daily: cleanMarks(d.daily, dateKey),
      seen: cleanFlags(d.seen, seenKey, 1000),
      rare: cleanFlags(d.rare, rareKey, 200),
      room: cleanRoom(d.room),
      gifts: cleanGifts(d.gifts),
      runs: cleanRuns(d.runs)
    };
  }
  // Объединяет два чистых набора. Там, где выбор один (комната, прохождения), главнее первый.
  function join(a, b) {
    function best(x, y) {
      var out = Object.assign({}, x);
      Object.keys(y).forEach(function (k) { out[k] = Math.max(has(out, k) ? out[k] : 0, y[k]); });
      return out;
    }
    return {
      levels: best(a.levels, b.levels),
      daily: best(a.daily, b.daily),
      seen: best(a.seen, b.seen),
      rare: best(a.rare, b.rare),
      room: Object.assign({}, b.room, a.room),
      gifts: cleanGifts(a.gifts.concat(b.gifts)),
      runs: cleanRuns(b.runs.filter(function (r) {
        return !a.runs.some(function (x) { return x.id === r.id; });
      }).concat(a.runs))
    };
  }

  function parse(raw) {
    try { var d = raw ? JSON.parse(raw) : null; return isObj(d) ? d : null; } catch (e) { return null; }
  }
  function readDisk() {
    try { var st = storage(); return (st && st.getItem(KEY)) || null; } catch (e) { return null; }
  }

  function load() {
    disk = readDisk(); dirty = false;
    var data = parse(disk) || {};
    P = clean(data);
    var s = isObj(data.settings) ? data.settings : {};
    Object.keys(DEFAULTS).forEach(function (k) {
      settings[k] = typeof s[k] === "boolean" ? s[k] : DEFAULTS[k];
    });
    return Store;
  }

  // Игра может быть открыта в двух вкладках (ссылка из переписки открывает новую).
  // Если другая вкладка что-то записала, берём это, чтобы не затереть.
  function sync() {
    var raw = readDisk();
    if (!raw || raw === disk) return false;
    disk = raw;
    var data = parse(raw);
    if (!data) return false;
    P = dirty ? join(P, clean(data)) : clean(data);
    return true;
  }

  // true, если записалось на диск
  function save() {
    sync();
    try {
      var st = storage();
      if (!st) { dirty = true; return false; }
      var raw = JSON.stringify(Object.assign({ v: 3 }, P, { settings: settings }));
      st.setItem(KEY, raw);
      disk = raw; dirty = false;
      return true;
    } catch (e) { dirty = true; return false; }
  }

  function mark(name, key, gold) {
    if (!key) return;
    sync();
    // Золото не теряется, если потом пройти уровень обычно
    var map = P[name];
    map[key] = Math.max(has(map, key) ? map[key] : 0, gold ? 2 : 1);
    save();
  }
  function flag(name, key) {
    if (!key) return;
    sync();
    P[name][key] = 1;
    save();
  }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function localToday() {
    var d = new Date();
    return dayNum(d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2));
  }

  function byId(list, id) {
    return (list || []).filter(function (x) { return x.id === id; })[0] || null;
  }

  // Одинаковый прогресс даёт одинаковую строку, порядок ключей не важен
  function sorted(p) {
    return JSON.stringify(p, function (k, v) {
      return isObj(v) ? Object.keys(v).sort().map(function (x) { return [x, v[x]]; }) : v;
    });
  }

  var Store = {
    settings: settings,
    load: load,
    save: save,
    sync: sync,
    clean: clean,
    // Можно передать и id подарка дня, редкой фигуры или письма ("d-2026-12-30", "r-crown", "g-abc")
    done: function (id, gold) {
      if (typeof id === "string" && id.slice(0, 2) === "d-") return Store.markDaily(id, gold);
      if (typeof id === "string" && id.slice(0, 2) === "r-") return Store.markRare(id);
      if (typeof id === "string" && id.slice(0, 2) === "g-") return void Store.openGift(id);
      mark("levels", levelKey(id), gold);
    },
    isDone: function (id) { var k = levelKey(id); return !!k && has(P.levels, k); },
    isGold: function (id) { var k = levelKey(id); return !!k && P.levels[k] === 2; },
    // Открыт первый уровень, уже пройденный и следующий за пройденным
    isOpen: function (id) {
      var k = levelKey(id);
      if (!k) return false;
      return +k === 1 || has(P.levels, k) || has(P.levels, String(+k - 1));
    },
    // Номер первого непройденного уровня. Последнего нет: дальше подарки бесконечные.
    current: function () {
      var i = 1;
      while (has(P.levels, String(i))) i++;
      return i;
    },
    hasItem: function (itemId) { var it = byId(BT.ITEMS, itemId); return !!it && Store.isDone(it.level); },
    hasNote: function (noteId) { var n = byId(BT.NOTES, noteId); return !!n && Store.isDone(n.level); },
    dailyDone: function (date) { var k = dateKey(date); return !!k && has(P.daily, k); },
    markDaily: function (date, gold) { mark("daily", dateKey(date), gold); },
    dailyCount: function () { return Object.keys(P.daily).length; },
    seen: function (key) { return has(P.seen, String(key)); },
    markSeen: function (key) { flag("seen", seenKey(String(key))); },

    // Незаконченные подарки, последние шесть
    run: function (id) {
      var key = runKey(id), r = P.runs.filter(function (x) { return x.id === key; })[0];
      return r ? { moves: r.moves.slice(), mistakes: r.mistakes, hints: r.hints, sig: r.sig } : null;
    },
    saveRun: function (id, run) {
      var r = cleanRun(id, run);
      if (!r) return false;
      sync();
      P.runs = without(P.runs, r.id).concat(r).slice(-MAX_RUNS);
      return save();
    },
    dropRun: function (id) {
      var key = runKey(id);
      sync();
      if (!P.runs.some(function (r) { return r.id === key; })) return;
      P.runs = without(P.runs, key);
      save();
    },

    // Комната: что где стоит
    room: function () { return copy(P.room); },
    setRoom: function (obj) {
      if (!isObj(obj)) return false;
      sync();
      P.room = cleanRoom(obj);
      return save();
    },

    // Письма с подарками, новые первыми
    gifts: function () { return copy(P.gifts); },
    // false, если такое письмо уже есть или это не письмо
    addGift: function (gift) {
      var g = cleanGift(gift);
      if (!g) return false;
      if (!g.at) g.at = Date.now();
      sync();
      if (findGift(P.gifts, g.id)) return false;
      P.gifts = cleanGifts([g].concat(P.gifts));
      save();
      return !!findGift(P.gifts, g.id);
    },
    openGift: function (id) {
      id = String(id);
      sync();
      var g = findGift(P.gifts, id) || findGift(P.gifts, id.replace(/^g-/, ""));
      if (!g) return false;
      if (!g.open) { g.open = true; save(); }
      return true;
    },

    // Редкие фигуры: одна за каждые семь дней подряд
    rareDone: function (name) { var k = rareKey(name); return !!k && has(P.rare, k); },
    markRare: function (name) { flag("rare", rareKey(name)); },
    rareEarned: function () {
      var nums = Object.keys(P.daily).map(dayNum).sort(function (a, b) { return a - b; });
      var row = 0, sum = 0;
      nums.forEach(function (n, i) {
        row = i && n === nums[i - 1] + 1 ? row + 1 : 1;
        if (row % 7 === 0) sum++;
      });
      return sum;
    },

    days: function () { return copy(P.daily); },
    // Сколько дней подряд до сегодня, а если сегодня ещё не открыт, то до вчера
    streak: function (today) {
      var key = dateKey(today), n = key ? dayNum(key) : localToday(), set = {}, k = 0;
      Object.keys(P.daily).forEach(function (d) { set[dayNum(d)] = 1; });
      if (!set[n]) n--;
      while (set[n - k]) k++;
      return k;
    },

    dump: function () { return copy(Object.assign({}, P, { settings: settings })); },
    // Добавляет чужой прогресс к своему. true, если что-то прибавилось. Настройки не трогает.
    merge: function (data) {
      if (!isObj(data)) return false;
      sync();
      var before = P;
      P = join(P, clean(data));
      if (sorted(before) === sorted(P)) { P = before; return false; }
      save();
      return true;
    },

    // Стирает весь прогресс вместе с комнатой и письмами. Настройки звука и вида остаются как были.
    reset: function () {
      sync();
      P = clean(null);
      save();
    }
  };

  BT.Store = Store;
  load();
  if (typeof module !== "undefined" && module.exports) module.exports = Store;
})(typeof window !== "undefined" ? window : globalThis);
