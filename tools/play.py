# Бот играет в «Бантик» настоящими касаниями в движке Safari (WebKit), экран как у iPhone.
# Запуск: python -X utf8 tools/play.py ui        экраны, подсказки, приближение, сохранение
#         python -X utf8 tools/play.py 1-15      только уровни с 1 по 15 (части можно пускать одновременно)
import functools
import http.server
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / ".ai-handoff" / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)

arg = sys.argv[1] if __name__ == "__main__" and len(sys.argv) > 1 else "ui"
UI = arg == "ui"
first, last = (1, 3) if UI else [int(x) for x in (arg.split("-") * 2)[:2]]
problems = []
# невидимая проверка не должна играть музыку на весь ноутбук
MUTE = "() => { BT.Audio.setMusic(false); BT.Audio.setSound(false); }"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def check(ok, text):
    print(("  ок   " if ok else "  СБОЙ ") + text)
    if not ok:
        problems.append(text)


def on(page, el):
    return page.evaluate("id => document.getElementById(id).classList.contains('on')", el)


def wait_on(page, el, value=True, ms=6000):
    page.wait_for_function(
        "([id, v]) => document.getElementById(id).classList.contains('on') === v", arg=[el, value], timeout=ms)
    page.wait_for_timeout(380)


# Точка касания: середина свободной ленты, координаты считает сама игра
NEXT = """() => {
  const a = BT.App, g = a.game;
  const r = g.ribbons.find(r => !r.gone && g.probe(r.i).type === 'go');
  if (!r) return null;
  const [x, y] = a.px(r.p[Math.floor(r.p.length / 2)]);
  return { i: r.i, x, y, under: document.elementFromPoint(x, y)?.id };
}"""


def play(page, n):
    """Проходит открытый уровень касаниями, возвращает число касаний."""
    taps = 0
    while True:
        m = page.evaluate(NEXT)
        if not m:
            break
        if m["under"] != "board":
            check(False, f"уровень {n}: ленту {m['i']} закрывает #{m['under']}")
            return taps
        page.touchscreen.tap(m["x"], m["y"])
        taps += 1
        if not page.evaluate("i => BT.App.game.ribbons[i].gone", m["i"]):
            check(False, f"уровень {n}: касание не сняло ленту {m['i']}")
            return taps
        page.wait_for_timeout(25)
    return taps


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}/index.html"

    with sync_playwright() as p:
        br = p.webkit.launch()
        ctx = br.new_context(**p.devices["iPhone 13"], locale="ru-RU")
        page = ctx.new_page()
        page.on("pageerror", lambda e: check(False, f"ошибка страницы: {e}"))
        page.on("console", lambda m: m.type == "error" and check(False, f"консоль: {m.text}"))
        page.goto(url)
        page.wait_for_function("!!(window.BT && BT.App && BT.levelAt)")
        page.evaluate(MUTE)
        page.wait_for_timeout(500)

        check(on(page, "install"), "на iPhone при первом входе есть подсказка про иконку")
        page.screenshot(path=SHOTS / "01-install.png")
        page.tap("#btn-install-close")
        wait_on(page, "install", False)
        page.screenshot(path=SHOTS / "02-home.png")
        wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
        check(wide <= 0, f"нет прокрутки вбок (лишних точек: {wide})")

        if UI:
            # Ошибочное касание считается, но уровень не ломает
            page.tap("#btn-play")
            wait_on(page, "play")
            page.screenshot(path=SHOTS / "03-level1.png")
            bad = page.evaluate("""() => { const a = BT.App, g = a.game;
              const r = g.ribbons.find(r => g.probe(r.i).type === 'blocked');
              return r ? a.px(r.p[0]) : null; }""")
            if bad:
                page.touchscreen.tap(*bad)
                check(page.evaluate("BT.App.game.mistakes") == 1 and page.locator("#lives svg.gone").count() == 1, "занятая лента: минус одна жизнь из пяти")
                page.wait_for_timeout(700)

        for n in range(first, last + 1):
            page.evaluate("n => BT.App.start(BT.levelAt(n))", n)
            page.wait_for_timeout(380)
            cell = page.evaluate("BT.App.lay.cell")
            if UI or n % 5 == 0:
                page.screenshot(path=SHOTS / f"level-{n:02}.png")
            taps = play(page, n)
            try:
                wait_on(page, "win")
            except Exception:
                check(False, f"уровень {n}: экран победы не появился")
                continue
            ok = page.evaluate("n => BT.Store.isDone(n) && BT.Store.isGold(n)", n)
            check(ok and cell >= 24, f"уровень {n}: касаний {taps}, клетка {cell:.0f}, золотой бантик {ok}")
            if UI:
                page.screenshot(path=SHOTS / f"win-{n:02}.png")

        if not UI:
            br.close()
            return

        # Сохранение переживает перезагрузку
        page.reload()
        page.wait_for_function("!!(window.BT && BT.App)")
        page.evaluate(MUTE)
        page.wait_for_timeout(500)
        check(page.evaluate("n => BT.Store.isDone(n)", first), "пройденное сохранилось после перезагрузки")
        check(not on(page, "install"), "подсказка про иконку второй раз не лезет")

        for btn, name in (("btn-levels", "levels"), ("btn-shelf", "shelf"), ("btn-settings", "settings")):
            page.tap("#" + btn)
            wait_on(page, name)
            page.screenshot(path=SHOTS / f"screen-{name}.png")
            page.tap(f"#{name} [data-back]")
            wait_on(page, "home")

        page.tap("#btn-daily")
        wait_on(page, "play")
        page.screenshot(path=SHOTS / "daily.png")
        play(page, "дня")
        wait_on(page, "win")
        check(page.evaluate("BT.Store.dailyCount()") == 1, "подарок дня засчитан")

        # Подсказки не заканчиваются: самый большой уровень целиком проходится только по ним
        page.evaluate("BT.App.start(BT.levelAt(70))")
        page.wait_for_timeout(450)
        page.screenshot(path=SHOTS / "endless-70.png")
        total = page.evaluate("BT.App.game.ribbons.length")
        used = 0
        while page.evaluate("BT.App.game.left") and used <= total:
            page.tap("#btn-hint")
            spot = page.evaluate("""() => { const a = BT.App, i = a.hinted; if (i < 0) return null;
              const p = a.game.ribbons[i].p; return a.px(p[Math.floor(p.length / 2)]); }""")
            if not spot:
                break
            used += 1
            page.touchscreen.tap(*spot)
            page.wait_for_timeout(320)
        check(used == total and page.evaluate("BT.App.game.won"), f"подарок 70 пройден одними подсказками: {used} из {total}")
        wait_on(page, "win")
        page.tap("#btn-next")
        page.wait_for_function("BT.App.game.level.id === 71")
        check(True, "после подарка 70 открылся 71")

        # Приближение: поле растёт, не отрывается от краёв, касания попадают в те же ленты
        page.evaluate("BT.App.start(BT.LEVELS[BT.LEVELS.length - 1])")
        page.wait_for_timeout(400)
        # настоящий жест: два пальца расходятся вокруг свободной ленты, потом один палец двигает поле
        PINCH = """() => { const a = BT.App, g = a.game, c = document.getElementById('board');
          const r = g.ribbons.find(r => g.probe(r.i).type === 'go'), mid = r.p[Math.floor(r.p.length / 2)];
          const [x, y] = a.px(mid), was = a.lay.cell;
          const ev = (t, id, px, py) => c.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: px, clientY: py, isPrimary: id === 11, pointerType: 'touch', bubbles: true }));
          ev('pointerdown', 11, x - 30, y); ev('pointerdown', 12, x + 30, y);
          for (let d = 30; d <= 60; d += 5) { ev('pointermove', 11, x - d, y); ev('pointermove', 12, x + d, y); }
          ev('pointerup', 11, x - 60, y); ev('pointerup', 12, x + 60, y);
          const l = a.lay, big = l.cell, x0 = l.x, left = g.left;
          ev('pointerdown', 13, 200, 400); ev('pointermove', 13, 170, 400); ev('pointermove', 13, 140, 400); ev('pointerup', 13, 140, 400);
          const moved = Math.abs(l.x - x0);
          return { was, big, moved, quiet: g.left === left && g.mistakes === 0, i: r.i, p: a.px(mid) }; }"""
        z = page.evaluate(PINCH)
        check(z["big"] > z["was"] * 1.5, f"два пальца приближают: клетка {z['was']:.0f} -> {z['big']:.0f}")
        check(z["quiet"], "жесты не считаются нажатием на ленту")
        page.wait_for_timeout(150)
        page.screenshot(path=SHOTS / "zoom.png")
        x, y = z["p"]
        if not (5 < x < 385 and 110 < y < 560):
            page.evaluate("([x, y]) => BT.App.zoom(BT.App.lay.k, x, y, 195, 330)", [x, y])
            x, y = page.evaluate("i => { const p = BT.App.game.ribbons[i].p; return BT.App.px(p[Math.floor(p.length / 2)]); }", z["i"])
        page.touchscreen.tap(x, y)
        check(page.evaluate("i => BT.App.game.ribbons[i].gone", z["i"]), "касание попадает в ленту при приближении")

        # iPhone потерял отпускание пальца: следующее касание всё равно работает
        page.evaluate("BT.App.start(BT.levelAt(2))")
        page.wait_for_timeout(400)
        page.evaluate("""() => document.getElementById('board').dispatchEvent(new PointerEvent('pointerdown',
          { pointerId: 77, clientX: 5, clientY: 300, isPrimary: true, pointerType: 'touch', bubbles: true }))""")
        m = page.evaluate(NEXT)
        page.touchscreen.tap(m["x"], m["y"])
        check(page.evaluate("i => BT.App.game.ribbons[i].gone", m["i"]), "потерянное касание не ломает игру")

        # Пять ошибок: окно проигрыша, «Ещё раз» возвращает ленты и жизни; сургуч жизнь не отнимает
        page.evaluate("BT.App.start(BT.levelAt(21))")
        page.wait_for_timeout(400)
        SPOT = """t => { const a = BT.App, g = a.game, r = g.ribbons.find(r => !r.gone && g.probe(r.i).type === t);
          return r ? a.px(r.p[Math.floor(r.p.length / 2)]) : null; }"""
        page.touchscreen.tap(*page.evaluate(SPOT, "sealed"))
        check(page.evaluate("BT.App.game.lives") == 5, "лента под сургучом жизнь не отнимает")
        page.wait_for_timeout(400)
        total = page.evaluate("BT.App.game.left")
        page.touchscreen.tap(*page.evaluate(SPOT, "go"))
        for n in range(5):
            page.touchscreen.tap(*page.evaluate(SPOT, "blocked"))
            if n == 1:
                page.screenshot(path=SHOTS / "lives.png")
            page.wait_for_timeout(900)
        wait_on(page, "lose")
        page.screenshot(path=SHOTS / "lose.png")
        page.tap("#btn-retry")
        wait_on(page, "lose", False)
        check(page.evaluate("[BT.App.game.lives, BT.App.game.left].join()") == f"5,{total}", "после пяти ошибок подарок начинается заново с пятью жизнями")
        check(not page.evaluate("BT.Store.isDone(21)"), "проигранный подарок не засчитан")

        # При приближении касание заголовка не трогает спрятанную ленту
        page.evaluate("BT.App.start(BT.levelAt(60))")
        page.wait_for_timeout(400)
        page.evaluate("BT.App.zoom(2, innerWidth / 2, innerHeight / 2)")
        was = page.evaluate("[BT.App.game.left, BT.App.game.mistakes].join()")
        for x in range(120, 300, 30):
            page.touchscreen.tap(x, 60)
        check(page.evaluate("[BT.App.game.left, BT.App.game.mistakes].join()") == was, "касание заголовка не снимает спрятанную ленту")
        page.evaluate("BT.App.start(BT.levelAt(2))")
        page.wait_for_timeout(400)

        # В покое поле не перерисовывается, телефон не греется
        page.wait_for_timeout(1500)
        page.evaluate("""() => { window.frames_ = 0; const d = BT.Art.ribbon; BT.Art.ribbon = (...a) => { window.frames_++; d(...a); }; }""")
        page.wait_for_timeout(700)
        check(page.evaluate("window.frames_") == 0, "в покое поле не перерисовывается")

        # Записка показывается, даже если после победы уйти в меню, и обращается по имени
        page.evaluate("BT.App.start(BT.levelAt(20))")
        page.wait_for_timeout(400)
        play(page, 20)
        wait_on(page, "win")
        page.tap("#btn-win-home")
        wait_on(page, "note")
        text = page.inner_text("#note-text")
        check(text.startswith("Лариса!"), "записка из подарка 20: " + text.replace("\n", " ")[:60])
        page.screenshot(path=SHOTS / "note.png")
        page.tap("#btn-note-close")
        wait_on(page, "home")

        # Музыка была выключена при запуске: переключатель её включает
        page.evaluate("() => { BT.Store.settings.music = false; BT.Store.save(); }")
        page.add_init_script("window.Audio = class extends EventTarget { constructor() { super(); window.aud = this; this.paused = true; this.volume = 1; } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } };")
        page.reload()
        page.wait_for_function("!!(window.BT && BT.App)")
        page.wait_for_timeout(500)
        page.tap("#btn-settings")
        wait_on(page, "settings")
        before = page.evaluate("!!window.aud && !window.aud.paused")
        page.tap("#set-music")
        page.wait_for_timeout(200)
        check(not before and page.evaluate("!!window.aud && !window.aud.paused"), "переключатель включает музыку")
        page.tap("#settings [data-back]")
        wait_on(page, "home")

        # Меню рисуется редко, телефон не греется
        page.evaluate("() => { window.homes = 0; const d = BT.Art.home; BT.Art.home = (...a) => { window.homes++; d(...a); }; }")
        page.wait_for_timeout(1000)
        homes = page.evaluate("window.homes")
        check(0 < homes <= 14, f"меню рисуется {homes} раз в секунду")

        # Самый узкий iPhone: ничего не наезжает
        page.set_viewport_size({"width": 375, "height": 553})
        page.evaluate("BT.App.start(BT.LEVELS[BT.LEVELS.length - 1])")
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / "small.png")
        fit = page.evaluate("""() => { const l = BT.App.lay, v = BT.App.game.level;
          const t = document.getElementById('btn-exit').getBoundingClientRect().bottom;
          const b = document.getElementById('btn-hint').getBoundingClientRect().top;
          return l.y >= t && l.y + l.cell * v.h <= b; }""")
        check(fit, "на экране 375x553 поле не заходит под кнопки")
        br.close()


if __name__ == "__main__":
    main()
    print("\nИТОГ:", "все проверки прошли" if not problems else f"сбоев {len(problems)}")
    for x in problems:
        print(" -", x)
    sys.exit(1 if problems else 0)
