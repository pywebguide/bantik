# Показывает ошибки запуска игры в движке Safari: загрузка, все экраны, поворот к каждой ленте.
# Запуск: python -X utf8 tools/errors.py
import sys
sys.dont_write_bytecode = True
from playwright.sync_api import sync_playwright
from play import HELPERS, MUTE, READY, check, finish, serve, short

NEED = "Box LEVELS levelAt Gen ITEMS NOTES Store Audio Engine Art Art3 App".split()


def main():
    url = serve()
    with sync_playwright() as p:
        br = p.webkit.launch()
        page = br.new_context(**p.devices["iPhone 13"], locale="ru-RU").new_page()
        page.set_default_timeout(10000)
        page.on("pageerror", lambda e: check(False, f"ошибка: {e.message}\n{(e.stack or '')[:600]}"))
        page.on("console", lambda m: check(False, f"консоль: {m.text}") if m.type == "error"
                else print("  консоль", m.type, m.text) if m.type == "warning" else None)
        page.on("requestfailed", lambda r: check(False, f"не загрузился {r.url}"))
        page.on("response", lambda r: r.status >= 400 and check(False, f"ответ {r.status}: {r.url}"))
        page.add_init_script(HELPERS)
        page.goto(url)
        page.wait_for_timeout(1000)
        lost = page.evaluate("need => need.filter(k => !(window.BT || {})[k])", NEED)
        check(not lost, "все части игры на месте" + (f", кроме BT.{', BT.'.join(lost)}" if lost else ""))
        if page.evaluate(READY):
            page.evaluate(MUTE)
            for name in ("levels", "shelf", "settings", "home"):
                page.evaluate("s => { BT.App.show(s); }", name)
                page.wait_for_timeout(150)
            for n in (1, 21, 60, 61):
                bad = page.evaluate("""async n => { BT.App.start(BT.levelAt(n)); const bad = [];
                  for (const r of BT.App.game.ribbons) { BT.App.look(r.i); if (!BT.App.spot(r.i)) bad.push(r.i); }
                  await new Promise(r => setTimeout(r, 300)); return bad; }""", n)
                check(not bad, f"уровень {n}: look показывает каждую ленту" + (f", кроме {bad}" if bad else ""))
        br.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        check(False, f"проверка оборвалась: {short(e)}")
    sys.exit(finish())
