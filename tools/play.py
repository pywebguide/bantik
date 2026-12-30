# Бот играет в «Бантик» на объёмной коробке настоящими касаниями в движке Safari (WebKit), экран как у iPhone 13.
# python -X utf8 tools/play.py 1-15    пройти уровни с 1 по 15 (диапазоны можно пускать одновременно)
# python -X utf8 tools/play.py ui      все проверки экранов подряд
# python -X utf8 tools/play.py ui1     одна часть, их можно пускать одновременно:
#   ui1 меню и сохранение, ui2 жизни и правила, ui3 вращение и жесты, ui4 частота кадров, снимки
#   ui5 поздравление по датам, ui6 фигуры и касания в выемках,
#   ui7 старое сохранение, быстрые снятия и эффекты, ui8 подарок 70 одними подсказками
#   ui9 продолжение с того же места, ui10 письма, ui11 календарь и редкая фигура, ui12 комната,
#   ui13 замки и вертушки, ui14 подарки 61-65 и поворот по подсказке, ui15 подарки 66-70, ui16 перенос прогресса и испорченные сохранения
# Дата в проверках всегда обычная (DAY), чтобы праздничное окно не мешало. Код выхода: 1 сбои, 2 только пропуски.
# BANTIK_ROOT: проверить другую копию игры, снимки лягут в неё же.
import functools
import http.server
import json
import os
import pathlib
import re
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(os.environ.get("BANTIK_ROOT") or pathlib.Path(__file__).resolve().parent.parent).resolve()
SHOTS = ROOT / ".ai-handoff" / "shots"
problems = []
skipped = []
# невидимая проверка не должна играть музыку на весь ноутбук
MUTE = "() => { BT.Audio.setMusic(false); BT.Audio.setSound(false); }"
READY = "!!(window.BT && BT.App && BT.levelAt && BT.Gen)"
LOCK = 330  # после смены экрана игра 300 мс не принимает касания
DAY = "2026-11-17"  # обычный день без праздника
# Обычные проверки: рассказ о новой версии уже показан. SEEN: и подсказка про иконку тоже
NEWS = re.search(r'id: "([\w-]+)"', (ROOT / "game" / "greet.js").read_text(encoding="utf8"))[1]  # рассказ идёт первым
USUAL = {"v": 1, "seen": {"greet-" + NEWS: 1}}
SEEN = {"v": 1, "seen": {"greet-" + NEWS: 1, "install": 1}}

# Своя дата до загрузки страницы: сдвигаем часы, время идёт как обычно.
# sessionStorage["bot-date"] меняет день для следующей загрузки той же вкладки.
CLOCK = """(day => {
  try { day = sessionStorage.getItem('bot-date') || day; } catch (e) { /* пустая страница */ }
  const Real = Date, shift = new Real(day + 'T12:00:00').getTime() - Real.now();
  window.Date = class Date extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
    static now() { return Real.now() + shift; }
  };
})(%s);"""

# Помощники внутри страницы. Playwright умеет в WebKit только короткое касание,
# поэтому проведение и щипок собираем из событий пальца, по шагу на кадр.
HELPERS = """window.Bot = (() => {
  const board = () => document.getElementById('board');
  const frame = () => new Promise(r => requestAnimationFrame(r));
  let ids = 100;
  // нашего пальца браузер не знает и захватить его не даст, а события мы и так шлём туда, где он нажал
  const hold = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) { if (id < 77 || id > 1e6) hold.call(this, id); };
  // stamp: время события. Настоящий палец шлёт точки ровно, даже если игра рисует медленно
  const ev = (type, id, x, y, first = true, el = board(), stamp = 0) => {
    const e = new PointerEvent(type, {
      pointerId: id, clientX: x, clientY: y, isPrimary: first, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0,
      buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true });
    if (stamp) Object.defineProperty(e, 'timeStamp', { value: stamp });
    el.dispatchEvent(e);
  };
  // середина поля между заголовком и кнопками
  const area = () => {
    const top = document.getElementById('btn-exit').getBoundingClientRect().bottom;
    const bottom = document.getElementById('btn-hint').getBoundingClientRect().top;
    return { top, bottom, x: innerWidth / 2, y: (top + bottom) / 2 };
  };
  // палец идёт по точкам, ms на всю дорогу
  async function path(pts, ms, el = board()) {
    const id = ids++, t0 = performance.now(), n = pts.length - 1, all = Math.max(12, Math.ceil(ms / 12));
    ev('pointerdown', id, ...pts[0], true, el, t0);
    for (let sent = 0; sent < all;) {
      await frame();
      for (const now = performance.now() - t0; sent < all && (sent + 1) / all * ms <= now;) {
        const at = ++sent / all * n, j = Math.min(n - 1, Math.floor(at)), f = at - j;
        ev('pointermove', id, pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f, true, el, t0 + sent / all * ms);
      }
    }
    ev('pointerup', id, ...pts[n], true, el, t0 + ms);
  }
  const swipe = (dx, dy, ms = 180) => {
    const c = area();
    return path([[c.x - dx / 2, c.y - dy / 2], [c.x + dx / 2, c.y + dy / 2]], ms);
  };
  async function pinch(from, to) {
    const c = area(), a = ids++, b = ids++;
    ev('pointerdown', a, c.x - from, c.y); ev('pointerdown', b, c.x + from, c.y, false);
    for (let k = 1; k <= 12; k++) {
      await frame();
      const d = from + (to - from) * k / 12;
      ev('pointermove', a, c.x - d, c.y); ev('pointermove', b, c.x + d, c.y, false);
    }
    // пальцы отрываются не разом: оставшийся ещё чуть едет
    ev('pointerup', b, c.x + to, c.y, false);
    await frame();
    ev('pointermove', a, c.x - to + 4, c.y);
    ev('pointerup', a, c.x - to + 4, c.y);
  }
  // непрерывно вертим коробку и меряем промежутки между кадрами
  async function spin(ms) {
    const c = area(), id = ids++, gaps = [];
    ev('pointerdown', id, c.x, c.y);
    const t0 = await frame();
    for (let t = t0; t - t0 < ms;) {
      const s = (t - t0) / 1000;
      ev('pointermove', id, c.x + 130 * Math.sin(s * 4), c.y + 70 * Math.sin(s * 2.6));
      const next = await frame();
      gaps.push(next - t);
      t = next;
    }
    ev('pointerup', id, c.x, c.y);
    const sum = gaps.reduce((a, b) => a + b, 0), sorted = gaps.slice().sort((a, b) => a - b);
    return { fps: gaps.length * 1000 / sum, p95: sorted[Math.floor(gaps.length * 0.95)], worst: sorted[gaps.length - 1] };
  }
  // потолок этого движка на компьютере: тот же холст, но только заливка
  async function ceiling(ms) {
    const c = board().getContext('2d'), t0 = await frame();
    let n = 0, t = t0;
    while (t - t0 < ms) { c.save(); c.globalAlpha = 0.01; c.fillRect(0, 0, 5000, 5000); c.restore(); t = await frame(); n++; }
    return n * 1000 / (t - t0);
  }
  // останавливаем кадры, чтобы снять ленту в полёте: снимок делается дольше, чем она летит
  let real = null, queue = [];
  function freeze() { real = window.requestAnimationFrame; window.requestAnimationFrame = f => queue.push(f); }
  function thaw() { if (!real) return; window.requestAnimationFrame = real; const q = queue; queue = []; q.forEach(f => real.call(window, f)); }
  // сколько разных кадров рисовалось на холсте id за ms
  const drawn = {};
  for (const name of ['fill', 'stroke', 'fillRect', 'clearRect', 'drawImage', 'putImageData']) {
    const old = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (...a) {
      if (this.canvas.id) (drawn[this.canvas.id] = drawn[this.canvas.id] || new Set()).add(document.timeline.currentTime);
      return old.apply(this, a);
    };
  }
  async function painted(id, ms) {
    drawn[id] = new Set();
    await new Promise(r => setTimeout(r, ms));
    return drawn[id].size;
  }
  const spots = () => {
    const out = {};
    for (const r of BT.App.game.ribbons) { const s = r.gone ? null : BT.App.spot(r.i); if (s) out[r.i] = s; }
    return out;
  };
  const state = () => { const g = BT.App.game; return { left: g.left, mistakes: g.mistakes, gone: g.ribbons.filter(r => r.gone).map(r => r.i) }; };
  const turn = () => ({ yaw: BT.App.turn.yaw, pitch: BT.App.turn.pitch });
  // подсказка может сама повернуть коробку: ждём, пока точка замрёт
  async function hintSpot(ms) {
    const t0 = performance.now();
    let was = null, calm = 0;
    while (performance.now() - t0 < ms) {
      const i = BT.App.hinted, s = i >= 0 ? BT.App.spot(i) : null;
      calm = s && was && Math.hypot(s[0] - was[0], s[1] - was[1]) < 0.5 ? calm + 1 : 0;
      if (calm >= 2) return { i, x: s[0], y: s[1] };
      was = s;
      await frame();
    }
    return { i: BT.App.hinted, x: null, y: null };
  }
  // Независимый расчёт: какие клетки лежат под точкой экрана, ближняя первой. Нужен, чтобы проверить касания в выемках.
  function under() {
    const { DIR, U, V } = BT.Box, g = BT.App.game, s = BT.Box.body(g.level), L = BT.App.lay, t = BT.App.turn, q = L.base * L.k;
    const cy = Math.cos(t.yaw), sy = Math.sin(t.yaw), cp = Math.cos(t.pitch), sp = Math.sin(t.pitch);
    const rot = p => { const x = p[0] * cy + p[2] * sy, z = p[2] * cy - p[0] * sy; return [x, p[1] * cp - z * sp, p[1] * sp + z * cp]; };
    const X = innerWidth / 2, Y = (L.top + L.bottom) / 2, faces = [];
    for (const c of BT.Box.cells(s)) {
      const N = DIR[c[3]];
      if (rot(N)[2] < 0.08) continue;
      const o = rot([0, 1, 2].map(k => c[k] + 0.5 + N[k] / 2 - s[k] / 2)), u = rot(DIR[U[c[3]]]), v = rot(DIR[V[c[3]]]);
      faces.push({ c, o, u, v, det: u[0] * v[1] - u[1] * v[0] });
    }
    const ribbon = c => { const i = g.grid.get(BT.Box.key(c)); return i === undefined ? -1 : i; };
    const hits = (px, py) => {
      const x = (px - X) / q, y = (Y - py) / q, out = [];
      for (const f of faces) {
        const dx = x - f.o[0], dy = y - f.o[1], a = (dx * f.v[1] - dy * f.v[0]) / f.det, b = (f.u[0] * dy - f.u[1] * dx) / f.det;
        const edge = 0.5 - Math.max(Math.abs(a), Math.abs(b));
        if (edge >= 0) out.push({ i: ribbon(f.c), c: f.c, edge, z: f.o[2] + a * f.u[2] + b * f.v[2] });
      }
      return out.sort((a, b) => b.z - a.z);
    };
    const at = f => [X + f.o[0] * q, Y - f.o[1] * q];
    return { hits, at, faces, ribbon, q };
  }
  // Точки, где ближняя стрелка закрывает другую. empty: ближняя клетка уже пустая, а за ней есть стрелка
  function notches(empty) {
    const e = under(), out = [], c = area(), pairs = new Set();
    for (const f of e.faces) {
      const back = e.ribbon(f.c), p = e.at(f);
      if (back < 0 || p[1] < BT.App.lay.top || p[1] > BT.App.lay.bottom) continue;
      const h = e.hits(p[0], p[1]);
      if (h.length < 2 || h[0].edge < 0.2 || h[0].i === back || (h[0].i < 0) !== !!empty) continue;
      const name = h[0].i + ':' + back;
      if (pairs.has(name)) continue;
      pairs.add(name);
      out.push({ x: p[0], y: p[1], front: h[0].i, back });
    }
    return out;
  }
  // Видна ли стрелка i рядом с точкой: столько прощается промах пальца
  function nearby(i, x, y, r = 12) {
    const e = under();
    for (let dx = -r; dx <= r; dx += 3) for (let dy = -r; dy <= r; dy += 3) {
      if (dx * dx + dy * dy > r * r) continue;
      const h = e.hits(x + dx, y + dy)[0];
      if (h && h.i === i) return true;
    }
    return false;
  }
  // У каких стрелок точка касания лежит не на них самих, если смотреть глазами
  function wrongSpots() {
    const e = under(), s = spots(), bad = [];
    for (const i of Object.keys(s)) { const h = e.hits(s[i][0], s[i][1])[0]; if (!h || h.i !== +i) bad.push(+i); }
    return { bad, all: Object.keys(s).length };
  }
  // Поворачиваем фигуру к каждой стрелке, как это делает подсказка. Возвращаем те, у которых точка касания
  // ближе need точек экрана к чужой стрелке: палец легко снимет не ту
  function tight(need) {
    const bad = [], g = BT.App.game;
    for (const r of g.ribbons) {
      BT.App.look(r.i);
      const s = BT.App.spot(r.i), e = under();
      if (!s) { bad.push(r.i); continue; }
      for (let k = 0; k < 8; k++) {
        const h = e.hits(s[0] + Math.cos(k * Math.PI / 4) * need, s[1] + Math.sin(k * Math.PI / 4) * need)[0];
        if (h && h.i >= 0 && h.i !== r.i) { bad.push(r.i); break; }
      }
    }
    return { bad, all: g.ribbons.length };
  }
  // Журнал: по какой стрелке пришлось нажатие и какие эффекты и звуки вызвала игра
  const log = { taps: [], launch: [], combo: [], finale: [], mistake: [], steps: [], cost: [], clear: 0 };
  function spy() {
    const P = BT.Engine.Game.prototype;
    if (P.spied) return;
    P.spied = true;
    const tap = P.tap;
    P.tap = function (i) { log.taps.push(i); return tap.call(this, i); };
    const play = BT.Audio.play;
    BT.Audio.play = function (...a) { if (a[0] === 'tap') log.steps.push(a[1]); return play.apply(this, a); };
    const F = BT.Fx3;
    if (!F) return;
    for (const n of ['launch', 'combo', 'finale', 'mistake']) {
      const old = F[n];
      F[n] = function (...a) { log[n].push(a); return old.apply(this, a); };
    }
    const draw = F.draw, clear = F.clear;
    F.draw = function (...a) { const t = performance.now(), r = draw.apply(this, a); log.cost.push(performance.now() - t); return r; };
    F.clear = function (...a) { log.clear++; return clear.apply(this, a); };
  }
  function forget() { for (const k of Object.keys(log)) log[k] = k === 'clear' ? 0 : []; }
  // Быстрая серия: снимаем до max свободных стрелок, между касаниями gap мс, не дожидаясь, пока улетят
  async function rush(max, gap) {
    const g = BT.App.game, missed = [], V = BT.App.view;
    let n = 0, heads = 0;
    while (n < max && g.left) {
      const free = g.ribbons.filter(r => !r.gone && !missed.includes(r.i) && g.probe(r.i).type === 'go');
      const r = free.find(r => BT.App.spot(r.i)) || free[0];
      if (!r) break;
      if (!BT.App.spot(r.i)) BT.App.look(r.i);
      const s = BT.App.spot(r.i), id = ids++, head = g.probe(r.i).fromStart ? r.p[0] : r.p[r.p.length - 1];
      const seen = !V || !V.visible || V.visible(head); // след пускают, только если наконечник виден
      if (s) { ev('pointerdown', id, s[0], s[1]); ev('pointerup', id, s[0], s[1]); }
      if (r.gone) { n++; heads += seen; } else missed.push(r.i);
      if (n < max && g.left) await new Promise(f => setTimeout(f, gap));
    }
    return { n, heads, missed, left: g.left, mistakes: g.mistakes };
  }
  return { ev, area, path, swipe, pinch, spin, ceiling, freeze, thaw, painted, spots, state, turn, hintSpot,
    under, notches, nearby, wrongSpots, tight, log, spy, forget, rush };
})();"""

# Точка касания ленты i. look = false: поворот не трогаем
AIM = """([i, look]) => {
  if (look) BT.App.look(i);
  const s = BT.App.spot(i);
  if (!s) return null;
  const el = document.elementFromPoint(s[0], s[1]);
  return { x: s[0], y: s[1], under: el ? el.id || el.tagName : 'край экрана', state: Bot.state() };
}"""
# Первая лента, которая сейчас ответит так: go, blocked, sealed
FIND = """([type, seen]) => {
  const g = BT.App.game, r = g.ribbons.find(r => !r.gone && g.probe(r.i).type === type && (!seen || BT.App.spot(r.i)));
  return r ? r.i : -1;
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # файлов у игры много, и просит их страница разом


def serve():
    """Раздаёт папку игры, возвращает адрес страницы."""
    srv = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_port}/index.html"


def check(ok, text):
    print(("  ок   " if ok else "  СБОЙ ") + text, flush=True)
    if not ok:
        problems.append(text)
    return bool(ok)


def skip(text):
    """Проверить нечего: нужной части игры ещё нет. Это не успех, поэтому видно в итоге."""
    print("  ПРОПУСК " + text, flush=True)
    skipped.append(text)


def short(e):
    return (str(e).strip().splitlines() or [type(e).__name__])[0]


def finish():
    """Последняя строка любого скрипта и код выхода."""
    if problems:
        print("\nСБОИ:")
        for x in problems:
            print(" - СБОЙ", x)
    for x in skipped:
        print(" - ПРОПУСК", x)
    text = f"сбоев {len(problems)}" if problems else "сбоев нет" if skipped else "все проверки прошли"
    print("ИТОГ:", text + (f", пропущено {len(skipped)}" if skipped else ""), flush=True)
    return 1 if problems else 2 if skipped else 0


def listen(page):
    page.on("pageerror", lambda e: check(False, f"ошибка страницы: {e}"))
    page.on("console", lambda m: m.type == "error" and check(False, f"консоль: {m.text} {(m.location or {}).get('url', '')}"))


def on(page, el):
    return page.evaluate("id => !!document.getElementById(id)?.classList.contains('on')", el)


def wait_on(page, el, value=True, ms=7000):
    page.wait_for_function(
        "([id, v]) => document.getElementById(id).classList.contains('on') === v", arg=[el, value], timeout=ms)
    page.wait_for_timeout(LOCK)


def idle(page, ms=5000):
    """Ждёт, пока ничего не летит и не крутится."""
    page.wait_for_function("!BT.App.busy", timeout=ms)


def load(page, url=None):
    """Открывает страницу или, если адреса нет, перезагружает её."""
    page.goto(url) if url else page.reload()
    page.wait_for_function(READY)
    page.evaluate(MUTE)
    page.wait_for_timeout(LOCK)


def close_intro(page):
    """Закрывает окна, которые встречают на входе: поздравление и подсказку про иконку, верхнее первым."""
    for _ in range(4):
        top = page.evaluate("""() => [['greet', 'btn-greet'], ['install', 'btn-install-close']].find(([o, b]) => {
          if (!document.getElementById(o)?.classList.contains('on')) return false;
          const r = document.getElementById(b).getBoundingClientRect();
          return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button')?.id === b; }) || null""")
        if not top:
            return
        title = page.evaluate("document.getElementById('greet-title')?.textContent")
        page.tap("#" + top[1])
        # второе поздравление открывается в том же окне сразу за первым
        page.wait_for_function("""([o, t]) => !document.getElementById(o).classList.contains('on') ||
          (o === 'greet' && document.getElementById('greet-title').textContent !== t)""", arg=[top[0], title])
        page.wait_for_timeout(LOCK)


def wired(name):
    """Подключена ли часть: main.js её упоминает."""
    return f"{name}" in (ROOT / "game" / "main.js").read_text(encoding="utf8")


def start(page, n):
    """Подарок n с самого начала, даже если он уже начат."""
    page.evaluate("n => { BT.App.start(BT.levelAt(n), null, true); }", n)
    page.wait_for_timeout(LOCK)
    idle(page)  # фигура сначала собирается из кубиков и касаний не принимает


def shot(page, name):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=SHOTS / f"{name}.png")


def tap_ribbon(page, i, where, look=True):
    """Касается ленты i и проверяет, что ушла она и только она."""
    m = page.evaluate(AIM, [i, look])
    if not m:
        return check(False, f"{where}: у ленты {i} нет точки касания" + (" даже после look" if look else ""))
    if m["under"] != "board":
        return check(False, f"{where}: ленту {i} закрывает {m['under']}")
    page.touchscreen.tap(m["x"], m["y"])
    return went(page, i, m["state"], where)


def went(page, i, before, where):
    try:
        page.wait_for_function("n => Bot.state().left !== n", arg=before["left"], timeout=600, polling=20)
    except Exception:
        pass
    now = page.evaluate("Bot.state()")
    gone = sorted(set(now["gone"]) - set(before["gone"]))
    if gone == [i] and now["mistakes"] == before["mistakes"]:
        return True
    return check(False, f"{where}: касание ленты {i}, а ушли {gone or 'никакие'}, ошибок стало {now['mistakes']}")


def play(page, where):
    """Проходит открытый уровень касаниями до конца, с того места, где он сейчас. Возвращает число снятых лент или None."""
    # порядок находим на запасной партии по правилам самой игры: снятая лента никому не мешает, тупиков нет
    plan = page.evaluate("""() => { const g = new BT.Engine.Game(BT.App.game.level), order = [], before = BT.App.game.moves.slice();
      for (const i of before) g.tap(i);
      for (let more = true; more;) { more = false;
        for (const r of g.ribbons) if (!r.gone && g.probe(r.i).type === 'go') { g.tap(r.i); order.push(r.i); more = true; } }
      return { order, all: before.concat(order), total: g.ribbons.length }; }""")
    if sorted(plan["all"]) != list(range(plan["total"])):
        check(False, f"{where}: уровень непроходим, снимается {len(plan['all'])} лент из {plan['total']}")
        return None
    for i in plan["order"]:
        if not tap_ribbon(page, i, where):
            return None
    return len(plan["order"])


def next_level(page, n):
    """Кнопка «Дальше» после уровня n. По дороге может открыться записка."""
    page.tap("#btn-next")
    page.wait_for_function("n => BT.App.game.level.id === n || document.getElementById('note').classList.contains('on')", arg=n + 1)
    if on(page, "note"):
        page.wait_for_timeout(LOCK)
        page.tap("#btn-note-close")
    page.wait_for_function("n => BT.App.screen === 'play' && BT.App.game.level.id === n", arg=n + 1)
    page.wait_for_timeout(LOCK)


def levels(page, first, last):
    for n in range(first, last + 1):
        t0 = time.time()
        try:
            # со второго уровня сюда приводит кнопка «Дальше»
            if page.evaluate("n => BT.App.screen !== 'play' || BT.App.game.level.id !== n || BT.App.game.removed > 0", n):
                start(page, n)
            taps = play(page, f"уровень {n}")
            if taps is None:
                continue
            wait_on(page, "win")
            gold = page.evaluate("n => BT.Store.isDone(n) && BT.Store.isGold(n)", n)
            check(gold, f"уровень {n}: лент {taps}, золотой бантик {'есть' if gold else 'не засчитан'}, {time.time() - t0:.1f} с")
            next_level(page, n)
        except Exception as e:
            check(False, f"уровень {n}: {short(e)}")


# ───── ui1: меню и сохранение ─────
def menu(page):
    page.wait_for_timeout(300)
    shot(page, "02-home")
    wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    check(wide <= 0, f"нет прокрутки вбок (лишних точек: {wide})")
    n = page.evaluate("Bot.painted('home-canvas', 1000)")
    check(0 < n <= 36, f"меню рисуется {n} раз в секунду (предел 36: телефон не греется)")


def saving(page):
    page.tap("#btn-play")
    wait_on(page, "play")
    check(page.evaluate("BT.App.game.level.id") == 1, "«Играть» открывает первый подарок")
    if play(page, "уровень 1") is None:
        return
    wait_on(page, "win")
    shot(page, "win")
    next_level(page, 1)
    check(True, "«Дальше» открывает второй подарок")
    load(page)
    check(page.evaluate("BT.Store.isDone(1) && BT.Store.isGold(1) && BT.Store.current() === 2"), "пройденное сохранилось после перезагрузки")
    check(not on(page, "install"), "подсказка про иконку второй раз не лезет")


def screens(page):
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    for name in ("levels", "days", "room", "mail", "settings"):
        page.tap(f"#btn-{name}")
        wait_on(page, name)
        shot(page, f"screen-{name}")
        if name == "levels":
            ok = page.evaluate("""() => { const b = [...document.querySelectorAll('#levels-list .lvl')];
              return b.length === BT.LEVELS.length && b.every(x => x.disabled === !BT.Store.isOpen(x.dataset.id)); }""")
            check(ok, "в списке все уровни, закрытые не нажимаются")
        page.tap(f"#{name} [data-back]")
        wait_on(page, "home")
    check(True, "подарки, дни, комната, письма и настройки открываются и закрываются")


def daily(page):
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    page.tap("#btn-daily")
    wait_on(page, "play")
    if play(page, "подарок дня") is None:
        return
    wait_on(page, "win")
    check(page.evaluate("BT.Store.dailyCount()") == 1, "подарок дня засчитан")
    page.tap("#btn-next")
    wait_on(page, "days")
    check(page.evaluate("d => document.querySelector(`.day[data-date='${d}']`).classList.contains('done')", DAY), "«Готово» ведёт в календарь, день там отмечен")
    page.tap("#days [data-back]")
    wait_on(page, "home")
    page.tap("#btn-daily")
    wait_on(page, "days")
    check(True, "подарок дня уже открыт: кнопка ведёт в календарь")
    page.tap("#days [data-back]")
    wait_on(page, "home")


def note(page):
    # записка показывается, даже если после победы уйти в меню, и обращается по имени
    start(page, 20)
    if play(page, "уровень 20") is None:
        return
    wait_on(page, "win")
    page.tap("#btn-win-home")
    wait_on(page, "note")
    text = page.inner_text("#note-text")
    check(text.startswith("Лариса!"), "записка из подарка 20: " + text.replace("\n", " ")[:60])
    shot(page, "note")
    page.tap("#btn-note-close")
    wait_on(page, "home")


def music(page):
    # подменяем проигрыватель: проверяем, что игра его включает, но сами ничего не слышим
    page.evaluate("() => { BT.Store.settings.music = false; BT.Store.settings.sound = false; BT.Store.save(); }")
    page.add_init_script("""window.Audio = class extends EventTarget {
      constructor() { super(); window.aud = this; this.paused = true; this.volume = 1; }
      play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } };""")
    load(page)
    page.tap("#btn-settings")
    wait_on(page, "settings")
    before = page.evaluate("!!window.aud && !window.aud.paused")
    page.tap("#set-music")
    page.wait_for_timeout(200)
    check(not before and page.evaluate("!!window.aud && !window.aud.paused"), "переключатель включает музыку")
    page.tap("#set-music")
    page.tap("#settings [data-back]")
    wait_on(page, "home")


# ───── ui2: жизни и правила ─────
def lives(page):
    n = page.evaluate("""() => { for (const l of BT.LEVELS) { const g = new BT.Engine.Game(l), t = l.ribbons.map((r, i) => g.probe(i).type);
      if (t.includes('sealed') && t.filter(x => x === 'blocked').length > 1 && t.includes('go')) return l.id; } return 0; }""")
    if not check(n, f"есть уровень с сургучом для проверки жизней: {n}"):
        return
    start(page, n)
    total = page.evaluate("BT.App.game.left")

    def touch(kind):
        m = page.evaluate(AIM, [page.evaluate(FIND, [kind, False]), True])
        if not m or m["under"] != "board":
            raise RuntimeError(f"не коснуться ленты вида {kind}: {m and m['under']}")
        page.touchscreen.tap(m["x"], m["y"])
        page.wait_for_timeout(60)
        return m["state"]

    was = touch("sealed")
    now = page.evaluate("Bot.state()")
    check(now == was and page.evaluate("BT.App.game.lives") == 5, "лента под сургучом не снимается и жизнь не отнимает")
    idle(page)
    tap_ribbon(page, page.evaluate(FIND, ["go", False]), f"уровень {n}")
    for k in range(1, 6):
        idle(page)
        was = touch("blocked")
        now = page.evaluate("Bot.state()")
        hearts = page.locator("#lives svg.gone").count()
        if now["mistakes"] != k or hearts != k or now["left"] != was["left"]:
            check(False, f"ошибка {k}: сочтено {now['mistakes']}, погасло сердец {hearts}, лент {was['left']} -> {now['left']}")
            return
        if k == 1:
            check(True, "занятая лента: минус одна жизнь из пяти, лента на месте")
        if k == 2:
            shot(page, "lives")
    wait_on(page, "lose")
    check(True, "после пяти ошибок открылось окно проигрыша")
    shot(page, "lose")
    page.tap("#btn-retry")
    wait_on(page, "lose", False)
    check(page.evaluate("[BT.App.game.lives, BT.App.game.left].join()") == f"5,{total}", "«Ещё раз»: подарок заново, пять жизней")
    check(not page.evaluate("n => BT.Store.isDone(n)", n), "проигранный подарок не засчитан")


def lost_touch(page):
    # iPhone потерял отпускание пальца: следующее касание всё равно работает
    start(page, 2)
    page.evaluate("() => { const c = Bot.area(); Bot.ev('pointerdown', 77, 5, c.y); }")
    ok = tap_ribbon(page, page.evaluate(FIND, ["go", False]), "потерянное касание")
    check(ok, "потерянное касание не ломает игру")


def rest(page):
    start(page, 2)
    tap_ribbon(page, page.evaluate(FIND, ["go", False]), "уровень 2")
    idle(page)
    page.wait_for_timeout(1500)
    n = page.evaluate("Bot.painted('board', 700)")
    check(n == 0, f"в покое поле не перерисовывается (кадров за 0,7 с: {n})")


def small(page):
    # самый узкий iPhone: ничего не наезжает, до каждой ленты можно дотянуться
    page.set_viewport_size({"width": 375, "height": 553})
    page.wait_for_timeout(350)
    start(page, 60)
    shot(page, "small")
    bad = page.evaluate("""() => { const c = Bot.area(), bad = [];
      for (const r of BT.App.game.ribbons) { BT.App.look(r.i); const s = BT.App.spot(r.i);
        const el = s && document.elementFromPoint(s[0], s[1]);
        if (!s || s[0] < 0 || s[0] > innerWidth || s[1] < c.top || s[1] > c.bottom || !el || el.id !== 'board') bad.push(r.i); }
      return bad; }""")
    check(not bad, "экран 375x553: все ленты между заголовком и кнопками" + (f", кроме {bad}" if bad else ""))
    wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    check(wide <= 0, f"экран 375x553: нет прокрутки вбок (лишних точек: {wide})")
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    shot(page, "small-home")
    low = page.evaluate("Math.max(...[...document.querySelectorAll('#home button')].map(b => b.getBoundingClientRect().bottom)) - innerHeight")
    check(low <= 0, "экран 375x553: все кнопки меню видны")


# ───── ui3: вращение и жесты ─────
def turned(a, b):
    return max(abs(a["yaw"] - b["yaw"]), abs(a["pitch"] - b["pitch"]))


def swipes(page):
    start(page, 21)
    was, t0 = page.evaluate("[Bot.state(), Bot.turn()]")
    page.evaluate("Bot.swipe(140, 0)")
    idle(page)
    t1 = page.evaluate("Bot.turn()")
    check(abs(t1["yaw"] - t0["yaw"]) > 0.05, f"проведение вбок поворачивает: yaw {t0['yaw']:.2f} -> {t1['yaw']:.2f}")
    moved = 0
    for dy in (140, -140):  # в одну сторону наклон может упереться в предел
        a = page.evaluate("Bot.turn()")
        page.evaluate("dy => Bot.swipe(0, dy)", dy)
        idle(page)
        moved = max(moved, abs(page.evaluate("Bot.turn()")["pitch"] - a["pitch"]))
    check(moved > 0.05, f"проведение вверх и вниз наклоняет: pitch на {moved:.2f}")
    check(page.evaluate("Bot.state()") == was, "проведение не снимает ленту и не отнимает жизнь")


def six_sides(page):
    start(page, 21)
    was = page.evaluate("Bot.state()")
    total = page.evaluate("BT.App.game.ribbons.length")
    seen, count = set(page.evaluate("Object.keys(Bot.spots())")), 0
    around = [(150, 0)] * 3
    for dx, dy in around + [(0, 200)] + around + [(0, -200), (0, -200)] + around:
        if len(seen) == total:
            break
        page.evaluate("([x, y]) => Bot.swipe(x, y, 140)", [dx, dy])
        idle(page)
        seen |= set(page.evaluate("Object.keys(Bot.spots())"))
        count += 1
    lost = sorted(set(map(str, range(total))) - seen, key=int)
    check(not lost, f"все стороны видны за {count} проведений, лент {len(seen)} из {total}" + (f", не показались {lost}" if lost else ""))
    check(page.evaluate("Bot.state()") == was, "пока вертели, ни одна лента не ушла")


def jitter(page):
    start(page, 21)
    good = 0
    for dx, dy in ((8, 0), (-5, 6), (0, -8)):
        i = page.evaluate(FIND, ["go", False])
        m = page.evaluate(AIM, [i, True])
        if not m:
            check(False, f"дрожание: у ленты {i} нет точки касания")
            continue
        x, y = m["x"], m["y"]
        page.evaluate("p => Bot.path(p, 110)", [[x, y], [x + dx, y + dy], [x + dx / 2, y + dy / 2], [x + dx, y + dy]])
        good += went(page, i, m["state"], f"дрожание на ({dx}, {dy})")
    check(good == 3, f"касание с дрожанием до 8 точек остаётся нажатием: {good} из 3")


def in_flight(page):
    start(page, 21)
    a = page.evaluate("Bot.turn()")
    before = page.evaluate("Bot.state()")
    if not tap_ribbon(page, page.evaluate(FIND, ["go", False]), "поворот в полёте"):
        return
    a = page.evaluate("Bot.turn()")
    busy = page.evaluate("() => { const b = BT.App.busy; return Bot.swipe(140, 40, 250).then(() => b); }")
    check(busy, "busy говорит, что лента летит")
    idle(page)
    now = page.evaluate("Bot.state()")
    check(now["left"] == before["left"] - 1 and now["mistakes"] == 0 and turned(a, page.evaluate("Bot.turn()")) > 0.05,
          "поворот во время полёта: коробка повернулась, ушла одна лента")
    # точка касания верна и под тем углом, куда довертели пальцем
    i = page.evaluate(FIND, ["go", True])
    if i < 0:
        page.evaluate("Bot.swipe(150, 0)")
        idle(page)
        i = page.evaluate(FIND, ["go", True])
    if check(i >= 0, "после поворота видна свободная лента"):
        check(tap_ribbon(page, i, "после поворота", look=False), "после поворота касание попадает в ту же ленту")


# Во сколько раз разошлись ленты, которые видны и до, и после
SCALE = """was => { const now = Bot.spots(), ids = Object.keys(was).filter(i => now[i]), k = [];
  const d = (s, a, b) => Math.hypot(s[a][0] - s[b][0], s[a][1] - s[b][1]);
  for (const a of ids) for (const b of ids) if (a < b && d(was, a, b) > 30) k.push(d(now, a, b) / d(was, a, b));
  return k.length ? k.sort((x, y) => x - y)[k.length >> 1] : 0; }"""


def pinch(page):
    start(page, 60)
    was, spots = page.evaluate("[Bot.state(), Bot.spots()]")
    page.evaluate("Bot.pinch(40, 100)")
    idle(page)
    k = page.evaluate(SCALE, spots)
    check(k > 1.2, f"два пальца приближают: в {k:.2f} раза")
    check(page.evaluate("Bot.state()") == was, "щипок не снимает ленту")
    shot(page, "zoom")
    for x in range(120, 300, 30):
        page.touchscreen.tap(x, 60)
    check(page.evaluate("Bot.state()") == was, "касание заголовка не снимает спрятанную под ним ленту")
    # look возвращает обычный размер, поэтому берём ленту, которая видна и так, при нужде довернув коробку
    for _ in range(8):
        i = page.evaluate(FIND, ["go", True])
        if i >= 0:
            break
        page.evaluate("Bot.swipe(120, 0)")
        idle(page)
    if check(i >= 0, "при приближении видна свободная лента"):
        check(tap_ribbon(page, i, "приближение", look=False), "касание попадает в ленту при приближении")


# ───── ui4: частота кадров, снимки; ui8: подсказки ─────
def angles(page):
    for n in (1, 21, 60):
        start(page, n)
        idle(page)
        shot(page, f"level-{n:02}-a")
        page.evaluate("Bot.swipe(-150, -70)")
        idle(page)
        shot(page, f"level-{n:02}-b")
    # длинная свободная лента на видимой стороне; кадры замирают через 0,28 с после касания
    start(page, 21)
    i = page.evaluate("""() => { const g = BT.App.game, go = g.ribbons.filter(r => g.probe(r.i).type === 'go');
      const seen = go.filter(r => BT.App.spot(r.i));
      return (seen.length ? seen : go).sort((a, b) => b.p.length - a.p.length)[0].i; }""")
    page.evaluate("""() => { window.caught = null; document.getElementById('board').addEventListener('pointerup', () =>
      setTimeout(() => { window.caught = BT.App.busy; Bot.freeze(); }, 280), { once: true }); }""")
    try:
        if tap_ribbon(page, i, "снимок полёта"):
            page.wait_for_function("window.caught !== null", polling=20)
            shot(page, "flight")
            check(page.evaluate("window.caught"), "снимок ленты в полёте")
    finally:
        page.evaluate("Bot.thaw()")
    idle(page)


def fps(page):
    n = page.evaluate("""() => [...BT.LEVELS, BT.levelAt(70)].reduce((a, b) => b.ribbons.length > a.ribbons.length ? b : a).id""")
    start(page, n)
    a, was = page.evaluate("[Bot.turn(), Bot.state()]")
    spin = page.evaluate("Bot.spin(2500)")
    size = page.evaluate("BT.App.game.level.size.join('x') + ', лент ' + BT.App.game.ribbons.length")
    print(f"  КАДРЫ при вращении, уровень {n} ({size}): {spin['fps']:.0f} в секунду, "
          f"95% кадров быстрее {spin['p95']:.0f} мс, худший {spin['worst']:.0f} мс")
    idle(page)
    print(f"  КАДРЫ, потолок WebKit на этом компьютере (одна заливка холста): {page.evaluate('Bot.ceiling(1000)'):.0f} в секунду")
    check(page.evaluate("Bot.state()") == was and turned(a, page.evaluate("Bot.turn()")) > 0, "долгое вращение ничего не снимает")


def hints(page):
    # подсказки не заканчиваются: большой подарок целиком проходится только по ним
    start(page, 70)
    total = page.evaluate("BT.App.game.ribbons.length")
    used = hidden = 0
    b = page.locator("#btn-hint").bounding_box()
    while used < total:
        page.touchscreen.tap(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
        m = page.evaluate("Bot.hintSpot(4000)")
        if m["i"] < 0:
            check(False, f"подсказка {used + 1} ничего не показала")
            return
        hidden += m["x"] is None
        if not tap_ribbon(page, m["i"], f"подсказка {used + 1}", look=m["x"] is None):
            return
        used += 1
    check(page.evaluate("BT.App.game.won"), f"подарок 70 пройден одними подсказками: {used} из {total}")
    check(hidden == 0, f"подсказка сама поворачивает коробку к ленте (не повернула: {hidden})")
    wait_on(page, "win")
    next_level(page, 70)
    check(True, "после подарка 70 открылся 71")


# ───── ui5: поздравление ─────
def go_day(page, day):
    """Та же вкладка и то же сохранение, но другой день."""
    page.evaluate("d => sessionStorage.setItem('bot-date', d)", day)
    load(page)


def greet_opens(page, ms=4000):
    """Ждёт поздравление. Если первой стоит подсказка про иконку, закрывает её."""
    for _ in range(ms // 100):
        if on(page, "greet"):
            page.wait_for_timeout(LOCK)
            return True
        if on(page, "install"):
            page.tap("#btn-install-close")
            wait_on(page, "install", False)
        page.wait_for_timeout(100)
    return False


def quiet_home(page, where):
    """Поздравления нет ни сразу после входа, ни после возвращения в меню."""
    first = greet_opens(page, 1200)
    close_intro(page)
    page.evaluate("BT.App.show('levels')")
    page.wait_for_timeout(LOCK)
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(1000)
    check(not first and not on(page, "greet"), f"{where}: поздравления нет")


def look_at(page, where, name, small=False):
    """Открытое поздравление: слова, имя, картинка, кнопка на экране. Закрывает его и возвращает заголовок."""
    title, text = page.inner_text("#greet-title").strip(), page.inner_text("#greet-text").strip()
    check(title and text, f"{where}: «{title}» {text[:50]}…")
    check("Ларис" in title + text, f"{where}: обращается по имени")
    page.wait_for_timeout(400)
    n = page.evaluate("Bot.painted('greet-canvas', 600)")
    check(n > 1, f"{where}: картинка движется, кадров за 0,6 с: {n}")
    shot(page, name)
    if small:
        page.set_viewport_size({"width": 375, "height": 553})
        page.wait_for_timeout(400)
        shot(page, name + "-small")
    out = page.evaluate("""() => { const b = document.getElementById('btn-greet').getBoundingClientRect(), t = document.getElementById('greet-title').getBoundingClientRect();
      return t.top < 0 || b.bottom > innerHeight || b.right > innerWidth || b.left < 0; }""")
    check(not out, f"{where}: заголовок и кнопка целиком на экране" + (" 375x553" if small else ""))
    page.tap("#btn-greet")
    # следующее поздравление может открыться в том же окне сразу за первым
    page.wait_for_function("t => !document.getElementById('greet').classList.contains('on') || document.getElementById('greet-title').textContent.trim() !== t", arg=title)
    return title


def greetings(day, words, small=False):
    """words: чего ждём в заголовках, по порядку. Второе может открыться сразу или при следующем входе."""
    def work(page):
        got = []
        for _ in range(len(words) * 2):
            if len(got) == len(words):
                break
            if greet_opens(page, 2500):
                got.append(look_at(page, day, f"greet-{day[5:]}-{len(got) + 1}", small))
            else:
                load(page)
        ok = len(got) == len(words) and all(w in g.replace("\u00a0", " ") for w, g in zip(words, got))
        if not check(ok, f"{day}: поздравления появились и закрылись кнопкой: {got}" + ("" if ok else f", ждали {words}")):
            return
        page.wait_for_timeout(LOCK)
        load(page)
        quiet_home(page, f"{day}, следующий вход")
        page.tap("#btn-play")
        wait_on(page, "play")
        check(not on(page, "greet"), f"{day}: игра после поздравления открывается")
    return work


def calendar(page):
    """Один человек заходит день за днём: каждое поздравление показано один раз."""
    quiet_home(page, f"обычный день {DAY}")
    seen = set()
    for day in ("2026-12-31", "2027-01-01", "2027-02-14"):
        # каким поздравление должно быть, говорит greet.js, а показано ли оно уже, помним сами
        go = page.evaluate("d => (BT.Greet.pending(new Date(d + 'T12:00:00')) || {}).id || ''", day)
        page.evaluate("d => sessionStorage.setItem('bot-date', d)", day)
        load(page)
        opened = greet_opens(page, 3000 if go else 1200)
        if opened:
            page.tap("#btn-greet")
            wait_on(page, "greet", False)
        check(opened == bool(go) and go not in seen, f"тот же человек, {day}: " + (f"поздравление {go}" if go else "нового поздравления нет"))
        if go:
            seen.add(go)


def greet(br, p, url):
    if not (ROOT / "game" / "greet.js").exists() or not wired("Greet"):
        return skip("поздравление: нет greet.js или main.js его ещё не вызывает")
    # save=False: совсем чистый телефон, рядом ещё подсказка про иконку и рассказ о новой версии
    session(br, p, url, greetings("2026-12-31", ["смотри", "наступающим"]), day="2026-12-31", intro=False, save=False)
    session(br, p, url, greetings("2027-01-01", ["Новым годом"]), day="2027-01-01", intro=False, save=SEEN)
    session(br, p, url, greetings("2027-02-14", ["14 февраля"], small=True), day="2027-02-14", intro=False, save=SEEN)
    session(br, p, url, calendar, intro=False, save=SEEN)


# ───── ui6: фигуры ─────
def level_shape(page, n):
    return page.evaluate("n => { const s = BT.levelAt(n).shape; return s && BT.Shapes && BT.Shapes[s] ? s : ''; }", n)


def figure(first):
    """Первая фигура, начиная с подарка first: какой это подарок, знает игра."""
    def work(page):
        n = page.evaluate("n => (BT.LEVELS.find(l => l.id >= n && l.shape) || { id: n }).id", first)
        name = level_shape(page, n)
        if not name:
            skip(f"уровень {n}: фигуры ещё нет, прохожу как коробку")
        t0 = time.time()
        start(page, n)
        idle(page)
        shot(page, f"figure-{n:02}")
        w = page.evaluate("Bot.wrongSpots()")
        check(w["all"] and not w["bad"], f"уровень {n}: точки касания лежат на видимых стрелках, {w['all']} шт." + (f", кроме {w['bad']}" if w["bad"] else ""))
        taps = play(page, f"уровень {n}")
        if taps is None:
            return
        wait_on(page, "win")
        check(page.evaluate("n => BT.Store.isGold(n)", n), f"уровень {n} {name}: пройден касаниями, стрелок {taps}, {time.time() - t0:.1f} с")
        page.evaluate("BT.App.show('home'); document.getElementById('win').classList.remove('on')")
    work.__name__ = f"figure_{first}"
    return work


def notch(page):
    """В выемке сердца касание достаётся той стрелке, что видна, а не спрятанной за ней."""
    n = page.evaluate("() => { const l = BT.LEVELS.find(l => /heart|serd|сердц/i.test(l.shape || '')) || BT.LEVELS.find(l => l.shape); return l && BT.Shapes ? l.id : 0; }")
    if not n:
        return skip("касание в выемке: фигур ещё нет")
    page.evaluate("Bot.spy()")
    start(page, n)
    good, bad = 0, []

    def touch(q):
        page.evaluate("Bot.forget()")
        page.touchscreen.tap(q["x"], q["y"])
        page.wait_for_timeout(40)
        got = page.evaluate("() => { BT.App.game.mistakes = 0; return Bot.log.taps; }")
        return got[0] if got else -1

    swipes_ = [(0, 0), (110, 0), (110, 40), (110, 0), (110, -80), (110, 0), (110, 0)]
    for dx, dy in swipes_:
        if dx or dy:
            page.evaluate("([x, y]) => Bot.swipe(x, y, 160)", [dx, dy])
        for k in range(3):
            idle(page)
            spots = page.evaluate("Bot.notches(false)")
            if not spots:
                break
            q = spots[(k * 5) % len(spots)]
            got = touch(q)
            if got == q["front"]:
                good += 1
            else:
                bad.append(f"видна {q['front']}, за ней {q['back']}, ушло в {got}")
        if good + len(bad) == 1:
            shot(page, "notch")
    if check(good + len(bad) > 0, f"уровень {n}: нашлись места, где одна стрелка закрывает другую: {good + len(bad)}"):
        check(not bad, f"касание в выемке попадает в видимую стрелку: {good} из {good + len(bad)}" + (f"; {bad[:3]}" if bad else ""))
    # ближняя стрелка снята: сквозь фигуру до спрятанной дотянуться нельзя
    big = page.evaluate("n => (BT.LEVELS.find(l => l.shape && l.id > n) || { id: n }).id", n + 6)  # фигура крупнее
    start(page, big)
    page.evaluate("Bot.rush(Math.ceil(BT.App.game.left / 2), 15)")
    idle(page)
    tried, through = 0, []
    for dx in (0, 80, 80, 80, 80, 80):
        if dx:
            page.evaluate("x => Bot.swipe(x, 0, 160)", dx)
        idle(page)
        for q in page.evaluate("Bot.notches(true)")[:3]:
            idle(page)
            # прошлое касание могло снять стрелку, поэтому смотрим, что видно сейчас
            near = page.evaluate("q => BT.App.game.ribbons.filter(r => !r.gone && Bot.nearby(r.i, q.x, q.y)).map(r => r.i)", q)
            got = touch(q)
            tried += 1
            if got >= 0 and got not in near:
                through.append(f"сквозь пустую клетку ушло в {got}, рядом видны {near}")
    if tried:
        check(not through, f"пустая клетка не пропускает касание к спрятанной стрелке: проб {tried}" + (f"; {through[:3]}" if through else ""))
    else:
        skip("пустых клеток перед спрятанными стрелками не нашлось")


def room(page):
    """После подсказки по стрелке можно попасть пальцем: рядом с точкой касания нет края чужой."""
    for n in (3, 50, 70):
        start(page, n)
        t = page.evaluate("Bot.tight(3)")
        check(not t["bad"], f"уровень {n}: look ставит стрелку с запасом 3 точки до соседней" + (f", впритык {len(t['bad'])} из {t['all']}: {t['bad'][:8]}" if t["bad"] else ""))


# ───── ui7: старое сохранение, быстрая серия, эффекты ─────
# Так сохраняла плоская версия: 12 уровней, без настройки ribbons
OLD_SAVE = {
    "v": 1, "levels": {str(i): 2 if i % 3 else 1 for i in range(1, 13)}, "daily": {"2026-11-15": 2, "2026-11-16": 1},
    "seen": {"install": 1, "tip-d": 1, "note-note1": 1}, "settings": {"music": False, "sound": True, "bigTips": True}}


def old_save(page):
    if wired("Greet"):
        check(greet_opens(page) and "смотри" in page.inner_text("#greet-title"), "старое сохранение: на входе рассказ о новой версии")
    close_intro(page)
    s = page.evaluate("""() => ({ cur: BT.Store.current(), text: document.getElementById('home-level').textContent, screen: BT.App.screen,
      gold: [1, 2, 3, 12].map(i => BT.Store.isGold(i)).join(), days: BT.Store.dailyCount(), music: BT.Store.settings.music, tips: BT.Store.settings.bigTips })""")
    check(s["cur"] == 13 and "13" in s["text"] and s["screen"] == "home", f"старое сохранение: в меню «{s['text']}»")
    check(s["gold"] == "true,true,false,false" and s["days"] == 2 and not s["music"] and s["tips"], "золотые бантики, подарки дня и настройки на месте")
    for name in ("levels", "days", "room", "mail", "settings"):
        page.tap("#btn-" + name)
        wait_on(page, name)
        if name == "levels":
            ok = page.evaluate("() => { const b = i => document.querySelector(`#levels-list .lvl[data-id='${i}']`); return !b(13).disabled && b(14).disabled && b(12).classList.contains('done'); }")
            check(ok, "в списке 12 пройдены, 13 открыт, 14 закрыт")
        if name == "room":
            got = page.evaluate("[document.querySelectorAll('.r3-item:not(:disabled)').length, BT.ITEMS.filter(i => i.level <= 12).length]")
            check(got[0] == got[1] > 0, f"вещицы с прежней полки лежат в комнате: {got[0]} из {got[1]}")
        page.tap(f"#{name} [data-back]")
        wait_on(page, "home")
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    page.tap("#btn-play")
    wait_on(page, "play")
    check(page.evaluate("BT.App.game.level.id") == 13, "«Играть» продолжает с 13-го")
    if play(page, "уровень 13") is None:
        return
    wait_on(page, "win")
    next_level(page, 13)
    load(page)
    check(page.evaluate("BT.Store.current() === 14 && BT.Store.isDone(1) && BT.Store.isDone(13)"), "13-й пройден и сохранился рядом со старыми")


def frozen_shot(page, name):
    page.evaluate("Bot.freeze()")
    try:
        shot(page, name)
    finally:
        page.evaluate("Bot.thaw()")


def series(page):
    fx = page.evaluate("!!BT.Fx3") and wired("Fx3")
    if not fx:
        skip("эффекты: fx3.js не подключён, проверяю только саму серию")
    page.evaluate("Bot.spy()")
    start(page, 30)
    page.evaluate("Bot.forget()")
    # замираем в тот же миг, как снята последняя: стрелки ещё летят
    r = page.evaluate("Bot.rush(12, 45).then(r => { r.busy = BT.App.busy; return new Promise(f => setTimeout(() => { Bot.freeze(); f(r); }, 90)); })")
    try:
        shot(page, "fx-series")
    finally:
        page.evaluate("Bot.thaw()")
    check(r["n"] == 12 and not r["missed"] and r["mistakes"] == 0, f"12 быстрых снятий подряд: ушло {r['n']}, ошибок {r['mistakes']}" + (f", не сработали {r['missed']}" if r["missed"] else ""))
    check(r["busy"], "снимок серии сделан, пока стрелки летят")
    if fx:
        fx_calls(page, 12, r["heads"])
    # ошибка обрывает серию
    idle(page)
    i = page.evaluate(FIND, ["blocked", False])
    if i >= 0:
        page.evaluate("Bot.forget()")
        m = page.evaluate(AIM, [i, True])
        if m:
            page.touchscreen.tap(m["x"], m["y"])
            page.wait_for_timeout(150)
            if fx:
                check(page.evaluate("Bot.log.mistake.length") == 1, "ошибка: красная волна один раз")
                frozen_shot(page, "fx-mistake")
            idle(page)
            page.evaluate("Bot.rush(1, 0)")
            if fx:
                c, k = page.evaluate("[(Bot.log.launch[0] || [])[5] ?? 1, BT.App.streak]")
                check(c <= 1 and k == 1, f"после ошибки серия начинается заново: combo {c}, серия {k}")


def fx_calls(page, n, heads):
    log = page.evaluate("Bot.log")
    good = [a for a in log["launch"] if all(isinstance(v, (int, float)) for v in a[:4]) and abs((a[2] ** 2 + a[3] ** 2) ** 0.5 - 1) < 0.02
            and isinstance(a[4], str) and -60 < a[0] < 460 and -60 < a[1] < 760]
    check(len(log["launch"]) == len(good) == heads > 0, f"след у каждой стрелки с видимым наконечником: {len(log['launch'])} из {heads}, верных {len(good)}")
    combos = [a[0] for a in log["combo"]]
    check(combos and min(combos) >= 3 and combos == sorted(combos), f"combo растёт с трёх: {combos}")
    steps = log["steps"]
    check(len(steps) == n and None not in steps and steps == sorted(steps) and steps[-1] > steps[0], f"звук серии поднимается: {steps}")
    cost = sorted(log["cost"])
    if cost:
        print(f"  ЭФФЕКТЫ: кадр на этом компьютере в среднем {sum(cost) / len(cost):.2f} мс, худший {cost[-1]:.1f} мс")


def finale(page):
    fx = page.evaluate("!!BT.Fx3") and wired("Fx3")
    page.evaluate("Bot.spy()")
    for n in (10, 2):  # каждый десятый пышнее обычного
        start(page, n)
        page.evaluate("Bot.forget()")
        r = page.evaluate("Bot.rush(999, 40)")
        t0 = time.time()
        if not check(r["left"] == 0 and not r["missed"] and r["mistakes"] == 0, f"уровень {n} целиком быстрой серией: {r['n']}, осталось {r['left']}"):
            continue
        # касания по улетающей фигуре ничего не ломают
        for x in (150, 195, 240):
            page.touchscreen.tap(x, 330)
        if n == 10:
            if fx:
                page.wait_for_function("Bot.log.finale.length > 0", timeout=4000)
                t0 = time.time()
            for k, at in enumerate((0.3, 1.0, 1.8) if fx else (0.8, 1.2), 1):
                page.wait_for_timeout(max(0, (t0 + at - time.time()) * 1000))
                frozen_shot(page, f"fx-finale-{k}")
        wait_on(page, "win")
        if fx:
            f = page.evaluate("Bot.log.finale")
            big = page.evaluate("n => n % 10 === 0 || !!BT.levelAt(n).shape", n)
            check(len(f) == 1 and bool((f[0] + [None] * 4)[3]) == big, f"уровень {n}: финал один раз, {'пышный' if big else 'обычный'}: {f}")
        check(page.evaluate("BT.Store.isGold(1 * BT.App.game.level.id)"), f"уровень {n}: окно победы открылось, золото засчитано")
    # новый уровень посреди полёта
    start(page, 20)
    page.evaluate("Bot.rush(4, 30)")
    start(page, 21)
    s = page.evaluate("[BT.App.game.removed, BT.Fx3 && BT.Fx3.busy ? !!BT.Fx3.busy() : false, BT.App.busy]")
    check(s == [0, False, False], "новый уровень посреди серии: поле чистое, старые эффекты убраны")


def quick(br, p, url):
    session(br, p, url, old_save, save=OLD_SAVE, intro=False)

    def work(page):
        for step in (series, finale):
            try:
                step(page)
            except Exception as e:
                check(False, f"ui7, {step.__name__}: {short(e)}")
    session(br, p, url, work)


def saved(levels=0, days=(), **more):
    """Сохранение человека, который уже открыл столько подарков; подсказки и записки он видел."""
    seen = ["greet-" + NEWS, "install", "tip-3d", "tip-l", "tip-t", "tip-d", "tip-s", "tip-zoom"] + [f"note-note{i}" for i in range(1, 7)]
    return {"v": 3, "levels": {str(i): 2 for i in range(1, levels + 1)}, "daily": {d: 1 for d in days}, "seen": {k: 1 for k in seen}, **more}


def phones(*runs):
    """Часть, где каждой проверке нужен свой телефон: (проверка, настройки телефона)."""
    def part(br, p, url):
        for work, how in runs:
            session(br, p, url, work, **how)
    return part


# ───── ui9: продолжение с того же места ─────
WHERE = """() => { const g = BT.App.game; return { id: String(BT.App.level.id), left: g.left, mistakes: g.mistakes, hints: g.hints, moves: g.moves.slice(),
  hearts: document.querySelectorAll('#lives svg:not(.gone)').length, text: document.getElementById('play-left').textContent }; }"""


def few(page, n, where):
    """Снимает n свободных стрелок касаниями."""
    return all(tap_ribbon(page, page.evaluate(FIND, ["go", False]), where) for _ in range(n))


def miss(page):
    """Касается занятой стрелки: минус жизнь."""
    idle(page)
    was = page.evaluate("BT.App.game.mistakes")
    m = page.evaluate(AIM, [page.evaluate(FIND, ["blocked", False]), True])
    page.touchscreen.tap(m["x"], m["y"])
    page.wait_for_function("n => BT.App.game.mistakes === n", arg=was + 1, timeout=2000)


def go_on(page):
    """Заходит в игру заново и нажимает «Играть»."""
    load(page)
    page.tap("#btn-play")
    wait_on(page, "play")
    idle(page)
    return page.evaluate(WHERE)


def stay(page):
    page.tap("#btn-play")
    wait_on(page, "play")
    idle(page)
    total = page.evaluate("BT.App.game.left")
    if not few(page, 4, "до выхода"):
        return
    miss(page)
    idle(page)
    page.tap("#btn-hint")
    page.wait_for_function("BT.App.hinted >= 0")
    idle(page)
    page.evaluate("() => { const i = BT.App.hinted; BT.App.look(i); }")
    tap_ribbon(page, page.evaluate("BT.App.hinted"), "по подсказке")
    was = page.evaluate(WHERE)  # стрелка ещё летит: закрыть игру могут в любой миг
    load(page)
    text = page.inner_text("#home-level")
    check(f"осталось {total - 5}" in text, f"в меню видно, где остановилась: «{text}»")
    page.tap("#btn-play")
    wait_on(page, "play")
    say = page.inner_text("#tip")
    idle(page)
    now = page.evaluate(WHERE)
    check(now == was and now["left"] == total - 5 and now["mistakes"] == 1 and now["hearts"] == 4 and now["hints"] == 1,
          f"после перезагрузки то же место: стрелок {now['left']}, жизней {now['hearts']}, подсказок {now['hints']}" + ("" if now == was else f"; было {was}, стало {now}"))
    check(str(now["left"]) in now["text"] and "Продолжаем" in say, f"на экране: «{now['text']}», «{say}»")
    # выход кнопкой и возвращение
    page.tap("#btn-exit")
    wait_on(page, "home")
    page.tap("#btn-play")
    wait_on(page, "play")
    idle(page)
    check(page.evaluate(WHERE) == was, "выход в меню и возвращение: то же место")
    n = int(now["id"])
    if play(page, "остаток") is None:
        return
    wait_on(page, "win")
    s = page.evaluate("n => [BT.Store.isDone(n), BT.Store.isGold(n), BT.Store.run(n), document.getElementById('win-bow').dataset.bow]", n)
    check(s == [True, False, None, "plain"], f"пройден с ошибкой и подсказкой: засчитан, золота нет, незаконченное стёрто: {s}")
    # золото не теряется, если без ошибок продолжить после перезагрузки
    next_level(page, n)
    idle(page)
    few(page, 3, "без ошибок")
    go_on(page)
    if play(page, "остаток без ошибок") is None:
        return
    wait_on(page, "win")
    check(page.evaluate("n => BT.Store.isGold(n)", n + 1), "без ошибок и подсказок золото остаётся и после перезагрузки")


def afresh(page):
    page.tap("#btn-play")
    wait_on(page, "play")
    idle(page)
    total = page.evaluate("BT.App.game.left")
    few(page, 3, "до «Заново»")
    miss(page)
    idle(page)
    page.tap("#btn-restart")
    page.wait_for_timeout(LOCK)
    idle(page)
    s = page.evaluate(WHERE)
    check(s["left"] == total and s["hearts"] == 5 and s["mistakes"] == 0, f"«Заново»: стрелок {s['left']} из {total}, жизней {s['hearts']}")
    s = go_on(page)
    check(s["left"] == total and s["mistakes"] == 0, "после «Заново» и перезагрузки прежнее прохождение не вернулось")
    # проигрыш
    few(page, 2, "до проигрыша")
    for _ in range(5):
        miss(page)
    check(page.evaluate("BT.Store.run(BT.App.level.id)") is None, "проигрыш сразу стирает незаконченное")
    s = go_on(page)  # закрыла игру, не дождавшись окна
    check(s["left"] == total and s["hearts"] == 5, "проигрыш и перезагрузка: подарок с начала, пять жизней")


def six(page):
    """Шесть разных незаконченных: обычные, день, письмо, редкая фигура."""
    gift = page.evaluate("BT.Gift.read(BT.Gift.encode({ from: 'Е', text: 'письмо', shape: 'heart' }))")
    page.evaluate("g => { BT.Store.addGift(g); window.gift = g; }", gift)
    opens = {
        "подарок 2": "BT.App.start(BT.levelAt(2))", "подарок 3": "BT.App.start(BT.levelAt(3))", "подарок 63": "BT.App.start(BT.levelAt(63))",
        "подарок дня": f"BT.App.start(BT.Gen.daily('{DAY}'), {{ date: '{DAY}' }})",
        "письмо": "BT.App.openGift(BT.Store.gifts()[0])", "редкая": "BT.App.openRare(BT.RARE[0])"}

    def go(name):
        page.evaluate("() => { " + opens[name] + "; }")
        page.wait_for_timeout(LOCK)
        idle(page)
        return page.evaluate(WHERE)
    was = {}
    for k, name in enumerate(opens):
        go(name)
        few(page, 1 + k % 3, name)
        was[name] = page.evaluate(WHERE)
    load(page)
    bad = [name for name in opens if go(name) != was[name]]
    check(len({w["id"] for w in was.values()}) == 6 and not bad, "шесть разных незаконченных продолжаются с того же места" + (f", кроме {bad}" if bad else ""))
    # седьмой вытесняет самый старый, остальные целы
    start(page, 4)
    few(page, 1, "седьмой")
    load(page)
    left = page.evaluate("ids => ids.filter(i => BT.Store.run(i))", [w["id"] for w in was.values()] + ["4"])
    check(len(left) == 6 and "4" in left, f"седьмой незаконченный вытесняет один старый: {left}")


def alien(page):
    """Незаконченное от другой раскладки или испорченное: подарок открывается с начала."""
    page.tap("#btn-play")
    wait_on(page, "play")
    idle(page)
    total, n = page.evaluate("[BT.App.game.left, BT.App.level.id]")
    few(page, 3, "до подмены")
    good = page.evaluate("n => BT.Store.run(n)", n)
    stuck = page.evaluate("() => { const g = new BT.Engine.Game(BT.App.level); return g.ribbons.find(r => g.probe(r.i).type !== 'go').i; }")
    for name, change in (("отпечаток другой раскладки", {"sig": "9-abc"}), ("пустой отпечаток", {"sig": ""}), ("невозможный порядок", {"moves": [stuck]}),
                         ("номера, которых нет", {"moves": [0, 99999]}), ("сняты все стрелки", {"moves": list(range(total))}), ("вместо списка строка", {"moves": "012"})):
        page.evaluate("""([n, run]) => { const d = JSON.parse(localStorage['bantik-v1']); d.runs = [{ id: String(n), ...run }]; localStorage['bantik-v1'] = JSON.stringify(d); }""",
                      [n, {**good, **change}])
        s = go_on(page)
        check(s["left"] == total and s["mistakes"] == 0 and s["hearts"] == 5, f"{name}: подарок с начала, стрелок {s['left']} из {total}")
    check(tap_ribbon(page, page.evaluate(FIND, ["go", False]), "после подмены"), "после чужого сохранения игра идёт как обычно")


# ───── ui10: письма ─────
LETTER = "Привет!\nЭто <b>не тег</b>, а слова: 5 < 7 && «кавычки» \"и\" 'такие'.\n\n<img src=x onerror=\"window.hacked=1\"> 100% {ok} \\n\nЖду тебя в 19:00 🎁❤️👩‍👧 ёжик, қалайсың"
SIGN = "твой <i>Е.</i> 🐻"
# Буфер обмена браузера без окна не проверить: запоминаем, что игра хотела скопировать
COPIED = "Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.copied = t; return Promise.resolve(); } }, configurable: true });"
AS_APP = "Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });"


def make_link(page, text=LETTER, sign=SIGN, shape="heart_s"):
    return page.evaluate("g => BT.Gift.link(g)", {"from": sign, "text": text, "shape": shape})


def visit(page, link):
    """Открывает игру по ссылке, как из переписки."""
    page.goto("about:blank")
    load(page, link)


def clean_url(page):
    return page.evaluate("location.hash === '' && !location.href.includes('#')")


def on_top(page, button):
    """Кнопку ничего не закрывает."""
    return page.evaluate("""b => { const r = document.getElementById(b).getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button')?.id === b; }""", button)


def letter_ok(page, where, text=LETTER, sign=SIGN):
    s = page.evaluate("""() => { const t = document.getElementById('note-text'), s = document.getElementById('note-sign');
      return { text: t.textContent, sign: s.textContent, tags: t.children.length + s.children.length, hacked: !!window.hacked, lines: t.innerText }; }""")
    ok = s["text"] == text and s["sign"] == sign and not s["tags"] and not s["hacked"] and s["lines"].count("\n") == text.count("\n")
    return check(ok, f"{where}: письмо дословно, теги и эмодзи как написано" + ("" if ok else f": {s}"))


def first_gift(page):
    """Чистый iPhone в Safari: по ссылке сначала подарок, а не окна про иконку и новую версию."""
    link = make_link(page)
    page.evaluate("localStorage.clear()")
    visit(page, link)
    page.wait_for_timeout(600)
    check(on(page, "gift") and not on(page, "install") and not on(page, "greet") and on_top(page, "btn-gift-open"), "ссылка при запуске: окно подарка, другие окна не мешают")
    check(clean_url(page), "адрес очищен: " + page.evaluate("location.pathname + location.hash"))
    shot(page, "gift")
    if check(page.is_visible("#btn-gift-copy"), "в Safari на iPhone есть кнопка для игры с иконки"):
        page.tap("#btn-gift-copy")
        page.wait_for_timeout(200)
        same = page.evaluate("BT.Gift.read(window.copied || '')")
        check(bool(same) and same["text"] == LETTER and same["from"] == SIGN, f"кнопка копирует этот подарок, на ней «{page.inner_text('#btn-gift-copy').strip()}»")
    page.tap("#btn-gift-later")
    wait_on(page, "gift", False)
    close_intro(page)
    check(page.is_visible("#btn-gift") and "подарок" in page.inner_text("#btn-gift").lower(), "«Потом»: письмо ждёт в меню")
    load(page)
    close_intro(page)
    check(page.is_visible("#btn-gift"), "и после перезагрузки ждёт")
    visit(page, link)
    check(on(page, "gift") and page.evaluate("BT.Store.gifts().length") == 1, "та же ссылка ещё раз: второго письма нет")
    page.tap("#btn-gift-open")
    wait_on(page, "play")
    idle(page)
    s = page.evaluate("[BT.App.level.shape, BT.App.mode.gift && BT.App.mode.gift.id === BT.Store.gifts()[0].id, document.getElementById('play-title').textContent]")
    check(s[:2] == ["heart_s", True] and s[2], f"«Открыть»: фигура из письма, заголовок «{s[2]}»")
    if play(page, "письмо") is None:
        return
    wait_on(page, "win")
    check("Прочитать" in page.inner_text("#btn-next"), "после победы кнопка «Прочитать»")
    page.tap("#btn-next")
    wait_on(page, "note")
    letter_ok(page, "после победы")
    shot(page, "letter")
    page.tap("#btn-note-close")
    wait_on(page, "home")
    close_intro(page)
    check(not page.is_visible("#btn-gift"), "письмо прочитано, в меню больше не ждёт")
    visit(page, link)
    check(on(page, "note") and not on(page, "gift") and page.evaluate("BT.Store.gifts().length") == 1, "ссылка на открытый подарок: сразу письмо")
    letter_ok(page, "повторная ссылка")
    page.tap("#btn-note-again")
    wait_on(page, "play")
    idle(page)
    check(page.evaluate("BT.App.game.removed") == 0, "«Открыть подарок ещё раз»: с начала")


def open_gift(page):
    """Ссылка пришла, когда игра уже открыта и подарок не закончен."""
    link = make_link(page, "Второе", "", "cat")
    start(page, 5)
    few(page, 2, "до ссылки")
    idle(page)
    was = page.evaluate(WHERE)
    page.evaluate("h => { location.hash = h; }", link[link.index("#"):])
    wait_on(page, "gift")
    check(clean_url(page) and on_top(page, "btn-gift-open"), "ссылка на открытой игре: окно подарка, адрес очищен")
    page.tap("#btn-gift-later")
    wait_on(page, "gift", False)
    check(page.evaluate("BT.App.screen") == "play" and page.evaluate(WHERE) == was, "«Потом» посреди игры: подарок на том же месте")
    check(tap_ribbon(page, page.evaluate(FIND, ["go", False]), "после «Потом»"), "и играется дальше")
    # отложенное письмо открывается из меню
    page.evaluate("BT.App.show('home')")
    page.wait_for_timeout(LOCK)
    page.tap("#btn-gift")
    wait_on(page, "gift")
    page.tap("#btn-gift-open")
    wait_on(page, "play")
    check(page.evaluate("BT.App.level.shape") == "cat", "письмо из меню открывается своей фигурой")


def over_greet(page):
    """Игра открыта на поздравлении, и тут приходит письмо: поздравление не остаётся поверх подарка."""
    if not check(greet_opens(page), "31 декабря: поздравление открыто"):
        return
    link = make_link(page, "Третье", "", "heart_s")
    page.evaluate("h => { location.hash = h; }", link[link.index("#"):])
    wait_on(page, "gift")
    check(on_top(page, "btn-gift-open"), "письмо поверх поздравления: кнопка доступна")
    page.tap("#btn-gift-open")
    wait_on(page, "play")
    left = page.evaluate("[...document.querySelectorAll('.overlay.on')].map(o => o.id)")
    check(not left, "письмо открыто, другие окна игру не закрывают" + (f": {left}" if left else ""))


def paste(page, text):
    page.fill("#paste", text)
    page.tap("#btn-paste")
    page.wait_for_timeout(LOCK)


def pasting(page):
    check(not page.is_visible("#btn-gift"), "без писем кнопки в меню нет")
    link = make_link(page, "Дата", "Е.", "w:1402")
    page.tap("#btn-mail")
    wait_on(page, "mail")
    usual = page.inner_text("#paste-say")
    for junk in ("просто текст без кода", "BG1.абв", link[:len(link) // 2], link[:-4] + "zzzz", "https://example.com/#g=BG1.", "🎁"):
        paste(page, junk)
        said = page.inner_text("#paste-say")
        if not check(said != usual and not on(page, "gift") and not on(page, "confirm") and page.evaluate("BT.Store.gifts().length") == 0, f"мусор «{junk[:24]}…»: «{said[:44]}…»"):
            break
    paste(page, "   ")
    check(not on(page, "gift"), "пустое поле ничего не делает")
    paste(page, f"Лови :) «{link}», это тебе! http://ya.ru")
    check(on(page, "gift"), "ссылка с мусором вокруг принята")
    check(page.input_value("#paste") == "" and not page.is_visible("#btn-gift-copy"), "поле очищено; в игре с иконки кнопки копирования нет")
    page.tap("#btn-gift-later")
    wait_on(page, "gift", False)
    page.wait_for_timeout(200)
    row = page.locator("#gifts-list .letter-open")
    check(row.count() == 1 and "Ещё не открыт" in row.first.inner_text(), "письмо появилось в списке")
    shot(page, "mail")
    code = link[link.index("BG1."):]
    paste(page, "код " + code[:20] + " " + code[20:])
    check(on(page, "gift") and page.evaluate("BT.Store.gifts().length") == 1, "тот же подарок кодом, разорванным пробелом: принят, второго нет")
    page.tap("#btn-gift-later")
    wait_on(page, "gift", False)
    row.first.tap()
    wait_on(page, "gift")
    page.tap("#btn-gift-open")
    wait_on(page, "play")
    idle(page)
    check(page.evaluate("BT.App.level.shape") == "w:1402" and few(page, 2, "дата"), "фигура-дата открывается и играется")
    page.evaluate("BT.Store.openGift(BT.Store.gifts()[0].id)")
    page.evaluate("BT.App.show('mail')")
    page.wait_for_timeout(LOCK)
    row.first.tap()
    wait_on(page, "note")
    letter_ok(page, "из списка писем", "Дата", "Е.")
    page.tap("#btn-note-close")
    wait_on(page, "note", False)
    check(page.evaluate("BT.App.screen") == "mail", "после письма остались в «Письмах»")


# ───── ui16: перенос прогресса ─────
SUM = "() => [BT.Store.current(), BT.Store.dailyCount(), BT.Store.gifts().length, BT.Store.rareDone(BT.RARE[0]), JSON.stringify(BT.Store.room())]"
RICH = saved(23, ["2027-01-02", "2027-01-03"], rare={"crown": 1}, room={"kettle": [36, 5, 1]},
             gifts=[{"id": "abc", "from": "Е", "text": "привет 🎁", "shape": "cat", "at": 1, "open": True}])


def moving(page):
    was = page.evaluate(SUM)
    page.tap("#btn-settings")
    wait_on(page, "settings")
    page.tap("#btn-backup")
    wait_on(page, "backup")
    page.tap("#btn-backup-copy")
    page.wait_for_timeout(200)
    link = page.evaluate("window.copied || ''")
    check("#p=BP1." in link and page.evaluate("t => BT.Backup.read(t).levels", link) == 23, f"«Скопировать» даёт ссылку с прогрессом, знаков {len(link)}")
    shot(page, "backup")
    page.tap("#btn-backup-close")
    wait_on(page, "backup", False)

    def empty(levels=0):
        page.evaluate("s => { localStorage['bantik-v1'] = JSON.stringify(s); }", saved(levels))
    # ссылкой на новом телефоне
    empty()
    visit(page, link)
    check(on(page, "confirm") and clean_url(page), "ссылка #p=: спрашивает, адрес очищен: " + page.inner_text("#confirm-text").replace("\n", " "))
    check("23" in page.inner_text("#confirm-text") and "2" in page.inner_text("#confirm-text"), "в вопросе верные числа")
    page.tap("#btn-no")
    wait_on(page, "confirm", False)
    check(page.evaluate("BT.Store.current()") == 1, "«Отмена»: ничего не добавлено")
    visit(page, link)
    page.tap("#btn-yes")
    page.wait_for_timeout(LOCK)
    check(page.evaluate(SUM) == was, f"«Да»: прогресс на месте: {page.evaluate(SUM)}")
    load(page)
    check(page.evaluate(SUM) == was and not on(page, "confirm"), "и после перезагрузки, вопрос не повторяется")
    # вставкой, у кого уже есть больше своих
    empty(30)
    load(page)
    page.tap("#btn-mail")
    wait_on(page, "mail")
    paste(page, "вот мой прогресс: " + link + " сохрани!")
    if check(on(page, "confirm"), "прогресс вставкой с мусором вокруг: спрашивает"):
        page.tap("#btn-yes")
        page.wait_for_timeout(LOCK)
        now = page.evaluate(SUM)
        check(now[0] == 31 and now[1:] == was[1:], f"слияние ничего не теряет: своих 30 осталось, остальное добавилось: {now}")
    # на открытой игре
    empty()
    load(page)
    page.evaluate("h => { location.hash = h; }", link[link.index("#"):])
    wait_on(page, "confirm")
    check(clean_url(page), "ссылка #p= на открытой игре: спрашивает, адрес очищен")
    page.tap("#btn-yes")
    page.wait_for_timeout(LOCK)
    check(page.evaluate(SUM) == was, "и добавляет")
    # обрезанная ссылка
    empty()
    visit(page, link[:-6])
    check(not on(page, "confirm") and page.evaluate("BT.App.screen") == "home" and clean_url(page), "обрезанная ссылка: игра открывается как обычно")


# ───── ui11: календарь ─────
DAYS = {"today": "2027-01-20", "past": "2027-01-19", "next": "2027-01-21", "old": [f"2027-01-{d}" for d in range(14, 19)]}
# Нарисовано ли что-то на холсте внутри блока
PICTURE = """sel => { const c = document.querySelector(sel + ' canvas'); if (!c || !c.width) return 0;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 3; i < d.length; i += 4) n += d[i] > 40; return n / (c.width * c.height); }"""


def day_box(d):
    return f".day[data-date='{d}']"


def play_day(page, d):
    page.tap(day_box(d))
    wait_on(page, "play")
    idle(page)
    s = page.evaluate("[BT.App.level.id, BT.App.mode.date, document.getElementById('play-title').textContent]")
    check(s == ["d-" + d, d, "Подарок дня"], f"календарь открывает подарок {d}: {s}")
    if play(page, d) is None:
        return False
    wait_on(page, "win")
    page.tap("#btn-next")
    wait_on(page, "days")
    pic = page.evaluate(PICTURE, day_box(d))
    return check(page.evaluate("s => document.querySelector(s).classList.contains('done')", day_box(d)) and pic > 0.1,
                 f"«Готово» вернуло в календарь, у {d} появилась картинка (закрашено {pic:.0%})")


def month(page):
    t = DAYS["today"]
    page.tap("#btn-days")
    wait_on(page, "days")
    s = page.evaluate("""([t, n]) => { const c = s => document.querySelector(`.day[data-date='${s}']`), next = c(n);
      return { today: c(t).classList.contains('today') && c(t).tagName, canvas: !!c(t).querySelector('canvas'), next: next.tagName, streak: document.querySelector('.days-top h2').textContent }; }""", [t, DAYS["next"]])
    check(s["today"] == "BUTTON" and not s["canvas"] and s["next"] == "DIV", f"сегодня ждёт, картинки ещё нет, завтра закрыто: {s}")
    page.locator(day_box(DAYS["next"])).tap()
    page.wait_for_timeout(LOCK)
    check(page.evaluate("BT.App.screen") == "days", "касание будущего дня ничего не открывает")
    if not play_day(page, t):
        return
    check(page.evaluate("BT.Store.rareEarned()") == 0 and page.locator(".days-ready").count() == 0, "пять дней и один отдельно: редкой фигуры ещё нет")
    page.wait_for_timeout(LOCK)
    if not play_day(page, DAYS["past"]):
        return
    head = page.inner_text(".days-top h2")
    check("7 дней" in head and page.is_visible(".days-ready"), f"прошлый день закрыл пропуск: «{head}», редкая фигура ждёт")
    shot(page, "days")
    wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    check(wide <= 0, f"календарь: нет прокрутки вбок (лишних точек: {wide})")
    # листание: раньше первого дня подарков нет
    page.tap(".days-nav button >> nth=0")
    page.wait_for_timeout(100)
    first = page.evaluate("BT.Days.START")
    s = page.evaluate("""f => [document.querySelector(`.day[data-date='${f}']`)?.tagName, document.querySelector(`.day[data-date='${f.slice(0, 8)}29']`)?.tagName, document.querySelector('.days-nav button').disabled]""", first)
    check(s == ["BUTTON", "DIV", True], f"прошлый месяц: {first} открывается, день раньше нет, дальше листать некуда: {s}")
    page.tap("#days [data-back]")
    wait_on(page, "home")
    check(page.is_visible("#btn-gift"), f"редкая фигура ждёт и в меню: «{page.inner_text('#btn-gift').strip()}»")
    page.tap("#btn-gift")
    wait_on(page, "play")
    check(page.evaluate("BT.App.mode.rare === BT.RARE[0]"), "и открывается оттуда")


def rare(page):
    """Семь дней подряд уже есть: редкая фигура проходится и попадает в комнату."""
    name = page.evaluate("BT.RARE[0]")
    title = page.evaluate("BT.Shapes[BT.RARE[0]].title")
    page.tap("#btn-room")
    wait_on(page, "room")
    check(page.locator(".r3-item:not(:disabled)").count() == 0, "до прохождения редкой фигуры в комнате нет")
    page.tap("#room [data-back]")
    wait_on(page, "home")
    page.tap("#btn-days")
    wait_on(page, "days")
    page.tap(".days-ready")
    wait_on(page, "play")
    idle(page)
    check(page.evaluate("BT.App.level.id") == "r-" + name, f"открылась первая редкая фигура: {title}")
    taps = play(page, "редкая")
    if taps is None:
        return
    wait_on(page, "win")
    check(title in page.inner_text("#win-title"), f"редкая фигура пройдена, стрелок {taps}: «{page.inner_text('#win-text')}»")
    page.tap("#btn-next")
    wait_on(page, "days")
    check(page.evaluate("n => BT.Store.rareDone(n)", name) and page.locator(".rare.done").count() == 1 and page.locator(".days-ready").count() == 0, "в календаре она получена, больше не ждёт")
    page.tap("#days [data-back]")
    wait_on(page, "home")
    check(not page.is_visible("#btn-gift"), "в меню больше ничего не ждёт")
    page.tap("#btn-room")
    wait_on(page, "room")
    b = page.locator(".r3-item:not(:disabled)")
    check(b.count() == 1 and title in b.first.inner_text(), "в комнате лежит она одна")
    b.first.tap()
    page.wait_for_timeout(200)
    check(page.evaluate("Object.keys(BT.Store.room())") == ["rare-" + name], "и ставится в комнату касанием")
    shot(page, "rare-room")


# ───── ui12: комната ─────
# Точка экрана над клеткой пола (x, z) и снимок холста. Размеры комнаты считаем сами, как в договоре: пол 60 на 60
ROOM = """window.Room = (() => {
  const cv = () => document.querySelector('.r3-scene');
  const geo = () => { const r = cv().getBoundingClientRect(), k = Math.min(r.width / 384, r.height / 352), H = Math.max(144, Math.min(184, r.height / k - 208));
    return { r, k, H, ox: r.width / 2, oy: (r.height + (H - 191) * k) / 2 }; };
  const flat = (x, y) => { const g = geo(); return [g.r.left + g.ox + x * g.k, g.r.top + g.oy + y * g.k]; };
  const floor = (x, z, up = 0) => flat((x - z) * 3, (x + z) * 1.5 - up);
  let old = null;
  const grab = () => { const c = cv(); return c.getContext('2d').getImageData(0, 0, c.width, c.height); };
  // где холст изменился со снимка keep: середина и число точек, в прямоугольнике экрана или везде
  const keep = () => { old = grab(); };
  const diff = box => { const a = old, b = grab(), r = cv().getBoundingClientRect(), q = b.width / r.width; let n = 0, sx = 0, sy = 0;
    const [x0, y0, x1, y1] = box ? [(box[0] - r.left) * q, (box[1] - r.top) * q, (box[2] - r.left) * q, (box[3] - r.top) * q].map(Math.round) : [0, 0, b.width, b.height];
    for (let y = Math.max(0, y0); y < Math.min(b.height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(b.width, x1); x++) {
      const i = (y * b.width + x) * 4;
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) { n++; sx += x; sy += y; } }
    return { n, x: n ? sx / n / q + r.left : 0, y: n ? sy / n / q + r.top : 0 }; };
  const letter = i => { const g = geo(), X = 24 + 26 * i, [x, y] = flat(X, 58 - g.H + X / 2); return [x - 11 * g.k, y - 26 * g.k, x + 11 * g.k, y - 5 * g.k]; };
  return { flat, floor, keep, diff, letter, geo };
})();"""


def drag(page, pts, where, ms=320):
    """Ведёт палец от вещи в комнате или от карточки в лотке."""
    page.evaluate("([p, ms]) => { const el = document.elementFromPoint(p[0][0], p[0][1]); return Bot.path(p, ms, el.closest('.r3-item') || el); }", [pts, ms])
    page.wait_for_timeout(60)


def tray(page, item):
    """Карточка вещи в лотке: середина или None, если её там нет."""
    title = page.evaluate("i => BT.ITEMS.find(x => x.id === i).name", item)
    b = page.locator(".r3-item:not([hidden])", has_text=title)
    if b.count() != 1 or not b.is_visible():
        return None
    b.scroll_into_view_if_needed()
    page.wait_for_timeout(100)
    r = b.bounding_box()
    return [r["x"] + r["width"] / 2, r["y"] + r["height"] / 2]


def bring(page, item, to):
    a = tray(page, item)
    drag(page, [a, [a[0], a[1] - 70], [to[0], to[1] - 20], to], item)


def furnish(page):
    ids = page.evaluate("""() => { const on = i => BT.Things.get(i.id).on, not = i => !['lamp', 'candle'].includes(i.id);
      return { top: BT.ITEMS.filter(i => on(i) === 'top' && not(i)).map(i => i.id), floor: BT.ITEMS.filter(i => on(i) === 'floor' && not(i)).map(i => i.id) }; }""")
    A, B = ids["floor"][0], ids["top"][0]
    page.evaluate(ROOM)
    page.tap("#btn-room")
    wait_on(page, "room")
    page.wait_for_timeout(300)
    room = lambda: page.evaluate("BT.Store.room()")
    count = page.locator(".r3-item:not(:disabled)").count()
    check(count == page.evaluate("BT.ITEMS.length") and room() == {}, f"в лотке все вещицы из подарков: {count}")
    page.evaluate("Room.keep()")
    to = page.evaluate("Room.floor(44, 44)")
    bring(page, A, to)
    got, d = room().get(A), page.evaluate("Room.diff()")
    if not check(bool(got) and tray(page, A) is None, f"вещь {A} поставлена пальцем: {got}, из лотка ушла"):
        return
    check(d["n"] > 200 and abs(d["x"] - to[0]) < 14 and -70 < d["y"] - to[1] < 25, f"и нарисована там, куда поставили: мимо на {d['x'] - to[0]:.0f}, {d['y'] - to[1]:.0f}")
    shot(page, "room")
    # передвинуть: сдвиг пальца равен сдвигу вещи
    a, b = page.evaluate("[Room.floor(44, 44, 12), Room.floor(26, 50, 12)]")
    drag(page, [a, b], A)
    now = room()[A]
    check(abs(now[0] - got[0] + 18) <= 1 and abs(now[1] - got[1] - 6) <= 1 and now[2] == got[2], f"передвинута пальцем: {got} -> {now}, ждали сдвиг -18, +6")
    # на диван и за стену нельзя
    b, c = page.evaluate("[Room.floor(26, 50, 12), Room.floor(8, 30, 0)]")
    drag(page, [b, c], A)
    check(room()[A] == now, "на диван не ставится: осталась на прежнем месте")
    b = page.evaluate("Room.floor(26, 50, 12)")
    drag(page, [b, [b[0], 30]], A)
    check(room()[A] == now, "вынести за край комнаты нельзя")
    # повернуть
    b = page.evaluate("Room.floor(26, 50, 12)")
    page.touchscreen.tap(*b)
    page.wait_for_timeout(200)
    title = page.evaluate("i => BT.ITEMS.find(x => x.id === i).name", A)
    if check(page.is_visible(".r3-card") and page.inner_text(".r3-title") == title, f"касание открывает подпись: «{title}»"):
        page.evaluate("Room.keep()")
        turns = []
        for _ in range(4):
            page.tap(".r3-actions .primary")
            page.wait_for_timeout(80)
            turns.append(room()[A][2])
            if len(turns) == 1:
                check(page.evaluate("Room.diff().n") > 60, "после «Повернуть» рисунок другой")
        check(turns == [(now[2] + k) % 4 for k in (1, 2, 3, 4)], f"«Повернуть» по кругу: {turns}")
        page.tap(".r3-actions .primary")
        page.tap(".r3-dismiss")
        page.wait_for_timeout(100)
        check(not page.is_visible(".r3-card"), "подпись закрывается")
    # вторая вещь: на занятое место нельзя, на стол можно
    spot_ = page.evaluate("Room.floor(26, 50)")
    held = room()[A]
    bring(page, B, spot_)
    p = room().get(B)
    if not check(bool(p) and room()[A] == held and abs(p[0] - held[0]) + abs(p[1] - held[1]) >= 5, f"{B} на занятое место: встаёт рядом, {A} не сдвинулась: {p} и {held}"):
        return
    name_b = page.evaluate("i => BT.ITEMS.find(x => x.id === i).name", B)
    size = page.evaluate("i => BT.Things.get(i).size", B)
    c = [p[0] + size[0] * 0.35, p[1] + size[2] * 0.35]  # середина вещи: клетка вещи 0,7 клетки пола
    page.touchscreen.tap(*page.evaluate("c => Room.floor(c[0], c[1], 14)", c))
    page.wait_for_timeout(150)
    check(page.is_visible(".r3-card") and page.inner_text(".r3-title") == name_b, f"касание попадает в неё, а не в соседку: «{name_b}»")
    page.tap(".r3-dismiss")
    page.wait_for_timeout(100)
    drag(page, page.evaluate("c => [Room.floor(c[0], c[1], 14), Room.floor(42, 10, 36)]", c), B)
    p = room().get(B)
    check(bool(p) and 31 <= p[0] <= 54 and 1 <= p[1] <= 18, f"{B} встаёт на стол: {p}")
    was = room()
    load(page)
    page.evaluate(ROOM)
    page.tap("#btn-room")
    wait_on(page, "room")
    page.evaluate("Room.keep()")
    check(room() == was and tray(page, A) is None and tray(page, B) is None, f"после перезагрузки всё на месте: {was}")
    b = page.evaluate("Room.floor(26, 50, 12)")
    page.touchscreen.tap(*b)
    page.wait_for_timeout(200)
    if check(page.is_visible(".r3-card") and page.inner_text(".r3-title") == title, "и нажимается там же"):
        page.tap(".r3-put-away")
        page.wait_for_timeout(200)
        check(A not in room() and B in room() and tray(page, A) is not None, "«Убрать»: вещь снова в лотке, вторая стоит")
        d = page.evaluate("Room.diff()")
        check(d["n"] > 200, "и с пола исчезла")
    # касание карточки ставит само
    x, y = tray(page, A)
    page.touchscreen.tap(x, y)
    page.wait_for_timeout(150)
    check(A in room(), "касание карточки само находит место")
    load(page)
    check(set(room()) == {A, B}, "сохранено и это")


def name_shelf(page):
    """Буквы имени на полке: каждая появляется после своего подарка."""
    page.evaluate(ROOM)
    ids = page.evaluate("BT.LEVELS.filter(l => /^letter_/.test(l.shape || '')).map(l => [l.id, l.shape])")
    word = "".join({"letter_l": "Л", "letter_a": "А", "letter_r": "Р", "letter_i": "И", "letter_s": "С"}.get(s, "?") for _, s in ids)
    if not check(word == "ЛАРИСА", f"буквы в подарках складываются в имя: {word}"):
        return

    def look(done):
        page.evaluate("d => { BT.Store.reset(); d.forEach(i => BT.Store.done(i, true)); BT.App.show('room'); }", done)
        page.wait_for_timeout(400)
    look([])
    page.evaluate("Room.keep()")
    shot(page, "room-empty")
    seen = []
    for k, (n, _) in enumerate(ids):
        look([i for i, _ in ids[:k + 1]])
        lit = [i for i in range(6) if page.evaluate("i => Room.diff(Room.letter(i)).n", i) > 25]
        seen.append(lit == list(range(k + 1)))
        if not seen[-1]:
            check(False, f"открыта буква {k + 1} (подарок {n}): на полке изменились места {lit}")
    if all(seen):
        check(True, "буквы встают на полку по одной, каждая на своё место")
    check(page.locator(".r3-item:not(:disabled)").count() == page.evaluate("BT.ITEMS.filter(i => BT.Store.isDone(i.level)).length"), "полученные буквы в лотке не лежат")
    shot(page, "room-name")
    # узкий экран
    page.set_viewport_size({"width": 375, "height": 553})
    page.wait_for_timeout(400)
    page.evaluate("BT.App.show('room')")
    page.wait_for_timeout(300)
    s = page.evaluate("""() => { const c = document.querySelector('.r3-scene').getBoundingClientRect(), b = document.querySelector('.r3-item').getBoundingClientRect();
      return [c.height > 200, b.bottom <= innerHeight && b.height >= 44, document.documentElement.scrollWidth <= innerWidth]; }""")
    check(all(s), f"экран 375x553: комната и лоток помещаются: {s}")
    shot(page, "small-room")


# ───── ui13: замки и вертушки ─────
# Смотрим на поле глазами: где у стрелки наконечник, видно по закрашенным точкам, правила игры не спрашиваем
EYES = """window.Eyes = (() => {
  const Box = BT.Box, App = BT.App, cv = document.getElementById('board'), g2 = cv.getContext('2d');
  const at = (c, du, dv) => { const v = App.view, s = v.size, q = Box.flat(s, c), f = v.faces[c[3]], p = f.at(q[0] + du, q[1] + dv), k = c[3] >> 1, deep = c[3] & 1 ? c[k] : s[k] - 1 - c[k];
    return [p[0] + f.deep[0] * deep, p[1] + f.deep[1] * deep]; };
  let img = null, q = 1;
  const shoot = () => { q = cv.width / innerWidth; img = g2.getImageData(0, 0, cv.width, cv.height); };
  // тёмная ли точка: стрелки тёмно-фиолетовые на светлой бумаге
  const dark = ([x, y]) => { const i = (Math.round(y * q) * img.width + Math.round(x * q)) * 4, d = img.data; return d[i + 3] > 128 && d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 105; };
  const light = ([x, y]) => { const i = (Math.round(y * q) * img.width + Math.round(x * q)) * 4, d = img.data, a = d[i + 3] / 255; return (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * a + 235 * (1 - a); };
  // Какая часть клетки закрашена: у наконечника больше, чем у хвоста
  const ink = c => { let n = 0, all = 0; for (let a = -0.42; a <= 0.421; a += 0.07) for (let b = -0.42; b <= 0.421; b += 0.07) { all++; n += dark(at(c, a, b)); } return n / all; };
  const ends = r => [r.p[0], r.p[r.p.length - 1]];
  // Поворот, при котором видны оба конца и середина годится для нажатия
  function face(i) {
    const r = App.game.ribbons[i], v = App.view;
    App.look(i);
    let best = null, score = 0;
    for (let pitch = -1.35; pitch <= 1.36; pitch += 0.225) for (let yaw = -3.1; yaw < 3.1; yaw += 0.2) {
      v.yaw = yaw; v.pitch = pitch; v.update();
      const k = Math.min(...ends(r).map(c => (v.visible(c) ? v.faces[c[3]].front : 0)));
      if (k > score && App.spot(i)) { score = k; best = [yaw, pitch]; }
    }
    if (score < 0.3) { App.look(i); return false; }
    [v.yaw, v.pitch] = best;
    App.zoom(1);
    dispatchEvent(new Event('pageshow')); // будим рисование
    return true;
  }
  // 'start' или 'end': с какой стороны наконечник; null, если непонятно
  function head(i) {
    shoot();
    const [a, b] = ends(App.game.ribbons[i]).map(ink);
    return { a, b, side: a > b * 1.35 ? 'start' : b > a * 1.35 ? 'end' : null };
  }
  // Точки за концом стрелки, куда она полетит, если наконечник здесь
  function ahead(r, start) {
    const p = r.p, c = start ? p[0] : p[p.length - 1], from = start ? p[1] : p[p.length - 2], s = App.view.size;
    const [du, dv] = Box.flatDir(c[3], Box.between(s, c, from) ^ 1), out = [];
    for (let k = 0.75; k < 4.5; k += 0.25) { const [x, y] = at(c, du * k, dv * k); if (x > 2 && x < innerWidth - 2 && y > 2 && y < innerHeight - 2) out.push([x, y]); }
    return out;
  }
  // Следит за полем ms и говорит, с какой стороны появилась летящая стрелка
  async function flight(i, ms = 900) {
    const r = App.game.ribbons[i], A = ahead(r, true), B = ahead(r, false);
    shoot();
    const was = [A, B].map(P => P.map(light)), most = [0, 0], t0 = performance.now();
    while (performance.now() - t0 < ms && !(r.gone && !App.busy)) {
      await new Promise(f => requestAnimationFrame(f));
      if (!r.gone) continue;
      shoot();
      [A, B].forEach((P, k) => { most[k] = Math.max(most[k], P.filter((p, j) => light(p) < was[k][j] - 35).length); });
    }
    return { most, side: most[0] >= 3 && most[0] > most[1] * 1.5 ? 'start' : most[1] >= 3 && most[1] > most[0] * 1.5 ? 'end' : null };
  }
  // Соседи по начальной раскладке, считаем сами
  function near(i) {
    const level = App.level, s = Box.body(level), own = new Map(), out = new Set();
    level.ribbons.forEach((r, j) => r.p.forEach(c => own.set(Box.key(c), j)));
    for (const c of level.ribbons[i].p) for (const d of [0, 1, 2, 3, 4, 5]) if (d >> 1 !== c[3] >> 1) { const j = own.get(Box.key(Box.step(s, c, d).c)); if (j !== undefined && j !== i) out.add(j); }
    return [...out];
  }
  return { face, head, flight, near };
})();"""
KINDS = "k => BT.App.level.ribbons.map((r, i) => (r.k === k ? i : -1)).filter(i => i >= 0)"


def make(page, seed, **more):
    page.evaluate("o => { BT.App.start(BT.Gen.make(o), null, true); }",
                  {"id": "x", "seed": seed, "size": [5, 5, 5], "ch": 2, "locks": 2, "turns": 3, "dbl": 1, "seals": 1, **more})
    page.wait_for_timeout(LOCK)
    idle(page)


def head_side(page, i):
    """Где наконечник стрелки i на экране: start, end или None, если оба конца разом не видны."""
    idle(page)
    if not page.evaluate("i => Eyes.face(i)", i):
        return None
    page.wait_for_timeout(120)
    return page.evaluate("i => Eyes.head(i)", i)["side"]


def locks(page):
    page.evaluate(EYES)
    make(page, "v3")
    pairs = page.evaluate("BT.App.level.ribbons.map((r, i) => r.lock ? [i, BT.App.level.ribbons.findIndex(o => o.key === r.lock)] : null).filter(Boolean)")
    if not check(len(pairs) == 2 and all(k >= 0 for _, k in pairs), f"в подарке два замка, у каждого свой ключ: {pairs}"):
        return
    shot(page, "locks")
    for lock, key in pairs:
        if page.evaluate("i => BT.App.game.ribbons[i].gone", key):
            continue
        was = None
        for _ in range(3):
            idle(page)
            m = page.evaluate(AIM, [lock, True])
            was = was or m["state"]
            page.touchscreen.tap(m["x"], m["y"])
            page.wait_for_timeout(80)
        now, tip = page.evaluate("Bot.state()"), page.inner_text("#tip")
        check(now == was and now["mistakes"] == 0 and page.locator("#lives svg.gone").count() == 0, f"запертая {lock}: три касания, на месте, жизни целы")
        check("ключ" in tip.lower(), f"подсказка: «{tip}»")
        idle(page)
        # дорога к ключу: снимаем свободные, пока он не освободится, саму запертую не трогаем
        early = 0
        while not page.evaluate("i => BT.App.game.ribbons[i].gone", key):
            i = page.evaluate("k => { const g = BT.App.game, go = g.ribbons.filter(r => !r.gone && g.probe(r.i).type === 'go'); return (go.find(r => r.i === k) || go[0] || { i: -1 }).i; }", key)
            early += i == lock
            if i < 0 or not tap_ribbon(page, i, "дорога к ключу"):
                return check(False, "до ключа не добраться")
        check(early == 0, "пока ключ на фигуре, замок не открывался")
        kind = page.evaluate("i => BT.App.game.probe(i).type", lock)
        check(kind != "locked", f"ключ снят, замок {lock} открыт: теперь {kind}")
        for _ in range(200):
            i = page.evaluate("k => { const g = BT.App.game, go = g.ribbons.filter(r => !r.gone && g.probe(r.i).type === 'go'); return (go.find(r => r.i === k) || go[0] || { i: -1 }).i; }", lock)
            if i < 0 or not tap_ribbon(page, i, "после ключа") or i == lock:
                break
        check(page.evaluate("i => BT.App.game.ribbons[i].gone", lock), f"стрелка {lock} улетает после ключа")


def turners(seed):
    def work(page):
        page.evaluate(EYES)
        make(page, seed, locks=1)
        # сначала проверяем свои глаза на обычных стрелках: у них наконечник всегда в конце
        plain = [head_side(page, i) for i in page.evaluate(KINDS, "n") or page.evaluate("BT.App.level.ribbons.map((r, i) => r.k && r.k !== 'n' ? -1 : i).filter(i => i >= 0)")[:8]]
        sure = [x for x in plain if x]
        if not check(len(sure) >= 3 and set(sure) == {"end"}, f"обычные стрелки: наконечник виден в конце, {len(sure)} из {len(plain)}: {plain}"):
            return
        ids = page.evaluate(KINDS, "t")
        near = {i: set(page.evaluate("i => Eyes.near(i)", i)) for i in ids}
        side = {i: head_side(page, i) for i in ids}
        check(len(ids) == 3 and any(side.values()), f"вертушки и куда они смотрят: {side}")
        shot(page, "turners")
        gone, flips, flew, blind, unseen = set(), 0, 0, 0, 0
        first = dict(side)
        for _ in range(300):
            live = [i for i in ids if i not in gone]
            if not live:
                break
            # сперва соседи вертушек, потом сами вертушки, потом остальные
            go = page.evaluate("BT.App.game.ribbons.filter(r => !r.gone && BT.App.game.probe(r.i).type === 'go').map(r => r.i)")
            pick = next((i for i in go if i not in live and any(i in near[t] for t in live)), None)
            turner = next((t for t in go if t in live and near[t] & gone), None)
            if turner is not None and (pick is None or len(near[turner] & gone) % 2):
                idle(page)
                see = head_side(page, turner)
                m = page.evaluate(AIM, [turner, False]) if see else None
                if see and m:
                    page.evaluate("i => { window.rec = Eyes.flight(i); }", turner)
                    page.touchscreen.tap(m["x"], m["y"])
                    fly = page.evaluate("window.rec")
                    if not check(page.evaluate("i => BT.App.game.ribbons[i].gone", turner), f"касание снимает вертушку {turner}"):
                        return
                    if fly["side"]:
                        flew += 1
                        check(fly["side"] == see, f"вертушка {turner} смотрела на {see}, улетела на {fly['side']} {fly['most']}")
                    else:
                        unseen += 1
                elif not tap_ribbon(page, turner, "вертушка"):
                    return
                gone.add(turner)
                turned_ = [t for t in live if t != turner and turner in near[t]]
            else:
                i = pick if pick is not None else next((i for i in go if i not in live), go[0] if go else None)
                if i is None:
                    check(False, f"застряли: вертушки {live} остались, снять нечего")
                    return
                if not tap_ribbon(page, i, "сосед"):
                    return
                gone.add(i)
                turned_ = [t for t in live if t != i and i in near[t]]
            for t in turned_:
                now = head_side(page, t)
                want = None if first[t] is None else first[t] if len(near[t] & gone) % 2 == 0 else {"start": "end", "end": "start"}[first[t]]
                if now is None or want is None:
                    blind += 1
                elif now == want:
                    flips += 1
                else:
                    check(False, f"вертушка {t}: ушло соседей {len(near[t] & gone)}, должна смотреть на {want}, а на экране {now}")
        check(flips >= 3, f"вертушка на экране поворачивается при уходе каждой соседки: {flips} раз" + (f", не разглядеть {blind}" if blind else ""))
        check(flew >= 1, f"полёт вертушки виден на экране: {flew}" + (f", не разглядеть {unseen}" if unseen else ""))
    work.__name__ = "turners_" + seed
    return work


def turner_kept(page):
    """Вертушка после перезагрузки смотрит туда же."""
    page.evaluate(EYES)
    n = page.evaluate("() => { for (let n = 61; n < 100; n++) if (BT.levelAt(n).ribbons.some(r => r.k === 't')) return n; return 0; }")
    if not check(n, f"первый подарок с вертушкой: {n}"):
        return
    start(page, n)
    ids = page.evaluate(KINDS, "t")
    for _ in range(12):
        near = {i: page.evaluate("i => [Eyes.near(i).filter(j => BT.App.game.ribbons[j].gone).length, BT.App.game.ribbons[i].gone]", i) for i in ids}
        if any(k % 2 and not g for k, g in near.values()):
            break
        i = page.evaluate("ids => { const g = BT.App.game, go = g.ribbons.filter(r => !r.gone && !ids.includes(r.i) && g.probe(r.i).type === 'go'), by = go.find(r => ids.some(t => Eyes.near(t).includes(r.i))); return (by || go[0]).i; }", ids)
        if not tap_ribbon(page, i, "сосед"):
            return
    was = {i: head_side(page, i) for i, (_, g) in near.items() if not g}
    load(page)
    page.evaluate(EYES)
    page.evaluate("n => { BT.App.start(BT.levelAt(n)); }", n)
    page.wait_for_timeout(LOCK)
    now = {i: head_side(page, i) for i in was}
    check(was == now and any(was.values()), f"подарок {n} после перезагрузки: вертушки смотрят туда же: {was}" + ("" if was == now else f" -> {now}"))


def any_order(page):
    """Подарки 61-70 в случайном порядке снятий: ход есть всегда."""
    bad = page.evaluate("""() => { const bad = [];
      for (let n = 61; n <= 70; n++) for (let k = 0; k < 60; k++) { const g = new BT.Engine.Game(BT.levelAt(n));
        for (;;) { const go = g.ribbons.filter(r => !r.gone && g.probe(r.i).type === 'go'); if (!go.length) break; g.tap(go[Math.floor(Math.random() * go.length)].i); }
        if (!g.won) { bad.push([n, g.left]); break; } }
      return bad; }""")
    check(not bad, "подарки 61-70: 600 случайных прохождений, тупиков нет" + (f", кроме {bad}" if bad else ""))
    has = page.evaluate("[61, 62, 63, 64, 65, 66, 67, 68, 69, 70].map(n => BT.levelAt(n).ribbons.map(r => r.k).filter(k => k === 'l' || k === 't').join(''))")
    check(any("l" in x for x in has) and any("t" in x for x in has), f"замки и вертушки в них есть: {has}")


def aim_all(page):
    """Подсказка поворачивает фигуру так, что стрелку хорошо видно и пальцем не задеть соседку: все подарки 1-70 подряд."""
    r = page.evaluate("""() => { const bad = []; let all = 0;
      for (let id = 1; id <= 70; id++) { BT.App.start(BT.levelAt(id), null, true);
        const g = BT.App.game, v = BT.App.view, ok = (x, y) => x > 6 && x < innerWidth - 6 && y > BT.App.lay.top - 8 && y < BT.App.lay.bottom + 8;
        for (let more = true; more;) { more = false; for (const r of g.ribbons) if (!r.gone && g.probe(r.i).type === 'go') {
          all++; BT.App.look(r.i);
          if (!v.spot(r.i, ok, true)) bad.push(`подарок ${id}, стрелка ${r.i} ${BT.App.spot(r.i) ? 'видна краешком' : 'не видна'}`);
          g.tap(r.i); more = true; } } }
      return { all, bad }; }""")
    check(r["all"] > 1000 and not r["bad"], f"поворот к стрелке по подсказке, {r['all']} шт." + (f": плохо у {len(r['bad'])}: {r['bad'][:5]}" if r["bad"] else ": все видны"))


def span(first, last):
    def work(page):
        levels(page, first, last)
    work.__name__ = f"levels_{first}_{last}"
    return work


PARTS = {
    "ui1": [menu, saving, screens, daily, note, music],
    "ui2": [lives, lost_touch, rest, small],
    "ui3": [swipes, six_sides, jitter, in_flight, pinch],
    "ui4": [angles, fps],
    "ui5": greet,  # сами открывают телефоны: им нужны разные даты и сохранения
    "ui6": [figure(3), notch, figure(50), room],
    "ui7": quick,
    "ui8": [hints],
    "ui9": phones((stay, dict(save=saved(20))), (afresh, dict(save=saved(7))), (six, dict(save=saved(62)))),
    "ui10": phones((first_gift, dict(save=saved(), extra=COPIED)), (open_gift, dict(save=saved(5))), (over_greet, dict(save=SEEN, day="2026-12-31", intro=False)), (pasting, dict(save=saved(), extra=AS_APP))),
    "ui11": phones((month, dict(save=saved(0, DAYS["old"]), day=DAYS["today"])), (rare, dict(save=saved(0, DAYS["old"] + [DAYS["past"], DAYS["today"]]), day=DAYS["today"]))),
    "ui12": phones((furnish, dict(save=saved(60))), (name_shelf, dict(save=saved()))),
    "ui13": phones((locks, dict(save=saved(60))), (turners("v3"), dict(save=saved(60))), (turners("v5"), dict(save=saved(60))), (turner_kept, dict(save=saved(60))), (any_order, {})),
    "ui14": phones((span(61, 65), dict(save=saved(60))), (aim_all, dict(save=saved(70)))),
    "ui15": phones((span(66, 70), dict(save=saved(65)))),
    "ui16": phones((moving, dict(save=RICH, extra=COPIED)), (alien, dict(save=saved(5)))),
}


def session(br, p, url, work, install=False, day=DAY, save=USUAL, intro=True, extra=None):
    """Чистый телефон: своё хранилище, свой день, свои перехватчики ошибок. intro=False: окна на входе не закрывать. extra: свой код до загрузки."""
    kept = {"cookies": [], "origins": [{"origin": url.rsplit("/", 1)[0], "localStorage": [
        {"name": "bantik-v1", "value": json.dumps(save)}]}]} if save else None
    ctx = br.new_context(**p.devices["iPhone 13"], locale="ru-RU", storage_state=kept)
    ctx.set_default_timeout(10000)
    page = ctx.new_page()
    listen(page)
    page.add_init_script(CLOCK % json.dumps(day))
    page.add_init_script(HELPERS)
    if extra:
        page.add_init_script(extra)
    try:
        load(page, url)
        if install:
            check(on(page, "install"), "на iPhone при первом входе есть подсказка про иконку")
            shot(page, "01-install")
        if intro:
            close_intro(page)
        work(page)
    except Exception as e:
        check(False, f"проверка оборвалась: {short(e)}")
    finally:
        ctx.close()


def run_part(page, name):
    for step in PARTS[name]:
        try:
            step(page)
        except Exception as e:  # остальные проверки части всё равно пройдут
            check(False, f"{name}, {step.__name__}: {short(e)}")


def main(arg):
    url = serve()
    with sync_playwright() as p:
        br = p.webkit.launch()
        if arg.startswith("ui"):
            for name in PARTS if arg == "ui" else [arg]:
                t0 = time.time()
                print(name, flush=True)
                if callable(PARTS[name]):
                    PARTS[name](br, p, url)
                else:
                    session(br, p, url, lambda page: run_part(page, name), install=name == "ui1")
                print(f"  {name}: {time.time() - t0:.0f} с")
        else:
            first, last = [int(x) for x in (arg.split("-") * 2)[:2]]
            session(br, p, url, lambda page: levels(page, first, last))
        br.close()


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "ui"
    if what != "ui" and what not in PARTS and not what.replace("-", "").isdigit():
        sys.exit("Запуск: play.py N-M | ui | " + " | ".join(PARTS))
    try:
        main(what)
    except Exception as e:
        check(False, f"бот не запустился: {short(e)}")
    sys.exit(finish())
