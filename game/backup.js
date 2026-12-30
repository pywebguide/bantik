// Перенос прогресса на другой телефон: весь прогресс в одной короткой строке "BP1.…".
// Сначала прогресс плотно складывается в байты, потом байты в знаки A-Za-z0-9-_.
// Внутри: длина, данные, контрольная сумма. Незаконченные подарки и настройки не входят.
(function (root) {
  "use strict";
  var BT = root.BT = root.BT || {};
  if (!BT.Store && typeof require === "function") require("./store.js");

  var HOME = "https://pywebguide.github.io/bantik/";
  var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  var DAY = 86400000, DAY0 = Date.UTC(2000, 0, 1) / DAY;
  // В одно сообщение длиннее не влезет: тогда самые старые письма остаются за бортом
  var MAX = 60000;

  // Частые слова занимают один байт. Порядок НЕ менять, новые только в конец: старые коды читаются по нему.
  var WORDS = ("kettle mitten candle cactus camera lighthouse snowglobe umbrella radio lemon teacup shell key boat lamp " +
    "bell pear book skates telescope crown diamond rocket swan castle dino guitar balloon " +
    "tip-3d tip-zoom tip-d tip-s heart star tree house").split(" ");
  // Русские и казахские буквы и знаки по одному байту. Порядок тоже НЕ менять.
  var LETTERS = "АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюяЁёӘәҒғҚқҢңӨөҰұҮүҺһІі«»„“”’…№\u2013\u2014";

  // Запись
  function Writer() { this.b = []; }
  Writer.prototype.num = function (n) {
    while (n > 127) { this.b.push(n % 128 + 128); n = Math.floor(n / 128); }
    this.b.push(n);
  };
  Writer.prototype.str = function (s) {
    var i = WORDS.indexOf(s), out = [];
    if (i >= 0) return this.num(i * 2);
    for (var j = 0; j < s.length; j++) {
      var c = s.charCodeAt(j), k = LETTERS.indexOf(s[j]);
      if (c < 128) out.push(c);
      else if (k >= 0) out.push(128 + k);
      else out.push(255, c >> 8, c & 255);
    }
    this.num(out.length * 2 + 1);
    for (j = 0; j < out.length; j++) this.b.push(out[j]);
  };
  // Отметки 0, 1, 2 по номерам. Два способа, берём тот, что короче:
  // 0 подряд, по пять отметок в байте; 1 списком, от номера до номера.
  Writer.prototype.marks = function (list) {
    list.sort(function (a, b) { return a[0] - b[0]; });
    var A = new Writer(), B = new Writer(), n = list.length;
    B.num(1); B.num(n);
    list.forEach(function (x, i) { B.num((x[0] - (i ? list[i - 1][0] : 0)) * 2 + x[1] - 1); });
    var first = n ? list[0][0] : 0, len = n ? list[n - 1][0] - first + 1 : 0;
    if (n && len / 5 < B.b.length) {
      var t = new Uint8Array(Math.ceil(len / 5));
      list.forEach(function (x) { var p = x[0] - first; t[Math.floor(p / 5)] += x[1] * Math.pow(3, p % 5); });
      A.num(0); A.num(first); A.num(len);
      A.b = A.b.concat(Array.from(t));
      if (A.b.length < B.b.length) B = A;
    }
    this.b = this.b.concat(B.b);
  };

  // Чтение. Данные кончились раньше времени: ошибка, её ловит read
  function Reader(b) { this.b = b; this.i = 0; }
  Reader.prototype.byte = function () {
    if (this.i >= this.b.length) throw new Error("обрыв");
    return this.b[this.i++];
  };
  Reader.prototype.num = function () {
    var n = 0, m = 1, c;
    do { c = this.byte(); n += (c & 127) * m; m *= 128; } while (c > 127 && m < 1e16);
    return n;
  };
  Reader.prototype.str = function () {
    var h = this.num(), s = "";
    if (h % 2 === 0) { if (h / 2 >= WORDS.length) throw new Error("слово"); return WORDS[h / 2]; }
    for (var end = this.i + (h - 1) / 2; this.i < end;) {
      var c = this.byte();
      if (c < 128) s += String.fromCharCode(c);
      else if (c < 255) s += LETTERS[c - 128] || "";
      else { c = this.byte(); s += String.fromCharCode(c * 256 + this.byte()); }
    }
    return s;
  };
  Reader.prototype.marks = function (put) {
    var way = this.num(), n, at = 0, i, x;
    if (way === 1) {
      for (n = this.num(), i = 0; i < n; i++) { x = this.num(); at += Math.floor(x / 2); put(at, x % 2 + 1); }
      return;
    }
    if (way !== 0) throw new Error("способ");
    for (at = this.num(), n = this.num(), i = 0, x = 0; i < n; i++) {
      if (i % 5 === 0) x = this.byte();
      if (x % 3) put(at + i, x % 3);
      x = Math.floor(x / 3);
    }
  };

  // Байты в знаки и обратно
  function toText(b) {
    var s = "";
    for (var i = 0; i < b.length; i += 3) {
      var n = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0);
      s += ABC[n >> 18] + ABC[n >> 12 & 63] + (i + 1 < b.length ? ABC[n >> 6 & 63] : "") + (i + 2 < b.length ? ABC[n & 63] : "");
    }
    return s;
  }
  function toBytes(s) {
    var b = [], n = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      n = (n << 6 | ABC.indexOf(s[i])) & 0xffff; bits += 6;
      if (bits >= 8) { bits -= 8; b.push(n >> bits & 255); }
    }
    return b;
  }
  // CRC-32: любой один испорченный знак она замечает всегда
  function crc(b) {
    var c = -1;
    for (var i = 0; i < b.length; i++) {
      c ^= b[i];
      for (var k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1;
    }
    c = ~c;
    return [c >>> 24, c >>> 16 & 255, c >>> 8 & 255, c & 255];
  }

  function dayOf(date) { return Date.parse(date + "T00:00:00Z") / DAY - DAY0; }
  function dateOf(n) { return new Date((n + DAY0) * DAY).toISOString().slice(0, 10); }
  // Дробное число хранится в тысячных, знак в младшем разряде
  function packNum(x) {
    var whole = Number.isInteger(x), v = Math.abs(whole ? x : Math.round(x * 1000));
    return v * 4 + (x < 0 ? 2 : 0) + (whole ? 0 : 1);
  }
  function unpackNum(n) {
    var v = Math.floor(n / 4);
    if (n % 2) v /= 1000;
    return n % 4 > 1 ? -v : v;
  }

  // Порядок частей не менять. Новое дописывать в конец: старое чтение лишнее пропустит.
  function pack(d, gifts) {
    var w = new Writer(), room = Object.keys(d.room), rare = Object.keys(d.rare);
    // "install" про сам телефон, на новом подсказка про иконку снова нужна
    var seen = Object.keys(d.seen).filter(function (k) { return k !== "install"; });
    w.marks(Object.keys(d.levels).map(function (k) { return [+k, d.levels[k]]; }));
    w.marks(Object.keys(d.daily).map(function (k) { return [dayOf(k), d.daily[k]]; }));
    w.num(rare.length); rare.forEach(function (k) { w.str(k); });
    w.num(room.length);
    room.forEach(function (k) {
      w.str(k); w.num(d.room[k].length);
      d.room[k].forEach(function (x) { w.num(packNum(x)); });
    });
    w.num(seen.length); seen.forEach(function (k) { w.str(k); });
    w.num(gifts.length);
    gifts.forEach(function (g) {
      var isText = typeof g.at === "string";
      w.num((g.open ? 1 : 0) + (isText ? 2 : 0));
      w.str(g.id); w.str(g.from); w.str(g.text); w.str(g.shape);
      if (isText) w.str(g.at); else w.num(g.at);
    });
    var head = new Writer(); head.num(w.b.length);
    var all = head.b.concat(w.b);
    return "BP1." + toText(all.concat(crc(all)));
  }
  function unpack(b) {
    var r = new Reader(b), d = { levels: {}, daily: {}, rare: {}, room: {}, seen: {}, gifts: [] }, n, m, k, a;
    r.marks(function (i, v) { d.levels[i] = v; });
    r.marks(function (i, v) { d.daily[dateOf(i)] = v; });
    for (n = r.num(); n > 0; n--) d.rare[r.str()] = 1;
    for (n = r.num(); n > 0; n--) {
      for (k = r.str(), a = [], m = r.num(); m > 0; m--) a.push(unpackNum(r.num()));
      d.room[k] = a;
    }
    for (n = r.num(); n > 0; n--) d.seen[r.str()] = 1;
    for (n = r.num(); n > 0; n--) {
      k = r.num();
      var g = { id: r.str(), from: r.str(), text: r.str(), shape: r.str(), at: k & 2 ? r.str() : r.num() };
      if (k & 1) g.open = true;
      d.gifts.push(g);
    }
    return d;
  }

  // s: знаки после "BP1.", за ними может прилипнуть чужой текст, поэтому длину берём изнутри
  function decode(s) {
    try {
      var r = new Reader(toBytes(s.slice(0, 12))), len = r.num() + r.i + 4, chars = Math.ceil(len * 4 / 3);
      if (len > 1e6 || s.length < chars) return null;
      s = s.slice(0, chars);
      var b = toBytes(s), all = b.slice(0, -4);
      // Второе условие ловит порчу в пустых битах последнего знака
      if (crc(all).join() !== b.slice(-4).join() || toText(b) !== s) return null;
      return BT.Store.clean(unpack(all.slice(r.i)));
    } catch (e) { return null; }
  }

  var Backup = BT.Backup = {
    // Сколько старых писем не влезло в последний код (обычно 0)
    skipped: 0,
    code: function () {
      BT.Store.sync();
      var d = BT.Store.dump(), n = d.gifts.length, s = pack(d, d.gifts);
      while (s.length > MAX && n > 0) {
        n = Math.max(0, Math.min(n - 1, Math.floor(n * MAX / s.length)));
        s = pack(d, d.gifts.slice(0, n));
      }
      Backup.skipped = d.gifts.length - n;
      return s;
    },
    link: function () {
      var at = root.location && root.location.href;
      // Папка страницы без имени файла, вопроса и решётки
      var home = at && /^(https?|file):/.test(at) ? at.replace(/[?#].*$/, "").replace(/[^\/]*$/, "") : HOME;
      return home + "#p=" + Backup.code();
    },
    // Код или ссылка, вокруг может быть любой текст. null, если кода нет или он испорчен
    read: function (text) {
      if (typeof text !== "string" || text.length > 1e6) return null;
      // Пробелы, переносы и невидимые знаки, которые добавляют мессенджеры
      var s = text.replace(/[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, "");
      var re = /BP1\.([A-Za-z0-9_-]+)/g, m;
      while ((m = re.exec(s))) {
        var d = decode(m[1]);
        if (d) {
          // Комната, письма и прочее лежат в data, настройки и прохождения в код не входят
          delete d.runs;
          return { data: d, levels: Object.keys(d.levels).length, days: Object.keys(d.daily).length };
        }
      }
      return null;
    }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = Backup;
})(typeof window !== "undefined" ? window : globalThis);
