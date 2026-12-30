# Быстрые снимки экранов и уровней под двумя углами в движке Safari.
# Запуск: python -X utf8 tools/shots.py папка [1,21,60]
import pathlib
import sys
sys.dont_write_bytecode = True
from playwright.sync_api import sync_playwright
from play import SHOTS, check, finish, idle, serve, session, start

out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else SHOTS
numbers = [int(x) for x in (sys.argv[2] if len(sys.argv) > 2 else "3,15,27,38,49,60").split(",")]


def work(page):
    page.evaluate("() => { for (let i = 1; i < 13; i++) BT.Store.done(i, i % 3 > 0); }")

    def shot(name):
        page.screenshot(path=out / f"{name}.png")

    for s in ("home", "levels", "shelf", "settings"):
        page.evaluate("s => { BT.App.show(s); }", s)
        page.wait_for_timeout(400)
        shot(s)
    for n in numbers:
        start(page, n)
        idle(page)
        shot(f"l{n}-a")
        page.evaluate("Bot.swipe(-150, -70)")
        idle(page)
        shot(f"l{n}-b")
    print("снимки:", out.resolve())


if __name__ == "__main__":
    try:
        out.mkdir(parents=True, exist_ok=True)
        url = serve()
        with sync_playwright() as p:
            br = p.webkit.launch()
            session(br, p, url, work)
            br.close()
    except Exception as e:
        check(False, f"снимки оборвались: {e}")
    sys.exit(finish())
