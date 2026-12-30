# Быстрые снимки в движке Safari: экраны, поздравления по датам и уровни под двумя углами.
# Запуск: python -X utf8 tools/shots.py папка                   всё сразу
#         python -X utf8 tools/shots.py папка 3,10,14,20        только эти уровни
#         python -X utf8 tools/shots.py папка menu | greet      только экраны или только поздравления
import pathlib
import sys
sys.dont_write_bytecode = True
from playwright.sync_api import sync_playwright
from play import ROOT, SHOTS, check, finish, greet_opens, idle, serve, session, short, skip, start, wired

out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else SHOTS
what = sys.argv[2] if len(sys.argv) > 2 else "3,10,14,20,30,40,50,60"
numbers = [int(x) for x in what.split(",")] if what[0].isdigit() else []
DAYS = ("2026-12-31", "2027-01-01", "2027-02-14")
NEWS = "2026-11-17"  # обычный день, первый вход во вторую версию
SAVE = {"v": 1, "levels": {str(i): 2 if i % 3 else 1 for i in range(1, 13)}, "seen": {"install": 1, "greet-v2": 1}}


def shot(page, name):
    page.screenshot(path=out / f"{name}.png")


def screens(page):
    for s in ("home", "levels", "shelf", "settings"):
        page.evaluate("s => { BT.App.show(s); }", s)
        page.wait_for_timeout(500)
        shot(page, s)


def levels(page):
    for n in numbers:
        try:
            start(page, n)
            idle(page)
            shot(page, f"l{n}-a")
            page.evaluate("Bot.swipe(-150, -70)")
            idle(page)
            shot(page, f"l{n}-b")
        except Exception as e:  # остальные уровни всё равно снимем
            check(False, f"уровень {n}: {short(e)}")


def greeting(day):
    def work(page):
        if check(greet_opens(page), f"{day}: поздравление открылось"):
            page.wait_for_timeout(1200)  # снег и салют успевают разойтись
            shot(page, f"greet-{day[5:]}")
            page.tap("#btn-greet")
            page.wait_for_timeout(600)
            shot(page, f"home-{day[5:]}")  # меню со строкой праздника
    return work


if __name__ == "__main__":
    if not numbers and what not in ("menu", "greet"):
        sys.exit("Запуск: shots.py папка [3,10,14 | menu | greet]")
    try:
        out.mkdir(parents=True, exist_ok=True)
        url, everything = serve(), len(sys.argv) < 3
        with sync_playwright() as p:
            br = p.webkit.launch()
            if everything or what == "menu":
                session(br, p, url, screens, save=SAVE)
            if everything or what == "greet":
                if (ROOT / "game" / "greet.js").exists() and wired("Greet"):
                    for day in DAYS:
                        session(br, p, url, greeting(day), day=day, save=SAVE, intro=False)
                    session(br, p, url, greeting(NEWS), day=NEWS, save={**SAVE, "seen": {"install": 1}}, intro=False)
                else:
                    skip("поздравления: greet.js ещё не подключён в main.js")
            if numbers:
                session(br, p, url, levels, save=SAVE)
            br.close()
        print("снимки:", out.resolve())
    except Exception as e:
        check(False, f"снимки оборвались: {short(e)}")
    sys.exit(finish())
