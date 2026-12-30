# Показ: бот проходит подарки в открытом окне, кружок отмечает касания. Видео кладёт в .ai-handoff/video.
# Запуск: python -X utf8 tools/show.py 1,5,25,70
import functools, subprocess, sys, threading, http.server
from playwright.sync_api import sync_playwright
from play import NEXT, Quiet, ROOT, wait_on

levels = [int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else "1,5,25,70").split(",")]
VIDEO = ROOT / ".ai-handoff" / "video"
FINGER = """([x, y]) => { let f = document.getElementById('finger');
  if (!f) { f = document.createElement('div'); f.id = 'finger'; document.body.append(f);
    f.style.cssText = 'position:fixed;width:40px;height:40px;margin:-20px;border-radius:50%;background:rgba(40,20,20,.28);border:2px solid #fff;pointer-events:none;z-index:999;transition:left .16s,top .16s'; }
  f.style.left = x + 'px'; f.style.top = y + 'px';
  f.animate([{transform:'scale(1.25)'},{transform:'scale(.8)'},{transform:'scale(1)'}], 260); }"""

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    br = p.webkit.launch(headless=False)
    size = {"width": 390, "height": 760}
    ctx = br.new_context(**{**p.devices["iPhone 13"], "viewport": size, "device_scale_factor": 2},
                         locale="ru-RU", record_video_dir=str(VIDEO), record_video_size=size)
    page = ctx.new_page()
    page.goto(f"http://127.0.0.1:{srv.server_port}/index.html")
    page.wait_for_function("!!(window.BT && BT.App && BT.levelAt)")
    page.wait_for_timeout(500)
    # окно поверх остальных
    subprocess.run(["powershell.exe", "-NoProfile", "-Command",
        "Add-Type -Name U -Namespace W -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr h, int n);';"
        "Get-Process | Where-Object { $_.Path -like '*ms-playwright*webkit*' -and $_.MainWindowHandle -ne 0 } | ForEach-Object { [void][W.U]::ShowWindow($_.MainWindowHandle, 5); [void][W.U]::SetWindowPos($_.MainWindowHandle, [IntPtr](-1), 60, 20, 0, 0, 0x41); 'окно ' + $_.MainWindowTitle + ' ' + $_.MainWindowHandle }"])
    page.tap("#btn-install-close")
    page.wait_for_timeout(1200)
    for n in levels:
        page.evaluate("n => BT.App.start(BT.levelAt(n))", n)
        page.wait_for_timeout(1000)
        pause = 520 if n < 20 else 330
        while (m := page.evaluate(NEXT)):
            page.evaluate(FINGER, [m["x"], m["y"]])
            page.wait_for_timeout(170)
            page.touchscreen.tap(m["x"], m["y"])
            page.wait_for_timeout(pause)
        wait_on(page, "win")
        page.wait_for_timeout(1500)
        print("пройден", n, flush=True)
    path = page.video.path()
    ctx.close()
    br.close()
print("видео", path)
