// Звук. Короткие ноты и шорох бумаги собираются на лету, музыка лежит готовыми файлами в music/.
// Нет файла, нет Web Audio, телефон не дал играть: игра молча идёт дальше.
(function () {
  "use strict";
  var BT = window.BT = window.BT || {};

  // Какой файл где играет. Чтобы сменить музыку, поменяй путь здесь и в MUSIC внутри sw.js.
  var TRACKS = { menu: "music/menu.mp3", play: "music/play.mp3" };
  var MUSIC_VOL = 0.5;  // на iPhone громкость тега не меняется, поэтому сами файлы сделаны тихими
  var SOUND_VOL = 0.5;
  var MAX_VOICES = 12;  // звучащих; ещё столько же могут догасать
  var MAX_NODES = 24;   // всего вместе с догасающими

  var ctx = null, master = null, paper = null;
  var voices = [], alive = [];
  var soundOn = true, musicOn = true, hidden = false;
  var el = null, elName = null, wanted = null, broken = {}, fade = 0;
  var step = 0, lastSlide = 0, waiting = null;

  /* ---------- контекст ---------- */

  function create() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // ambient: слушаемся беззвучного режима и не глушим музыку, которая уже играет на телефоне
    try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch (e) {}
    try {
      ctx = new AC();
      voices = [];
      alive = [];
      master = ctx.createGain();
      master.gain.value = SOUND_VOL;
      master.connect(ctx.destination);
      // Полсекунды мягкого шороха, один раз на всю игру
      var n = Math.floor(ctx.sampleRate * 0.5), d;
      paper = ctx.createBuffer(1, n, ctx.sampleRate);
      d = paper.getChannelData(0);
      for (var i = 0, y = 0; i < n; i++) { y += ((Math.random() * 2 - 1) - y) * 0.35; d[i] = y; }
      ctx.onstatechange = function () { if (ctx.state === "running") flush(); };
    } catch (e) { ctx = null; }
  }

  // Звать из касания. После звонка или блокировки состояние "interrupted", его тоже снимает resume.
  function unlock() {
    if (hidden) return;
    if (soundOn) {
      if (!ctx || ctx.state === "closed") create();
      if (ctx && ctx.state !== "running") {
        try { var p = ctx.resume(); if (p) p.then(flush, nothing); } catch (e) {}
      }
    }
    syncMusic();
  }
  function nothing() {}

  // Звук самого первого касания: контекст ещё просыпается, сыграем, если успел быстро
  function flush() {
    var w = waiting;
    waiting = null;
    if (w && Date.now() - w.at < 300) play(w.name, w.arg);
  }

  /* ---------- голоса ---------- */

  function stop(v) {
    var t = ctx.currentTime;
    try {
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setTargetAtTime(0, t, 0.012);
      v.src.stop(t + 0.08);
    } catch (e) {}
  }
  function drop(v) { var i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); }

  // Место новому голосу: самый старый быстро гаснет. Догасающих слишком много: новый не нужен
  function room() {
    if (alive.length >= MAX_NODES) return false;
    while (voices.length >= MAX_VOICES) stop(voices.shift());
    return true;
  }

  function voice(name, src, out, end) {
    // Общий выход голоса: через него гасим, не трогая огибающую ноты
    var kill = ctx.createGain(), v = { name: name, src: src, out: kill };
    out.connect(kill);
    kill.connect(master);
    voices.push(v);
    alive.push(v);
    src.onended = function () {
      var i = alive.indexOf(v);
      if (i >= 0) alive.splice(i, 1);
      drop(v);
      try { kill.disconnect(); } catch (e) {}
    };
    src.stop(end);
  }

  // Мягкая нота: быстрый, но не щёлкающий вход и плавное затухание
  function note(name, freq, at, len, vol, type) {
    if (!room()) return;
    var t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g);
    o.start(t);
    voice(name, o, g, t + len + 0.03);
  }

  // Шорох бумаги: полоса шума едет от f1 к f2
  function rustle(name, at, len, vol, f1, f2) {
    if (!room()) return;
    var t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = paper;
    s.loop = true;
    f.type = "bandpass";
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(f1, t);
    f.frequency.exponentialRampToValueAtTime(f2, t + len);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + len * 0.3);
    g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(f);
    f.connect(g);
    s.start(t, Math.random() * 0.3);
    voice(name, s, g, t + len + 0.02);
  }

  // Пентатоника от до: любые соседние ноты звучат вместе спокойно
  var SCALE = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880];
  // Серия: две октавы вверх, дальше по кругу верхних нот
  var SERIES = SCALE.concat(1046.5), TOP = [783.99, 880, 1046.5, 880];
  function seriesNote(n) { return n < SERIES.length ? SERIES[n] : TOP[(n - SERIES.length) % TOP.length]; }

  // Звон: нота и тихие призвуки, которые гаснут раньше. Высокие ноты слышнее, поэтому они тише
  function bell(name, f, at, len, vol) {
    vol *= Math.pow(261.63 / f, 0.3);
    note(name, f, at, len, vol);
    note(name, f * 2, at, len * 0.5, vol * 0.22);
  }

  var SOUNDS = {
    // n: номер в серии с нуля; без него обычный короткий щелчок
    tap: function (n) {
      if (typeof n !== "number" || !isFinite(n)) return note("tap", 392, 0, 0.12, 0.1, "triangle");
      bell("tap", seriesNote(Math.max(0, Math.floor(n))), 0, 0.5, 0.2);
    },
    // Акцент на каждой пятой стрелке подряд: 5, 10, 15 и дальше, с каждым разом выше
    combo: function (n) {
      if (!(n > 0) || n % 5) return;
      [[3, 5], [5, 7, 8], [5, 7, 8, 10]][Math.min(3, n / 5) - 1].forEach(function (i, k) {
        bell("combo", SERIES[i], 0.05 + k * 0.07, 0.4, 0.13);
      });
    },
    // Фигура очищена: перелив вверх, big длиннее и с басом
    finale: function (big) {
      step = 0;
      var run = big ? [0, 2, 3, 5, 7, 8, 10] : [3, 5, 7, 8, 10], gap = big ? 0.1 : 0.12;
      if (big) {
        note("finale", 130.81, 0, 1.6, 0.12);
        note("finale", 196, 0.05, 1.5, 0.09);
        rustle("finale", 0, 0.8, 0.05, 900, 3200);
      }
      run.forEach(function (i, k) { note("finale", SERIES[i], 0.02 + k * gap, big ? 1.2 : 1, big ? 0.105 : 0.12); });
      // мерцание сверху в самом конце
      var end = 0.02 + run.length * gap;
      note("finale", 1318.51, end, big ? 0.9 : 0.6, 0.045);
      if (big) note("finale", 1567.98, end + 0.12, 0.8, 0.035);
    },
    button: function () { note("button", 329.63, 0, 0.14, 0.11, "triangle"); },
    slide: function (len) {
      // Ленты подряд поднимаются по нотам, после паузы начинаем снова снизу
      var now = Date.now();
      if (now - lastSlide > 4000) step = 0;
      lastSlide = now;
      len = Math.max(2, Math.min(20, Number(len) || 4));
      var f = SCALE[step % SCALE.length];
      step++;
      rustle("slide", 0, 0.14 + len * 0.012, 0.1, 900, 2200);
      note("slide", f, 0.02, 0.45, 0.2);
      note("slide", f * 2, 0.02, 0.22, 0.04);
    },
    blocked: function () {
      note("blocked", 174.61, 0, 0.16, 0.18, "triangle");
      note("blocked", 155.56, 0.08, 0.2, 0.14, "triangle");
    },
    seal: function () {
      rustle("seal", 0, 0.07, 0.16, 1800, 700);
      note("seal", 196, 0.01, 0.2, 0.18, "triangle");
      note("seal", 587.33, 0.08, 0.5, 0.1);
    },
    // вертушка повернула
    flip: function () {
      note("flip", 659.25, 0, 0.12, 0.07);
      note("flip", 880, 0.05, 0.22, 0.07);
    },
    // замок открылся
    unlock: function () {
      rustle("unlock", 0, 0.05, 0.14, 2200, 900);
      note("unlock", 523.25, 0.03, 0.3, 0.14, "triangle");
      note("unlock", 783.99, 0.12, 0.7, 0.12);
    },
    win: function () {
      step = 0;
      rustle("win", 0, 0.4, 0.09, 700, 2400);
      [261.63, 392, 523.25, 659.25, 783.99].forEach(function (f, i) { note("win", f, 0.08 + i * 0.11, 1.1, 0.16); });
    },
    item: function () {
      note("item", 523.25, 0, 0.6, 0.15);
      note("item", 783.99, 0.12, 0.8, 0.13);
      note("item", 1046.5, 0.24, 1, 0.07);
    },
    note: function () {
      rustle("note", 0, 0.3, 0.12, 1100, 2000);
      note("note", 440, 0.16, 0.7, 0.12);
    }
  };
  // Крупные звуки заменяют всё, что ещё звучит
  var SOLO = { win: 1, finale: 1, item: 1, note: 1 };

  function play(name, arg) {
    if (!soundOn || hidden || !Object.prototype.hasOwnProperty.call(SOUNDS, name)) return;
    if (!ctx || ctx.state !== "running") { waiting = { name: name, arg: arg, at: Date.now() }; return; }
    try {
      voices.slice().forEach(function (v) {
        // звон серии не обрывает сам себя: хвосты сливаются в аккорд
        if (SOLO[name] || (v.name === name && !(name === "tap" && typeof arg === "number"))) { drop(v); stop(v); }
      });
      SOUNDS[name](arg);
    } catch (e) {}
  }

  /* ---------- музыка ---------- */

  // Тег один на обе мелодии: iPhone разрешает звук конкретному тегу после касания
  function syncMusic() {
    var on = musicOn && !hidden && wanted && TRACKS[wanted] && !broken[wanted];
    if (!on) { if (el && !el.paused) { clearInterval(fade); el.pause(); } return; }
    if (!el) {
      if (!window.Audio) return;
      try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch (e) {}
      el = new Audio();
      el.loop = true;
      el.preload = "auto";
      el.addEventListener("error", function () { if (elName) broken[elName] = 1; });
    }
    if (elName !== wanted) { elName = wanted; el.src = TRACKS[wanted]; }
    if (!el.paused) return;
    fadeIn();
    // Отказ не страшен: следующее касание попробует ещё раз
    try { var p = el.play(); if (p) p.catch(nothing); } catch (e) {}
  }
  function fadeIn() {
    var v = 0;
    clearInterval(fade);
    try { el.volume = 0; } catch (e) {}
    fade = setInterval(function () {
      v = Math.min(MUSIC_VOL, v + MUSIC_VOL / 15);
      try { el.volume = v; } catch (e) {}
      if (v >= MUSIC_VOL) clearInterval(fade);
    }, 60);
  }

  /* ---------- пауза и возврат ---------- */

  function suspend() {
    hidden = true;
    waiting = null;
    voices.splice(0).forEach(stop);
    syncMusic();
    if (ctx && ctx.state === "running") try { ctx.suspend().catch(nothing); } catch (e) {}
  }
  // Сам звук вернётся с первым касанием: без касания iPhone может отказать
  function resume() { hidden = false; retry(); }
  // Трек мог не загрузиться из-за связи: после возврата или появления сети пробуем снова
  function retry() { broken = {}; if (el && el.error) elName = null; }
  window.addEventListener("online", retry);

  document.addEventListener("visibilitychange", function () { document.hidden ? suspend() : resume(); });
  window.addEventListener("pagehide", suspend);
  window.addEventListener("pageshow", resume);
  // Для iPhone касанием считается отпускание пальца, поэтому страхуемся сами
  ["touchend", "pointerup", "click", "keydown"].forEach(function (ev) {
    document.addEventListener(ev, unlock, { capture: true, passive: true });
  });

  BT.Audio = {
    unlock: unlock,
    play: play,
    music: function (name) { wanted = name || null; if (el || !wanted) syncMusic(); },
    // Переключатели нажимают пальцем, поэтому звук можно запускать сразу
    setMusic: function (on) { musicOn = !!on; syncMusic(); },
    setSound: function (on) {
      soundOn = !!on;
      if (!soundOn && ctx) voices.splice(0).forEach(stop);
    },
    suspend: suspend,
    resume: resume
  };
})();
