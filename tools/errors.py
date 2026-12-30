# Показывает ошибки запуска игры в движке Safari: загрузка, все экраны, поворот к каждой ленте, поздравления на весь год.
# Запуск: python -X utf8 tools/errors.py
import json
import sys
sys.dont_write_bytecode = True
from playwright.sync_api import sync_playwright
from play import CLOCK, DAY, HELPERS, MUTE, READY, check, finish, serve, short, skip

NEED = "Box LEVELS levelAt Gen ITEMS NOTES Store Audio Engine Art Art3 App".split()
NEW = "Shapes Fx3 Greet".split()  # вторая версия
# Каждый день двух лет: строка меню и поздравление не падают, картинки рисуются
YEAR = """() => {
  const G = BT.Greet, bad = [], days = {}, scenes = new Set(), c = document.createElement('canvas').getContext('2d');
  // рассказ о новой версии идёт первым, отмечаем показанным, иначе праздников не увидим
  const news = G.pending(new Date(2026, 10, 17));
  if (news) { days[news.id] = ['первый вход']; scenes.add(news.scene); G.shown(news.id); }
  if (G.pending(new Date(2026, 10, 17))) bad.push('shown не запоминает показанное');
  for (let k = 0; k < 730; k++) {
    const d = new Date(2026, 11, 25 + k, 12);
    try {
      const p = G.pending(d);
      if (typeof G.line(d) !== 'string') bad.push(d.toDateString() + ': line не строка');
      if (p && !(p.id && p.title && p.text && p.scene)) bad.push(d.toDateString() + ': неполное поздравление');
      if (p) { (days[p.id] = days[p.id] || []).push(d.getDate() + '.' + (d.getMonth() + 1)); scenes.add(p.scene); }
    } catch (e) { bad.push(d.toDateString() + ': ' + e.message); }
  }
  for (const s of scenes) for (const t of [0, 0.4, 3, 60]) try { G.scene(c, 300, 200, t, s); } catch (e) { bad.push('сцена ' + s + ': ' + e.message); }
  return { bad: bad.slice(0, 5), days };
}"""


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
        page.add_init_script(CLOCK % json.dumps(DAY))
        page.add_init_script(HELPERS)
        page.goto(url)
        page.wait_for_timeout(1000)
        lost = page.evaluate("need => need.filter(k => !(window.BT || {})[k])", NEED)
        check(not lost, "все части игры на месте" + (f", кроме BT.{', BT.'.join(lost)}" if lost else ""))
        absent = page.evaluate("need => need.filter(k => !(window.BT || {})[k])", NEW)
        if absent:
            skip(f"ещё не подключены BT.{', BT.'.join(absent)}")
        if "Greet" not in absent:
            y = page.evaluate(YEAR)
            check(not y["bad"], "поздравления на два года вперёд без ошибок" + (f": {y['bad']}" if y["bad"] else ""))
            print("  дни поздравлений:", "; ".join(f"{k}: {', '.join(v[:4])}" for k, v in y["days"].items()) or "нет")
        if page.evaluate(READY):
            page.evaluate(MUTE)
            for name in ("levels", "shelf", "settings", "home"):
                page.evaluate("s => { BT.App.show(s); }", name)
                page.wait_for_timeout(150)
            for n in (1, 3, 21, 50, 60, 61):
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
