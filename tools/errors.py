# Показывает ошибки запуска игры в движке Safari. Запуск: python -X utf8 tools/errors.py
import functools, http.server, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    br = p.webkit.launch()
    page = br.new_context(**p.devices["iPhone 13"]).new_page()
    page.on("pageerror", lambda e: print("ОШИБКА:", e.message, "\n", (e.stack or "")[:600]))
    page.on("console", lambda m: print("консоль", m.type, m.text) if m.type in ("error", "warning") else None)
    page.on("requestfailed", lambda r: print("не загрузился", r.url))
    page.goto(f"http://127.0.0.1:{srv.server_port}/index.html")
    page.wait_for_timeout(1500)
    print("есть:", page.evaluate("Object.keys(window.BT || {}).join(' ')"))
    br.close()
