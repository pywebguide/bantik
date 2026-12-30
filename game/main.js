// «Бантик»: экраны, касания, анимация. Правила в engine.js, фигура в view3.js, рисование в art.js, art3.js и scene3.js,
// календарь в days.js, комната в room3.js, письма в gift.js, перенос прогресса в backup.js.
(function () {
  "use strict";
  const BT = window.BT;
  const VERSION = "bantik-7"; // та же строка, что CACHE в sw.js
  const { Game } = BT.Engine;
  const Art = BT.Art, Fx = BT.Fx3, Store = BT.Store, Gen = BT.Gen;
  const { known } = BT.Box;
  const $ = id => document.getElementById(id);
  const CHAPTERS = ["Крафт", "Мандарины", "Чернила", "Сирень", "Мята", "Полночь"];
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Звук не должен ронять игру: на iPhone он может быть недоступен после звонка или блокировки.
  const sound = (method, ...args) => {
    try { if (BT.Audio && BT.Audio[method]) BT.Audio[method](...args); } catch (e) { console.warn("звук:", e); }
  };

  /* ───── экраны ───── */
  let screen = "home", lockUntil = 0;
  let mounted = null; // календарь или комната: живут, пока открыт их экран
  const locked = () => performance.now() < lockUntil;
  const lock = ms => { lockUntil = performance.now() + ms; };

  // Убрать все окна: пришла ссылка с подарком или меняется экран
  function clearWindows() {
    if (greeting) { greeting.stop(); greeting = null; }
    onYes = afterNote = null;
    document.querySelectorAll(".overlay.on").forEach(o => o.classList.remove("on"));
  }
  // Экран устарел (другая вкладка, новый день). Поверх окна не перерисовываем: ждём, пока его закроют
  let stale = false;
  function refresh() {
    if (screen === "play") { stale = false; return; }
    stale = !!document.querySelector(".overlay.on");
    if (!stale) show(screen);
  }
  function show(name) {
    screen = name;
    stale = false;
    clearWindows();
    Store.sync(); // игра может быть открыта и в другой вкладке
    // картинки списков не держим в памяти, пока их не видно
    if (name !== "levels") $("levels-list").textContent = "";
    if (name !== "mail") $("gifts-list").textContent = "";
    BT.Map3.clear();
    if (mounted) mounted.close();
    mounted = null;
    document.querySelectorAll(".screen").forEach(s => s.classList.toggle("on", s.id === name));
    lock(300);
    dropFingers();
    fitCanvases();
    if (name === "home") { refreshHome(); setTimeout(() => { greet(); renew(); }); }
    if (name === "levels") buildLevels();
    if (name === "mail") buildMail();
    if (name === "days") buildDays();
    if (name === "room") buildRoom();
    if (name === "settings") refreshSettings();
    sound("music", name === "play" ? "play" : "menu");
    wake();
  }
  const overlay = (id, on) => {
    $(id).classList.toggle("on", on);
    lock(300);
    if (!on && stale) setTimeout(() => { if (stale) refresh(); });
  };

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
    const cur = Store.current(), run = Store.run(cur), left = run && run.moves.length ? parseInt(run.sig, 10) - run.moves.length : 0;
    $("home-level").textContent = "Подарок " + cur + (left > 0 ? ", осталось " + left : "");
    $("home-line").textContent = BT.Greet.line();
    $("daily-state").textContent = Store.dailyDone(today()) ? "Открыт, новый завтра" : "Ждёт тебя";
    const what = waiting();
    $("btn-gift").hidden = !what;
    if (what) $("gift-line").textContent = what.gift ? "Тебе подарок" : "Редкая фигура ждёт тебя";
  }
  // Что ещё не открыто: письмо или редкая фигура
  function waiting() {
    const gift = Store.gifts().find(g => !g.open);
    if (gift) return { gift };
    const rare = BT.RARE.slice(0, Store.rareEarned()).find(name => !Store.rareDone(name));
    return rare ? { rare } : null;
  }

  function buildLevels() {
    const list = $("levels-list");
    list.textContent = "";
    const cur = Store.current(), ready = BT.LEVELS.length, icons = [];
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
        const open = Store.isOpen(id), what = BT.levelLook(id), cv = document.createElement("canvas"), num = document.createElement("span");
        num.textContent = id;
        b.append(cv, num);
        icons.push([cv, what, !open ? "locked" : id === cur ? "current" : Store.isGold(id) ? "gold" : Store.isDone(id) ? "done" : "open"]);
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
    for (const [cv, what, state] of icons) BT.Map3.icon(cv, what, state);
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

  function buildMail() {
    const gifts = $("gifts-list"), notes = $("notes-list");
    gifts.textContent = notes.textContent = "";
    for (const g of Store.gifts()) {
      const b = document.createElement("button"), cv = document.createElement("canvas"), text = document.createElement("span"), small = document.createElement("small");
      b.className = "letter-open" + (g.open ? "" : " fresh");
      b.dataset.id = g.id;
      text.textContent = g.open ? BT.Shapes[known(g.shape)].title : "Тебе подарок";
      small.textContent = g.open ? "Письмо внутри" + (g.from ? ". " + g.from : "") : "Ещё не открыт";
      text.append(small);
      b.append(cv, text);
      gifts.append(b);
      BT.Map3.icon(cv, { shape: known(g.shape), ch: 3 }, g.open ? "done" : "current", 56);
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
    $("paste").value = "";
    $("paste-say").textContent = PASTE;
  }
  const PASTE = "Сюда можно вставить подарок из сообщения или свой сохранённый прогресс.";

  function buildDays() {
    mounted = BT.Days.mount($("days-box"), {
      today: today(),
      onPlay: d => { if (!locked()) { sound("play", "button"); start(Gen.daily(d), { date: d }); } },
      onRare: name => { if (!locked()) { sound("play", "button"); openRare(name); } },
    });
    mounted.day = today();
  }
  function buildRoom() {
    const things = BT.ITEMS.map(it => ({ id: it.id, title: it.name, text: it.text, got: Store.hasItem(it.id), level: it.level }));
    let k = 0;
    for (const l of BT.LEVELS) if (/^letter_/.test(l.shape || "")) {
      things.push({ id: "name-" + ++k, shape: l.shape, title: BT.Shapes[l.shape].title, text: "Буква твоего имени.", got: Store.isDone(l.id), level: l.id });
    }
    for (const name of BT.RARE) things.push({ id: "rare-" + name, shape: name, title: BT.Shapes[name].title, text: "Редкая фигура за семь дней подряд.", got: Store.rareDone(name), hint: "7 дней подряд" });
    mounted = BT.Room3.mount($("room-box"), { things, layout: Store.room(), onChange: layout => { Store.setRoom(layout); sound("play", "button"); } });
  }

  function refreshSettings() {
    $("set-music").checked = !!Store.settings.music;
    $("set-sound").checked = !!Store.settings.sound;
    $("set-bigtips").checked = !!Store.settings.bigTips;
    $("set-ribbons").checked = !!Store.settings.ribbons;
  }

  let afterNote = null, letter = null;
  function openNote(n, then) { paper((BT.FOR.name ? BT.FOR.name + "!\n" : "") + n.text, BT.FOR.from, then); }
  // Письмо из подарка: слова как их написали, ничего не добавляем
  function openLetter(g, then) { paper(g.text, g.from, then, g); }
  function paper(text, sign, then, gift) {
    $("note-text").textContent = text;
    $("note-text").style.whiteSpace = "pre-line";
    $("note-sign").textContent = sign || "";
    afterNote = then || null;
    letter = gift || null;
    $("btn-note-again").hidden = !gift || !!then;
    sound("play", "note");
    overlay("note", true);
  }

  /* ───── письма, перенос прогресса ───── */
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const asApp = navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  let offered = null;
  function offer(g) {
    offered = g;
    $("gift-title").textContent = "Тебе подарок";
    $("gift-text").textContent = "Сними все стрелки, и внутри будет письмо." + (ios && !asApp ? "\nИграешь с иконки на экране «Домой»? Скопируй подарок и вставь его там, в «Письмах»." : "");
    $("btn-gift-copy").hidden = !ios || asApp;
    overlay("gift", true);
    BT.Map3.icon($("gift-canvas"), { shape: known(g.shape), ch: 3 }, "current", 150);
    sound("play", "item");
  }
  const giftLevel = g => Gen.figure({ id: "g-" + g.id, shape: known(g.shape), ch: parseInt(g.id, 36) % 6 || 0, wish: 70 });
  const openGift = g => start(giftLevel(g), { gift: g });
  const openRare = name => start(Gen.figure({ id: "r-" + name, shape: name, ch: BT.RARE.indexOf(name) % 6, wish: 100 }), { rare: name });

  // Подарок или прогресс из ссылки либо вставленного текста. false: в тексте нет ни того ни другого
  function take(text) {
    const g = BT.Gift.read(text);
    if (g) {
      Store.addGift({ ...g, at: Date.now() });
      const saved = Store.gifts().find(x => x.id === g.id) || g;
      if (screen === "mail") buildMail();
      if (saved.open) openLetter(saved); else offer(saved);
      return true;
    }
    const b = BT.Backup.read(text);
    if (!b) return false;
    ask("Здесь открыто подарков: " + b.levels + ", подарков дня: " + b.days + ".\nДобавить к тому, что уже есть? Ничего не потеряется.", () => { Store.merge(b.data); show("home"); });
    return true;
  }
  // Ссылка с подарком: адрес сразу чистим, чтобы он не открывался заново и не попал в иконку
  function takeLink() {
    const mark = location.hash;
    if (!/^#[gp]=/.test(mark)) return false;
    history.replaceState(null, "", location.pathname + location.search);
    // подарок уже открыт или жизни кончились: за окном пустое поле, возвращаться туда незачем
    if (screen === "play" && (opening || (game && game.lost))) show("home"); else clearWindows();
    return take(mark);
  }
  async function copy(text, button) {
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch (e) {
      const box = document.createElement("textarea");
      box.value = text;
      box.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px;-webkit-user-select:text;user-select:text";
      document.body.append(box);
      box.select();
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      box.remove();
    }
    const was = button.dataset.text || button.textContent;
    button.dataset.text = was;
    button.textContent = ok ? "Скопировано" : "Не получилось скопировать";
    setTimeout(() => { button.textContent = was; }, 1800);
  }

  let onYes = null;
  function ask(text, yes) {
    $("confirm-text").textContent = text;
    onYes = yes;
    overlay("confirm", true);
  }

  // Поздравления и рассказ о новой версии: по одному, пока не кончатся
  let greeting = null;
  function greet() {
    const g = !greeting && screen === "home" && !document.querySelector(".overlay.on") && BT.Greet.pending();
    if (!g) return;
    $("greet-title").textContent = g.title;
    $("greet-text").textContent = g.text;
    $("greet-sign").textContent = BT.FOR.from || "";
    overlay("greet", true);
    sound("play", "note");
    greeting = { id: g.id, stop: BT.Greet.play($("greet-canvas"), g.scene) };
  }
  onClick("btn-greet", () => {
    if (!greeting) return;
    BT.Greet.shown(greeting.id);
    greeting.stop();
    greeting = null;
    overlay("greet", false);
    greet();
    renew();
  });

  /* ───── игра ───── */
  const board = $("board"), bctx = board.getContext("2d");
  const homeCanvas = $("home-canvas"), hctx = homeCanvas.getContext("2d");
  const still = document.createElement("canvas"), sctx = still.getContext("2d");
  still.id = "back"; // фон отдельным слоем под полем: его не надо рисовать в каждом кадре
  still.setAttribute("aria-hidden", "true");
  board.before(still);
  // снег, лепестки и огоньки вокруг фигуры: свой слой между фоном и полем
  const air = document.createElement("canvas"), actx = air.getContext("2d");
  air.id = "air";
  air.setAttribute("aria-hidden", "true");
  board.before(air);
  let airTimer = 0;
  function blow() {
    clearTimeout(airTimer);
    airTimer = 0;
    if (screen !== "play" || document.hidden || !level || calm.matches) return;
    const q = Math.min(dpr, 1.5);
    actx.setTransform(q, 0, 0, q, 0, 0);
    if (BT.Scene3.air(actx, W, H, performance.now() / 1000, level.shape)) airTimer = setTimeout(blow, 66);
  }
  // искры и салют отдельным слоем сверху: ради них фигуру заново не рисуем
  const sky = document.createElement("canvas"), fctx = sky.getContext("2d");
  sky.setAttribute("aria-hidden", "true");
  sky.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  board.after(sky);
  const view = BT.View3.create();
  const tip = document.createElement("p");
  tip.id = "tip";
  tip.setAttribute("role", "status");
  $("play").append(tip);

  let W = 0, H = 0, dpr = 1;
  let sharp = 3, slow = 0; // плотность поля: если телефон не успевает вертеть коробку, снижаем до 2
  const fine = () => Math.min(dpr, sharp);
  const lay = { base: 30, k: 1, top: 0, bottom: 0 };
  let game = null, level = null;
  let mode = {}; // обычный подарок {}, подарок дня { date }, письмо { gift } или редкая фигура { rare }
  let flights = [], bumps = new Map(), hinted = -1, opening = null, stillReady = false, boardReady = false;
  let turning = null; // плавный поворот к нужной стороне
  let spin = null;    // коробка докручивается после пальца
  let intro = null;   // фигура собирается из кубиков
  let streak = 0, streakAt = 0, skyClean = true;

  function resize() {
    const k = lay.k, sameWidth = W === window.innerWidth;
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    fitCanvases();
    layout();
    if (mounted && mounted.resize) mounted.resize();
    blow();
    // панель Safari меняет только высоту: приближение сохраняем
    if (sameWidth && k > 1) zoom(k);
    wake();
  }
  // Холсты скрытых экранов не держим в памяти
  function fitCanvases() {
    const need = { home: [homeCanvas], play: [board, still, air, sky] }[screen] || [];
    for (const c of [homeCanvas, board, still, air, sky]) {
      const q = c === board ? fine() : c === sky ? Math.min(dpr, 2) : c === air ? Math.min(dpr, 1.5) : dpr;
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
    lay.top = (top.height ? top.bottom : 90) + (H < 430 ? 6 : 48);
    lay.bottom = (bottom.height ? bottom.top : H - 90) - 14;
    // размер такой, чтобы коробка помещалась при любом повороте
    lay.base = Math.max(10, Math.min((W - 26) / view.wide, (lay.bottom - lay.top) / view.tall, 74));
    view.setScale(lay.base, fine());
    zoom(1);
  }

  // Приближение от середины; dx, dy сдвигают коробку вслед за пальцами, но не дальше её края.
  const maxZoom = () => Math.max(1.6, 62 / lay.base);
  function zoom(k, dx = 0, dy = 0) {
    lay.k = Math.max(1, Math.min(maxZoom(), k));
    view.cell = lay.base * lay.k;
    const x0 = W / 2, y0 = (lay.top + lay.bottom) / 2;
    const rx = Math.max(0, view.wide * view.cell - W + 26) / 2, ry = Math.max(0, view.tall * view.cell - lay.bottom + lay.top) / 2;
    view.cx = x0 + (lay.k > 1 ? Math.max(-rx, Math.min(rx, view.cx - x0 + dx)) : 0);
    view.cy = y0 + (lay.k > 1 ? Math.max(-ry, Math.min(ry, view.cy - y0 + dy)) : 0);
    view.update();
    boardReady = false;
  }

  /* ───── поворот ───── */
  const steep = p => Math.max(-1.42, Math.min(1.42, p));
  // Провели через всю ширину коробки: она повернулась примерно на пол-оборота
  function rotate(dx, dy) {
    const r = view.wide * view.cell / 2, q = 1.25 / Math.max(90, Math.min(190, r));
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
  const spot = (i, strict) => view.spot(i, inside, strict);

  // Отпечаток раскладки: если в новой версии подарок другой, старое прохождение к нему не подойдёт
  function print(l) {
    let h = 7;
    const add = v => { h = (Math.imul(h, 31) + v) | 0; };
    for (const r of l.ribbons) {
      r.p.forEach(c => add(BT.Box.key(c)));
      add((r.k || "n").charCodeAt(0)); add(r.seal || 0); add((r.key || 0) * 8 + (r.lock || 0));
    }
    return l.ribbons.length + "-" + (h >>> 0).toString(36);
  }
  let sig = "";
  const keep = () => Store.saveRun(level.id, { moves: game.moves, mistakes: game.mistakes, hints: game.hints, sig });

  // how: что открываем, см. mode (строка это дата подарка дня). fresh: с самого начала, даже если есть незаконченный
  function start(l, how, fresh) {
    level = l;
    mode = typeof how === "string" ? { date: how } : how || {};
    sig = print(l);
    game = new Game(l);
    if (fresh) Store.dropRun(l.id);
    const run = Store.run(l.id), back = !!run && run.sig === sig && game.restore(run);
    if (run && !back) { game = new Game(l); Store.dropRun(l.id); }
    flights = [];
    bumps = new Map();
    opening = turning = spin = intro = null;
    // фигуру показываем почти спереди, чтобы её сразу узнали
    view.yaw = l.shape ? -0.42 : -0.6;
    view.pitch = l.shape ? 0.3 : 0.5;
    view.setGame(game);
    fxUntil = streak = 0;
    Art.clearFx();
    Fx.clear();
    hinted = -1;
    $("play-title").textContent = mode.date ? "Подарок дня" : mode.gift ? "Письмо" : mode.rare ? "Сюрприз" : "Подарок " + l.id;
    overlay("win", false);
    overlay("lose", false);
    show("play");
    layout();
    blow();
    refreshLeft();
    refreshLives();
    teach();
    if (back && !tip.textContent) say("Продолжаем с того же места.");
    if (!calm.matches) {
      const now = performance.now(), to = { yaw: view.yaw, pitch: view.pitch };
      intro = { t0: now, dur: 900 };
      turning = { from: { yaw: to.yaw - 2.4, pitch: 0.15 }, to, t0: now, dur: 1250 };
    }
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
    if (level.id === 1 && !game.removed) {
      text = "Нажми на стрелку: она уедет туда, куда смотрит. Проведи пальцем, и коробка повернётся.";
      const go = game.ribbons.filter(r => game.probe(r.i).type === "go"), free = go.find(r => spot(r.i)) || go[0];
      hinted = free ? free.i : -1;
      Store.markSeen("tip-3d");
    } else if (!Store.seen("tip-3d")) {
      // прошла первые подарки ещё в плоской версии
      text = "Проведи пальцем, и фигура повернётся. Стрелки есть со всех сторон.";
      Store.markSeen("tip-3d");
    } else if (has("l") && !Store.seen("tip-l")) {
      text = "Замок откроется, когда снимешь стрелку с ключом такого же цвета.";
      Store.markSeen("tip-l");
    } else if (has("t") && !Store.seen("tip-t")) {
      text = "Это вертушка: она поворачивается каждый раз, когда уходит её соседка.";
      Store.markSeen("tip-t");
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

  const middle = r => r.p[Math.floor(r.p.length / 2)];
  const p2 = c => (view.visible(c) ? view.where(c) : null);
  function tapRibbon(i) {
    if (!game || opening || intro || game.lost || (bumps.has(i) && bumps.get(i).kind !== "turn")) return null;
    const r = game.ribbons[i];
    const sealedBefore = game.ribbons.filter(o => !o.gone && game.sealLeft(o) > 0);
    const res = game.tap(i);
    if (res.type === "none") return res;
    if (hinted === i || res.type === "go") hinted = -1;
    const now = performance.now();
    if (res.type === "go") {
      const p = res.fromStart ? r.p.slice().reverse() : r.p, len = p.length - 1, off = res.free + 1, head = p[len];
      // серия: снимает быстро и без ошибок
      streak = now - streakAt < 2600 ? streak + 1 : 1;
      streakAt = now;
      sound("play", "tap", streak - 1);
      const seen = p.slice().reverse().find(c => view.visible(c));
      if (seen) {
        const [x, y] = view.where(seen);
        if (seen === head) Fx.launch(x, y, ...view.heading(head, res.d), Art.THEMES[level.ch].ribbons[r.c % 6], streak);
        if (streak > 2) Fx.combo(streak, x, y);
      }
      if (streak % 5 === 0) sound("play", "combo", streak);
      // путь продолжаем далеко за край коробки, там лента тает
      bumps.delete(i);
      flights.push({ r, runs: view.track(p, off + len + 12), len, off, t0: now, back: res.fromStart });
      for (const j of res.flipped) if (!bumps.has(j)) bumps.set(j, { kind: "turn", t0: now, dur: 420 });
      if (res.flipped.length) sound("play", "flip");
      for (const j of res.unlocked) {
        const at = middle(game.ribbons[j]);
        if (view.faces[at[3]].front > 0.1) Art.burst("seal", ...view.where(at), "#e79a12");
        bumps.set(j, { kind: "turn", t0: now, dur: 700 });
        sound("play", "unlock");
        fxUntil = now + 900;
      }
      for (const o of sealedBefore) {
        if (o === r || game.sealLeft(o) > 0) continue;
        const at = middle(o);
        if (view.faces[at[3]].front > 0.1) Art.burst("seal", ...view.where(at), "#b3202c");
        sound("play", "seal");
        fxUntil = now + 900;
      }
      refreshLeft();
      say("");
      if (res.won) finish(now); else keep();
    } else if (res.type === "blocked") {
      bumps.set(i, { kind: "bump", res, t0: now, dur: 260 + res.free * 45 });
      if (!bumps.has(res.blocker)) bumps.set(res.blocker, { kind: "shake", t0: now + 110 + res.free * 20, dur: 300 });
      sound("play", "blocked");
      streak = 0;
      const at = p2(res.fromStart ? r.p[0] : r.p[r.p.length - 1]);
      if (at) Fx.mistake(...at);
      refreshLives();
      if (game.lost) Store.dropRun(level.id); else keep();
      if (game.lost) {
        say("");
        const over = game; // если за это время начали другой подарок, окно не нужно
        setTimeout(() => { if (game === over && screen === "play") overlay("lose", true); }, 800);
      } else say("Путь занят. Осталось жизней: " + game.lives);
    } else if (res.type === "sealed") {
      bumps.set(i, { kind: "shake", t0: now, dur: 300 });
      sound("play", "blocked");
      streak = 0;
      say("Сургуч держит. Сними ещё: " + res.left);
    } else if (res.type === "locked") {
      bumps.set(i, { kind: "shake", t0: now, dur: 300 });
      if (!bumps.has(res.holder)) bumps.set(res.holder, { kind: "turn", t0: now + 120, dur: 900 });
      sound("play", "blocked");
      streak = 0;
      say("Заперто. Сначала сними стрелку с ключом такого же цвета.");
    }
    wake();
    return res;
  }

  function finish(now) {
    const gold = game.gold;
    Store.dropRun(level.id);
    Store.done(level.id, gold); // по id понятно, подарок это, день, письмо или редкая фигура
    // просим Safari не стирать сохранение, когда на телефоне мало места
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* старый Safari */ }
    opening = { t0: now + (level.shape && !calm.matches ? 1700 : 620), gold, burst: false, shown: false };
    // фигура в своих настоящих цветах делает круг и рассыпается; у коробки открывается крышка
    if (level.shape) turnTo({ yaw: view.yaw + Math.PI * 2, pitch: 0.3 }, 1600);
    else turnTo({ yaw: view.yaw, pitch: 0.5 }, 600);
  }

  function showWin() {
    const plain = !mode.date && !mode.gift && !mode.rare, item = plain && BT.ITEMS.find(it => it.level === level.id);
    const shape = level.shape && BT.Shapes[level.shape], gold = opening.gold;
    $("win-bow").style.display = item || shape ? "" : "none";
    $("win-bow").dataset.bow = gold ? "gold" : "plain";
    if (item) {
      $("win-title").textContent = item.name;
      $("win-text").textContent = item.text + "\nНайдёшь в комнате.";
    } else {
      $("win-title").textContent = shape ? shape.title : gold ? "Золотой бантик!" : "Подарок открыт";
      $("win-text").textContent = mode.gift ? "Внутри лежит письмо."
        : mode.rare ? "Редкая фигура. Теперь она живёт в комнате."
        : mode.date ? "Подарков дня открыто: " + Store.dailyCount()
        : /^letter_/.test(level.shape || "") ? "Буква твоего имени. Она уже на полке в комнате."
        : gold ? (shape ? "Золотой бантик: ни одной ошибки." : "Ни одной ошибки.") : "Без ошибок и подсказок бантик будет золотым.";
    }
    $("btn-next").textContent = mode.gift ? "Прочитать" : mode.date || mode.rare ? "Готово" : "Дальше";
    $("btn-again").parentNode.style.display = mode.gift ? "none" : "";
    overlay("win", true);
    if (shape && !item) BT.Map3.icon($("win-canvas"), level, "done");
    else paintItem($("win-canvas"), (c, x, y, size) => {
      if (item) Art.item(c, item.id, x, y, size * 0.86, 0); else Art.bow(c, x, y, size * 0.8, gold, 0);
    });
    if (item) sound("play", "item");
  }

  // Что бы ни нажали после победы, новая записка сначала покажется
  function leaveWin(go) {
    const id = level.id, note = BT.NOTES.find(n => n.level === id);
    overlay("win", false);
    if (mode.gift) openLetter(mode.gift, go);
    else if (note && !Store.seen("note-" + note.id)) {
      Store.markSeen("note-" + note.id);
      openNote(note, go);
    } else go();
  }

  /* ───── кадр ───── */
  let raf = 0, last = 0, lastPaint = 0, fxUntil = 0;
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  const boardBusy = () => !!(flights.length || bumps.size || turning || spin || intro || (opening && !opening.shown) || (hinted >= 0 && !calm.matches));
  const skyBusy = now => now < fxUntil || Art.hasFx() || Fx.busy();

  function frame(now) {
    raf = 0;
    if (document.hidden) return;
    const busy = screen === "play" && (boardBusy() || skyBusy(now) || !skyClean || !stillReady || !boardReady);
    // в покое хватает 12 кадров в секунду (меню чуть живее): телефон не греется
    if (busy || now - lastPaint > (screen === "home" ? 30 : 80)) {
      const dt = Math.min(0.05, (now - last) / 1000), before = last;
      last = lastPaint = now;
      if (screen === "home") {
        hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        BT.Menu3.home(hctx, W, H, calm.matches ? 0 : now / 1000);
      } else if (screen === "play" && game) {
        // считаем только кадры, которые шли подряд
        if (fine() > 2 && (spin || turning || (down && down.drag))) {
          if (now - before < 200) slow = Math.max(0, slow + (now - before > 26 ? 1 : -0.5));
          if (slow > 12) { sharp = 2; fitCanvases(); view.setScale(lay.base, fine()); }
        }
        if (boardBusy() || !stillReady || !boardReady) paintBoard(now, dt);
        paintSky(now, dt);
      }
    }
    // на поле в покое не рисуем совсем: разбудит касание
    if (screen === "home" || busy || (screen === "play" && (boardBusy() || skyBusy(now)))) raf = requestAnimationFrame(frame);
  }
  function paintSky(now, dt) {
    const on = skyBusy(now);
    if (!on && skyClean) return;
    const q = Math.min(dpr, 2);
    fctx.setTransform(q, 0, 0, q, 0, 0);
    fctx.clearRect(0, 0, W, H);
    if (on) { Art.drawFx(fctx, dt); Fx.draw(fctx, dt, W, H); }
    skyClean = !on;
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
      BT.Scene3.back(sctx, W, H, ch, level.shape);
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
    else {
      const k = intro ? Math.min(1, (now - intro.t0) / intro.dur) : 1;
      if (k >= 1) intro = null;
      view.paint(bctx, q, look(t, intro ? Math.pow(1 - k, 1.6) : 0, now));
    }
    bctx.restore();
  }
  // Что и как рисовать: apart от 0 до 1 рассыпает фигуру на кубики
  const look = (t, apart, now) => ({
    t, apart, colors: Art.THEMES[level.ch].ribbons, bigTips: !!Store.settings.bigTips, ribbons: !!Store.settings.ribbons,
    live: apart ? [] : moving(now), idle: r => !r.gone && !bumps.has(r.i) && (apart > 0 || r.i !== hinted),
  });

  function paintOpening(now, t, ch) {
    const k = Math.max(0, Math.min(1, (now - opening.t0) / (calm.matches ? 250 : level.shape ? 1300 : 1000)));
    view.update();
    if (!level.shape) BT.Art3.open(bctx, view, 1 - Math.pow(1 - k, 3), { ch, t, dress: view.dress(look(t, 0, now)) });
    else if (k < 1) view.paint(bctx, fine(), look(t, Math.max(0.001, k * k), now));
    if ((k > 0.12 || calm.matches) && !opening.burst) {
      opening.burst = true;
      const big = opening.big = !!level.shape || level.id % 10 === 0;
      Fx.finale(view.cx, view.cy, Math.min(W * 0.42, view.wide * view.cell / 2), big);
      sound("play", "finale", big);
    }
    if (k >= 1 && !opening.shown && now > opening.t0 + (calm.matches ? 300 : opening.big ? 2400 : 1300)) { opening.shown = true; showWin(); }
  }

  // Стрелки, которые сейчас не лежат спокойно: улетают, упираются, дрожат, подсвечены
  function moving(now) {
    const list = [];
    if (hinted >= 0 && !bumps.has(hinted) && !game.ribbons[hinted].gone) {
      const r = game.ribbons[hinted];
      list.push({ r, runs: view.track(r.p, 0), a: 0, b: r.p.length - 1, state: "hint" });
    }
    for (const [i, b] of bumps) {
      const r = game.ribbons[i], len = r.p.length - 1, k = Math.max(0, (now - b.t0) / b.dur);
      if (k >= 1 || r.gone) { bumps.delete(i); continue; } // дальше она снова часть рисунка стороны
      if (b.kind === "turn") {
        // вертушка повернула, замок открылся, ключ найден: короткая золотая вспышка
        list.push({ r, runs: view.track(r.p, 0), a: 0, b: len, state: k > 0 ? "hint" : "idle" });
      } else if (b.kind === "shake") {
        list.push({ r, runs: view.track(r.p, 0), a: 0, b: len, state: k > 0 ? "blocked" : "idle", shift: Math.sin(k * Math.PI * 6) * (1 - k) * 0.09 });
      } else {
        const reach = b.res.free + 0.3, s = Math.sin(k * Math.PI) * reach;
        list.push({ r, runs: view.track(b.res.fromStart ? r.p.slice().reverse() : r.p, reach), a: s, b: s + len, state: "blocked", back: b.res.fromStart });
      }
    }
    flights = flights.filter(f => {
      const sec = (now - f.t0) / 1000, s = calm.matches ? sec * 40 : sec * 7 + sec * sec * 30, far = f.off + f.len + 11;
      if (s > far) return false;
      list.push({ r: f.r, runs: f.runs, a: s, b: s + f.len, state: "moving", back: f.back, air: true, alpha: Math.min(1, Math.max(0, (far - s) / 8)) });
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
      if (spin || intro) down.i = -1; // фигура крутилась: касание её останавливает
      down.soft = !!turning; // поворачивается сама: верное нажатие засчитаем, за промах не накажем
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
    } else if (d.i >= 0 && !(d.soft && game.probe(d.i).type !== "go")) tapRibbon(d.i);
  };
  board.addEventListener("pointerup", lift);
  board.addEventListener("pointercancel", lift);

  // iPhone: никакого увеличения щипком и двойным касанием
  ["gesturestart", "gesturechange", "gestureend"].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
  document.addEventListener("dblclick", e => e.preventDefault(), { passive: false });

  /* ───── кнопки ───── */
  onClick("btn-play", () => start(BT.levelAt(Store.current())));
  onClick("btn-daily", () => { const d = today(); if (Store.dailyDone(d)) show("days"); else start(Gen.daily(d), { date: d }); });
  onClick("btn-gift", () => { const w = waiting(); if (w && w.gift) offer(w.gift); else if (w) openRare(w.rare); });
  onClick("btn-levels", () => show("levels"));
  onClick("btn-days", () => show("days"));
  onClick("btn-room", () => show("room"));
  onClick("btn-mail", () => show("mail"));
  onClick("btn-settings", () => show("settings"));
  onClick("btn-exit", () => { if (!opening) show("home"); });
  onClick("btn-restart", () => { if (!opening) start(level, mode, true); });
  onClick("btn-hint", () => {
    if (opening || intro || game.lost) return;
    // подсказки не кончаются: счётчик нужен только для золотого бантика
    if (hinted < 0) { hinted = game.hint(); if (hinted >= 0) keep(); }
    if (hinted >= 0 && !spot(hinted, true)) {
      if (lay.k > 1) zoom(1);
      if (!spot(hinted, true)) turnTo(view.angles(hinted, inside));
    }
    boardReady = false;
    wake();
  });
  onClick("btn-next", () => leaveWin(() => mode.date || mode.rare ? show("days") : mode.gift ? show("home") : start(BT.levelAt(level.id + 1))));
  onClick("btn-again", () => leaveWin(() => start(level, mode, true)));
  onClick("btn-win-home", () => leaveWin(() => show("home")));
  onClick("btn-retry", () => start(level, mode, true));
  onClick("btn-lose-home", () => { overlay("lose", false); show("home"); });
  onClick("btn-note-close", () => { overlay("note", false); const f = afterNote; afterNote = null; if (f) f(); });
  onClick("btn-note-again", () => { overlay("note", false); openGift(letter); });
  onClick("btn-gift-open", () => { overlay("gift", false); openGift(offered); });
  onClick("btn-gift-copy", () => copy(BT.Gift.link(offered), $("btn-gift-copy")));
  onClick("btn-gift-later", () => { overlay("gift", false); refreshHome(); greet(); renew(); });
  onClick("btn-backup", () => {
    $("backup-text").textContent = "Всё, что ты открыла, помещается в одну ссылку. Отправь её себе или сохрани в заметках.\nЧтобы вернуть, вставь её в «Письмах».";
    overlay("backup", true);
  });
  onClick("btn-backup-close", () => overlay("backup", false));
  onClick("btn-backup-copy", () => copy(BT.Backup.link(), $("btn-backup-copy")));
  onClick("btn-backup-send", async () => {
    const text = BT.Backup.link();
    if (!navigator.share) return copy(text, $("btn-backup-send"));
    try { await navigator.share({ text }); } catch (e) { if (e.name !== "AbortError") copy(text, $("btn-backup-send")); }
  });
  $("paste-form").addEventListener("submit", e => {
    e.preventDefault();
    const text = $("paste").value.trim();
    if (!text || locked()) return;
    $("paste").blur();
    if (take(text)) { $("paste").value = ""; $("paste-say").textContent = PASTE; }
    else $("paste-say").textContent = "Здесь не нашлось ни подарка, ни прогресса. Скопируй сообщение целиком и вставь ещё раз.";
  });
  onClick("btn-install-help", () => overlay("install", true));
  onClick("btn-install-close", () => { overlay("install", false); greet(); renew(); });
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
  $("gifts-list").addEventListener("click", e => {
    const b = e.target.closest(".letter-open"), g = b && !locked() && Store.gifts().find(x => x.id === b.dataset.id);
    if (!g) return;
    sound("play", "button");
    if (g.open) openLetter(g); else offer(g);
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
  document.addEventListener("visibilitychange", () => { 
    dropFingers();
    if (document.hidden) return;
    if (Store.sync()) refresh(); // что-то открыли в другой вкладке
    if (screen === "home") { refreshHome(); greet(); checkNew(); renew(); } // могла открыться 31-го, а развернуться 1-го
    if (screen === "days" && mounted && mounted.day !== today()) refresh();
    blow();
    wake();
  });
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
  $("install-text").textContent = "Нажми «Поделиться» (если кнопки не видно, она под «•••»), потом «На экран „Домой“». " +
    "Игра откроется с иконки на весь экран. Сделай это до начала: у иконки свой прогресс. Если уже играешь здесь, перенеси его: Настройки, «Сохранить прогресс».";
  const guest = takeLink(); // пришла по ссылке с подарком: сначала подарок
  window.addEventListener("hashchange", takeLink);
  if (!guest && ios && !asApp && !Store.seen("install")) {
    Store.markSeen("install");
    overlay("install", true);
  }

  // Новая версия скачивается целиком в стороне и включается только в меню, чтобы старые и новые файлы не смешались
  let fresh = null, checkNew = () => {};
  function renew() {
    if (screen !== "home" || document.querySelector(".overlay.on")) return;
    if (fresh === "reload") location.reload();
    else if (fresh) { fresh.postMessage("go"); fresh = null; }
  }
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    const sw = navigator.serviceWorker;
    sw.addEventListener("message", e => { if (e.data && e.data.version && e.data.version !== VERSION) { fresh = "reload"; renew(); } });
    sw.register("sw.js", { updateViaCache: "none" }).then(reg => {
      const ready = w => { if (w && w.state === "installed" && sw.controller) { fresh = w; renew(); } };
      ready(reg.waiting);
      const follow = () => { const w = reg.installing; if (w) w.addEventListener("statechange", () => ready(w)); };
      follow();
      reg.addEventListener("updatefound", follow);
      // сам браузер проверяет редко, поэтому спрашиваем при запуске и при возврате в игру
      checkNew = () => { reg.update().catch(() => {}); };
      checkNew();
    }).catch(e => console.warn("офлайн недоступен:", e));
  }

  // Для проверочного бота
  BT.App = {
    start, tapRibbon, show, take, lay, zoom, spot, openRare, openGift,
    look(i) {
      turning = spin = intro = null;
      zoom(1);
      if (!spot(i, true)) Object.assign(view, view.angles(i, inside));
      view.update();
      boardReady = false;
      wake();
    },
    get sharp() { return fine(); },
    get turn() { return { yaw: view.yaw, pitch: view.pitch }; },
    get busy() { return !!(flights.length || bumps.size || turning || spin || intro || opening); },
    get streak() { return streak; }, get greeting() { return greeting && greeting.id; }, view,
    get hinted() { return hinted; }, get game() { return game; }, get level() { return level; }, get mode() { return mode; }, get mounted() { return mounted; }, get screen() { return screen; } };
})();
