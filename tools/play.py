# Бот играет в «Бантик» на объёмной коробке настоящими касаниями в движке Safari (WebKit), экран как у iPhone 13.
# python -X utf8 tools/play.py 1-15    пройти уровни с 1 по 15 (диапазоны можно пускать одновременно)
# python -X utf8 tools/play.py ui      все проверки экранов подряд
# python -X utf8 tools/play.py ui1     одна часть, их можно пускать одновременно:
#   ui1 меню и сохранение, ui2 жизни и правила, ui3 вращение и жесты, ui4 частота кадров, снимки
#   ui5 поздравление по датам, ui6 фигуры и касания в выемках,
#   ui7 старое сохранение, быстрые снятия и эффекты, ui8 подарок 70 одними подсказками
#   ui9 продолжение с того же места, ui10 письма, ui11 календарь и редкая фигура, ui12 комната,
#   ui13 замки и вертушки, ui14 подарки 61-65, ui15 подарки 66-70, ui16 перенос прогресса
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


def figure(n):
    def work(page):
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
    work.__name__ = f"figure_{n}"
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
                c = page.evaluate("(Bot.log.launch[0] || [])[5]")
                check(c is not None and c <= 1, f"после ошибки серия начинается заново: combo {c}")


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


PARTS = {
    "ui1": [menu, saving, screens, daily, note, music],
    "ui2": [lives, lost_touch, rest, small],
    "ui3": [swipes, six_sides, jitter, in_flight, pinch],
    "ui4": [angles, fps],
    "ui5": greet,  # сами открывают телефоны: им нужны разные даты и сохранения
    "ui6": [figure(3), notch, figure(50), room],
    "ui7": quick,
    "ui8": [hints],
}


def session(br, p, url, work, install=False, day=DAY, save=USUAL, intro=True):
    """Чистый телефон: своё хранилище, свой день, свои перехватчики ошибок. intro=False: окна на входе не закрывать."""
    kept = {"cookies": [], "origins": [{"origin": url.rsplit("/", 1)[0], "localStorage": [
        {"name": "bantik-v1", "value": json.dumps(save)}]}]} if save else None
    ctx = br.new_context(**p.devices["iPhone 13"], locale="ru-RU", storage_state=kept)
    ctx.set_default_timeout(10000)
    page = ctx.new_page()
    listen(page)
    page.add_init_script(CLOCK % json.dumps(day))
    page.add_init_script(HELPERS)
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
