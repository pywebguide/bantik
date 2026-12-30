// Проверка store.js, backup.js, items.js и notes.js без браузера: node tools/check-store.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "game", f), "utf8");
const KEY = "bantik-v1";
let ok = 0, bad = 0;
function t(name, cond) { cond ? ok++ : bad++; console.log((cond ? "ok   " : "СБОЙ ") + name); }

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, m };
}
// Каждый вызов как новая загрузка страницы. st: хранилище, либо "deny"
function boot(st, backup, location) {
  const w = {};
  if (location) w.location = location;
  if (st === "deny") Object.defineProperty(w, "localStorage", { get() { throw new Error("SecurityError"); } });
  else w.localStorage = st;
  const c = vm.createContext({ window: w });
  // В браузере BT виден как глобальный, здесь повторяем это
  Object.defineProperty(c, "BT", { get: () => w.BT });
  for (const f of ["items.js", "notes.js", "store.js"].concat(backup ? "backup.js" : [])) vm.runInContext(read(f), c, { filename: f });
  return w.BT;
}

let st = fakeStorage(), BT = boot(st), S = BT.Store;
t("первый запуск: текущий уровень 1", S.current() === 1);
t("первый запуск: открыт только первый", S.isOpen(1) && !S.isOpen(2) && !S.isDone(1));
t("первый запуск: настройки по умолчанию", S.settings.music === true && S.settings.sound === true && S.settings.bigTips === false);
t("первый запуск: полка и записки пусты", !BT.ITEMS.some(i => S.hasItem(i.id)) && !BT.NOTES.some(n => S.hasNote(n.id)));

S.done(1, false); S.done(2, true); S.done(3, false);
t("прохождение: открылся четвёртый", S.current() === 4 && S.isOpen(4) && !S.isOpen(5));
t("прохождение: золото только у второго", !S.isGold(1) && S.isGold(2) && !S.isGold(3));
t("вещица третьего уровня на полке", S.hasItem("kettle") && !S.hasItem("mitten"));
S.settings.music = false; S.save(); S.markSeen("install"); S.markDaily("2026-12-30", true);

S = boot(st).Store;
t("после перезагрузки всё на месте", S.current() === 4 && S.isGold(2) && S.settings.music === false && S.seen("install") && S.dailyDone("2026-12-30") && S.dailyCount() === 1);
S.done(2, false); S.done("d-2026-12-30", false);
S = boot(st).Store;
t("золото не пропало после обычного прохождения", S.isGold(2) && JSON.parse(st.m.get(KEY)).daily["2026-12-30"] === 2);
S.done(1, true);
t("обычный бантик можно улучшить до золотого", S.isGold(1));
t("повтор подарка дня не считается дважды", S.dailyCount() === 1);

for (const raw of ["{обрыв", "null", "[]", "5", '"x"', '{"levels":[1,2],"daily":7,"seen":"a","settings":null}',
  '{"levels":{"1":"да","abc":1,"-4":1,"2.5":2,"7":9},"daily":{"вчера":1},"settings":{"music":"нет"}}']) {
  let good = false;
  try {
    const s = fakeStorage({ [KEY]: raw }), a = boot(s).Store;
    good = a.current() === 1 && a.dailyCount() === 0 && a.settings.music === true;
    a.done(1, true); good = good && boot(s).Store.isGold(1);
  } catch (e) { console.log(e.message); }
  t("битые данные: " + raw.slice(0, 34), good);
}
{
  const a = boot(fakeStorage({ [KEY]: '{"levels":{"1":2,"2":"?"},"settings":{"sound":false,"music":3}}' })).Store;
  t("из полубитых данных спасено целое", a.isGold(1) && !a.isDone(2) && a.settings.sound === false && a.settings.music === true);
}
const full = fakeStorage(); full.setItem = () => { throw new Error("QuotaExceededError"); };
for (const [name, s] of [["запрет хранилища", "deny"], ["хранилища нет", undefined], ["хранилище переполнено", full]]) {
  let good = false;
  try {
    const a = boot(s).Store;
    a.done(1, true); a.markSeen("x"); a.markDaily("2026-12-31", false);
    good = a.current() === 2 && a.isGold(1) && a.seen("x") && a.dailyCount() === 1 && a.save() === false;
    a.reset(); good = good && a.current() === 1;
  } catch (e) { console.log(e.message); }
  t(name + ": игра идёт в памяти", good);
}

const keep = S.settings; S.reset();
t("сброс: прогресс стёрт", S.current() === 1 && !S.isDone(1) && !S.seen("install") && S.dailyCount() === 0);
t("сброс: настройки остались", S.settings === keep && S.settings.music === false);
S = boot(st).Store;
t("сброс сохранился после перезагрузки", S.current() === 1 && S.dailyCount() === 0 && S.settings.music === false);
for (let i = 1; i <= 60; i++) S.done(i, false);
t("все 60 пройдены: дальше открыт 61-й, 62-й ещё закрыт", S.current() === 61 && S.isOpen(61) && !S.isOpen(62));
t("собраны все вещицы и записки", BT.ITEMS.every(i => S.hasItem(i.id)) && BT.NOTES.every(n => S.hasNote(n.id)));

const ids = "kettle mitten candle cactus camera lighthouse snowglobe umbrella radio lemon teacup shell key boat lamp bell pear book skates telescope";
t("20 вещиц в порядке договора", BT.ITEMS.map(i => i.id).join(" ") === ids && BT.ITEMS.every((i, n) => i.level === (n + 1) * 3 && i.name && i.text));
t("6 записок на уровнях 10-60", BT.NOTES.map(n => n.level).join() === "10,20,30,40,50,60" && BT.NOTES.every(n => n.id && n.text));
t("длинных тире в текстах нет", !/[\u2013\u2014]/.test(read("items.js") + read("notes.js")));

// ---------- третья версия ----------
const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.keys(v).sort().map(k => [k, sortKeys(v[k])]);
  return v;
}
const dayAt = (start, n) => new Date(Date.parse(start + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const fresh = init => boot(fakeStorage(init ? { [KEY]: JSON.stringify(init) } : {}), true);
// Повторяемые случайные числа
function rnd(seed) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }

// Ровно так писала вторая версия, вместе с v: 1
const OLD = '{"v":1,"levels":{"1":2,"2":1,"3":1,"4":2},"daily":{"2026-12-29":1,"2026-12-30":2},"seen":{"install":1,"tip-3d":1,"note-n1":1},"settings":{"music":false,"sound":true,"bigTips":true,"ribbons":false}}';
{
  const s = fakeStorage({ [KEY]: OLD }), a = boot(s, true).Store;
  const fine = x => x.current() === 5 && x.isGold(1) && !x.isGold(2) && x.isGold(4) && x.dailyCount() === 2 && x.days()["2026-12-30"] === 2 &&
    x.seen("tip-3d") && x.seen("note-n1") && x.settings.music === false && x.settings.bigTips === true;
  t("сохранение второй версии читается целиком", fine(a));
  t("у старого сохранения новое пустое", same(a.room(), {}) && a.gifts().length === 0 && a.run(5) === null && a.rareEarned() === 0);
  t("чтение само ничего не переписывает", s.m.get(KEY) === OLD);
  a.setRoom({ kettle: [1, 2, 3] });
  t("после записи третьей версией старое на месте", fine(boot(s, true).Store) && same(boot(s, true).Store.room(), { kettle: [1, 2, 3] }));
}

// Мусор в каждом новом поле: остальное цело, игра не падает, запись работает
{
  const junk = [null, 5, "x", true, [], {}, [null, 1, "a", {}, []], { a: null, b: 5, c: "x", d: [1, "2"], e: { f: 1 }, "": [1], constructor: 7 }];
  for (const field of ["runs", "room", "gifts", "rare"]) {
    let good = true;
    for (const j of junk) try {
      const s = fakeStorage({ [KEY]: JSON.stringify(Object.assign(JSON.parse(OLD), { [field]: j })) }), a = boot(s, true).Store;
      good = good && a.current() === 5 && a.gifts().length === 0 && Object.values(a.room()).every(v => Array.isArray(v) && v.length <= 4) && a.run("a") === null;
      a.saveRun(5, { moves: [1], mistakes: 0, hints: 0, sig: "s" }); a.setRoom({ key: [1] }); a.addGift({ id: "ok", text: "т" }); a.markRare("crown");
      const b = boot(s, true);
      good = good && b.Store.run(5).moves[0] === 1 && b.Store.room().key[0] === 1 && b.Store.gifts().length === 1 && b.Store.rareDone("crown") && !!b.Backup.read(b.Backup.code());
    } catch (e) { good = false; console.log(field, JSON.stringify(j), e.stack); }
    t("мусор в поле " + field, good);
  }
  const a = fresh({ daily: { "2026-02-30": 1, "2026-13-01": 1, "1999-01-01": 1, "2026-02-28": 1 }, room: { a: [1, null], b: [1, 2, 3, 4, 5], c: [1.5, -2] },
    runs: [{ id: "1", moves: [1, 1] }, { id: "2", moves: [-1] }, { id: "3", moves: [0, 2], mistakes: "x" }, { id: "d-2026-99-99", moves: [] }],
    gifts: [{ id: "a", text: 5 }, { id: "b", text: "да", shape: "<b>", from: 7, at: -1 }, { id: "b", text: "второй" }] }).Store;
  t("из полумусора взято только целое", same(a.days(), { "2026-02-28": 1 }) && same(a.room(), { c: [1.5, -2] }) &&
    !a.run(1) && !a.run(2) && same(a.run(3), { moves: [0, 2], mistakes: 0, hints: 0, sig: "" }) &&
    same(a.gifts(), [{ id: "b", from: "", text: "да", shape: "heart", at: 0 }]));
}

// Незаконченные подарки
{
  const s = fakeStorage(), a = boot(s, true).Store, ids = ["12", "d-2026-12-31", "r-crown", "g-abc", "13", "14", "15"];
  ids.forEach((id, i) => a.saveRun(id, { moves: [i, 50], mistakes: 1, hints: 2, sig: "s" + i }));
  const b = boot(s, true).Store;
  t("прохождения: помнятся последние шесть", b.run("12") === null && ids.slice(1).every((id, i) => b.run(id).moves[0] === i + 1));
  t("прохождение читается целиком, номер числом тоже", same(b.run(13), { moves: [4, 50], mistakes: 1, hints: 2, sig: "s4" }));
  b.run(13).moves.push(9);
  t("прохождение отдаётся копией", b.run(13).moves.length === 2);
  b.saveRun("d-2026-12-31", { moves: [7], mistakes: 0, hints: 0, sig: "" }); b.saveRun(16, { moves: [], mistakes: 0, hints: 0, sig: "" });
  t("обновлённое прохождение считается свежим", !!b.run("d-2026-12-31") && b.run("r-crown") === null);
  b.dropRun(16);
  t("прохождение стирается", b.run(16) === null && boot(s, true).Store.run(16) === null);
  t("негодное прохождение не сохраняется", b.saveRun("??", { moves: [] }) === false && b.saveRun(1, null) === false && b.saveRun(1, { moves: ["a"] }) === false);
}

// Письма
{
  const s = fakeStorage(), a = boot(s, true).Store, g = { id: "abc12345", from: "Я", text: "Привет\nтебе", shape: "w:1402", at: 1000 };
  t("письмо добавилось", a.addGift(g) === true && same(a.gifts(), [g]));
  t("то же письмо второй раз не добавляется", a.addGift(g) === false && a.gifts().length === 1);
  a.addGift({ id: "new", from: "", text: "", shape: "heart", at: 2000 });
  t("новые письма первыми", a.gifts()[0].id === "new");
  t("письмо открывается по id и по id с g-", a.openGift("g-abc12345") && a.openGift("new") && !a.openGift("нет") && boot(s, true).Store.gifts().every(x => x.open === true));
  for (let i = 0; i < 210; i++) a.addGift({ id: "n" + i, text: "т", at: 3000 + i });
  t("писем не больше 200, остались новые", a.gifts().length === 200 && a.gifts()[0].id === "n209");
  t("длинное письмо режется до 600 знаков, смайлик не рвётся", (a.addGift({ id: "long", text: "🎀".repeat(700), at: 9e9 }), Array.from(a.gifts()[0].text).length === 600));
}

// Дни подряд и редкие
{
  const days = (start, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [dayAt(start, i), 1]));
  const earned = d => fresh({ daily: d }).Store.rareEarned();
  t("семёрки: 6, 7, 13, 14, 15 дней", [6, 7, 13, 14, 15].map(n => earned(days("2026-12-25", n))).join() === "0,1,1,2,2");
  t("семёрки: отрезки 7 и 8 с пропуском дают 2, 6 и 6 дают 0", earned({ ...days("2027-01-01", 7), ...days("2027-01-09", 8) }) === 2 && earned({ ...days("2027-01-01", 6), ...days("2027-01-08", 6) }) === 0);
  const a = fresh({ daily: { ...days("2026-12-29", 5), "2026-12-20": 1 } }).Store; // по 2 января
  t("дни подряд: сегодня, вчера, позавчера", a.streak("2027-01-02") === 5 && a.streak("2027-01-03") === 5 && a.streak("2027-01-04") === 0);
  t("дни подряд: будущие не считаются", a.streak("2026-12-30") === 2 && a.streak("2026-12-28") === 0);
  t("дни подряд через 29 февраля", fresh({ daily: days("2028-02-27", 4) }).Store.streak("2028-03-01") === 4);
  a.done("r-crown");
  t("редкая отмечена, другие нет", a.rareDone("crown") && !a.rareDone("rocket"));
}

// Объединение
const X = { levels: { 1: 2, 2: 1, 3: 1 }, daily: { "2026-12-30": 1, "2026-12-31": 2 }, seen: { a: 1 }, rare: { crown: 1 }, room: { kettle: [1, 1, 0], key: [5] },
  gifts: [{ id: "g1", from: "Я", text: "раз", shape: "heart", at: 100, open: true }, { id: "g2", from: "Я", text: "два", shape: "star", at: 300 }] };
const Y = { levels: { 1: 1, 2: 2, 4: 1 }, daily: { "2026-12-30": 2, "2027-01-01": 1 }, seen: { b: 1 }, rare: { rocket: 1 }, room: { kettle: [9, 9, 9], boat: [2, 2] },
  gifts: [{ id: "g1", from: "Я", text: "раз", shape: "heart", at: 100 }, { id: "g3", from: "Я", text: "три", shape: "tree", at: 200 }], settings: { music: false, sound: false } };
{
  const go = (p, q) => { const s = fakeStorage({ [KEY]: JSON.stringify(p) }), a = boot(s, true).Store; const r = a.merge(q); return { a, r, disk: boot(s, true).Store.dump() }; };
  const xy = go(X, Y), yx = go(Y, X);
  for (const [name, m, kettle] of [["чужое к своему", xy, 1], ["своё к чужому", yx, 9]]) {
    const d = m.a.dump();
    t("объединение, " + name, m.r === true && same(d.levels, { 1: 2, 2: 2, 3: 1, 4: 1 }) && same(d.daily, { "2026-12-30": 2, "2026-12-31": 2, "2027-01-01": 1 }) &&
      same(d.seen, { a: 1, b: 1 }) && same(d.rare, { crown: 1, rocket: 1 }) && d.gifts.map(g => g.id).join() === "g2,g3,g1" && d.gifts[2].open === true &&
      Object.keys(d.room).length === 3 && d.room.kettle[0] === kettle && same(d, m.disk));
  }
  t("объединение не трогает настройки", xy.a.settings.music === true && yx.a.settings.music === false);
  t("повторное объединение ничего не меняет", xy.a.merge(Y) === false && xy.a.merge(xy.a.dump()) === false);
  t("объединение с мусором ничего не ломает", [null, 5, "x", [], {}, { levels: 7, gifts: {}, runs: 3 }].every(j => xy.a.merge(j) === false) && xy.a.isGold(2));
  const a = fresh({ runs: [{ id: "5", moves: [1], sig: "a" }] }).Store;
  a.merge({ runs: [{ id: "5", moves: [2], sig: "b" }, { id: "6", moves: [3], sig: "c" }] });
  t("объединение не трогает начатое здесь", a.run(5).moves[0] === 1 && a.run(6).moves[0] === 3);
}

// Две вкладки: ссылка из переписки открыла вторую
{
  const s = fakeStorage(), a = boot(s, true).Store, b = boot(s, true).Store;
  b.addGift({ id: "g1", text: "т" }); a.done(1, true); b.done(2, false); a.settings.music = false; a.save();
  const c = boot(s, true).Store;
  t("две вкладки не затирают друг друга", c.gifts().length === 1 && c.isGold(1) && c.isDone(2) && c.settings.music === false);
  b.reset(); a.done(1, false);
  t("стёртое в одной вкладке не возвращается из другой", !a.isDone(2) && a.gifts().length === 0);
}

// Код переноса
{
  const w = fresh(X), code = w.Backup.code(), got = w.Backup.read(code), want = w.Store.dump();
  delete want.settings; delete want.runs;
  t("код туда и обратно", !!got && same(got.data, want) && got.levels === 3 && got.days === 2);
  t("код только из разрешённых знаков", /^BP1\.[A-Za-z0-9_-]+$/.test(code));
  t("ссылка с адресом игры", w.Backup.link() === "https://pywebguide.github.io/bantik/#p=" + code);
  const at = href => boot(fakeStorage(), true, { href }).Backup.link().split("#")[0];
  t("адрес берётся из страницы", at("https://a.kz/bantik/index.html?x=/1#g=BG1.a/b") === "https://a.kz/bantik/" && at("https://a.kz/bantik/podarok.html") === "https://a.kz/bantik/" && at("http://localhost:8000/") === "http://localhost:8000/" && at("about:blank") === "https://pywebguide.github.io/bantik/");
  t("ссылка читается", !!w.Backup.read(w.Backup.link()));

  const chop = (s, n, sep) => s.match(new RegExp(".{1," + n + "}", "g")).join(sep);
  const messy = { "пробелы по краям": "  " + code + " \n", "переносы": chop(code, 20, "\n"), "переносы Windows и отступы": chop(code, 31, "\r\n   "), "неразрывные и невидимые": chop(code, 9, "\u00a0\u200b"),
    "текст вокруг": "Лариса, вот твой код:\n" + chop(w.Backup.link(), 40, "\n") + "\nВставь его в игре", "английский текст следом": w.Backup.link() + "\nSent from my iPhone",
    "время сообщения": "[21:15, 30.12.2026] Я: " + code, "кавычки и точка": "«" + code + "».", "сначала испорченный, потом целый": code.slice(0, -3) + "! " + code, "хвост от рекламы": w.Backup.link() + "&fbclid=abc" };
  for (const k in messy) { const r = w.Backup.read(messy[k]); t("код читается: " + k, !!r && same(r.data, want)); }

  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let tried = 0, passed = 0;
  for (let i = 0; i < code.length; i++) for (const c of abc + ".") if (c !== code[i]) { tried++; if (w.Backup.read(code.slice(0, i) + c + code.slice(i + 1))) passed++; }
  t(`испорченный на один знак отвергается: ${tried} замен, прошло ${passed}`, passed === 0);
  let cut = 0, swap = 0;
  for (let i = 0; i < code.length; i++) {
    if (w.Backup.read(code.slice(0, i) + code.slice(i + 1))) cut++;
    if (i && code[i] !== code[i - 1] && w.Backup.read(code.slice(0, i - 1) + code[i] + code[i - 1] + code.slice(i + 1))) swap++;
  }
  t("пропущенный знак и переставленные соседи отвергаются", cut === 0 && swap === 0);
  t("не код: null, а не ошибка", [null, undefined, 5, {}, "", "BP1.", "BP1.A", "BP1.AAAAAAAA", "BG1.abcdef", "привет", "BP1." + "_".repeat(5000)].every(x => w.Backup.read(x) === null));
  t("пустой прогресс тоже код", (() => { const e = fresh().Backup, r = e.read(e.code()); return !!r && r.levels === 0 && r.days === 0; })());

  // Чужой телефон: вставил код и получил всё, своё не потерял
  const other = fresh(Y); other.Store.merge(w.Backup.read(code).data);
  t("код добавляется на другом телефоне", other.Store.isGold(1) && other.Store.isDone(4) && other.Store.dailyCount() === 3 && other.Store.gifts().length === 3 && other.Store.rareDone("crown"));
  w.Store.saveRun(5, { moves: [1, 2], mistakes: 0, hints: 0, sig: "x" });
  t("незаконченные подарки в код не входят", w.Backup.code() === code);
  t("чтение кода само прогресс не меняет", fresh().Store.current() === 1 && w.Store.current() === 4);
}

// Случайные наборы туда и обратно
{
  const r = rnd(7), int = n => Math.floor(r() * n), pool = "abcXYZ09 .,!\nабвяЁёқһ—«»№🎀é中\u0301";
  const str = n => { let s = ""; for (let i = int(n); i > 0; i--) s += Array.from(pool)[int(Array.from(pool).length)]; return s; };
  let fails = 0;
  for (let q = 0; q < 400; q++) {
    const d = { levels: {}, daily: {}, rare: {}, room: {}, seen: {}, gifts: [] };
    for (let i = int(60); i > 0; i--) d.levels[1 + int(q % 3 ? 70 : 99999)] = 1 + int(2);
    for (let i = int(60); i > 0; i--) d.daily[dayAt("2000-01-01", int(q % 2 ? 100 : 36500))] = 1 + int(2);
    for (let i = int(9); i > 0; i--) d.rare["rare" + int(50)] = 1;
    for (let i = int(20); i > 0; i--) d.room["в" + str(9)] = Array.from({ length: int(5) }, () => r() < .5 ? int(2e6) - 1e6 : (int(2e6) - 1e6) / 1000);
    for (let i = int(9); i > 0; i--) d.seen["k" + str(20)] = 1;
    for (let i = int(5); i > 0; i--) d.gifts.push({ id: "id" + i + q, from: str(20), text: str(300), shape: "w:" + int(9999), at: r() < .5 ? int(1e9) * 1900 : "2026-12-3" + int(2), open: r() < .5 });
    const w = fresh(d), want = w.Store.dump(); delete want.settings; delete want.runs;
    const got = w.Backup.read(w.Backup.code());
    if (!got || !same(got.data, want)) fails++;
  }
  t("400 случайных наборов туда и обратно", fails === 0);
}

// Длина кода
{
  const r = rnd(3), levels = {}, room = {}, seen = { "tip-3d": 1, "tip-zoom": 1, "tip-d": 1, "tip-s": 1 };
  for (let i = 1; i <= 300; i++) levels[i] = r() < .5 ? 2 : 1;
  ids.split(" ").forEach((id, i) => { room[id] = [i % 9, (i * 5) % 9, i % 3, i % 4]; });
  BT.NOTES.forEach(n => { seen["note-" + n.id] = 1; });
  const rare = Object.fromEntries("crown diamond rocket swan castle dino guitar balloon".split(" ").map(x => [x, 1]));
  const row = {}, wide = {}, rareDays = {};
  for (let i = 0; i < 200; i++) row[dayAt("2026-12-30", i)] = r() < .5 ? 2 : 1;
  while (Object.keys(wide).length < 200) wide[dayAt("2026-12-30", Math.floor(r() * 730))] = r() < .5 ? 2 : 1;
  for (let i = 0; i < 200; i++) rareDays[dayAt("2026-12-30", i * 40)] = 2;
  const len = d => { const w = fresh(d), c = w.Backup.code(), g = w.Backup.read(c); if (!g || g.levels !== 300 || g.days !== 200) return Infinity; return c.length; };
  const a = len({ levels, daily: row }), b = len({ levels, daily: wide }), c = len({ levels, daily: wide, room, rare, seen }), d = len({ levels, daily: rareDays, room, rare, seen });
  t(`300 уровней и 200 дней подряд: ${a} знаков`, a <= 700);
  t(`то же, дни вразброс за два года: ${b}`, b <= 700);
  t(`и ещё полная комната, редкие, подсказки: ${c}`, c <= 700);
  t(`то же, самые неудобные дни, раз в 40 дней: ${d}`, d <= 700);
  const note = "Лариса, я очень рад, что ты у меня есть. ".repeat(15).slice(0, 600);
  const g = n => Array.from({ length: n }, (_, i) => ({ id: "id" + i, from: "Я", text: note, shape: "heart", at: 1.8e12 + i }));
  const one = len({ levels, daily: row, gifts: g(1) });
  t(`с одним письмом в 600 знаков: ${one}`, one < a + 900);
  const w = fresh({ levels, daily: row, gifts: g(200) }), big = w.Backup.code(), back = w.Backup.read(big);
  t(`200 таких писем: ${big.length} знаков, вошло новых ${back.data.gifts.length}, не вошло ${w.Backup.skipped}`, big.length <= 60000 && back.data.gifts.length + w.Backup.skipped === 200 && back.data.gifts[0].id === "id199" && back.levels === 300);
}
t("файлы работают в node через require", (() => { const B = require("../game/backup.js"); return !!B.read(B.code()) && B.link().startsWith("https://pywebguide.github.io/bantik/#p=BP1."); })());

console.log(`\nИтого: ${ok} прошло, ${bad} сбоев`);
process.exit(bad ? 1 : 0);
