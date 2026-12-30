# Бот играет в «Бантик» на объёмной коробке настоящими касаниями в движке Safari (WebKit), экран как у iPhone 13.
# python -X utf8 tools/play.py 1-15    пройти уровни с 1 по 15 (диапазоны можно пускать одновременно)
# python -X utf8 tools/play.py ui      все проверки экранов подряд
# python -X utf8 tools/play.py ui1     одна часть, их можно пускать одновременно:
#   ui1 меню и сохранение, ui2 жизни и правила, ui3 вращение и жесты, ui4 подсказки, частота кадров, снимки
import functools
import http.server
import pathlib
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / ".ai-handoff" / "shots"
problems = []
# невидимая проверка не должна играть музыку на весь ноутбук
MUTE = "() => { BT.Audio.setMusic(false); BT.Audio.setSound(false); }"
READY = "!!(window.BT && BT.App && BT.levelAt && BT.Gen)"
LOCK = 330  # после смены экрана игра 300 мс не принимает касания

# Помощники внутри страницы. Playwright умеет в WebKit только короткое касание,
# поэтому проведение и щипок собираем из событий пальца, по шагу на кадр.
HELPERS = """window.Bot = (() => {
  const board = () => document.getElementById('board');
  const frame = () => new Promise(r => requestAnimationFrame(r));
  let ids = 100;
  const ev = (type, id, x, y, first = true) => board().dispatchEvent(new PointerEvent(type, {
    pointerId: id, clientX: x, clientY: y, isPrimary: first, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0,
    buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true }));
  // середина поля между заголовком и кнопками
  const area = () => {
    const top = document.getElementById('btn-exit').getBoundingClientRect().bottom;
    const bottom = document.getElementById('btn-hint').getBoundingClientRect().top;
    return { top, bottom, x: innerWidth / 2, y: (top + bottom) / 2 };
  };
  // палец идёт по точкам, ms на всю дорогу
  async function path(pts, ms) {
    const id = ids++, t0 = performance.now(), n = pts.length - 1;
    ev('pointerdown', id, ...pts[0]);
    for (let k = 0; k < 1;) {
      await frame();
      k = Math.min(1, (performance.now() - t0) / ms);
      const at = k * n, j = Math.min(n - 1, Math.floor(at)), f = at - j;
      ev('pointermove', id, pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f);
    }
    ev('pointerup', id, ...pts[n]);
  }
  const swipe = (dx, dy, ms = 180) => {
    const c = area();
    return path([[c.x - dx / 2, c.y - dy / 2], [c.x + dx / 2, c.y + dy / 2]], ms);
  };
  async function pinch(from, to) {
    const c = area(), a = ids++, b = ids++;
    ev('pointerdown', a, c.x - from, c.y); ev('pointerdown', b, c.x + from, c.y, false);
    for (let k = 1; k <= 12; k++) {
      await frame();
      const d = from + (to - from) * k / 12;
      ev('pointermove', a, c.x - d, c.y); ev('pointermove', b, c.x + d, c.y, false);
    }
    // пальцы отрываются не разом: оставшийся ещё чуть едет
    ev('pointerup', b, c.x + to, c.y, false);
    await frame();
    ev('pointermove', a, c.x - to + 4, c.y);
    ev('pointerup', a, c.x - to + 4, c.y);
  }
  // непрерывно вертим коробку и меряем промежутки между кадрами
  async function spin(ms) {
    const c = area(), id = ids++, gaps = [];
    ev('pointerdown', id, c.x, c.y);
    const t0 = await frame();
    for (let t = t0; t - t0 < ms;) {
      const s = (t - t0) / 1000;
      ev('pointermove', id, c.x + 130 * Math.sin(s * 4), c.y + 70 * Math.sin(s * 2.6));
      const next = await frame();
      gaps.push(next - t);
      t = next;
    }
    ev('pointerup', id, c.x, c.y);
    const sum = gaps.reduce((a, b) => a + b, 0), sorted = gaps.slice().sort((a, b) => a - b);
    return { fps: gaps.length * 1000 / sum, p95: sorted[Math.floor(gaps.length * 0.95)], worst: sorted[gaps.length - 1] };
  }
  // потолок этого движка на компьютере: тот же холст, но только заливка
  async function ceiling(ms) {
    const c = board().getContext('2d'), t0 = await frame();
    let n = 0, t = t0;
    while (t - t0 < ms) { c.save(); c.globalAlpha = 0.01; c.fillRect(0, 0, 5000, 5000); c.restore(); t = await frame(); n++; }
    return n * 1000 / (t - t0);
  }
  // останавливаем кадры, чтобы снять ленту в полёте: снимок делается дольше, чем она летит
  let real = null, queue = [];
  function freeze() { real = window.requestAnimationFrame; window.requestAnimationFrame = f => queue.push(f); }
  function thaw() { if (!real) return; window.requestAnimationFrame = real; const q = queue; queue = []; q.forEach(f => real.call(window, f)); }
  // сколько разных кадров рисовалось на холсте id за ms
  const drawn = {};
  for (const name of ['fill', 'stroke', 'fillRect', 'clearRect', 'drawImage', 'putImageData']) {
    const old = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (...a) {
      if (this.canvas.id) (drawn[this.canvas.id] = drawn[this.canvas.id] || new Set()).add(document.timeline.currentTime);
      return old.apply(this, a);
    };
  }
  async function painted(id, ms) {
    drawn[id] = new Set();
    await new Promise(r => setTimeout(r, ms));
    return drawn[id].size;
  }
  const spots = () => {
    const out = {};
    for (const r of BT.App.game.ribbons) { const s = r.gone ? null : BT.App.spot(r.i); if (s) out[r.i] = s; }
    return out;
  };
  const state = () => { const g = BT.App.game; return { left: g.left, mistakes: g.mistakes, gone: g.ribbons.filter(r => r.gone).map(r => r.i) }; };
  const turn = () => ({ yaw: BT.App.turn.yaw, pitch: BT.App.turn.pitch });
  // подсказка может сама повернуть коробку: ждём, пока точка замрёт
  async function hintSpot(ms) {
    const t0 = performance.now();
    let was = null, calm = 0;
    while (performance.now() - t0 < ms) {
      const i = BT.App.hinted, s = i >= 0 ? BT.App.spot(i) : null;
      calm = s && was && Math.hypot(s[0] - was[0], s[1] - was[1]) < 0.5 ? calm + 1 : 0;
      if (calm >= 2) return { i, x: s[0], y: s[1] };
      was = s;
      await frame();
    }
    return { i: BT.App.hinted, x: null, y: null };
  }
  return { ev, area, path, swipe, pinch, spin, ceiling, freeze, thaw, painted, spots, state, turn, hintSpot };
})();"""

# Точка касания ленты i. look = false: поворот не трогаем
AIM = """([i, look]) => {
  if (look) BT.App.look(i);
  const s = BT.App.spot(i);
  if (!s) return null;
  const el = document.elementFromPoint(s[0], s[1]);
  return { x: s[0], y: s[1], under: el ? el.id || el.tagName : 'край экрана', state: Bot.state() };
}"""
# Первая лента, которая сейчас ответит так: go, blocked, sealed
FIND = """([type, seen]) => {
  const g = BT.App.game, r = g.ribbons.find(r => !r.gone && g.probe(r.i).type === type && (!seen || BT.App.spot(r.i)));
  return r ? r.i : -1;
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    """Раздаёт папку игры, возвращает адрес страницы."""
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_port}/index.html"


def check(ok, text):
    print(("  ок   " if ok else "  СБОЙ ") + text, flush=True)
    if not ok:
        problems.append(text)
    return bool(ok)


def short(e):
    return (str(e).strip().splitlines() or [type(e).__name__])[0]


def finish():
    """Последняя строка любого скрипта и код выхода."""
    if problems:
        print("\nСБОИ:")
        for x in problems:
            print(" - СБОЙ", x)
    print("ИТОГ:", f"сбоев {len(problems)}" if problems else "все проверки прошли", flush=True)
    return 1 if problems else 0


def listen(page):
    page.on("pageerror", lambda e: check(False, f"ошибка страницы: {e}"))
    page.on("console", lambda m: m.type == "error" and check(False, f"консоль: {m.text}"))


def on(page, el):
    return page.evaluate("id => document.getElementById(id).classList.contains('on')", el)


def wait_on(page, el, value=True, ms=7000):
    page.wait_for_function(
        "([id, v]) => document.getElementById(id).classList.contains('on') === v", arg=[el, value], timeout=ms)
    page.wait_for_timeout(LOCK)


def idle(page, ms=5000):
    """Ждёт, пока ничего не летит и не крутится."""
    page.wait_for_function("!BT.App.busy", timeout=ms)


def load(page, url=None):
    """Открывает страницу или, если адреса нет, перезагружает её."""
    page.goto(url) if url else page.reload()
    page.wait_for_function(READY)
    page.evaluate(MUTE)
    page.wait_for_timeout(LOCK)


def close_install(page):
    if on(page, "install"):
        page.tap("#btn-install-close")
        wait_on(page, "install", False)


def start(page, n):
    page.evaluate("n => { BT.App.start(BT.levelAt(n)); }", n)
    page.wait_for_timeout(LOCK)


def shot(page, name):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=SHOTS / f"{name}.png")


def tap_ribbon(page, i, where, look=True):
    """Касается ленты i и проверяет, что ушла она и только она."""
    m = page.evaluate(AIM, [i, look])
    if not m:
        return check(False, f"{where}: у ленты {i} нет точки касания" + (" даже после look" if look else ""))
    if m["under"] != "board":
        return check(False, f"{where}: ленту {i} закрывает {m['under']}")
    page.touchscreen.tap(m["x"], m["y"])
    return went(page, i, m["state"], where)


def went(page, i, before, where):
    try:
        page.wait_for_function("n => Bot.state().left !== n", arg=before["left"], timeout=600, polling=20)
    except Exception:
        pass
    now = page.evaluate("Bot.state()")
    gone = sorted(set(now["gone"]) - set(before["gone"]))
    if gone == [i] and now["mistakes"] == before["mistakes"]:
        return True
    return check(False, f"{where}: касание ленты {i}, а ушли {gone or 'никакие'}, ошибок стало {now['mistakes']}")


def play(page, where):
    """Проходит открытый уровень касаниями по порядку решателя. Возвращает число снятых лент или None."""
    plan = page.evaluate("""() => { const g = BT.App.game, s = BT.Gen.solve(g.level);
      return { order: s.order, total: g.ribbons.length }; }""")
    if sorted(plan["order"]) != list(range(plan["total"])):
        check(False, f"{where}: решатель снял {len(plan['order'])} лент из {plan['total']}")
        return None
    for i in plan["order"]:
        if not tap_ribbon(page, i, where):
            return None
    return plan["total"]


def next_level(page, n):
    """Кнопка «Дальше» после уровня n. По дороге может открыться записка."""
    page.tap("#btn-next")
    page.wait_for_function("n => BT.App.game.level.id === n || document.getElementById('note').classList.contains('on')", arg=n + 1)
    if on(page, "note"):
        page.wait_for_timeout(LOCK)
        page.tap("#btn-note-close")
    page.wait_for_function("n => BT.App.screen === 'play' && BT.App.game.level.id === n", arg=n + 1)
    page.wait_for_timeout(LOCK)


def levels(page, first, last):
    for n in range(first, last + 1):
        t0 = time.time()
        try:
            # со второго уровня сюда приводит кнопка «Дальше»
            if page.evaluate("n => BT.App.screen !== 'play' || BT.App.game.level.id !== n || BT.App.game.removed > 0", n):
                start(page, n)
            taps = play(page, f"уровень {n}")
            if taps is None:
                continue
            wait_on(page, "win")
            gold = page.evaluate("n => BT.Store.isDone(n) && BT.Store.isGold(n)", n)
            check(gold, f"уровень {n}: лент {taps}, золотой бантик {'есть' if gold else 'не засчитан'}, {time.time() - t0:.1f} с")
            next_level(page, n)
        except Exception as e:
            check(False, f"уровень {n}: {short(e)}")


# ───── ui1: меню и сохранение ─────
def menu(page):
    page.wait_for_timeout(300)
    shot(page, "02-home")
    wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    check(wide <= 0, f"нет прокрутки вбок (лишних точек: {wide})")
    n = page.evaluate("Bot.painted('home-canvas', 1000)")
    check(0 < n <= 14, f"меню рисуется {n} раз в секунду")


def saving(page):
    page.tap("#btn-play")
    wait_on(page, "play")
    check(page.evaluate("BT.App.game.level.id") == 1, "«Играть» открывает первый подарок")
    if play(page, "уровень 1") is None:
        return
    wait_on(page, "win")
    shot(page, "win")
    next_level(page, 1)
    check(True, "«Дальше» открывает второй подарок")
    load(page)
    check(page.evaluate("BT.Store.isDone(1) && BT.Store.isGold(1) && BT.Store.current() === 2"), "пройденное сохранилось после перезагрузки")
    check(not on(page, "install"), "подсказка про иконку второй раз не лезет")


def screens(page):
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    for name in ("levels", "shelf", "settings"):
        page.tap(f"#btn-{name}")
        wait_on(page, name)
        shot(page, f"screen-{name}")
        if name == "levels":
            ok = page.evaluate("""() => { const b = [...document.querySelectorAll('#levels-list .lvl')];
              return b.length === BT.LEVELS.length && b.every(x => x.disabled === !BT.Store.isOpen(x.dataset.id)); }""")
            check(ok, "в списке все уровни, закрытые не нажимаются")
        page.tap(f"#{name} [data-back]")
        wait_on(page, "home")
    check(True, "уровни, полка и настройки открываются и закрываются")


def daily(page):
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    page.tap("#btn-daily")
    wait_on(page, "play")
    if play(page, "подарок дня") is None:
        return
    wait_on(page, "win")
    check(page.evaluate("BT.Store.dailyCount()") == 1, "подарок дня засчитан")
    page.tap("#btn-next")
    wait_on(page, "home")


def note(page):
    # записка показывается, даже если после победы уйти в меню, и обращается по имени
    start(page, 20)
    if play(page, "уровень 20") is None:
        return
    wait_on(page, "win")
    page.tap("#btn-win-home")
    wait_on(page, "note")
    text = page.inner_text("#note-text")
    check(text.startswith("Лариса!"), "записка из подарка 20: " + text.replace("\n", " ")[:60])
    shot(page, "note")
    page.tap("#btn-note-close")
    wait_on(page, "home")


def music(page):
    # подменяем проигрыватель: проверяем, что игра его включает, но сами ничего не слышим
    page.evaluate("() => { BT.Store.settings.music = false; BT.Store.settings.sound = false; BT.Store.save(); }")
    page.add_init_script("""window.Audio = class extends EventTarget {
      constructor() { super(); window.aud = this; this.paused = true; this.volume = 1; }
      play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } };""")
    load(page)
    page.tap("#btn-settings")
    wait_on(page, "settings")
    before = page.evaluate("!!window.aud && !window.aud.paused")
    page.tap("#set-music")
    page.wait_for_timeout(200)
    check(not before and page.evaluate("!!window.aud && !window.aud.paused"), "переключатель включает музыку")
    page.tap("#set-music")
    page.tap("#settings [data-back]")
    wait_on(page, "home")


# ───── ui2: жизни и правила ─────
def lives(page):
    n = page.evaluate("""() => { for (const l of BT.LEVELS) { const g = new BT.Engine.Game(l), t = l.ribbons.map((r, i) => g.probe(i).type);
      if (t.includes('sealed') && t.filter(x => x === 'blocked').length > 1 && t.includes('go')) return l.id; } return 0; }""")
    if not check(n, f"есть уровень с сургучом для проверки жизней: {n}"):
        return
    start(page, n)
    total = page.evaluate("BT.App.game.left")

    def touch(kind):
        m = page.evaluate(AIM, [page.evaluate(FIND, [kind, False]), True])
        if not m or m["under"] != "board":
            raise RuntimeError(f"не коснуться ленты вида {kind}: {m and m['under']}")
        page.touchscreen.tap(m["x"], m["y"])
        page.wait_for_timeout(60)
        return m["state"]

    was = touch("sealed")
    now = page.evaluate("Bot.state()")
    check(now == was and page.evaluate("BT.App.game.lives") == 5, "лента под сургучом не снимается и жизнь не отнимает")
    idle(page)
    tap_ribbon(page, page.evaluate(FIND, ["go", False]), f"уровень {n}")
    for k in range(1, 6):
        idle(page)
        was = touch("blocked")
        now = page.evaluate("Bot.state()")
        hearts = page.locator("#lives svg.gone").count()
        if now["mistakes"] != k or hearts != k or now["left"] != was["left"]:
            check(False, f"ошибка {k}: сочтено {now['mistakes']}, погасло сердец {hearts}, лент {was['left']} -> {now['left']}")
            return
        if k == 1:
            check(True, "занятая лента: минус одна жизнь из пяти, лента на месте")
        if k == 2:
            shot(page, "lives")
    wait_on(page, "lose")
    check(True, "после пяти ошибок открылось окно проигрыша")
    shot(page, "lose")
    page.tap("#btn-retry")
    wait_on(page, "lose", False)
    check(page.evaluate("[BT.App.game.lives, BT.App.game.left].join()") == f"5,{total}", "«Ещё раз»: подарок заново, пять жизней")
    check(not page.evaluate("n => BT.Store.isDone(n)", n), "проигранный подарок не засчитан")


def lost_touch(page):
    # iPhone потерял отпускание пальца: следующее касание всё равно работает
    start(page, 2)
    page.evaluate("() => { const c = Bot.area(); Bot.ev('pointerdown', 77, 5, c.y); }")
    ok = tap_ribbon(page, page.evaluate(FIND, ["go", False]), "потерянное касание")
    check(ok, "потерянное касание не ломает игру")


def rest(page):
    start(page, 2)
    tap_ribbon(page, page.evaluate(FIND, ["go", False]), "уровень 2")
    idle(page)
    page.wait_for_timeout(1500)
    n = page.evaluate("Bot.painted('board', 700)")
    check(n == 0, f"в покое поле не перерисовывается (кадров за 0,7 с: {n})")


def small(page):
    # самый узкий iPhone: ничего не наезжает, до каждой ленты можно дотянуться
    page.set_viewport_size({"width": 375, "height": 553})
    page.wait_for_timeout(350)
    start(page, 60)
    shot(page, "small")
    bad = page.evaluate("""() => { const c = Bot.area(), bad = [];
      for (const r of BT.App.game.ribbons) { BT.App.look(r.i); const s = BT.App.spot(r.i);
        const el = s && document.elementFromPoint(s[0], s[1]);
        if (!s || s[0] < 0 || s[0] > innerWidth || s[1] < c.top || s[1] > c.bottom || !el || el.id !== 'board') bad.push(r.i); }
      return bad; }""")
    check(not bad, "экран 375x553: все ленты между заголовком и кнопками" + (f", кроме {bad}" if bad else ""))
    wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    check(wide <= 0, f"экран 375x553: нет прокрутки вбок (лишних точек: {wide})")
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    shot(page, "small-home")
    low = page.evaluate("Math.max(...[...document.querySelectorAll('#home button')].map(b => b.getBoundingClientRect().bottom)) - innerHeight")
    check(low <= 0, "экран 375x553: все кнопки меню видны")


# ───── ui3: вращение и жесты ─────
def turned(a, b):
    return max(abs(a["yaw"] - b["yaw"]), abs(a["pitch"] - b["pitch"]))


def swipes(page):
    start(page, 21)
    was, t0 = page.evaluate("[Bot.state(), Bot.turn()]")
    page.evaluate("Bot.swipe(140, 0)")
    idle(page)
    t1 = page.evaluate("Bot.turn()")
    check(abs(t1["yaw"] - t0["yaw"]) > 0.05, f"проведение вбок поворачивает: yaw {t0['yaw']:.2f} -> {t1['yaw']:.2f}")
    moved = 0
    for dy in (140, -140):  # в одну сторону наклон может упереться в предел
        a = page.evaluate("Bot.turn()")
        page.evaluate("dy => Bot.swipe(0, dy)", dy)
        idle(page)
        moved = max(moved, abs(page.evaluate("Bot.turn()")["pitch"] - a["pitch"]))
    check(moved > 0.05, f"проведение вверх и вниз наклоняет: pitch на {moved:.2f}")
    check(page.evaluate("Bot.state()") == was, "проведение не снимает ленту и не отнимает жизнь")


def six_sides(page):
    start(page, 21)
    was = page.evaluate("Bot.state()")
    total = page.evaluate("BT.App.game.ribbons.length")
    seen, count = set(page.evaluate("Object.keys(Bot.spots())")), 0
    around = [(150, 0)] * 3
    for dx, dy in around + [(0, 200)] + around + [(0, -200), (0, -200)] + around:
        if len(seen) == total:
            break
        page.evaluate("([x, y]) => Bot.swipe(x, y, 140)", [dx, dy])
        idle(page)
        seen |= set(page.evaluate("Object.keys(Bot.spots())"))
        count += 1
    lost = sorted(set(map(str, range(total))) - seen, key=int)
    check(not lost, f"все стороны видны за {count} проведений, лент {len(seen)} из {total}" + (f", не показались {lost}" if lost else ""))
    check(page.evaluate("Bot.state()") == was, "пока вертели, ни одна лента не ушла")


def jitter(page):
    start(page, 21)
    good = 0
    for dx, dy in ((8, 0), (-5, 6), (0, -8)):
        i = page.evaluate(FIND, ["go", False])
        m = page.evaluate(AIM, [i, True])
        if not m:
            check(False, f"дрожание: у ленты {i} нет точки касания")
            continue
        x, y = m["x"], m["y"]
        page.evaluate("p => Bot.path(p, 110)", [[x, y], [x + dx, y + dy], [x + dx / 2, y + dy / 2], [x + dx, y + dy]])
        good += went(page, i, m["state"], f"дрожание на ({dx}, {dy})")
    check(good == 3, f"касание с дрожанием до 8 точек остаётся нажатием: {good} из 3")


def in_flight(page):
    start(page, 21)
    a = page.evaluate("Bot.turn()")
    before = page.evaluate("Bot.state()")
    if not tap_ribbon(page, page.evaluate(FIND, ["go", False]), "поворот в полёте"):
        return
    a = page.evaluate("Bot.turn()")
    busy = page.evaluate("() => { const b = BT.App.busy; return Bot.swipe(140, 40, 250).then(() => b); }")
    check(busy, "busy говорит, что лента летит")
    idle(page)
    now = page.evaluate("Bot.state()")
    check(now["left"] == before["left"] - 1 and now["mistakes"] == 0 and turned(a, page.evaluate("Bot.turn()")) > 0.05,
          "поворот во время полёта: коробка повернулась, ушла одна лента")
    # точка касания верна и под тем углом, куда довертели пальцем
    i = page.evaluate(FIND, ["go", True])
    if i < 0:
        page.evaluate("Bot.swipe(150, 0)")
        idle(page)
        i = page.evaluate(FIND, ["go", True])
    if check(i >= 0, "после поворота видна свободная лента"):
        check(tap_ribbon(page, i, "после поворота", look=False), "после поворота касание попадает в ту же ленту")


# Во сколько раз разошлись ленты, которые видны и до, и после
SCALE = """was => { const now = Bot.spots(), ids = Object.keys(was).filter(i => now[i]), k = [];
  const d = (s, a, b) => Math.hypot(s[a][0] - s[b][0], s[a][1] - s[b][1]);
  for (const a of ids) for (const b of ids) if (a < b && d(was, a, b) > 30) k.push(d(now, a, b) / d(was, a, b));
  return k.length ? k.sort((x, y) => x - y)[k.length >> 1] : 0; }"""


def pinch(page):
    start(page, 60)
    was, spots = page.evaluate("[Bot.state(), Bot.spots()]")
    page.evaluate("Bot.pinch(40, 100)")
    idle(page)
    k = page.evaluate(SCALE, spots)
    check(k > 1.2, f"два пальца приближают: в {k:.2f} раза")
    check(page.evaluate("Bot.state()") == was, "щипок не снимает ленту")
    shot(page, "zoom")
    for x in range(120, 300, 30):
        page.touchscreen.tap(x, 60)
    check(page.evaluate("Bot.state()") == was, "касание заголовка не снимает спрятанную под ним ленту")
    # look возвращает обычный размер, поэтому берём ленту, которая видна и так, при нужде довернув коробку
    for _ in range(8):
        i = page.evaluate(FIND, ["go", True])
        if i >= 0:
            break
        page.evaluate("Bot.swipe(120, 0)")
        idle(page)
    if check(i >= 0, "при приближении видна свободная лента"):
        check(tap_ribbon(page, i, "приближение", look=False), "касание попадает в ленту при приближении")


# ───── ui4: подсказки, частота кадров, снимки ─────
def angles(page):
    for n in (1, 21, 60):
        start(page, n)
        idle(page)
        shot(page, f"level-{n:02}-a")
        page.evaluate("Bot.swipe(-150, -70)")
        idle(page)
        shot(page, f"level-{n:02}-b")
    # длинная свободная лента на видимой стороне; кадры замирают через 0,28 с после касания
    start(page, 21)
    i = page.evaluate("""() => { const g = BT.App.game, go = g.ribbons.filter(r => g.probe(r.i).type === 'go');
      const seen = go.filter(r => BT.App.spot(r.i));
      return (seen.length ? seen : go).sort((a, b) => b.p.length - a.p.length)[0].i; }""")
    page.evaluate("""() => { window.caught = null; document.getElementById('board').addEventListener('pointerup', () =>
      setTimeout(() => { window.caught = BT.App.busy; Bot.freeze(); }, 280), { once: true }); }""")
    try:
        if tap_ribbon(page, i, "снимок полёта"):
            page.wait_for_function("window.caught !== null", polling=20)
            shot(page, "flight")
            check(page.evaluate("window.caught"), "снимок ленты в полёте")
    finally:
        page.evaluate("Bot.thaw()")
    idle(page)


def fps(page):
    n = page.evaluate("""() => [...BT.LEVELS, BT.levelAt(70)].reduce((a, b) => b.ribbons.length > a.ribbons.length ? b : a).id""")
    start(page, n)
    a, was = page.evaluate("[Bot.turn(), Bot.state()]")
    spin = page.evaluate("Bot.spin(2500)")
    size = page.evaluate("BT.App.game.level.size.join('x') + ', лент ' + BT.App.game.ribbons.length")
    print(f"  КАДРЫ при вращении, уровень {n} ({size}): {spin['fps']:.0f} в секунду, "
          f"95% кадров быстрее {spin['p95']:.0f} мс, худший {spin['worst']:.0f} мс")
    idle(page)
    print(f"  КАДРЫ, потолок WebKit на этом компьютере (одна заливка холста): {page.evaluate('Bot.ceiling(1000)'):.0f} в секунду")
    check(page.evaluate("Bot.state()") == was and turned(a, page.evaluate("Bot.turn()")) > 0, "долгое вращение ничего не снимает")


def hints(page):
    # подсказки не заканчиваются: большой подарок целиком проходится только по ним
    start(page, 70)
    total = page.evaluate("BT.App.game.ribbons.length")
    used = hidden = 0
    while used < total:
        page.tap("#btn-hint")
        m = page.evaluate("Bot.hintSpot(900)")
        if m["i"] < 0:
            check(False, f"подсказка {used + 1} ничего не показала")
            return
        hidden += m["x"] is None
        if not tap_ribbon(page, m["i"], f"подсказка {used + 1}", look=m["x"] is None):
            return
        used += 1
    check(page.evaluate("BT.App.game.won"), f"подарок 70 пройден одними подсказками: {used} из {total}")
    check(hidden == 0, f"подсказка сама поворачивает коробку к ленте (не повернула: {hidden})")
    wait_on(page, "win")
    next_level(page, 70)
    check(True, "после подарка 70 открылся 71")


PARTS = {
    "ui1": [menu, saving, screens, daily, note, music],
    "ui2": [lives, lost_touch, rest, small],
    "ui3": [swipes, six_sides, jitter, in_flight, pinch],
    "ui4": [angles, fps, hints],
}


def session(br, p, url, work, install=False):
    """Чистый телефон: своё хранилище, свои перехватчики ошибок."""
    ctx = br.new_context(**p.devices["iPhone 13"], locale="ru-RU")
    ctx.set_default_timeout(10000)
    page = ctx.new_page()
    listen(page)
    page.add_init_script(HELPERS)
    try:
        load(page, url)
        if install:
            check(on(page, "install"), "на iPhone при первом входе есть подсказка про иконку")
            shot(page, "01-install")
        close_install(page)
        work(page)
    except Exception as e:
        check(False, f"проверка оборвалась: {short(e)}")
    finally:
        ctx.close()


def run_part(page, name):
    for step in PARTS[name]:
        try:
            step(page)
        except Exception as e:  # остальные проверки части всё равно пройдут
            check(False, f"{name}, {step.__name__}: {short(e)}")


def main(arg):
    url = serve()
    with sync_playwright() as p:
        br = p.webkit.launch()
        if arg.startswith("ui"):
            for name in PARTS if arg == "ui" else [arg]:
                t0 = time.time()
                print(name, flush=True)
                session(br, p, url, lambda page: run_part(page, name), install=name == "ui1")
                print(f"  {name}: {time.time() - t0:.0f} с")
        else:
            first, last = [int(x) for x in (arg.split("-") * 2)[:2]]
            session(br, p, url, lambda page: levels(page, first, last))
        br.close()


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "ui"
    if what != "ui" and what not in PARTS and not what.replace("-", "").isdigit():
        sys.exit("Запуск: play.py N-M | ui | " + " | ".join(PARTS))
    try:
        main(what)
    except Exception as e:
        check(False, f"бот не запустился: {short(e)}")
    sys.exit(finish())
