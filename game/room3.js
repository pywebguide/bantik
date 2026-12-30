// Комната Ларисы. x и z отсчитываются от дальнего угла пола.
(function (root) {
  "use strict";
  const BT = root.BT = root.BT || {};
  const N = 60, STEP = 3;
  const sofa = [1, 17, 16, 34], desk = [31, 1, 23, 17], tableY = 22;
  const name = ["letter_l", "letter_a", "letter_r", "letter_i", "letter_s", "letter_a"];
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const point = (x, z, h = 0) => [(x - z) * STEP, (x + z) * STEP / 2 - h];
  const overlap = ([x,z,w,d], [a,b,c,e]) => x < a+c && x+w > a && z < b+e && z+d > b;
  const inside = ([x,z,w,d], [a,b,c,e]) => x >= a && x+w <= a+c && z >= b && z+d <= b+e;
  const center = ([x,z,w,d], h) => point(x + w/2, z + d/2, h);
  const lit = it => it.id === "lamp" || it.id === "candle";

  function path(g, pts, fill, stroke, width = 1) {
    g.beginPath();
    pts.forEach(([x,y], i) => i ? g.lineTo(x,y) : g.moveTo(x,y));
    if (fill) { g.closePath(); g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
  }
  function oval(g, x, y, rx, ry, fill) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    g.fillStyle = fill; g.fill();
  }
  function glow(g, x, y, r, color) {
    const t = g.createRadialGradient(x,y,0,x,y,r);
    t.addColorStop(0,color); t.addColorStop(1,"rgba(255,202,103,0)");
    oval(g,x,y,r,r,t);
  }
  function tile(g, [x,z,w,d], h, fill, stroke) {
    path(g,[point(x,z,h),point(x+w,z,h),point(x+w,z+d,h),point(x,z+d,h)],fill,stroke);
  }
  function plank(g, [x,z,w,d], h, thick, top, left, right) {
    const a = point(x,z+d,h), b = point(x+w,z+d,h), c = point(x+w,z,h);
    const low = ([u,v]) => [u,v+thick];
    path(g,[a,b,low(b),low(a)], left);
    path(g,[b,c,low(c),low(b)], right);
    tile(g,[x,z,w,d],h,top);
  }
  function canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.ceil(w); c.height = Math.ceil(h);
    return c;
  }
  function cube() {
    const c = canvas(100,100), g = c.getContext("2d");
    g.translate(50,2);
    plank(g,[0,0,16,16],0,48,"#ffebb9","#d46270","#ad354f");
    return c;
  }
  function describe(item) {
    const api = BT.Things;
    const model = item.shape ? api?.figure?.(item.shape) : api?.get?.(item.id);
    const wall = model?.on === "wall";
    // Клетка вещицы мельче клетки пола: чашка не должна быть с диван, а торшеру и кактусу можно побольше.
    const k = wall ? 1 : model?.on === "floor" ? .8 : .7;
    const [a,b,c] = (model?.size || [8,8,8]).map(n => Math.ceil(n*k));
    return { ...item, title: item.title || item.name || item.id,
      key: item.shape || item.id, art: item.shape ? "shape:" + item.shape : item.id, modeled: !!model, a, b, c, wall, top: model?.on === "top" };
  }

  // На стенах x идёт по левой, затем по правой стене, z — высота нижнего края.
  function footprint(it, [x,z,t]) {
    if (it.wall) return [x,z,Math.max(14,it.a,it.c),Math.max(14,it.b)];
    return t % 2 ? [x,z,it.c,it.a] : [x,z,it.a,it.c];
  }
  function support(it, rect) {
    return it.top && inside(rect,desk) ? tableY : 0;
  }
  function fits(it, pos, placed) {
    const r = footprint(it,pos), [x,z,w,d] = r;
    if (it.wall) {
      const u = x >= N ? x - N : x;
      if (x < 0 || x >= 2*N || u+w > N || z < 5 || z+d > 26) return false;
      if (x < N && u < 45 && u+w > 15) return false;
    } else if (!inside(r,[0,0,N,N]) || overlap(r,sofa) || (overlap(r,desk) && !support(it,r))) {
      return false;
    }
    for (const [other,p] of placed) {
      if (it !== other && it.wall === other.wall && overlap(r,footprint(other,p))) return false;
    }
    return true;
  }
  function fromSave(items, saved) {
    const placed = new Map();
    for (const it of items) {
      if (!it.got || !saved || !Object.prototype.hasOwnProperty.call(saved,it.id)) continue;
      const p = saved[it.id];
      if (Array.isArray(p) && p.length === 3 && Array.from(p).every(Number.isSafeInteger) &&
          p[2] >= 0 && p[2] < 4 && fits(it,p,placed)) placed.set(it,p.slice());
    }
    return placed;
  }

  function grad(g, y0, y1, a, b) {
    const c = g.createLinearGradient(0,y0,0,y1);
    c.addColorStop(0,a); c.addColorStop(1,b);
    return c;
  }
  function rect(g,x,y,w,h,color) {
    g.fillStyle = color; g.fillRect(x,y,w,h);
  }
  function star(g,x,y,r,color) {
    path(g,[[x,y-r],[x+r*.23,y-r*.22],[x+r*.78,y],[x+r*.23,y+r*.22],
      [x,y+r],[x-r*.23,y+r*.22],[x-r*.78,y],[x-r*.23,y-r*.22]],color);
  }

  function windowView(g,H,now) {
    const hour = now.getHours(), month = now.getMonth();
    const night = hour < 6 || hour >= 21, snow = month === 11 || month < 2;
    const dusk = !night && (hour < 9 || hour >= 17);
    const sky = night ? ["#373769","#ac9ecf"] : dusk ? ["#ad99d6","#ffbf91"] : ["#75b6df","#ffe9d2"];
    g.save();
    g.translate(49,25-H);
    const h = H-72;
    rect(g,-6,-4,94,h+15,"#90639344");
    rect(g,-4,-4,90,h+9,"#fff4dd");
    rect(g,-1,-1,84,h+3,"#b17a76");
    rect(g,1,1,80,h-1,grad(g,1,h,...sky));
    glow(g,23,20,22,night ? "#fffbd190" : "#fff3aaef");
    oval(g,23,20,9,9,night ? "#fffbe2" : "#fff4b7");
    if (night) oval(g,19,17,7,7,grad(g,1,h,...sky));
    else {
      for (let i=0; i<4; i++) oval(g,47+8*i,20-(i%3)*2,7,4,"#fffefa9c");
    }
    path(g,[[1,h-24],[17,h-39],[32,h-25],[52,h-37],[81,h-18],[81,h],[1,h]],"#898ac0");
    path(g,[[1,h-15],[34,h-28],[57,h-17],[81,h-29],[81,h],[1,h]],"#636598");
    for (const [x,y] of [[25,h-19],[50,h-12]]) {
      rect(g,x-8,y,16,12,"#ad6466");
      rect(g,x+3,y-9,3,9,"#896074");
      path(g,[[x-11,y],[x,y-9],[x+11,y]],snow ? "#fff6ee" : "#774968");
      for (const dx of [-5,2]) rect(g,x+dx,y+3,3,4,"#ffdf8b");
    }
    for (const [x,y,k] of [[12,h-34,10],[66,h-46,14],[57,h-33,9],[36,h-18,7],[73,h-23,8]]) {
      for (let i=0; i<3; i++) {
        const a=y+i*k*.57, w=k*(.39+.1*i);
        path(g,[[x-w,a+k],[x,a],[x+w,a+k]],i%2 ? "#31597a" : "#407486");
        if (snow) path(g,[[x-w*.68,a+k*.73],[x,a],[x+w*.68,a+k*.73],[x,a+k*.53]],"#f0edff");
      }
    }
    path(g,[[1,h-7],[24,h-10],[52,h-4],[81,h-9],[81,h],[1,h]],snow ? "#f1f1ff" : "#759789");
    for (let i=0; i<(snow ? 46 : night ? 13 : 0); i++) {
      const x = 5+(i*29)%73, y = 4+((i*43+7)%Math.floor(snow ? h-7 : h-44));
      if (snow) oval(g,x,y,i%3 ? .8 : 1.35,i%3 ? .8 : 1.35,"#ffffffdb");
      else star(g,x,y,i%3 ? 1.5 : 2.6,"#fffce4");
    }
    rect(g,39,0,4,h,"#fff1dc"); rect(g,0,h*.43,82,3,"#fff1dc");
    rect(g,39,0,1,h,"#d5a095");
    rect(g,-9,h+3,100,6,"#aa726a"); rect(g,-10,h,102,4,"#ffe6c7");
    for (const side of [0,1]) {
      g.save();
      if (side) { g.translate(82,0); g.scale(-1,1); }
      path(g,[[-7,-5],[15,-5],[11,h*.27],[3,h*.65],[9,h-2],[1,h],[-9,h-2],[-6,h*.56]],
        grad(g,0,h,"#eeaabd","#b85d88"));
      path(g,[[6,-3],[4,h*.25],[-2,h*.65],[2,h-3]],null,"#ffd7d8",2);
      path(g,[[-8,h*.63],[4,h*.66]],null,"#ffe196",3);
      g.restore();
    }
    for (const dx of [-7,0,6]) {
      path(g,[[63,h-3],[63+dx,h-13+Math.abs(dx)*.6]],null,"#396c5d",1.5);
      oval(g,63+dx,h-14+Math.abs(dx)*.6,3,4,"#62a085");
      oval(g,63+dx,h-18+Math.abs(dx)*.6,2,2,"#fad086");
    }
    path(g,[[56,h-7],[70,h-7],[68,h+1],[58,h+1]],"#ac4f56");
    rect(g,55,h-8,16,3,"#f68e78");
    rect(g,-12,-7,106,3,"#915966");
    for (const x of [-12,94]) oval(g,x,-5,3,3,"#ecc070");
    g.restore();
  }

  function shelf(g,H,letters,picture) {
    const y = 58-H;
    rect(g,10,y+2,164,11,"#8d618d38");
    for (const x of [24,152]) path(g,[[x,y+6],[x+9,y+6],[x,y+15]],"#a0675d");
    rect(g,9,y+1,164,6,"#c7846b");
    path(g,[[9,y+2],[173,y+2],[168,y-3],[4,y-3]],"#ffe4bc");
    rect(g,9,y+1,164,2,"#fff2d7");
    g.textAlign = "center"; g.font = "bold 23px Georgia, serif";
    for (let i=0; i<6; i++) {
      const x = 24+26*i, it = letters[i];
      if (it?.got && it.modeled && BT.Things?.sprite) {
        const c = picture(it,50,0);
        g.save();
        g.translate(x,y); g.transform(1,-.5,0,1,0,0);
        g.drawImage(c,-15,-27,30,30);
        g.restore();
      } else {
        if (it?.got) {
          g.fillStyle = "#913358";
          g.fillText("ЛАРИСА"[i],x-1,y-1);
          g.fillText("ЛАРИСА"[i],x-2,y-2);
        }
        g.fillStyle = it?.got ? "#db5476" : "#7c4f8d35";
        g.fillText("ЛАРИСА"[i],x,y-4);
      }
    }
  }

  function ribbon(g,H) {
    g.save();
    g.translate(60,-(H-48)/2);
    path(g,[[-16,-10],[0,-27],[16,-10]],null,"#976e78",1);
    oval(g,0,-27,1.7,1.7,"#c7850f");
    oval(g,1,3,22,21,"#875e883d");
    for (const [r,c] of [[22,"#ab6c52"],[20,"#f7cc85"],[18,"#fff3d8"]]) oval(g,0,0,r,r,c);
    for (const sign of [-1,1]) {
      g.save(); g.scale(sign,1);
      path(g,[[0,-1],[5,-1],[10,12],[6,10],[4,13]],"#b03c58");
      path(g,[[0,-2],[10,-10],[13,-8],[13,1],[9,4],[0,0]],"#d45968");
      path(g,[[2,-1],[11,-5],[10,1]],"#a72e49");
      g.restore();
    }
    oval(g,0,-1,3.5,4,"#ed837e");
    g.restore();
  }

  function room(g,H,letters,picture,now,freeWall) {
    for (const [x,y,r] of [[-133,-H+23,6],[113,-H+8,5],[147,-H+40,3],
      [-153,146,4],[134,159,6],[-103,172,2.5]]) star(g,x,y,r,"#cb8e39a3");
    oval(g,0,112,158,60,"#80568219");
    path(g,[[-180,98],[0,190],[180,98],[145,131],[0,200],[-145,130]],"#88568424");
    for (const side of [-1,1]) {
      g.save();
      g.transform(side,.5,0,1,0,0);
      rect(g,0,-H,180,H,grad(g,-H,0,side<0 ? "#d4bfeb" : "#f4e3fa",side<0 ? "#b8a0d1" : "#d4bfeb"));
      for (let x=4; x<180; x+=12) {
        rect(g,x,-H,3,H,"#ffffff21");
        for (let y=24-H+(x%24 > 10 ? 0 : 7); y<-8; y+=19) star(g,x+6,y,1.7,"#fffcf590");
      }
      rect(g,0,-H-2,182,5,"#b596c9");
      rect(g,0,2-H,180,2,"#fff1e5");
      rect(g,0,-9,180,9,"#bb89a1"); rect(g,0,-9,180,2,"#fff0d2");
      rect(g,178,-H+1,4,H,"#bd96bc");
      path(g,[[0,-H-5],[179,-H-5],[184,-H-2],[0,-H+1]],"#fff0df");
      if (side < 0) windowView(g,H,now);
      else {
        shelf(g,H,letters,picture);
        if (freeWall) ribbon(g,H);
      }
      const line = [];
      for (let i=0; i<=32; i++) line.push([i*5.6,5-H+10*Math.abs(Math.sin(i*Math.PI/16))]);
      path(g,line,null,"#916070",1.35);
      for (let i=1; i<32; i+=3) {
        const [x,y] = line[i];
        rect(g,x-.9,y,1.8,4,"#af754e");
        glow(g,x,y+5,10,"#ffdc7feb");
        oval(g,x,y+5,2.4,3.1,i%2 ? "#fffcd8" : "#ffb76b");
      }
      g.restore();
    }
    plank(g,[0,0,N,N],0,11,"#f8d8b9","#d39685","#b57172");
    for (let z=0; z<N; z+=4) {
      tile(g,[0,z,N,4],0,z%8 ? "#eab99459" : "#fff5d944","#c0847652");
      for (let x=(z*5)%17+2; x<N; x+=18) path(g,[point(x,z),point(x,z+4)],null,"#b1766942",.7);
    }
    path(g,[[-180,91],[0,181],[180,91]],null,"#fff2cc",2);
    rug(g);
  }

  function rug(g) {
    g.save();
    g.translate(0,101); g.scale(.98,.49);
    for (let i=0; i<60; i++) {
      g.rotate(Math.PI/30);
      oval(g,101,0,7,5,"#fff2d9");
    }
    for (const [r,c] of [[103,"#985672"],[101,"#ce7582"],[96,"#ffd5b2"],[93,"#b35773"],
      [82,"#fee2bd"],[80,"#cc7481"],[76,"#e29497"],[43,"#f5b4a2"],[40,"#dd858e"]]) oval(g,0,0,r,r,c);
    for (let i=0; i<32; i++) {
      g.rotate(Math.PI/16);
      star(g,88,0,5,"#ffdfab");
      if (i%2) path(g,[[53,-5],[68,0],[53,5],[59,0]],"#fac1a9");
    }
    for (let i=0; i<8; i++) {
      g.rotate(Math.PI/4);
      oval(g,20,0,13,6,"#ffdcba");
    }
    oval(g,0,0,9,9,"#a84b6b"); oval(g,0,0,6,6,"#ffe6b3");
    g.restore();
  }

  function furniture(g, r) {
    const couch = r === sofa, [x,z,w,d] = r;
    tile(g,[x-.7,z,w+2,d+2],0,"#74284127");
    for (const a of [x+1,x+w-3]) for (const b of [z+1,z+d-3]) {
      const h = couch ? 8 : 19;
      plank(g,[a,b,2,2],h,h,"#ad7352","#ac6251","#86484a");
      plank(g,[a,b,2,2],4,2,"#f8d191","#eab361","#c08355");
    }
    if (!couch) {
      plank(g,[x+1,z+1,w-2,d-2],18,8,"#dea07c","#cf815b","#a85a4c");
      plank(g,desk,tableY,5,"#ffe1af","#e4a16b","#bb694f");
      tile(g,[x+1,z+1,w-2,d-2],tableY,"#ffdda4","#edb477");
      const [u,v] = point(x+w/2,z+d-1,13);
      oval(g,u,v,3,2.7,"#904c3d"); oval(g,u,v-1,2.4,2,"#ffda85");
      return;
    }
    // Спинка и подушки повернуты вдоль левой стены.
    plank(g,sofa,16,10,"#ba657b","#99486a","#bf627b");
    plank(g,[x,z,4,d],48,34,"#ffc4bd","#b95272","#d77d90");
    for (let i=0; i<2; i++) {
      plank(g,[x+3,z+2+i*15,3,14.7],46,24,"#ffbdb6","#c2627b","#ed98a1");
      plank(g,[x+5,z+2+i*15,11,14.7],22,7,"#ffbdb4","#e8848b","#de7b8c");
      const [u,v] = point(x+6,z+9+i*15,34);
      oval(g,u,v,1.8,1.8,"#bd657f"); oval(g,u,v+1,1.4,.8,"#ffd3c6");
    }
    for (const b of [z,z+d-3]) {
      plank(g,[x+3,b,13,3],30,17,"#ffb9b3","#dd7c8b","#cb6882");
      plank(g,[x+3,b,13,3],31,3,"#ffccc2","#f8a3a1","#ea929a");
    }
    for (const [b,color,trim,angle] of [[z+7,"#689b94","#407675",-.21],[z+24,"#f5bc61","#dd8953",.18]]) {
      const [u,v] = point(x+9,b,33);
      g.save(); g.translate(u,v); g.transform(1,-.5,0,1,0,0); g.rotate(angle);
      path(g,[[-14,-10],[-12,-13],[0,-11],[12,-13],[15,-4],[13,12],[-8,14],[-14,9]],trim);
      path(g,[[-12,-13],[-2,-11],[10,-13],[12,0],[11,11],[-1,10],[-11,11],[-10,0]],color);
      star(g,0,0,8,"#fff1d8");
      g.restore();
    }
  }

  function reaction(g,s,t) {
    const { x,y,w,h,it } = s;
    g.save();
    g.translate(x,y-h*.54);
    g.globalAlpha = Math.min(1,(1-t)*3);
    if (it.id === "snowglobe") {
      for (let i=0; i<21; i++) {
        const a = i*2.4+t*4, r = w*(.09+(i%5)*.042);
        oval(g,Math.sin(a)*r,Math.cos(a)*r+h*(t-.6)*.13,1.4,1.4,"#fffef9");
      }
    } else if (it.id === "radio") {
      for (let i=0; i<3; i++) {
        const a = (t+i*.3)%1, u = w*(.1+.16*i)+4*Math.sin(5*a), v = -h*(.3+.5*a);
        path(g,[[u,v],[u,v-9],[u+5,v-7]],null,"#924161",1.8);
        oval(g,u-2,v,3.3,2.2,"#924161");
      }
    } else if (it.id === "bell") {
      for (const side of [-1,1]) for (let i=0; i<2; i++) {
        const d = side*(w*.38+6*i+Math.sin(t*20)*3);
        path(g,[[d,-9],[d+side*3,0],[d,9]],null,"#b46216",2);
      }
    } else {
      for (let i=0; i<5; i++) {
        const a = i*2.4+t;
        star(g,Math.cos(a)*w*.46,Math.sin(a)*h*.25-h*.35,3+4*Math.abs(Math.sin(i+t*6)),"#fffde4");
      }
    }
    g.restore();
  }

  function mount(box, { things = [], layout, onChange } = {}) {
    const letters = Array(6).fill(null), items = [], trayItems = [];
    const seen = new Set();
    for (const item of things) {
      if (!item || typeof item.id !== "string" || seen.has(item.id)) continue;
      seen.add(item.id);
      const it = describe(item);
      const slot = name.findIndex((key,i) => key === it.key && !letters[i]);
      if (slot >= 0) letters[slot] = it;
      else items.push(it);
      if (slot < 0 || !it.got) trayItems.push(it);
    }
    const placed = fromSave(items,layout);
    function el(parent, tag, cls, text) {
      const e = document.createElement(tag);
      e.className = cls;
      if (text) e.textContent = text;
      if (tag === "button") e.type = "button";
      parent.appendChild(e);
      return e;
    }
    const host = el(box,"div","r3");
    const board = el(host,"div","r3-board");
    const screen = el(board,"canvas","r3-scene");
    screen.setAttribute("aria-label","Комната Ларисы");
    const dock = el(host,"div","r3-dock");
    const guide = el(dock,"p","r3-guide");
    guide.setAttribute("role","status");
    const rail = el(dock,"div","r3-rail");
    const prev = el(rail,"button","r3-step","‹");
    prev.setAttribute("aria-label","Предыдущие подарки");
    const tray = el(rail,"div","r3-tray");
    const next = el(rail,"button","r3-step","›");
    next.setAttribute("aria-label","Следующие подарки");
    const panel = el(host,"div","r3-card");
    const dismiss = el(panel,"button","icon-button r3-dismiss","×");
    dismiss.setAttribute("aria-label","Закрыть подпись");
    const title = el(panel,"h2","r3-title"), desc = el(panel,"p","r3-text");
    const actions = el(panel,"div","pair r3-actions");
    const turn = el(actions,"button","primary","Повернуть");
    const remove = el(actions,"button","r3-put-away","Убрать");
    panel.hidden = true;

    const reduced = root.matchMedia?.("(prefers-reduced-motion: reduce)");
    const cleanups = [];
    function listen(node, event, fn) {
      node.addEventListener(event,fn);
      cleanups.push(() => node.removeEventListener(event,fn));
    }
    // Отдельно храним оболочку комнаты и всё, что не движется во время жеста.
    const bg = canvas(1,1), scene = canvas(1,1), dummy = cube();
    const ctx = screen.getContext("2d"), buttons = new Map();
    let scale, ox, oy, H, ratio, hits = [], selected, gesture, preview, effect;
    let closed = false, timer, frame = 0, queue = [], painting = 0;
    function picture(it, px, t) {
      return BT.Things?.sprite?.(it.art, Math.ceil(px*ratio), t) || dummy;
    }
    function paintIcon(it, button) {
      const icon = button.firstChild, size = Math.ceil(56*ratio);
      icon.width = icon.height = size;
      const g = icon.getContext("2d"), pic = picture(it,56,0);
      const k = size / Math.max(pic.width,pic.height);
      g.drawImage(pic,(size-pic.width*k)/2,(size-pic.height*k)/2,pic.width*k,pic.height*k);
      if (!it.got) {
        g.globalCompositeOperation = "source-in";
        g.fillStyle = "#baabc8"; g.fillRect(0,0,size,size);
      }
    }
    // Видимые картинки лотка сразу, остальные по две за кадр, чтобы комната открывалась быстро.
    function paintSome(n) {
      if (closed) return;
      for (const [button,it] of queue.splice(0,n)) paintIcon(it,button);
      root.cancelAnimationFrame(painting);
      if (queue.length) painting = root.requestAnimationFrame(() => paintSome(2));
    }
    function hint() {
      if (trayItems.every(it => !it.got || placed.has(it))) {
        guide.textContent = placed.size ? "Коснись вещицы, чтобы узнать её историю" : "Здесь будут твои находки";
      } else guide.textContent = "Перетащи вещицу в комнату или коснись её";
    }
    function updateTray() {
      for (const [button,it] of buttons) button.hidden = placed.has(it);
      empty.hidden = trayItems.some(it => !placed.has(it));
      prev.hidden = next.hidden = !empty.hidden;
      hint();
    }
    for (const [i,it] of trayItems.entries()) {
      const b = el(tray,"button","r3-item");
      b.disabled = !it.got;
      el(b,"canvas","r3-icon");
      el(b,"span","r3-label",it.got ? it.title : it.hint || "Подарок " + (it.level || i+1));
      buttons.set(b,it);
    }
    const empty = el(tray,"p","r3-empty",items.length ? "Все вещицы на своих местах" : "Пока здесь тихо");
    function transform(g) {
      g.setTransform(scale*ratio,0,0,scale*ratio,ox*ratio,oy*ratio);
      g.lineJoin = g.lineCap = "round";
    }
    function background() {
      const g = bg.getContext("2d");
      g.setTransform(1,0,0,1,0,0);
      g.clearRect(0,0,bg.width,bg.height);
      transform(g);
      const now = new Date();
      room(g,H,letters,picture,now,!items.some(it => it.wall));
      root.clearTimeout(timer);
      timer = root.setTimeout(() => {
        if (!closed) { background(); compose(); }
      }, 3600000 - (now.getMinutes()*60 + now.getSeconds())*1000);
    }
    function sprite(it,p) {
      const r = footprint(it,p), [x,z,w,d] = r, h0 = support(it,r);
      const u = (x % N + w/2)*STEP;
      const [cx,cy] = it.wall ? [x < N ? -u : u, u/2-z*STEP] : center(r,h0);
      const extent = it.wall ? 43 : Math.max((w+d)*STEP, it.b*3.6+(w+d)*1.5);
      const size = Math.max(extent,44/scale);
      const moving = gesture?.drag && gesture.it === it;
      const pic = moving && gesture.pic || picture(it,size*scale,p[2]);
      const k = size/Math.max(pic.width,pic.height);
      const w1 = pic.width*k, h1 = pic.height*k;
      // Рисунок самой вещицы может занимать лишь часть квадратного холста.
      const foot = pic.foot ? pic.foot[1]*k : h1-Math.min(h1*.29,(w+d)*.75);
      const depth = it.wall ? -1 : h0 ? desk[0]+desk[1]+(desk[2]+desk[3])/2+.01 : x+z+(w+d)/2;
      return { it, r, pic, x:cx, y:it.wall ? cy : cy+h1-foot, w:w1, h:h1, depth, h0 };
    }
    function drawItem(g,s) {
      const { x,y,w,h,it } = s;
      if (it.wall) oval(g,x,y-h*.45,w*.52,h*.49,"#60275319");
      else {
        const [a,b] = center(s.r,s.h0);
        oval(g,a,b+1,w*.47,Math.min(h*.19,w*.23),"#5c324224");
        oval(g,a,b,w*.32,Math.min(h*.11,w*.15),"#58223128");
      }
      if (lit(it)) glow(g,x,y-h*.72,Math.max(w,h)*.84,"#fff182a0");
      g.drawImage(s.pic,x-w/2,y-h,w,h);
      if (lit(it)) glow(g,x,y-h*.76,h*.47,"#ffe38260");
    }
    function compose() {
      const g = scene.getContext("2d");
      g.setTransform(1,0,0,1,0,0);
      g.clearRect(0,0,scene.width,scene.height);
      g.drawImage(bg,0,0);
      transform(g);
      const moving = gesture?.drag ? gesture.it : null;
      const layers = [sofa,desk].map(r => ({ r,depth:r[0]+r[1]+(r[2]+r[3])/2 }));
      for (const [it,p] of placed) if (it !== moving) layers.push(sprite(it,p));
      layers.sort((a,b) => a.depth-b.depth);
      hits = [];
      if (moving && !moving.wall) {
        for (let i=0; i<=N; i+=3) {
          path(g,[point(0,i),point(N,i)],null,"#8a537630",.6);
          path(g,[point(i,0),point(i,N)],null,"#8a537630",.6);
        }
      }
      for (const s of layers) {
        if (!s.it) furniture(g,s.r);
        else { hits.push(s); drawItem(g,s); }
      }
      render();
    }
    function render(time) {
      ctx.setTransform(1,0,0,1,0,0);
      ctx.clearRect(0,0,screen.width,screen.height);
      ctx.drawImage(scene,0,0);
      transform(ctx);
      if (preview) {
        const { s, valid } = preview;
        const fill = valid ? "#69d9ac87" : "#ff697ba6", edge = valid ? "#277365" : "#ad2541";
        if (s.it.wall) {
          ctx.fillStyle = fill; ctx.strokeStyle = edge;
          ctx.fillRect(s.x-s.w/2,s.y-s.h,s.w,s.h);
          ctx.strokeRect(s.x-s.w/2,s.y-s.h,s.w,s.h);
        } else tile(ctx,s.r,s.h0,fill,edge);
        ctx.globalAlpha = valid ? .92 : .58;
        drawItem(ctx,s);
        ctx.globalAlpha = 1;
        if (!s.it.wall) tile(ctx,s.r,s.h0,valid ? "#8cfcd023" : "#ff617b44",edge);
      }
      if (effect && time != null) {
        const s = hits.find(v => v.it === effect.it);
        const t = (time-effect.start)/1100;
        if (!s || t >= 1 || reduced?.matches) effect = null;
        else { reaction(ctx,s,Math.max(0,t)); schedule(); }
      }
    }
    function schedule() {
      if (!frame) frame = root.requestAnimationFrame(time => { frame = 0; render(time); });
    }
    function card(it) {
      selected = it;
      panel.hidden = !it;
      if (!it) return;
      title.textContent = it.title; desc.textContent = it.text || "";
      if (!reduced?.matches && ["radio","snowglobe","bell","telescope"].includes(it.id)) {
        effect = { it, start:root.performance.now() };
        schedule();
      }
    }
    function change(it,pos) {
      if (pos) placed.set(it,pos);
      else placed.delete(it);
      effect = null;
      updateTray(); compose();
      onChange?.(Object.fromEntries(Array.from(placed, ([obj,p]) => [obj.id,p.slice()])));
    }

    function autoPlace(it) {
      let best, distance = Infinity;
      const taken = Array.from(placed, ([o,p]) => o.wall ? null : footprint(o,p)).filter(Boolean);
      for (let t=0; t<2 && !best; t++) {
        for (let x=0; x<(it.wall ? 2*N : N); x++) {
          for (let z=0; z<(it.wall ? 26 : N); z++) {
            const p = [x,z,t];
            if (!fits(it,p,placed)) continue;
            const r = footprint(it,p);
            // Напольное к стенам, остальное на стол, а потом вокруг коврика, чтобы ничего не пряталось.
            let score = it.top ? (x+r[2]/2-34)**2 + (z+r[3]/2-37)**2 : x+z;
            if (it.wall) score = Math.abs(x-80)+Math.abs(z-8);
            else if (support(it,r)) score = (x+r[2]/2-42)**2 + (z+r[3]/2-10)**2 - 9000;
            if (!it.wall && score < distance) { // чуть просторнее: тесное соседство хуже дальнего места
              const wide = [r[0]-2,r[1]-2,r[2]+4,r[3]+4];
              for (const q of taken) if (overlap(wide,q)) score += 220;
            }
            if (score < distance) { distance = score; best = p; }
          }
        }
      }
      if (best) change(it,best);
      else guide.textContent = "Освободи немного места";
    }
    function rotate() {
      if (!selected) return;
      const [x,z,t] = placed.get(selected), next = (t+1)%4;
      const r = footprint(selected,[x,z,t]), q = footprint(selected,[x,z,next]);
      const dx = x+(r[2]-q[2])/2, dz = z+(r[3]-q[3])/2;
      for (const a of [Math.round(dx),Math.floor(dx),x]) {
        for (const b of [Math.round(dz),Math.floor(dz),z]) {
          if (fits(selected,[a,b,next],placed)) {
            desc.textContent = selected.text || "";
            change(selected,[a,b,next]); return;
          }
        }
      }
      desc.textContent = "Для поворота нужно чуть больше места";
    }
    function local(e,rect) {
      return [(e.clientX-rect.left-ox)/scale,(e.clientY-rect.top-oy)/scale];
    }
    function hit(x,y) {
      let best, score = Infinity;
      for (let i=hits.length-1; i>=0; i--) {
        const s = hits[i], dx = x-s.x, dy = y-s.y+s.h/2;
        if (Math.abs(dx)>Math.max(22/scale,s.w/2) || Math.abs(dy)>Math.max(22/scale,s.h/2)) continue;
        const d = (dx/s.w)**2 + (dy/s.h)**2;
        if (d < score) { score = d; best = s; }
      }
      return best;
    }
    function snap(it,x,y,t) {
      const [,,w,d] = footprint(it,[0,0,t]);
      let a, b;
      if (it.wall) {
        a = (x < 0 ? 0 : N) + Math.round(Math.abs(x)/STEP-w/2);
        b = Math.round((Math.abs(x)/2-y)/STEP);
        if (Math.abs(x) < w*STEP/2) return null;
      } else {
        const floor = h => [Math.round((y+h+x/2)/STEP-w/2), Math.round((y+h-x/2)/STEP-d/2)];
        [a,b] = floor(0);
        if (it.top) {
          const [u,v] = floor(tableY);
          if (inside([u+w/2,v+d/2,0,0],desk)) {
            a = clamp(u,desk[0],desk[0]+desk[2]-w);
            b = clamp(v,desk[1],desk[1]+desk[3]-d);
          }
        }
      }
      if (!it.wall) { // мимо пола: опускаем или поднимаем прямо под пальцем до края
        const m = Math.min(0,a,b)+Math.max(0,a+w-N,b+d-N);
        a = clamp(a-m,0,N-w); b = clamp(b-m,0,N-d);
      }
      let p = [a,b,t], valid = fits(it,p,placed);
      if (!valid) {
        // Палец не обязан попасть точно: берём ближайшее свободное место рядом.
        const high = support(it,footprint(it,p)), far = 10;
        let best = far*far+1;
        for (let i=-far; i<=far; i++) for (let j=-far; j<=far; j++) {
          const q = [a+i,b+j,t], way = i*i+j*j;
          if (way < best && support(it,footprint(it,q)) === high && fits(it,q,placed)) { best = way; p = q; valid = true; }
        }
      }
      return { p, s:sprite(it,p), valid };
    }
    function down(e) {
      if (gesture || e.button > 0 || e.isPrimary === false) return;
      root.cancelAnimationFrame(gliding);
      const rect = screen.getBoundingClientRect();
      const [x,y] = local(e,rect);
      const button = e.target.closest?.(".r3-item");
      const s = e.target === screen ? hit(x,y) : null;
      const it = button ? buttons.get(button) : s?.it;
      card(null);
      if (!it?.got) return;
      const target = button || screen;
      gesture = { id:e.pointerId, it, button, target, rect, x:e.clientX, y:e.clientY,
        left:tray.scrollLeft, t:placed.get(it)?.[2] || 0,
        dx:s ? s.x-x : 0, dy:s ? (it.wall ? s.y : center(s.r,s.h0)[1])-y : 0 };
      target.setPointerCapture?.(e.pointerId);
    }
    function move(e) {
      const p = gesture;
      if (!p || p.id !== e.pointerId) return;
      const dx = e.clientX-p.x, dy = e.clientY-p.y;
      if (!p.drag && !p.scroll) {
        if (dx*dx + dy*dy < 49) return;
        if (p.button && e.clientY >= p.rect.bottom &&
            (Math.abs(dx) > 1.5*Math.abs(dy) || dy > 0)) p.scroll = true;
        else {
          p.drag = true; effect = null;
          host.classList.add("r3-drag");
          compose();
        }
      }
      if (p.scroll && e.clientY < p.rect.bottom-12) { // начали вбок, но всё же понесли в комнату
        p.scroll = false; p.drag = true; effect = null;
        host.classList.add("r3-drag");
        compose();
      }
      if (p.scroll) {
        if (e.type !== "pointerup") { // отпускание само по себе не движение: скорость и паузу не портит
          const ms = Math.max(1,e.timeStamp-(p.at || e.timeStamp-16));
          p.v = (p.v || 0)*.5 + (e.clientX-(p.was ?? p.x))/ms*.5;
          p.was = e.clientX; p.at = e.timeStamp;
        }
        tray.scrollLeft = p.left-dx;
        return;
      }
      const [x,y] = local(e,p.rect);
      preview = snap(p.it,x+p.dx,y+p.dy,p.t);
      if (preview && (e.clientX < p.rect.left || e.clientX > p.rect.right ||
          e.clientY < p.rect.top || e.clientY > p.rect.bottom)) preview.valid = false;
      if (preview) p.pic = preview.s.pic;
      const message = preview?.valid ? "Отпусти, чтобы поставить" :
        p.it.wall ? "Выбери свободное место на стене" : "Здесь не поместится";
      if (guide.textContent !== message) guide.textContent = message;
      schedule();
    }
    // Лоток докатывается после пальца
    function glide(v) {
      let last = root.performance.now();
      const step = now => {
        const dt = Math.min(40,Math.max(1,now-last));
        last = now; tray.scrollLeft -= v*dt; v *= Math.exp(-dt/280);
        gliding = !closed && Math.abs(v) > .03 ? root.requestAnimationFrame(step) : 0;
      };
      if (Math.abs(v) > .12 && !reduced?.matches) gliding = root.requestAnimationFrame(step);
    }
    let gliding = 0;
    function release() {
      const p = gesture;
      gesture = preview = null;
      host.classList.remove("r3-drag");
      if (p?.target.hasPointerCapture?.(p.id)) p.target.releasePointerCapture(p.id);
    }
    function cancel(e) {
      if (!gesture || (e?.pointerId != null && gesture.id !== e.pointerId)) return;
      release(); hint(); compose();
    }
    function up(e) {
      if (!gesture || gesture.id !== e.pointerId) return;
      move(e);
      const p = gesture, drop = preview;
      release();
      if (p.scroll) { glide(e.timeStamp-p.at < 60 ? p.v : 0); return; }
      if (!p.drag) {
        if (p.button) autoPlace(p.it);
        else card(p.it);
      } else if (drop?.valid && !drop.p.every((n,i) => placed.get(p.it)?.[i] === n)) {
        change(p.it,drop.p);
      } else { hint(); compose(); }
    }
    function resize() {
      if (closed) return;
      release(); effect = null;
      const w = board.clientWidth || box.clientWidth, h = board.clientHeight || box.clientHeight;
      if (!w || !h) return;
      const oldRatio = ratio;
      ratio = clamp(root.devicePixelRatio || 1,1,2);
      scale = Math.min(w/384,h/352);
      H = clamp(h/scale-208,144,184);
      ox = w/2; oy = (h+(H-191)*scale)/2;
      for (const c of [screen,bg,scene]) {
        c.width = Math.ceil(w*ratio); c.height = Math.ceil(h*ratio);
      }
      if (oldRatio !== ratio) { queue = Array.from(buttons); paintSome(5); }
      background(); updateTray(); compose();
    }
    function close() {
      if (closed) return;
      closed = true;
      release();
      cleanups.forEach(fn => fn());
      root.clearTimeout(timer);
      root.cancelAnimationFrame(frame); root.cancelAnimationFrame(painting);
      BT.Things?.clear?.();
      for (const b of buttons.keys()) b.firstChild.width = b.firstChild.height = 0;
      for (const c of [screen,bg,scene,dummy]) c.width = c.height = 0;
      host.remove();
      buttons.clear(); placed.clear(); hits = [];
    }
    listen(screen,"pointerdown",down);
    listen(tray,"pointerdown",down);
    listen(host,"pointermove",move);
    listen(host,"pointerup",up);
    listen(host,"pointercancel",cancel);
    listen(host,"lostpointercapture",cancel);
    listen(root,"blur",cancel);
    listen(tray,"click",e => {
      const it = buttons.get(e.target.closest?.(".r3-item"));
      if (e.detail === 0 && it?.got && !placed.has(it)) autoPlace(it);
    });
    listen(prev,"click",() => { tray.scrollLeft -= tray.clientWidth*.8; });
    listen(next,"click",() => { tray.scrollLeft += tray.clientWidth*.8; });
    listen(turn,"click",rotate);
    listen(remove,"click",() => {
      const it = selected;
      card(null);
      if (it) {
        change(it,null);
        for (const [button,item] of buttons) {
          if (it === item) tray.scrollLeft = button.offsetLeft - tray.offsetLeft - tray.clientWidth/2 + button.offsetWidth/2;
        }
      }
    });
    listen(dismiss,"click",() => card(null));
    listen(root,"keydown",e => { if (e.key === "Escape") { cancel(); card(null); } });
    resize();
    return { close, resize };
  }
  BT.Room3 = { mount };
})(window);
