// «Бантик»: экраны, касания, анимация. Правила в engine.js, коробка в view3.js, рисование в art.js и art3.js.
(function () {
  "use strict";
  const BT = window.BT;
  const { Game } = BT.Engine;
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
    $("set-ribbons").checked = !!Store.settings.ribbons;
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
  still.id = "back"; // фон отдельным слоем под полем: его не надо рисовать в каждом кадре
  still.setAttribute("aria-hidden", "true");
  board.before(still);
  const view = BT.View3.create();
  const tip = document.createElement("p");
  tip.id = "tip";
  tip.setAttribute("role", "status");
  $("play").append(tip);

  let W = 0, H = 0, dpr = 1;
  let sharp = 3, slow = 0; // плотность поля: если телефон не успевает вертеть коробку, снижаем до 2
  const fine = () => Math.min(dpr, sharp);
  const lay = { base: 30, k: 1, top: 0, bottom: 0 };
  let game = null, level = null, daily = null;
  let flights = [], bumps = new Map(), hinted = -1, opening = null, stillReady = false, boardReady = false;
  let turning = null; // плавный поворот к нужной стороне
  let spin = null;    // коробка докручивается после пальца

  function resize() {
    const k = lay.k, sameWidth = W === window.innerWidth;
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    fitCanvases();
    layout();
    // панель Safari меняет только высоту: приближение сохраняем
    if (sameWidth && k > 1) zoom(k);
    wake();
  }
  // Холсты скрытых экранов не держим в памяти
  function fitCanvases() {
    const need = { home: [homeCanvas], play: [board, still] }[screen] || [];
    for (const c of [homeCanvas, board, still]) {
      const q = c === board ? fine() : dpr;
      const w = need.includes(c) ? Math.round(W * q) : 1, h = need.includes(c) ? Math.round(H * q) : 1;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }
    if (screen !== "play") view.release();
    lastPaint = 0;
    stillReady = false;
  }

  function layout() {
    stillReady = boardReady = false;
    if (!level) return;
    const top = $("btn-exit").getBoundingClientRect(), bottom = $("btn-hint").getBoundingClientRect();
    lay.top = (top.height ? top.bottom : 90) + 48;
    lay.bottom = (bottom.height ? bottom.top : H - 90) - 14;
    // размер такой, чтобы коробка помещалась при любом повороте
    const [a, b, c] = level.size, wide = Math.hypot(a, c), tall = Math.hypot(a, b, c);
    lay.base = Math.min((W - 26) / wide, (lay.bottom - lay.top) / tall, 74);
    view.setScale(lay.base, dpr);
    zoom(1);
  }

  // Приближение от середины; dx, dy сдвигают коробку вслед за пальцами, но не дальше её края.
  const maxZoom = () => Math.max(1.6, 62 / lay.base);
  function zoom(k, dx = 0, dy = 0) {
    lay.k = Math.max(1, Math.min(maxZoom(), k));
    view.cell = lay.base * lay.k;
    const [a, b, c] = level.size, x0 = W / 2, y0 = (lay.top + lay.bottom) / 2;
    const rx = Math.max(0, Math.hypot(a, c) * view.cell - W + 26) / 2, ry = Math.max(0, Math.hypot(a, b, c) * view.cell - lay.bottom + lay.top) / 2;
    view.cx = x0 + (lay.k > 1 ? Math.max(-rx, Math.min(rx, view.cx - x0 + dx)) : 0);
    view.cy = y0 + (lay.k > 1 ? Math.max(-ry, Math.min(ry, view.cy - y0 + dy)) : 0);
    view.update();
    boardReady = false;
  }

  /* ───── поворот ───── */
  const steep = p => Math.max(-1.42, Math.min(1.42, p));
  // Провели через всю ширину коробки: она повернулась примерно на пол-оборота
  function rotate(dx, dy) {
    const r = Math.hypot(level.size[0], level.size[2]) * view.cell / 2, q = 1.25 / Math.max(90, Math.min(190, r));
    view.yaw += dx * q;
    view.pitch = steep(view.pitch + dy * q);
    view.update();
    boardReady = false;
  }
  function turnTo(to, dur = 420) {
    spin = null;
    turning = { from: { yaw: view.yaw, pitch: view.pitch }, to, t0: performance.now(), dur: calm.matches ? 1 : dur };
    wake();
  }
  function moveView(now, dt) {
    if (turning) {
      const k = Math.min(1, (now - turning.t0) / turning.dur), e = 1 - Math.pow(1 - Math.max(0, k), 3);
      view.yaw = turning.from.yaw + (turning.to.yaw - turning.from.yaw) * e;
      view.pitch = turning.from.pitch + (turning.to.pitch - turning.from.pitch) * e;
      if (k >= 1) turning = null;
      view.update();
    } else if (spin) {
      rotate(spin.x * dt, spin.y * dt);
      const f = Math.exp(-dt * 4.2);
      spin.x *= f; spin.y *= f;
      if (Math.hypot(spin.x, spin.y) < 14) spin = null;
    }
  }
  const inside = (x, y) => x > 6 && x < W - 6 && y > lay.top - 8 && y < lay.bottom + 8;
  const spot = i => view.spot(i, inside);

  function start(l, date) {
    level = l;
    daily = date || null;
    game = new Game(l);
    flights = [];
    bumps = new Map();
    opening = turning = spin = null;
    view.yaw = -0.6;
    view.pitch = 0.5;
    view.setGame(game);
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
    $("play-left").textContent = "Осталось стрелок: " + game.left;
  }

  function teach() {
    const has = k => level.ribbons.some(r => r.k === k);
    let text = "";
    if (!daily && level.id === 1) {
      text = "Нажми на стрелку: она уедет туда, куда смотрит. Проведи пальцем, и коробка повернётся.";
      const go = game.ribbons.filter(r => game.probe(r.i).type === "go"), free = go.find(r => spot(r.i)) || go[0];
      hinted = free ? free.i : -1;
    } else if (lay.base < 33 && !Store.seen("tip-zoom")) {
      text = "Мелко? Приближай двумя пальцами, а верти одним.";
      Store.markSeen("tip-zoom");
    } else if (has("d") && !Store.seen("tip-d")) {
      text = "Стрелка с двумя концами уходит в любую свободную сторону.";
      Store.markSeen("tip-d");
    } else if (has("s") && !Store.seen("tip-s")) {
      text = "Стрелка под сургучом ждёт. На печати: сколько ещё снять до неё.";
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
      const p = res.fromStart ? r.p.slice().reverse() : r.p, len = p.length - 1, off = res.free + 1;
      // путь продолжаем далеко за край коробки, там лента тает
      flights.push({ r, runs: view.track(p, off + len + 12), len, off, t0: now });
      sound("play", "slide", len);
      for (const o of sealedBefore) {
        if (o === r || game.sealLeft(o) > 0) continue;
        const at = o.p[Math.floor(o.p.length / 2)];
        if (view.faces[at[3]].front > 0.1) Art.burst("seal", ...view.where(at), "#b3202c");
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
    turnTo({ yaw: view.yaw, pitch: 0.5 }, 600); // крышка сверху, её должно быть видно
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
    const isBusy = () => flights.length || bumps.size || turning || spin || (opening && !opening.shown) || hinted >= 0 || now < fxUntil || Art.hasFx();
    const busy = screen === "play" && (isBusy() || !stillReady || !boardReady);
    // в покое хватает 12 кадров в секунду: телефон не греется
    if (busy || now - lastPaint > 80) {
      const dt = Math.min(0.05, (now - last) / 1000), before = last;
      last = lastPaint = now;
      if (screen === "home") {
        hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        Art.home(hctx, W, H, calm.matches ? 0 : now / 1000);
      } else if (screen === "play" && game) {
        // считаем только кадры, которые шли подряд
        if (fine() > 2 && (spin || turning || (down && down.drag))) {
          if (now - before < 200) slow = Math.max(0, slow + (now - before > 26 ? 1 : -0.5));
          if (slow > 12) { sharp = 2; fitCanvases(); }
        }
        paintBoard(now, dt);
      }
    }
    // на поле в покое не рисуем совсем: разбудит касание
    if (screen === "home" || (screen === "play" && (busy || isBusy()))) raf = requestAnimationFrame(frame);
  }

  function paintBoard(now, dt) {
    const t = calm.matches ? 0 : now / 1000, ch = level.ch;
    moveView(now, dt);
    // открывается вся коробка, поэтому перед этим плавно отдаляемся
    if (opening && lay.k > 1) {
      zoom(lay.k - dt * 4);
      opening.t0 = Math.max(opening.t0, now + 60);
    }
    if (!stillReady) {
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.clearRect(0, 0, W, H);
      Art.background(sctx, W, H, ch, 0);
      stillReady = true;
    }
    const q = fine();
    bctx.setTransform(q, 0, 0, q, 0, 0);
    bctx.globalAlpha = 1;
    bctx.clearRect(0, 0, W, H);
    boardReady = true;

    bctx.save();
    clipBoard(bctx);
    if (opening && now >= opening.t0) paintOpening(now, t, ch);
    else view.paint(bctx, q, {
      t, colors: Art.THEMES[ch].ribbons, bigTips: !!Store.settings.bigTips, ribbons: !!Store.settings.ribbons, live: moving(now),
      idle: r => !r.gone && !bumps.has(r.i) && r.i !== hinted,
    });
    bctx.restore();
    bctx.setTransform(q, 0, 0, q, 0, 0);
    Art.drawFx(bctx, dt);
  }

  function paintOpening(now, t, ch) {
    const k = Math.max(0, Math.min(1, (now - opening.t0) / (calm.matches ? 250 : 1000)));
    view.update();
    BT.Art3.open(bctx, view, 1 - Math.pow(1 - k, 3), { ch, t });
    if (k > 0.25 && !opening.burst) {
      opening.burst = true;
      fxUntil = now + 2500;
      const wide = Math.hypot(level.size[0], level.size[2]) * view.cell;
      for (let j = 0; j < (calm.matches ? 1 : 5); j++) Art.burst("confetti", view.cx + wide * (j - 2) * 0.17, view.cy, CONFETTI[j % CONFETTI.length]);
      sound("play", "win");
    }
    if (k >= 1 && !opening.shown) { opening.shown = true; showWin(); }
  }

  // Ленты, которые сейчас не лежат спокойно: улетают, упираются, дрожат, подсвечены
  function moving(now) {
    const list = [];
    if (hinted >= 0 && !bumps.has(hinted) && !game.ribbons[hinted].gone) {
      const r = game.ribbons[hinted];
      list.push({ r, runs: view.track(r.p, 0), a: 0, b: r.p.length - 1, state: "hint" });
    }
    for (const [i, b] of bumps) {
      const r = game.ribbons[i], len = r.p.length - 1, k = Math.max(0, (now - b.t0) / b.dur);
      if (k >= 1 || r.gone) { bumps.delete(i); continue; } // дальше она снова часть рисунка стороны
      if (b.kind === "shake") {
        list.push({ r, runs: view.track(r.p, 0), a: 0, b: len, state: k > 0 ? "blocked" : "idle", shift: Math.sin(k * Math.PI * 6) * (1 - k) * 0.09 });
      } else {
        const reach = b.res.free + 0.3, s = Math.sin(k * Math.PI) * reach;
        list.push({ r, runs: view.track(b.res.fromStart ? r.p.slice().reverse() : r.p, reach), a: s, b: s + len, state: "blocked" });
      }
    }
    flights = flights.filter(f => {
      const sec = (now - f.t0) / 1000, s = calm.matches ? sec * 40 : sec * 7 + sec * sec * 30, far = f.off + f.len + 11;
      if (s > far) return false;
      list.push({ r: f.r, runs: f.runs, a: s, b: s + f.len, state: "moving", air: true, alpha: Math.min(1, Math.max(0, (far - s) / 8)) });
      return true;
    });
    return list;
  }
  // Приближённая коробка не заезжает под заголовок и кнопки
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
      view.update();
      down = { x: e.clientX, y: e.clientY, i: hidden ? -1 : view.pick(e.clientX, e.clientY), drag: false, vx: 0, vy: 0, t: e.timeStamp };
      if (spin) down.i = -1; // коробка крутилась: касание её останавливает
      turning = opening ? turning : null;
      spin = null;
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
      if (!opening) zoom(lay.k * q.d / pinch.d, q.x - pinch.x, q.y - pinch.y);
      pinch = q;
      wake();
    } else if (down && !opening) {
      if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) return;
      f.x = e.clientX; f.y = e.clientY;
      // первый сдвиг не прибавляем рывком
      if (!down.drag) { down.drag = true; down.t = e.timeStamp; return; }
      const ms = Math.max(4, e.timeStamp - down.t);
      down.t = e.timeStamp;
      down.vx = down.vx * 0.6 + dx / ms * 400;
      down.vy = down.vy * 0.6 + dy / ms * 400;
      rotate(dx, dy);
      wake();
    }
  });
  const lift = e => {
    if (!fingers.delete(e.pointerId)) return;
    pinch = null;
    const d = down;
    down = null;
    if (e.type !== "pointerup" || !d) return;
    if (d.drag) {
      // палец замер перед отпусканием: не докручиваем
      if (!opening && !calm.matches && e.timeStamp - d.t < 60) { spin = { x: d.vx, y: d.vy }; wake(); }
    } else if (d.i >= 0) tapRibbon(d.i);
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
    if (hinted >= 0 && !spot(hinted)) {
      if (lay.k > 1) zoom(1);
      if (!spot(hinted)) turnTo(view.angles(hinted));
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
  setting("set-ribbons", "ribbons");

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
  BT.App = {
    start, tapRibbon, show, lay, zoom, spot,
    look(i) {
      turning = spin = null;
      zoom(1);
      if (!spot(i)) Object.assign(view, view.angles(i));
      view.update();
      boardReady = false;
      wake();
    },
    get sharp() { return fine(); },
    get turn() { return { yaw: view.yaw, pitch: view.pitch }; },
    get busy() { return !!(flights.length || bumps.size || turning || spin || opening); },
    get hinted() { return hinted; }, get game() { return game; }, get screen() { return screen; } };
})();
