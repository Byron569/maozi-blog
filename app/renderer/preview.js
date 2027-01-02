/* 本机的 iframe 只收父编辑器发送的网站内容，不接触文件、服务器配置或桌面接口。 */
window.initBlogEditor = (render) => {
  const root = document.documentElement;
  const send = payload => parent.postMessage(payload, '*');
  const pickable = '.yeyu-extra, [data-edit], [data-story], [data-roll], [data-note], .story-row, .about-portrait, .hero';
  let picking = true, arranging = false, hovered, selected, gesture;
  const style = document.createElement('style');
  style.textContent = `
    [data-picked] { outline: 3px solid #33a8ff !important; outline-offset: 4px; cursor: pointer !important; }
    .hero[data-picked] { outline-offset: -5px; }
    html:is(.picking,.arranging) #view-cursor { display:none }
    html:is(.picking,.arranging) .profile-hero .container:has(.edition-art) { pointer-events:none }
    html:is(.picking,.arranging) .profile-hero :is(.profile-intro, .profile-panel, .edition-art) { pointer-events:auto }
    html.arranging body { user-select:none }
    html.measuring-template .yeyu-extra { display:none !important }
    html.arranging .profile-art { pointer-events:auto !important }
    html.arranging :is([data-place], [data-place] *) { cursor:grab !important; touch-action:none }
    html.arranging [data-picked] { outline:2px dashed #3492ff !important; outline-offset:2px }
    html.arranging.moving body * { cursor:var(--place-cursor, grabbing) !important }
    #place-box, #place-box > * { position:fixed; pointer-events:none; z-index:2147483647 }
    #place-box { outline:.14em solid #1576ef; outline-offset:1px; border-radius:2px; color:#1576ef;
      font:600 12px/1.35 system-ui; letter-spacing:normal }
    #place-box > i { display:grid; place-items:center; width:1.65em; height:1.65em; translate:-50% -50%;
      font:inherit; pointer-events:auto; cursor:nwse-resize; touch-action:none }
    #place-box > i:is(:nth-child(2),:nth-child(3)) { cursor:nesw-resize }
    #place-box > i::after { content:''; width:.82em; height:.82em; background:white; border:.14em solid;
      border-radius:.2em; box-shadow:0 1px .25em #18396542 }
    #place-box > i[data-handle=turn] { cursor:grab; width:2em; height:2em }
    #place-box > i[data-stem]::before { content:''; position:absolute; width:.14em; height:2.5em;
      background:#1576ef; z-index:-1; pointer-events:none }
    #place-box > i[data-stem=above]::before { top:50% }
    #place-box > i[data-stem=below]::before { bottom:50% }
    #place-box > i[data-handle=turn]::after { content:'↻'; width:1.5em; height:1.5em;
      display:grid; place-items:center; border-radius:50%; font-size:1.25em; line-height:1 }
    #place-box > i:hover::after { color:white; background:#1576ef; border-color:#1576ef }
    #place-box > b { background:#eb52a6 }
    #place-box > b:first-of-type { inset:0 auto 0 -1px; width:1px }
    #place-box > b:last-of-type { inset:-1px 0 auto; height:1px }
    #place-box > span { background:#0969d4; color:white; border-radius:.4em; padding:.3em .7em;
      font:inherit; font-variant-numeric:tabular-nums; white-space:pre; box-shadow:0 2px 8px #002d7026 }
    html { scrollbar-width: thin; scroll-behavior:auto }
  `;
  document.head.appendChild(style);
  // 独立选框可跨越图片的裁剪区域，不更改站点布局或图层顺序。
  const box = document.createElement('div');
  box.id = 'place-box';
  box.hidden = true;
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<i data-handle="scale" title="拖动角点，围绕中心等比缩放"></i>'.repeat(4) +
    '<i data-handle="turn" title="拖动旋转，按住 Shift 每次转 15°"></i><b></b><b></b><span></span>';
  document.body.appendChild(box);
  const guides = box.querySelectorAll('b'), badge = box.lastChild;
  const corners = box.querySelectorAll('[data-handle=scale]'), turn = box.querySelector('[data-handle=turn]');
  const find = key => key && document.querySelector('[data-place="' + CSS.escape(key) + '"]');
  const key = () => selected?.dataset.place || null;
  const xy = () => selected && window.BlogPlacement.get(selected);
  const clamp = (n, min, max) => Math.max(min, Math.min(max, Math.round(n)));
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };

  // 选框始终包围实际内容。工具按画布缩放反向补偿，角点留在可视区域，避免大图或小字无法拖动。
  let unit = 1;
  function point(el,x,y) {
    el.style.left = x + 'px';
    el.style.top = y + 'px';
  }
  function paint() {
    const rect = selected?.getBoundingClientRect();
    box.hidden = !rect?.width || !rect.height || rect.bottom < 0 || rect.top > innerHeight ||
      rect.right < 0 || rect.left > innerWidth;
    if (box.hidden) return;
    const { left, top, width, height } = rect;
    Object.assign(box.style, { left:left+'px', top:top+'px', width:width+'px', height:height+'px' });
    const [x,y,{scale=100,turn:angle=0}={}] = xy();
    badge.textContent = 'X ' + x + '   Y ' + y + '    ' + scale + '%   ' + angle + '°';
    const ends = (start,size,max) => {
      const min = unit*12;
      const a = clamp(start + Math.min(0,size/2 - min),min,max - 3*min);
      return [a,clamp(start + size,a + 2*min,max - min)];
    };
    const xs = ends(left,width,root.clientWidth), ys = ends(top,height,innerHeight);
    corners.forEach((el,i) => point(el,xs[i%2],ys[i>>1]));
    const tx = (xs[0]+xs[1])/2, gap = 30*unit;
    const ty = ys[0] > gap*1.5 ? ys[0]-gap : ys[1] < innerHeight-gap*1.5 ? ys[1]+gap : ys[0]+gap;
    if (gesture?.grip) point(turn,...gesture.grip);
    else point(turn,tx,ty);
    if (gesture?.grip || (ty > ys[0] && ty < ys[1])) delete turn.dataset.stem;
    else turn.dataset.stem = ty < ys[0] ? 'above' : 'below';
    const w = badge.offsetWidth, h = badge.offsetHeight;
    const right = root.clientWidth-w-6, space = 17*unit;
    let bx = clamp(xs[0],6,right), by = ty-h/2;
    if (bx < tx+space && bx+w > tx-space) {
      if (tx+space <= right) bx = tx+space;
      else if (tx-space-w >= 6) bx = tx-space-w;
      else if (ty < ys[0] && ty < gap+h) by = ys[1]+gap-h/2;
      else by += ty < ys[0] ? -gap : gap;
    }
    point(badge,bx,clamp(by,6,innerHeight-h-6));
  }
  const observer = new ResizeObserver(paint);
  window.addEventListener('scroll', paint, true);
  window.addEventListener('resize', paint);
  function label(el) {
    const index = el.closest('[data-note]')?.dataset.note ?? el.closest('[data-roll]')?.dataset.roll ??
      el.closest('.story-row')?.querySelector('[data-story]')?.dataset.story;
    return (index == null ? '' : Number(index) + 1 + ' · ') +
      (el.dataset.placeLabel || el.alt || el.querySelector('img')?.alt || el.placeholder ||
      el.textContent.trim().replace(/\s+/g, ' ') || el.getAttribute('aria-label') || '页面元素').slice(0, 32);
  }
  const hasText = el => !el.matches('img,[data-place=cover],[data-place=portrait],[data-place$=".image"]') &&
    Boolean(el.textContent.trim() || el.placeholder || el.matches('.yeyu-extra'));
  // 渐变模板也会使用 color-mix，统一转换成色盘能读取的 sRGB 十六进制值。
  const ctx = new OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true});
  function ink(el) {
    ctx.clearRect(0,0,1,1);
    ctx.fillStyle = getComputedStyle(el).color;
    ctx.fillRect(0,0,1,1);
    return '#' + Array.from(ctx.getImageData(0,0,1,1).data.slice(0,3), n => n.toString(16).padStart(2,'0')).join('');
  }
  function list() {
    const items = Array.from(document.querySelectorAll('[data-place]'))
      .filter(el => el.getClientRects().length).map(el => ({key:el.dataset.place, label:label(el), text:hasText(el)}));
    send({type:'placeList',items});
  }
  matchMedia('(max-width: 760px)').addEventListener('change', () => { if (arranging) list(); });
  function select(el, notify = true) {
    clear();
    observer.disconnect();
    selected = el;
    if (el) observer.observe(el);
    paint();
    if (notify) {
      const text = !!el && hasText(el);
      send({type:'selectPlace', key:key(), xy:xy(), label:el && label(el), text, ink:text ? ink(el) : undefined});
    }
  }
  function targetOf(el) {
    if (el.parentElement === box) return selected;
    const direct = el.closest('[data-place]');
    if (direct) return direct;
    return el.closest('.hero, .profile-hero')?.querySelector(
      ':is(.hero-bg, #hero-image, .edition-art, .profile-art, .landscape-photo, .profile-photo)[data-place]'
    );
  }
  const anchors = rect => [[rect.left, rect.left + rect.width/2, rect.right], [rect.top, rect.top + rect.height/2, rect.bottom]];
  function start(e) {
    if (!arranging || !e.isPrimary || e.button !== 0 || gesture) return;
    stop(e);
    window.focus();
    select(targetOf(e.target));
    if (!selected) return;
    selected.setPointerCapture(e.pointerId);
    const rect = selected.getBoundingClientRect();
    const handle = e.target.dataset.handle;
    gesture = { id:e.pointerId, origin:xy(), pointer:[e.clientX,e.clientY], handle };
    if (handle) {
      gesture.center = [rect.left+rect.width/2,rect.top+rect.height/2];
      if (handle === 'scale') root.style.setProperty('--place-cursor', getComputedStyle(e.target).cursor);
      return;
    }
    // 坐标使用 iframe 本身的 CSS 像素。仅在按下时测量同区块可见元素，避免拖动时反复触发布局。
    const scope = selected.closest('section, header, footer') || document.body;
    const lines = [new Set([innerWidth / 2]), new Set()];
    for (const el of [scope, ...scope.querySelectorAll('[data-place]')]) {
      if (selected.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
      anchors(r).forEach((axis,i) => axis.forEach(n => lines[i].add(n)));
    }
    gesture.points = anchors(rect);
    gesture.lines = lines;
  }
  function apply(value) {
    window.BlogPlacement.set(selected,value);
    paint();
    send({type:'dragPlace', key:key(), xy:value});
  }
  function move(delta) {
    const position = [...xy()];
    delta.forEach((n,i) => { position[i] = clamp(n,-2000,2000); });
    apply(position);
  }
  function transform(e) {
    // 始终按按下时的中心和手柄距离计算，避免连续缩放造成舍入误差。
    const {handle,origin,pointer,center:[cx,cy]} = gesture;
    const ax = pointer[0]-cx, ay = pointer[1]-cy, bx = e.clientX-cx, by = e.clientY-cy;
    if (handle === 'scale') {
      const scale = (origin[2]?.scale ?? 100) * Math.hypot(bx,by)/Math.max(1,Math.hypot(ax,ay));
      apply(BlogDesign.patchPosition(origin,{scale:clamp(scale,25,300)}));
    } else if (Math.hypot(bx,by) > 1) {
      gesture.grip = [e.clientX,e.clientY];
      const degrees = (Math.atan2(by,bx)-Math.atan2(ay,ax))*180/Math.PI;
      const step = e.shiftKey ? 15 : 1;
      const angle = (Math.round(((origin[2]?.turn ?? 0)+degrees)/step)*step)%360;
      const turn = angle > 180 ? angle-360 : angle < -180 ? angle+360 : angle;
      apply(BlogDesign.patchPosition(origin,{turn}));
    }
  }
  function drag(e) {
    const {pointer, points, lines, origin} = gesture;
    const delta = [e.clientX - pointer[0], e.clientY - pointer[1]];
    if (!gesture.moved && Math.hypot(...delta) < 3) return;
    if (!gesture.moved) root.classList.add('moving');
    gesture.moved = true;
    if (gesture.handle) return transform(e);
    move(delta.map((n,i) => {
      let gap = 4, line;
      if (!e.altKey && Math.abs(n) >= 2) {
        for (const p of points[i]) for (const l of lines[i]) {
          const diff = l - p - n;
          if (Math.abs(diff) < Math.abs(gap)) { gap = diff; line = l; }
        }
      }
      guides[i].style[i ? 'top' : 'left'] = line === undefined ? '' : line + 'px';
      return origin[i] + n + (line === undefined ? 0 : gap);
    }));
  }
  function finish(cancel = false) {
    if (!gesture) return;
    const {origin, id, grip} = gesture;
    gesture = null;
    root.classList.remove('moving');
    root.style.removeProperty('--place-cursor');
    guides.forEach(el => el.removeAttribute('style'));
    if (id != null && selected.hasPointerCapture(id)) selected.releasePointerCapture(id);
    if (cancel) return apply(origin);
    if (grip) paint();
    if (JSON.stringify(xy()) !== JSON.stringify(origin)) send({type:'commitPlace',key:key(),xy:xy()});
  }
  document.addEventListener('pointerdown', start, true);
  document.addEventListener('dragstart', e => { if (arranging) stop(e); }, true);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    document.addEventListener(type, e => { if (gesture?.id === e.pointerId) finish(type !== 'pointerup'); }, true);
  }
  window.addEventListener('blur', () => finish());
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !gesture && !selected && !document.querySelector('dialog[open]')) send({type:'escape'});
    if (!arranging) return;
    if (e.key === 'Escape') { stop(e); return gesture ? finish(true) : select(null); }
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) {
      stop(e);
      finish(true);
      return send({type:'historyPlace', redo:e.shiftKey || e.key.toLowerCase() === 'y'});
    }
    const direction = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if (!direction || !selected || gesture?.id != null) return;
    stop(e);
    gesture ||= {origin:xy()};
    move(direction.map((n,i) => xy()[i] + n * (e.shiftKey ? 10 : 1)));
  }, true);
  document.addEventListener('keyup', e => {
    if (gesture && gesture.id == null && e.key.startsWith('Arrow')) finish();
  });
  function clear() {
    hovered?.removeAttribute('data-picked');
    hovered = null;
  }
  document.addEventListener('pointermove', e => {
    if (gesture) return gesture.id === e.pointerId && drag(e);
    if (!picking && !arranging) return;
    const target = arranging ? targetOf(e.target) : e.target.closest(pickable);
    if (target === selected) return clear();
    if (target === hovered) return;
    clear();
    hovered = target;
    hovered?.setAttribute('data-picked', '');
  });
  document.addEventListener('pointerleave', clear);
  document.addEventListener('click', e => {
    if (arranging) return stop(e);
    if (e.target.closest('a[href]:not([href^="#"])')) e.preventDefault();
    if (!picking) return;
    const el = e.target.closest(pickable);
    if (!el) return;
    if (el.matches('.yeyu-extra')) {
      stop(e);
      clear();
      return send({type:'pickExtra',key:el.dataset.place});
    }
    const story = el.closest('.story-row')?.querySelector('[data-story]');
    const field = el.dataset.edit;
    const entry = story ? ['works', Number(story.dataset.story)] :
      el.hasAttribute('data-note') ? ['notes', Number(el.dataset.note)] :
      el.hasAttribute('data-roll') ? ['frames', Number(el.dataset.roll)] :
      el.matches('.hero') ? ['hero'] : el.matches('.about-portrait') ? ['about'] : null;
    stop(e);
    clear();
    send({ type: 'pick', field, entry });
  }, true);

  // 模板原有的叠放不提示。自由图文在原版中不存在，即使未拖动也需要检查。
  async function inspectLayout() {
    const added = new Set(document.querySelectorAll('.yeyu-extra'));
    const images = Array.from(added).filter(el => el.matches('img'));
    await Promise.allSettled([document.fonts.ready, ...images.map(img => img.decode())]);
    const issues = [], after = new Map(), moved = new Map();
    for (const el of document.querySelectorAll('[data-place]')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      after.set(el,r);
      const offset = BlogPlacement.get(el);
      if (added.has(el) || offset.some(Boolean)) moved.set(el,offset);
    }
    if (!moved.size) return send({type:'layoutReport',issues});
    const elements = [...after.keys()];
    root.classList.add('measuring-template');
    for (const el of moved.keys()) if (!added.has(el)) BlogPlacement.set(el,[0,0]);
    const before = new Map(elements.map(el => [el,el.getBoundingClientRect()]));
    const height = root.scrollHeight;
    root.classList.remove('measuring-template');
    for (const [el,offset] of moved) if (!added.has(el)) BlogPlacement.set(el,offset);
    const outside = r => Math.max(-r.left, r.right - innerWidth, -r.top, r.bottom - height, 0);
    const overlap = (a,b) => Math.min(Math.min(a.right,b.right)-Math.max(a.left,b.left),
      Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
    for (const [el] of moved) {
      const key = el.dataset.place;
      const old = before.get(el), now = after.get(el);
      let problem;
      if (outside(now) > outside(old) + 2 || now.top > height) problem = '可能超出页面';
      else if (added.has(el)) {
        const region = el.parentElement.getBoundingClientRect();
        const css = getComputedStyle(el.parentElement);
        if ((css.overflowY !== 'visible' && (now.top < region.top-2 || now.bottom > region.bottom+2)) ||
            (css.overflowX !== 'visible' && (now.left < region.left-2 || now.right > region.right+2))) problem = '可能被栏目边缘裁切';
      }
      if (!problem && key !== 'cover') {
        const hit = elements.find(other => other.dataset.place !== 'cover' && !other.contains(el) && !el.contains(other) &&
          overlap(now,after.get(other)) > 5 && (added.has(el) || (!added.has(other) && overlap(old,before.get(other)) <= 1)));
        if (hit) problem = '可能挡住「' + label(hit) + '」';
      }
      if (problem) issues.push({key, text:'「' + label(el) + '」' + problem});
    }
    send({type:'layoutReport', issues});
  }

  window.addEventListener('message', e => {
    if (e.source !== parent || (e.origin !== 'file://' && e.origin !== 'null')) return;
    const { content, section, pick, arrange, place, xy:position, locate, canvasScale } = e.data || {};
    if (Number.isFinite(canvasScale) && canvasScale > 0) {
      unit = Math.min(2.6,1/canvasScale);
      box.style.fontSize = 12*unit + 'px';
      paint();
    }
    clear();
    if (content || place !== undefined || arrange === false) finish(true);
    if (arrange || content || section) document.querySelectorAll('dialog[open]').forEach(d => d.close());
    if (typeof arrange === 'boolean') {
      arranging = arrange;
      root.classList.toggle('arranging', arrange);
      if (!arrange) select(null, false);
    }
    if (typeof pick === 'boolean') {
      picking = pick;
      root.classList.toggle('picking', pick);
    }
    if (content) {
      const previous = key();
      const y = window.scrollY;
      render(content);
      if (e.data.inspect) return inspectLayout();
      window.scrollTo(0, y);
      if (previous) select(find(previous), false);
    }
    if (arranging && (arrange || content)) list();
    if (arranging && place !== undefined) {
      const el = find(place);
      if (el && Array.isArray(position)) window.BlogPlacement.set(el,position);
      if (el && locate) el.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'});
      select(el, !!locate);
    }
    if (section) {
      const target = document.getElementById(section);
      if (target && !target.hidden) target.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  });
  send({type: 'ready'});
};
