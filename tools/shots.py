# Быстрые снимки экранов в движке Safari. Запуск: python -X utf8 tools/shots.py папка
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright
from play import MUTE, Quiet, ROOT
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    br = p.webkit.launch()
    page = br.new_context(**p.devices["iPhone 13"], locale="ru-RU").new_page()
    page.on("pageerror", lambda e: print("ОШИБКА", e))
    page.goto(f"http://127.0.0.1:{srv.server_port}/index.html")
    page.wait_for_function("!!(window.BT && BT.App && BT.levelAt)")
    page.evaluate(MUTE)
    page.evaluate("() => { document.getElementById('install').classList.remove('on'); for (let i = 1; i < 13; i++) BT.Store.done(i, i % 3 > 0); }")
    def shot(name): page.wait_for_timeout(450); page.screenshot(path=out / f"{name}.png")
    for s in ("home", "levels", "shelf", "settings"):
        page.evaluate("s => BT.App.show(s)", s); shot(s)
    for n in (3, 15, 27, 38, 49, 60):
        page.evaluate("n => BT.App.start(BT.levelAt(n))", n); shot(f"l{n}")
    br.close()
