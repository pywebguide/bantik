// Страница, где пишут письмо: записка, подпись, фигура, готовая ссылка. Сервера нет, всё уходит внутри ссылки.
(function () {
  "use strict";
  const BT = window.BT, $ = id => document.getElementById(id);
  const KEY = "bantik-maker";
  const text = $("text"), from = $("from"), date = $("date"), send = $("btn-send");
  const share = typeof navigator.share === "function";
  const letters = s => [...s.trim()].length;
  let saved = {}, shape = "heart";

  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* хранилище закрыто */ }
  const word = v => (typeof v === "string" ? v : "");
  text.value = word(saved.text);
  from.value = word(saved.from);
  date.value = word(saved.date);

  // Редкие фигуры в игре получают за дни подряд, сюда их не кладём. Буквы в конце
  const rare = new Set(Array.isArray(BT.RARE) ? BT.RARE : []);
  const names = Object.keys(BT.Shapes).filter(n => !n.startsWith("w:") && !rare.has(n));
  const list = names.filter(n => !n.startsWith("letter_")).concat(names.filter(n => n.startsWith("letter_")));
  if (BT.Word) list.push("date");
  if (list.includes(saved.shape)) shape = saved.shape;
  const level = name => ({ id: 0, ch: 0, shape: name, size: BT.Shapes[name].size, ribbons: [] });

  // Картинка не нарисовалась: страница работает дальше, остаётся название
  function draw(canvas, name, size) {
    try { BT.Map3.icon(canvas, level(name), "done", size); } catch (e) { canvas.style.visibility = "hidden"; }
  }
  for (const name of list) {
    const tile = document.createElement("label"), radio = document.createElement("input"), card = document.createElement("span");
    tile.className = "fig";
    radio.type = "radio";
    radio.name = "shape";
    radio.value = name;
    radio.checked = name === shape;
    if (name === "date") {
      const b = document.createElement("b");
      b.textContent = "14.02";
      card.append(b, "Дата");
    } else {
      const c = document.createElement("canvas");
      draw(c, name, 62);
      card.append(c, BT.Shapes[name].title || name);
    }
    tile.append(radio, card);
    $("shapes").append(tile);
  }

  // Дата из четырёх цифр; пока не дописана, null
  function figure() {
    if (shape !== "date") return shape;
    try { return /^\d{4}$/.test(date.value) ? BT.Word.use(date.value) : null; } catch (e) { return null; }
  }
  const gift = () => ({ from: from.value, text: text.value, shape: figure() || "heart" });

  function show() {
    const n = letters(text.value), over = n - BT.Gift.TEXT, name = figure();
    // показываем ровно то, что прочитает игра
    const ready = BT.Gift.read(BT.Gift.encode(gift()));
    $("count").textContent = over > 0 ? "лишних знаков: " + over : n + " из " + BT.Gift.TEXT;
    $("count").classList.toggle("over", over > 0);
    $("show-text").textContent = ready.text || "Здесь появится твоя записка";
    $("show-text").classList.toggle("blank", !ready.text);
    $("show-from").textContent = ready.from;
    $("date-row").hidden = shape !== "date";
    $("show-shape").style.visibility = name ? "" : "hidden";
    if (name) draw($("show-shape"), name, 118);
    $("show-title").textContent = !name ? "Впиши четыре цифры даты" : shape === "date" ? date.value.slice(0, 2) + "." + date.value.slice(2) : BT.Shapes[name].title || "";
    $("link").hidden = true;
    say("");
    try { localStorage.setItem(KEY, JSON.stringify({ from: from.value, text: text.value, shape, date: date.value })); } catch (e) { /* не страшно */ }
  }

  function say(words, ask) {
    $("say").textContent = words;
    $("say").classList.toggle("ask", !!ask);
  }
  // Готовая ссылка или просьба дописать недостающее
  function ready() {
    const stop = (field, words) => { field.focus(); say(words, true); return ""; };
    if (!letters(text.value)) return stop(text, "Сначала напиши пару слов");
    if (letters(text.value) > BT.Gift.TEXT) return stop(text, "Записка длинновата, убери немного");
    if (!figure()) return stop(date, "Впиши четыре цифры даты");
    return BT.Gift.link(gift());
  }

  async function copy() {
    const url = ready();
    if (!url) return;
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch (e) {
      const box = $("link");
      box.hidden = false;
      box.value = url;
      box.focus();
      box.setSelectionRange(0, url.length);
      try { ok = document.execCommand("copy"); } catch (e2) { /* скопирует руками */ }
      box.hidden = ok;
    }
    say(ok ? "Ссылка скопирована, отправь её ей" : "Скопируй ссылку отсюда");
  }

  async function give() {
    if (!share) return copy();
    const url = ready();
    if (!url) return;
    try { await navigator.share({ url }); say("Готово"); } catch (e) {
      if (e && e.name !== "AbortError") copy();
    }
  }

  // Где нельзя отправить сразу, главной становится кнопка копирования
  send.textContent = share ? "Отправить" : "Скопировать ссылку";
  $("btn-copy").hidden = !share;
  $("form").addEventListener("submit", e => { e.preventDefault(); if (document.activeElement !== from && document.activeElement !== date) give(); });
  for (const field of [from, date]) field.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); field.blur(); } });
  $("btn-copy").addEventListener("click", copy);
  $("btn-view").addEventListener("click", () => {
    const url = ready();
    if (url && !window.open(url, "_blank")) location.href = url;
  });
  text.addEventListener("input", show);
  from.addEventListener("input", show);
  date.addEventListener("input", () => { date.value = date.value.replace(/\D/g, "").slice(0, 4); show(); });
  $("shapes").addEventListener("change", e => {
    shape = e.target.value;
    show();
    if (shape === "date" && !figure()) date.focus();
  });

  show();
  const chosen = $("shapes").querySelector("input:checked");
  if (chosen && shape !== "heart") $("shapes").scrollLeft = chosen.parentNode.offsetLeft - 60;
})();
