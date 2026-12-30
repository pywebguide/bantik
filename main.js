// «Бантик»: экраны, касания, анимация. Правила лежат в engine.js, рисование в art.js.
(function () {
  "use strict";
  const BT = window.BT;
  const { Game, slice } = BT.Engine;
  const Art = BT.Art, Store = BT.Store, Gen = BT.Gen;
  const $ = id => document.getElementById(id);
  const CHAPTERS = ["Крафт", "Мандарины", "Чернила", "Сирень", "Мята", "Полночь"];
  const CONFETTI = ["#c22b4e", "#7a4fc0", "#e0a030", "#1f8a78", "#3d7fd0"];
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Звук не должен ронять игру: на iPhone он может быть недоступен после звонка или блокировки.
  const sound = (method, ...args) => {
    try { if (BT.Audio && BT.Audio[method]) BT.Audio[method](...args); } catch (e) { console.warn("звук:", e); }
  };

  /* ───── экраны ───── */
  let screen = "home", lockUntil = 0;
  const locked = () => performance.now() < lockUntil;
  const lock = ms => { lockUntil = performance.now() + ms; };

  function show(name) {
    screen = name;
    document.querySelectorAll(".screen").forEach(s => s.classList.toggle("on", s.id === name));
    lock(300);
    dropFingers();
    fitCanvases();
    if (name === "home") refreshHome();
    if (name === "levels") buildLevels();
    if (name === "shelf") buildShelf();
    if (name === "settings") refreshSettings();
    sound("music", name === "play" ? "play" : "menu");
    wake();
  }
  const overlay = (id, on) => { $(id).classList.toggle("on", on); lock(300); };

  function onClick(id, fn) {
    $(id).addEventListener("click", () => {
      if (locked()) return;
      sound("play", "button");
      fn();
    });
  }

  const today = () => {
    const d = new Date(), two = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  };

  function refreshHome() {
    const cur = Store.current();
    $("home-level").textContent = "Подарок " + cur;
    $("daily-state").textContent = Store.dailyDone(today()) ? "Открыт, новый завтра" : "Ждёт тебя";
  }

  function buildLevels() {
    const list = $("levels-list");
    list.textContent = "";
    const cur = Store.current(), ready = BT.LEVELS.length;
    const groups = CHAPTERS.map((name, ch) => [name, ch, BT.LEVELS.filter(l => l.ch === ch).map(l => l.id)]);
    if (Store.isDone(ready)) {
      // бесконечные: последние 45 открытых и пять следующих, чтобы список не рос без предела
      const from = Math.max(ready + 1, cur - 44), ids = [];
      for (let id = from; id <= cur + 5; id++) ids.push(id);
      groups.push(["Без конца", 5, ids]);
    }
    groups.forEach(([name, ch, ids]) => {
      const sec = document.createElement("section");
      sec.className = "chapter";
      sec.dataset.ch = ch;
      const h = document.createElement("h2");
      h.textContent = name;
      const grid = document.createElement("div");
      grid.className = "grid";
      for (const id of ids) {
        const b = document.createElement("button");
        b.className = "lvl";
        b.dataset.id = id;
        b.textContent = id;
        const open = Store.isOpen(id);
        b.classList.toggle("locked", !open);
        b.classList.toggle("done", Store.isDone(id));
        b.classList.toggle("gold", Store.isGold(id));
        b.classList.toggle("current", open && id === cur);
        b.disabled = !open;
        const state = !open ? "закрыт" : Store.isGold(id) ? "золотой бантик" : Store.isDone(id) ? "открыт" : "ждёт";
        b.setAttribute("aria-label", "Подарок " + id + ", " + state);
        grid.append(b);
      }
      sec.append(h, grid);
      list.append(sec);
    });
    const mark = list.querySelector(".current");
    if (mark) mark.scrollIntoView({ block: "center" });
  }

  function paintItem(canvas, draw) {
    const css = canvas.clientWidth || 96, cssH = canvas.clientHeight || css;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(css * dpr);
    canvas.height = Math.round(cssH * dpr);
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, css, cssH);
    draw(c, css / 2, cssH / 2, Math.min(css, cssH));
  }

  function buildShelf() {
    const shelf = $("shelf-list"), notes = $("notes-list");
    shelf.textContent = "";
    notes.textContent = "";
    for (const it of BT.ITEMS) {
      const has = Store.hasItem(it.id);
      const div = document.createElement("div");
      div.className = "thing" + (has ? "" : " empty");
      const cv = document.createElement("canvas"), b = document.createElement("b"), s = document.createElement("span");
      b.textContent = has ? it.name : "Подарок " + it.level;
      s.textContent = has ? it.text : "";
      div.append(cv, b, s);
      shelf.append(div);
      if (has) paintItem(cv, (c, x, y, size) => Art.item(c, it.id, x, y, size * 0.86, 0));
    }
    for (const n of BT.NOTES) {
      const has = Store.hasNote(n.id);
      const b = document.createElement("button");
      b.className = "note-open" + (has ? "" : " empty");
      b.dataset.id = n.id;
      b.disabled = !has;
      b.textContent = has ? "Записка из подарка " + n.level : "Подарок " + n.level;
      notes.append(b);
    }
  }

  function refreshSettings() {
    $("set-music").checked = !!Store.settings.music;
    $("set-sound").checked = !!Store.settings.sound;
    $("set-bigtips").checked = !!Store.settings.bigTips;
  }

  let afterNote = null;
  function openNote(n, then) {
    $("note-text").textContent = (BT.FOR.name ? BT.FOR.name + "!\n" : "") + n.text;
    $("note-text").style.whiteSpace = "pre-line";
    $("note-sign").textContent = BT.FOR.from || "";
    afterNote = then || null;
    sound("play", "note");
    overlay("note", true);
  }

  let onYes = null;
  function ask(text, yes) {
    $("confirm-text").textContent = text;
    onYes = yes;
    overlay("confirm", true);
  }

  /* ───── игра ───── */
  const board = $("board"), bctx = board.getContext("2d");
  const homeCanvas = $("home-canvas"), hctx = homeCanvas.getContext("2d");
  const still = document.createElement("canvas"), sctx = still.getContext("2d");
  // коробка в обычном размере: при приближении растягиваем её, а не рисуем заново
  const flat = document.createElement("canvas"), fctx = flat.getContext("2d");
  const tip = document.createElement("p");
  tip.id = "tip";
  tip.setAttribute("role", "status");
  $("play").append(tip);

  let W = 0, H = 0, dpr = 1;
  const lay = { cell: 30, x: 0, y: 0, base: 30, k: 1, top: 0, bottom: 0 };
  let game = null, level = null, daily = null;
  let flights = [], bumps = new Map(), hinted = -1, opening = null, stillReady = false, flatReady = false;

  function resize() {
    const k = lay.k, sameWidth = W === window.innerWidth;
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    fitCanvases();
    layout();
    // панель Safari меняет только высоту: приближение сохраняем
    if (sameWidth && k > 1) zoom(k, W / 2, (lay.top + lay.bottom) / 2);
    wake();
  }
  // Холсты скрытых экранов не держим в памяти
  function fitCanvases() {
    const need = { home: [homeCanvas], play: [board, still] }[screen] || [];
    for (const c of [homeCanvas, board, still]) {
      const w = need.includes(c) ? Math.round(W * dpr) : 1, h = need.includes(c) ? Math.round(H * dpr) : 1;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }
    if (screen !== "play") { flat.width = flat.height = 1; flatReady = false; }
    lastPaint = 0;
    stillReady = false;
  }

  function layout() {
    stillReady = false;
    if (!level) return;
    const top = $("btn-exit").getBoundingClientRect(), bottom = $("btn-hint").getBoundingClientRect();
    const y0 = (top.height ? top.bottom : 90) + 52, y1 = (bottom.height ? bottom.top : H - 90) - 14;
    lay.top = y0;
    lay.bottom = y1;
    flatReady = false;
    lay.base = Math.min((W - 28) / level.w, (y1 - y0) / level.h, 58);
    zoom(1, W / 2, (y0 + y1) / 2);
  }

  // Приближение: точка поля под (cx, cy) остаётся на месте или уезжает в (tx, ty) вслед за пальцами.
  const maxZoom = () => Math.max(1, 60 / lay.base);
  function zoom(k, cx, cy, tx = cx, ty = cy) {
    const gx = (cx - lay.x) / lay.cell, gy = (cy - lay.y) / lay.cell;
    lay.k = Math.max(1, Math.min(maxZoom(), k));
    lay.cell = lay.base * lay.k;
    lay.x = settle(tx - gx * lay.cell, lay.cell * level.w, 14, W - 14);
    lay.y = settle(ty - gy * lay.cell, lay.cell * level.h, lay.top, lay.bottom);
    stillReady = false;
  }
  // Поле меньше окна стоит по центру, поле больше окна не отрывается от его краёв.
  const settle = (pos, size, from, to) =>
    size <= to - from + 0.5 ? from + (to - from - size) / 2 : Math.min(from, Math.max(to - size, pos));

  const px = ([x, y]) => [lay.x + (x + 0.5) * lay.cell, lay.y + (y + 0.5) * lay.cell];

  function start(l, date) {
    level = l;
    daily = date || null;
    game = new Game(l);
    flights = [];
    bumps = new Map();
    opening = null;
    fxUntil = 0;
    Art.clearFx();
    hinted = -1;
    $("play-title").textContent = daily ? "Подарок дня" : "Подарок " + l.id;
    overlay("win", false);
    overlay("lose", false);
    show("play");
    layout();
    refreshLeft();
    refreshLives();
    teach();
  }

  function refreshLives() {
    [...$("lives").children].forEach((h, i) => h.classList.toggle("gone", i >= game.lives));
    $("lives").setAttribute("aria-label", "Жизней: " + game.lives);
  }

  function refreshLeft() {
    $("play-left").textContent = "Осталось лент: " + game.left;
  }

  function teach() {
    const has = k => level.ribbons.some(r => r.k === k);
    let text = "";
    if (!daily && level.id === 1) {
      text = "Нажми на ленту. Она уйдёт туда, куда смотрит бантик, если путь свободен.";
      const free = game.ribbons.find(r => game.probe(r.i).type === "go");
      hinted = free ? free.i : -1;
    } else if (lay.base < 28 && !Store.seen("tip-zoom")) {
      text = "Мелко? Приближай двумя пальцами, а двигай одним.";
      Store.markSeen("tip-zoom");
    } else if (has("d") && !Store.seen("tip-d")) {
      text = "Лента с двумя бантиками уходит с любого свободного конца.";
      Store.markSeen("tip-d");
    } else if (has("s") && !Store.seen("tip-s")) {
      text = "Лента под сургучом ждёт. На печати: сколько ещё лент снять до неё.";
      Store.markSeen("tip-s");
    }
    say(text);
  }
  const say = text => { tip.textContent = text; tip.classList.toggle("on", !!text); };

  function tapRibbon(i) {
    if (!game || opening || game.lost || bumps.has(i)) return null;
    const r = game.ribbons[i];
    const sealedBefore = game.ribbons.filter(o => !o.gone && game.sealLeft(o) > 0);
    const res = game.tap(i);
    if (res.type === "none") return res;
    if (hinted === i || res.type === "go") hinted = -1;
    const now = performance.now();
    sound("play", "tap");
    if (res.type === "go") {
      const pts = res.fromStart ? r.p.slice().reverse() : r.p.slice();
      const len = pts.length - 1, head = pts[len];
      const run = res.free + len + Math.ceil(Math.max(W, H) / lay.cell);
      pts.push([head[0] + res.dx * run, head[1] + res.dy * run]);
      flights.push({ r, pts, len, t0: now, end: res.free + len + 1.5 });
      sound("play", "slide", len);
      for (const o of sealedBefore) {
        if (o === r || game.sealLeft(o) > 0) continue;
        const [x, y] = px(o.p[Math.floor(o.p.length / 2)]);
        Art.burst("seal", x, y, "#b3202c");
        sound("play", "seal");
        fxUntil = now + 900;
      }
      refreshLeft();
      say("");
      if (res.won) finish(now);
    } else if (res.type === "blocked") {
      bumps.set(i, { kind: "bump", res, t0: now, dur: 260 + res.free * 45 });
      if (!bumps.has(res.blocker)) bumps.set(res.blocker, { kind: "shake", t0: now + 110 + res.free * 20, dur: 300 });
      sound("play", "blocked");
      refreshLives();
      if (game.lost) {
        say("");
        const over = game; // если за это время начали другой подарок, окно не нужно
        setTimeout(() => { if (game === over && screen === "play") overlay("lose", true); }, 800);
      } else say("Путь занят. Осталось жизней: " + game.lives);
    } else if (res.type === "sealed") {
      bumps.set(i, { kind: "shake", t0: now, dur: 300 });
      sound("play", "blocked");
      say("Сургуч держит. Сними ещё: " + res.left);
    }
    wake();
    return res;
  }

  function finish(now) {
    const gold = game.gold;
    if (daily) Store.markDaily(daily, gold); else Store.done(level.id, gold);
    opening = { t0: now + 620, gold, burst: false, shown: false };
  }

  function showWin() {
    const item = !daily && BT.ITEMS.find(it => it.level === level.id);
    $("win-bow").style.display = item ? "" : "none";
    const gold = opening.gold;
    $("win-bow").dataset.bow = gold ? "gold" : "plain";
    if (item) {
      $("win-title").textContent = item.name;
      $("win-text").textContent = item.text;
    } else {
      $("win-title").textContent = gold ? "Золотой бантик!" : "Подарок открыт";
      $("win-text").textContent = daily
        ? "Подарков дня открыто: " + Store.dailyCount()
        : gold ? "Ни одной ошибки." : "Без ошибок и подсказок бантик будет золотым.";
    }
    $("btn-next").textContent = daily ? "Готово" : "Дальше";
    overlay("win", true);
    paintItem($("win-canvas"), (c, x, y, size) => {
      if (item) Art.item(c, item.id, x, y, size * 0.86, 0); else Art.bow(c, x, y, size * 0.8, gold, 0);
    });
    if (item) sound("play", "item");
  }

  // Что бы ни нажали после победы, новая записка сначала покажется
  function leaveWin(go) {
    const id = level.id;
    const note = !daily && BT.NOTES.find(n => n.level === id);
    overlay("win", false);
    if (note && !Store.seen("note-" + note.id)) {
      Store.markSeen("note-" + note.id);
      openNote(note, go);
    } else go();
  }

  /* ───── кадр ───── */
  let raf = 0, last = 0, lastPaint = 0, fxUntil = 0;
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function frame(now) {
    raf = 0;
    if (document.hidden) return;
    const isBusy = () => flights.length || bumps.size || (opening && !opening.shown) || hinted >= 0 || now < fxUntil || Art.hasFx();
    const busy = screen === "play" && (isBusy() || !stillReady);
    // в покое хватает 12 кадров в секунду: телефон не греется
    if (busy || now - lastPaint > 80) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = lastPaint = now;
      if (screen === "home") {
        hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        Art.home(hctx, W, H, calm.matches ? 0 : now / 1000);
      } else if (screen === "play" && game) {
        paintBoard(now, dt);
      }
    }
    // на поле в покое не рисуем совсем: разбудит касание
    if (screen === "home" || (screen === "play" && (busy || isBusy()))) raf = requestAnimationFrame(frame);
  }

  function paintBoard(now, dt) {
    const t = now / 1000, ch = level.ch;
    // открывается вся коробка, поэтому перед этим плавно отдаляемся
    if (opening && lay.k > 1) {
      zoom(lay.k - dt * 5, W / 2, (lay.top + lay.bottom) / 2);
      opening.t0 = Math.max(opening.t0, now + 60);
    }
    const live = opening && now >= opening.t0;
    if (live && !opening.cleared) { opening.cleared = true; stillReady = false; }
    const boxAt = open => ({ x: lay.x, y: lay.y, cell: lay.cell, w: level.w, h: level.h, mask: level.mask, ch, open, t: 0 });
    if (!stillReady) {
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.clearRect(0, 0, W, H);
      Art.background(sctx, W, H, ch, 0);
      if (!live) {
        const pad = Math.ceil(lay.base);
        if (!flatReady) {
          flat.width = Math.round((lay.base * level.w + pad * 2) * dpr);
          flat.height = Math.round((lay.base * level.h + pad * 2) * dpr);
          fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          Art.box(fctx, { ...boxAt(0), x: pad, y: pad, cell: lay.base });
          flatReady = true;
        }
        sctx.save();
        clipBoard(sctx);
        sctx.drawImage(flat, lay.x - pad * lay.k, lay.y - pad * lay.k, flat.width / dpr * lay.k, flat.height / dpr * lay.k);
        sctx.restore();
      }
      stillReady = true;
    }
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.drawImage(still, 0, 0);
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (live) {
      const dur = calm.matches ? 250 : 900;
      const k = Math.max(0, Math.min(1, (now - opening.t0) / dur));
      Art.box(bctx, boxAt(1 - Math.pow(1 - k, 3)));
      if (k > 0.25 && !opening.burst) {
        opening.burst = true;
        fxUntil = now + 2500;
        const colors = CONFETTI;
        for (let j = 0; j < (calm.matches ? 1 : 5); j++) {
          Art.burst("confetti", lay.x + lay.cell * level.w * (0.15 + 0.175 * j), lay.y + lay.cell * level.h * 0.5, colors[j % colors.length]);
        }
        sound("play", "win");
      }
      if (k >= 1 && !opening.shown) { opening.shown = true; showWin(); }
    }

    const colors = Art.THEMES[ch].ribbons;
    const draw = (r, cells, state) => Art.ribbon(bctx, cells.map(px), {
      cell: lay.cell, color: colors[r.c % colors.length], kind: r.k, seal: r.seal, sealLeft: game.sealLeft(r),
      state, bigTips: !!Store.settings.bigTips, alpha: 1, t: calm.matches ? 0 : t,
    });

    bctx.save();
    clipBoard(bctx);
    const top = [];
    for (const r of game.ribbons) {
      if (r.gone) continue;
      const b = bumps.get(r.i);
      if (!b) { draw(r, r.p, r.i === hinted ? "hint" : "idle"); continue; }
      const k = (now - b.t0) / b.dur;
      if (k >= 1) { bumps.delete(r.i); draw(r, r.p, "idle"); continue; }
      top.push([r, b, Math.max(0, k)]);
    }
    for (const [r, b, k] of top) {
      if (b.kind === "shake") {
        const s = Math.sin(k * Math.PI * 6) * (1 - k) * 0.09;
        draw(r, r.p.map(([x, y]) => [x + s, y]), k > 0 ? "blocked" : "idle");
      } else {
        const pts = b.res.fromStart ? r.p.slice().reverse() : r.p.slice();
        const len = pts.length - 1, head = pts[len], reach = b.res.free + 0.3;
        pts.push([head[0] + b.res.dx * reach, head[1] + b.res.dy * reach]);
        const s = Math.sin(k * Math.PI) * reach;
        draw(r, slice(pts, s, s + len), "blocked");
      }
    }
    flights = flights.filter(f => {
      const sec = (now - f.t0) / 1000;
      const s = calm.matches ? sec * 40 : sec * 7 + sec * sec * 34;
      if (s > f.end + Math.max(W, H) / lay.cell / 2) return false;
      draw(f.r, slice(f.pts, s, s + f.len), "moving");
      return true;
    });
    bctx.restore();
    Art.drawFx(bctx, dt);
  }
  // Приближённое поле не заезжает под заголовок и кнопки
  function clipBoard(c) {
    if (lay.k <= 1) return;
    c.beginPath();
    c.rect(0, lay.top - 8, W, lay.bottom - lay.top + 16);
    c.clip();
  }

  /* ───── касания ───── */
  const fingers = new Map();
  let down = null, pinch = null;
  // iPhone может не прислать отпускание пальца (звонок, шторка), поэтому сбрасываем сами
  function dropFingers() { fingers.clear(); down = pinch = null; }
  const cellAt = (x, y) => [(x - lay.x) / lay.cell - 0.5, (y - lay.y) / lay.cell - 0.5];
  // палец накрывает около 22 точек: на мелких клетках запас в клетках больше
  const reach = () => Math.max(0.62, Math.min(1.1, 22 / lay.cell));
  const pair = () => {
    const [a, b] = [...fingers.values()];
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  board.style.touchAction = "none";

  board.addEventListener("pointerdown", e => {
    if (!game || locked()) return;
    if (e.isPrimary) dropFingers();
    try { board.setPointerCapture(e.pointerId); } catch (err) { /* палец уже убран */ }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      // спрятанную под заголовком и кнопками часть поля не нажимаем
      const hidden = lay.k > 1 && (e.clientY < lay.top - 8 || e.clientY > lay.bottom + 8);
      down = { x: e.clientX, y: e.clientY, i: hidden ? -1 : game.pick(...cellAt(e.clientX, e.clientY), reach()), drag: false };
    } else {
      down = null; // второй палец: это приближение, а не нажатие
      pinch = fingers.size === 2 ? pair() : null;
    }
  });
  board.addEventListener("pointermove", e => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (pinch && fingers.size === 2) {
      f.x = e.clientX; f.y = e.clientY;
      const q = pair();
      if (!opening) zoom(lay.k * q.d / pinch.d, pinch.x, pinch.y, q.x, q.y);
      pinch = q;
      wake();
    } else if (down && lay.k > 1 && !opening) {
      if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12) return;
      down.drag = true;
      f.x = e.clientX; f.y = e.clientY;
      zoom(lay.k, 0, 0, dx, dy);
      wake();
    }
  });
  const lift = e => {
    if (!fingers.delete(e.pointerId)) return;
    pinch = null;
    const d = down;
    down = null;
    if (e.type !== "pointerup" || !d || d.drag || d.i < 0) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 24) tapRibbon(d.i);
  };
  board.addEventListener("pointerup", lift);
  board.addEventListener("pointercancel", lift);

  // iPhone: никакого увеличения щипком и двойным касанием
  ["gesturestart", "gesturechange", "gestureend"].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
  document.addEventListener("dblclick", e => e.preventDefault(), { passive: false });

  /* ───── кнопки ───── */
  onClick("btn-play", () => start(BT.levelAt(Store.current())));
  onClick("btn-daily", () => { const d = today(); start(Gen.daily(d), d); });
  onClick("btn-levels", () => show("levels"));
  onClick("btn-shelf", () => show("shelf"));
  onClick("btn-settings", () => show("settings"));
  onClick("btn-exit", () => { if (!opening) show("home"); });
  onClick("btn-restart", () => { if (!opening) start(level, daily); });
  onClick("btn-hint", () => {
    if (opening || game.lost) return;
    // подсказки не кончаются: счётчик нужен только для золотого бантика
    if (hinted < 0) hinted = game.hint();
    if (hinted >= 0 && lay.k > 1) {
      const seen = game.ribbons[hinted].p.map(px).every(([x, y]) => x > 0 && x < W && y > lay.top && y < lay.bottom);
      if (!seen) zoom(1, W / 2, H / 2);
    }
    wake();
  });
  onClick("btn-next", () => leaveWin(() => daily ? show("home") : start(BT.levelAt(level.id + 1))));
  onClick("btn-again", () => leaveWin(() => start(level, daily)));
  onClick("btn-win-home", () => leaveWin(() => show("home")));
  onClick("btn-retry", () => start(level, daily));
  onClick("btn-lose-home", () => { overlay("lose", false); show("home"); });
  onClick("btn-note-close", () => { overlay("note", false); const f = afterNote; afterNote = null; if (f) f(); });
  onClick("btn-install-help", () => overlay("install", true));
  onClick("btn-install-close", () => overlay("install", false));
  onClick("btn-reset", () => ask("Стереть всё и начать с первого подарка?", () => { Store.reset(); show("home"); }));
  onClick("btn-yes", () => { overlay("confirm", false); const f = onYes; onYes = null; if (f) f(); });
  onClick("btn-no", () => { onYes = null; overlay("confirm", false); });
  document.querySelectorAll("[data-back]").forEach(b => b.addEventListener("click", () => {
    if (locked()) return;
    sound("play", "button");
    show("home");
  }));
  $("levels-list").addEventListener("click", e => {
    const b = e.target.closest(".lvl");
    if (!b || b.disabled || locked()) return;
    sound("play", "button");
    start(BT.levelAt(Number(b.dataset.id)));
  });
  $("notes-list").addEventListener("click", e => {
    const b = e.target.closest(".note-open");
    const n = b && !b.disabled && BT.NOTES.find(x => String(x.id) === b.dataset.id);
    if (n && !locked()) openNote(n);
  });
  const setting = (id, name, apply) => $(id).addEventListener("change", e => {
    Store.settings[name] = e.target.checked;
    Store.save();
    if (apply) apply(e.target.checked);
  });
  setting("set-music", "music", v => sound("setMusic", v));
  setting("set-sound", "sound", v => sound("setSound", v));
  setting("set-bigtips", "bigTips");

  /* ───── запуск ───── */
  // паузу и возврат звука audio.js ведёт сам
  document.addEventListener("visibilitychange", () => { dropFingers(); if (!document.hidden) wake(); });
  window.addEventListener("pagehide", dropFingers);
  window.addEventListener("pageshow", wake);
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 250));

  Store.load();
  sound("setMusic", !!Store.settings.music);
  sound("setSound", !!Store.settings.sound);
  resize();
  show("home");

  // Сохранения Safari и иконки на iPhone раздельные, поэтому про иконку говорим до первой игры.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const asApp = navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  $("install-text").textContent = "Нажми «Поделиться» (если кнопки не видно, она под «•••»), потом «На экран „Домой“». " +
    "Игра откроется с иконки на весь экран. Сделай это до начала: пройденное здесь в иконку не перейдёт.";
  if (ios && !asApp && !Store.seen("install")) {
    Store.markSeen("install");
    overlay("install", true);
  }

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("офлайн недоступен:", e));
  }

  // Для проверочного бота
  BT.App = { start, tapRibbon, show, lay, px, zoom, get hinted() { return hinted; }, get game() { return game; }, get screen() { return screen; } };
})();
