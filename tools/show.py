# Показ: окно поверх остальных, бот не спеша вертит коробку пальцем и снимает ленты. Кружок отмечает палец.
# Звук слышен. Видео кладёт в .ai-handoff/video. Запуск: python -X utf8 tools/show.py 1,3,25,50
# Второе слово это день показа: show.py 3,50 2026-12-31 начнёт с поздравления (по умолчанию обычный день).
# Третье слово «тихо»: без окна и звука, только видео.
import json
import subprocess
import sys
sys.dont_write_bytecode = True
from playwright.sync_api import sync_playwright
from play import CLOCK, DAY, FIND, HELPERS, MUTE, READY, ROOT, check, close_intro, finish, idle, listen, on, serve, short, start, tap_ribbon, wait_on

numbers = [int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else "1,3,25,50").split(",")]
day = sys.argv[2] if len(sys.argv) > 2 else DAY
quiet = "тихо" in sys.argv[3:]
VIDEO = ROOT / ".ai-handoff" / "video"
# Кружок сам следует за касаниями
FINGER = """() => {
  const f = document.createElement('div');
  f.style.cssText = 'position:fixed;left:0;top:0;width:40px;height:40px;margin:-20px;border-radius:50%;opacity:0;background:rgba(40,20,20,.28);border:2px solid #fff;pointer-events:none;z-index:999;transition:opacity .25s';
  document.body.append(f);
  let hide = 0;
  const at = e => { f.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; f.style.opacity = 1;
    clearTimeout(hide); hide = setTimeout(() => { f.style.opacity = 0; }, 450); };
  ['pointerdown', 'pointermove', 'pointerup'].forEach(n => document.addEventListener(n, at, true));
}"""
TOP = r"""Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);'
Get-Process | Where-Object { $_.Path -like '*ms-playwright*webkit*' -and $_.MainWindowHandle -ne 0 } | ForEach-Object {
  [void][W.U]::ShowWindow($_.MainWindowHandle, 5)
  [void][W.U]::SetWindowPos($_.MainWindowHandle, [IntPtr](-1), 60, 20, 0, 0, 0x41) }"""


def turn_to_free(page):
    """Вертит коробку, пока не покажется свободная лента. Возвращает её номер."""
    for k in range(14):
        i = page.evaluate(FIND, ["go", True])
        if i >= 0:
            return i
        # по кругу вбок, а каждый четвёртый раз наклон, чтобы заглянуть сверху и снизу
        dx, dy = (0, 190 if k < 7 else -190) if k % 4 == 3 else (150, 0)
        page.evaluate("([x, y]) => Bot.swipe(x, y, 650)", [dx, dy])
        idle(page)
    return page.evaluate(FIND, ["go", False])


def show(page, n):
    start(page, n)
    page.wait_for_timeout(600)
    page.evaluate("Bot.swipe(150, -30, 900)")
    idle(page)
    pause, taken = 420 if n < 20 else 230, 0
    while page.evaluate("BT.App.game.left"):
        i = turn_to_free(page)
        if not tap_ribbon(page, i, f"уровень {n}", look=page.evaluate("i => !BT.App.spot(i)", i)):
            return
        taken += 1
        page.wait_for_timeout(pause)
        if taken % 4 == 0 and page.evaluate("BT.App.game.left"):
            page.evaluate("Bot.swipe(130, 25, 650)")
            idle(page)
    wait_on(page, "win")
    page.wait_for_timeout(1500)
    print("пройден", n, flush=True)


def main():
    url = serve()
    with sync_playwright() as p:
        br = p.webkit.launch(headless=quiet)
        size = {"width": 390, "height": 760}
        ctx = br.new_context(**{**p.devices["iPhone 13"], "viewport": size, "device_scale_factor": 2},
                             locale="ru-RU", record_video_dir=str(VIDEO), record_video_size=size)
        page = ctx.new_page()
        listen(page)
        page.add_init_script(CLOCK % json.dumps(day))
        page.add_init_script(HELPERS)
        page.goto(url)
        page.wait_for_function(READY)
        page.wait_for_timeout(500)
        if quiet:
            page.evaluate(MUTE)
        else:
            subprocess.run(["powershell.exe", "-NoProfile", "-Command", TOP])
        page.evaluate(FINGER)
        if on(page, "greet"):
            page.wait_for_timeout(4000)  # поздравление успевают прочитать
        close_intro(page)
        page.wait_for_timeout(900)
        try:
            for n in numbers:
                show(page, n)
        finally:
            path = page.video.path()
            ctx.close()
            br.close()
            print("видео", path)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        check(False, f"показ оборвался: {short(e)}")
    sys.exit(finish())
