// Подарок в ссылке: записка, подпись и фигура лежат прямо в адресе после #g=, сервера нет.
// BT.Gift.encode({ from, text, shape }) → "BG1.…", link(gift) → адрес игры с кодом,
// read(текст) → { id, from, text, shape } или null.
// Таблицу частот, порядок знаков и устройство кода не менять: старые ссылки перестанут читаться.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const HEAD = "BG1.", TEXT = 600, FROM = 30;
  const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const NAME = "abcdefghijklmnopqrstuvwxyz0123456789_"; // знаки в именах фигур

  // Код Хаффмана по частотам русского текста: частая буква 3-4 бита, редкая длиннее.
  // Служебные: конец строки текста, следующая буква большая, эмодзи, любой другой знак
  const END = "end", UP = "up", EMOJI = "emoji", ANY = "any";
  const FREQ = [
    [1750, [" "]], [900, "о"], [720, "е"], [620, "аи"], [530, "тн"], [450, "с"], [400, "р"], [380, "в"], [350, "л"],
    [280, "к"], [260, "м"], [250, "д"], [230, "п"], [210, "у"], [200, [UP]], [180, "я"], [160, "ыз,"], [140, "ьб"],
    [130, "г."], [120, "ч"], [100, "й"], [90, "х"], [70, "ж"], [60, "юш"], [40, "ц\n"], [30, "щэ!?-"], [25, [EMOJI]],
    [20, "фё:)"], [15, [END, ANY]], [10, "ъ(\"«»0123456789\u2014\u2013\u2026\u2764\ufe0f\u200d"],
    [4, "әғқңөұүһі"], [3, "abcdefghijklmnopqrstuvwxyz;'/+*=%&@#_<>"],
  ];
  const CODES = new Map(), TREE = (() => {
    let list = [], n = 0;
    for (const [w, signs] of FREQ) for (const s of signs) list.push({ w, n: n++, s });
    while (list.length > 1) {
      list.sort((a, b) => a.w - b.w || a.n - b.n);
      const [a, b] = list.splice(0, 2);
      list.push({ w: a.w + b.w, n: n++, kids: [a, b] });
    }
    (function walk(t, bits) {
      if (t.kids) t.kids.forEach((k, i) => walk(k, bits + i));
      else CODES.set(t.s, bits);
    })(list[0], "");
    return list[0];
  })();

  const num = (v, n) => v.toString(2).padStart(n, "0");

  // Лишнее из текста: управляющие знаки, перевороты строки, половинки эмодзи. Длина в целых знаках, эмодзи не режется пополам
  function clean(v, max, line) {
    let s = String(v == null ? "" : v).normalize("NFC").replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\t\u00a0]/g, " ");
    if (line) s = s.replace(/\n/g, " ");
    s = [...s].filter(ch => !/^[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\ud800-\udfff]$/.test(ch)).join("");
    return [...s.trim()].slice(0, max).join("").trim();
  }

  function pack(text) {
    let out = "";
    for (const ch of text) {
      const low = ch.toLowerCase(), c = ch.codePointAt(0);
      if (CODES.has(ch)) out += CODES.get(ch);
      else if (CODES.has(low) && low.toUpperCase() === ch) out += CODES.get(UP) + CODES.get(low);
      else if (c >> 12 === 0x1f) out += CODES.get(EMOJI) + num(c & 4095, 12);
      else out += CODES.get(ANY) + num(c, 21);
    }
    return out + CODES.get(END);
  }

  // Знаки ссылки только буквы и цифры: чёрточку и подчёркивание мессенджеры иногда портят.
  // Пять бит 11110 и 11111 это знаки 60 и 61, остальное по шесть бит
  function toSigns(bits) {
    let out = "";
    for (let i = 0; i < bits.length;) {
      const five = parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2);
      if (five >= 30) { out += ABC[30 + five]; i += 5; }
      else { out += ABC[five * 2 + (bits[i + 5] === "1" ? 1 : 0)]; i += 6; }
    }
    return out;
  }
  function toBits(signs) {
    let out = "";
    for (const ch of signs) { const v = ABC.indexOf(ch); out += v >= 60 ? num(v - 30, 5) : num(v, 6); }
    return out;
  }

  // Отпечаток содержимого, 53 бита
  function hash(gift) {
    const s = gift.shape + "\u0000" + gift.from + "\u0000" + gift.text;
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return 4294967296 * (b & 2097151) + (a >>> 0);
  }

  const DATE = /^w:(\d\d|\d{4})$/;

  function encode(gift) {
    const g = gift || {}, name = String(g.shape || "");
    const one = { from: clean(g.from, FROM, true), text: clean(g.text, TEXT), shape: DATE.test(name) || /^[a-z0-9_]{1,31}$/.test(name) ? name : "heart" };
    const date = DATE.exec(one.shape);
    const figure = date ? "1" + (date[1].length === 4 ? "1" : "0") + num(+date[1], 14)
      : "0" + num(one.shape.length, 5) + [...one.shape].map(ch => num(NAME.indexOf(ch), 6)).join("");
    return HEAD + toSigns(figure + pack(one.from) + pack(one.text) + num(hash(one) % 16777216, 24));
  }

  // Код сам знает, где кончается: приклеившийся хвост не мешает
  function decode(signs) {
    const bits = toBits(signs);
    let at = 0;
    const take = n => {
      if (at + n > bits.length) throw new Error("код оборван");
      return parseInt(bits.slice(at, at += n), 2);
    };
    const words = max => {
      let out = "";
      for (let n = 0, up = false; ;) {
        let t = TREE;
        while (t.kids) t = t.kids[take(1)];
        if (t.s === END) return out;
        if (t.s === UP) { up = true; continue; }
        if (++n > max) throw new Error("слишком длинно");
        out += t.s === EMOJI ? String.fromCodePoint(0x1f000 + take(12)) : t.s === ANY ? String.fromCodePoint(take(21)) : up ? t.s.toUpperCase() : t.s;
        up = false;
      }
    };
    let shape = "";
    if (take(1)) { const len = take(1) ? 4 : 2; shape = "w:" + String(take(14)).padStart(len, "0"); }
    else for (let n = take(5); n > 0; n--) shape += NAME[take(6)] || "";
    const g = { shape, from: words(FROM), text: words(TEXT) }, sum = hash(g);
    if (take(24) !== sum % 16777216) throw new Error("не сошлось");
    return { id: (sum % 2821109907456).toString(36).padStart(8, "0"), from: clean(g.from, FROM, true), text: clean(g.text, TEXT), shape: known(shape) };
  }

  // Есть ли такая фигура в этой версии игры; дату складываем из цифр
  function known(name) {
    const date = DATE.exec(name);
    try {
      if (date) name = (BT.Word && BT.Word.use(date[1])) || "";
    } catch (e) { name = ""; }
    return name && BT.Shapes && Object.prototype.hasOwnProperty.call(BT.Shapes, name) ? name : "heart";
  }

  function read(text) {
    const flat = String(text == null ? "" : text).slice(0, 60000).replace(/[\s\u200b-\u200f\u2060\ufeff\u00ad]+/g, "").replace(/%2e/gi, ".");
    for (const part of flat.split(HEAD).slice(1)) {
      try { return decode(/^[A-Za-z0-9]*/.exec(part)[0].slice(0, 6000)); } catch (e) { /* пробуем следующий код */ }
    }
    return null;
  }

  function link(gift) {
    const here = root.location && /^(https?|file):/.test(root.location.href) ? new URL(".", root.location.href).href : "";
    return here + "#g=" + encode(gift);
  }

  BT.Gift = { encode, link, read, TEXT, FROM };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Gift;
})(typeof window !== "undefined" ? window : globalThis);
