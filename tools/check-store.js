// Проверка store.js, items.js и notes.js без браузера: node tools/check-store.js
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
function boot(st) {
  const w = {};
  if (st === "deny") Object.defineProperty(w, "localStorage", { get() { throw new Error("SecurityError"); } });
  else w.localStorage = st;
  const c = vm.createContext({ window: w });
  // В браузере BT виден как глобальный, здесь повторяем это
  Object.defineProperty(c, "BT", { get: () => w.BT });
  for (const f of ["items.js", "notes.js", "store.js"]) vm.runInContext(read(f), c, { filename: f });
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

console.log(`\nИтого: ${ok} прошло, ${bad} сбоев`);
process.exit(bad ? 1 : 0);
