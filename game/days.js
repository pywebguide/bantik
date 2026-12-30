// Календарь подарков дня. BT.Days.mount(box, { today, onPlay(date), onRare(name) }) → { close() }
// box: пустой блок, лучше готовый .scroll. today: "ГГГГ-ММ-ДД". Все отметки берутся только из Store.
(function (root) {
  "use strict";
  const BT = (root.BT = root.BT || {});
  const START = "2026-12-30"; // раньше этого дня подарков не было
  const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  const OF = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const two = n => String(n).padStart(2, "0");
  const days = n => n + (n % 10 === 1 && n % 100 !== 11 ? " день" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 11 || n % 100 > 14) ? " дня" : " дней");

  // Месяц числом: год * 12 + месяц от нуля, так листать проще
  const monthOf = date => +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1;
  // Сетка месяца: lead пустых клеток до первого числа (неделя с понедельника), count дней, weeks строк
  function month(m) {
    const y = Math.floor(m / 12), k = m % 12;
    const lead = (new Date(Date.UTC(y, k, 1)).getUTCDay() + 6) % 7, count = new Date(Date.UTC(y, k + 1, 0)).getUTCDate();
    return { y, k, lead, count, weeks: Math.ceil((lead + count) / 7) };
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const use = (id, cls) => `<svg class="${cls || ""}" aria-hidden="true"><use href="#${id}"/></svg>`;

  // Семь бусин на нитке, последняя золотая с бантиком
  function beads(full) {
    let s = '<svg class="days-beads" viewBox="0 0 300 56" aria-hidden="true"><path class="thread" d="M2 9Q150 53 298 9"/>';
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7, x = 2 + 296 * t, y = 9 + 88 * t * (1 - t), on = i < full ? " on" : "", r = i === 6 ? 14 : 12;
      s += `<circle class="bead${i === 6 ? " last" : ""}${on}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
      if (on) s += `<circle class="shine" cx="${(x - 4).toFixed(1)}" cy="${(y - 4).toFixed(1)}" r="2.6"/>`;
      if (i === 6) s += `<use class="bow${on}" href="#i-bow" x="${(x - 8).toFixed(1)}" y="${(y - 6).toFixed(1)}" width="16" height="12"/>`;
    }
    return s + "</svg>";
  }

  function mount(box, { today, onPlay, onRare }) {
    const { Store, Map3, Gen } = BT, done = Store.days(), dates = Object.keys(done).sort();
    const wide = root.innerWidth >= 520, ICON = wide ? 48 : 38, RARE = wide ? 84 : 64;
    const last = monthOf(today), first = Math.min(last, monthOf(START), dates.length ? monthOf(dates[0]) : last);
    let shown = last, closed = false;

    const wrap = el("div", "days");
    const drop = part => { for (const cv of part.querySelectorAll("canvas")) cv.width = cv.height = 0; };
    // Картинка; если фигуры почему-то нет, вернётся null и останется закрытый подарок
    function picture(look, state, size) {
      const cv = el("canvas");
      cv.style.width = cv.style.height = size + "px";
      try {
        if (/^w:/.test(look.shape) && BT.Word) BT.Word.use(look.shape.slice(2)); // фигура-дата собирается по просьбе
        if (look.shape && !BT.Shapes[look.shape]) return null;
        Map3.icon(cv, look, state, size);
      } catch (e) { return null; }
      return cv;
    }

    // Силуэт рисуем на копии: холст из Map3.icon общий, перекрашивать его нельзя
    function shadow(look, size) {
      const from = picture(look, "locked", size), cv = el("canvas");
      if (!from) return null;
      cv.width = from.width;
      cv.height = from.height;
      cv.style.width = cv.style.height = size + "px";
      const g = cv.getContext("2d");
      g.drawImage(from, 0, 0);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = "#c3b0d8";
      g.fillRect(0, 0, cv.width, cv.height);
      from.width = from.height = 0;
      return cv;
    }

    // Сверху: дни подряд и бусины
    const streak = Store.streak(today), full = streak ? (streak - 1) % 7 + 1 : 0, earned = Store.rareEarned();
    const rare = (BT.RARE || []).map((name, i) => ({ name, state: Store.rareDone(name) ? "done" : i < earned ? "ready" : "hidden" })).filter(r => BT.Shapes[r.name]);
    const ready = rare.find(r => r.state === "ready"), more = rare.some(r => r.state === "hidden");
    const top = el("section", "days-top");
    top.innerHTML = beads(full);
    top.prepend(el("h2", "", streak ? days(streak) + " подряд" : "Подарок каждый день"));
    if (ready) {
      const b = el("button", "days-ready", "Редкая фигура ждёт тебя");
      b.insertAdjacentHTML("beforeend", use("i-next"));
      b.onclick = () => onRare(ready.name);
      top.append(b);
    } else {
      top.append(el("p", "", rare.length && !more ? "Все редкие фигуры уже у тебя"
        : full === 7 ? "Бусы собраны, дальше начнутся новые"
        : full ? "Ещё " + days(7 - full) + ", и придёт редкая фигура"
        : "Семь дней подряд, и придёт редкая фигура"));
    }

    // Месяц
    const nav = el("div", "days-nav"), title = el("h2"), prev = el("button", "icon-button"), next = el("button", "icon-button");
    title.setAttribute("aria-live", "polite");
    prev.innerHTML = use("i-next", "flip");
    next.innerHTML = use("i-next");
    prev.setAttribute("aria-label", "Прошлый месяц");
    next.setAttribute("aria-label", "Следующий месяц");
    nav.append(prev, title, next);
    const names = el("div", "days-week");
    names.setAttribute("aria-hidden", "true");
    for (const d of ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]) names.append(el("span", "", d));
    const grid = el("div", "days-grid");

    function cell(date, n, k) {
      const mark = done[date], can = date === today || (date >= START && date < today);
      const c = el(can ? "button" : "div", "day" + (can ? " can" : "") + (mark ? " done" : "") + (mark === 2 ? " gold" : "") + (date === today ? " today" : ""));
      c.dataset.date = date;
      c.append(el("span", "", n));
      if (mark || can) {
        const cv = mark && Gen.dailyLook ? picture(Gen.dailyLook(date), "done", ICON) : null;
        if (cv) c.append(cv); else c.insertAdjacentHTML("beforeend", use("i-gift", "wrapped"));
        if (mark === 2) c.insertAdjacentHTML("beforeend", use("i-bow", "bow"));
      }
      if (can) {
        c.setAttribute("aria-label", n + " " + OF[k] + (date === today ? ", сегодня" : "") + ", " + (mark === 2 ? "золотой бантик" : mark ? "открыт" : "ждёт"));
        if (date === today) c.setAttribute("aria-current", "date");
        c.onclick = () => onPlay(date);
      }
      return c;
    }
    function draw() {
      const { y, k, lead, count } = month(shown);
      drop(grid);
      grid.textContent = "";
      title.textContent = MONTHS[k] + " " + y;
      prev.disabled = shown <= first;
      next.disabled = shown >= last;
      for (let n = 1; n <= count; n++) {
        const c = cell(y + "-" + two(k + 1) + "-" + two(n), n, k);
        if (n === 1) c.style.gridColumnStart = lead + 1;
        grid.append(c);
      }
    }
    const turn = by => { shown = Math.max(first, Math.min(last, shown + by)); draw(); };
    prev.onclick = () => turn(-1);
    next.onclick = () => turn(1);

    wrap.append(top, nav, names, grid);

    // Снизу редкие фигуры
    if (rare.length) {
      const list = el("div", "days-rare");
      for (const r of rare) {
        const open = r.state !== "hidden", s = BT.Shapes[r.name], t = el(open ? "button" : "div", "rare " + r.state);
        const look = { shape: r.name, size: s.size, ch: 0 };
        const cv = open ? picture(look, "done", RARE) : shadow(look, RARE);
        if (cv) t.append(cv);
        if (open) {
          t.append(el("span", "", r.state === "ready" ? "Ждёт тебя" : s.title));
          t.setAttribute("aria-label", s.title + (r.state === "ready" ? ", ждёт тебя" : ""));
          t.onclick = () => onRare(r.name);
        } else {
          t.setAttribute("role", "img");
          t.setAttribute("aria-label", "Редкая фигура, пока секрет");
        }
        list.append(t);
      }
      wrap.append(el("h2", "days-title", "Редкие фигуры"), list);
    }
    draw();
    box.textContent = "";
    box.append(wrap);
    box.scrollTop = 0;

    return {
      close() {
        if (closed) return;
        closed = true;
        drop(wrap); // холсты нулевого размера сразу отдают память
        Map3.clear();
        wrap.remove();
      },
    };
  }

  BT.Days = { mount, month, START };
  if (typeof module !== "undefined" && module.exports) module.exports = BT.Days;
})(typeof window !== "undefined" ? window : globalThis);
