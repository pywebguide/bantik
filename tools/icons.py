# Иконки для экрана «Домой»: бантик из art.js на крышке подарка. Запуск: python -X utf8 tools/icons.py
import base64
import pathlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DRAW = """size => {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), th = BT.Art.THEMES[0], s = size;
  // iPhone сам скругляет углы, поэтому фон идёт до края
  x.fillStyle = th.paper; x.fillRect(0, 0, s, s);
  x.fillStyle = th.ribbons[0];
  x.fillRect(s * 0.42, 0, s * 0.16, s); x.fillRect(0, s * 0.42, s, s * 0.16);
  BT.Art.bow(x, s / 2, s / 2, s * 0.66, true, 0);
  return c.toDataURL('image/png');
}"""

with sync_playwright() as p:
    br = p.webkit.launch()
    page = br.new_page()
    page.set_content("<!doctype html><title>icons</title>")
    page.add_script_tag(path=str(ROOT / "game" / "art.js"))
    for name, size in (("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)):
        data = page.evaluate(DRAW, size)
        (ROOT / name).write_bytes(base64.b64decode(data.split(",", 1)[1]))
        print(name, size)
    br.close()
