/* 本机的 iframe 只收父编辑器发送的网站内容，不接触文件、服务器配置或桌面接口。 */
window.initBlogEditor = (render) => {
  const root = document.documentElement;
  const send = payload => parent.postMessage(payload, '*');
  const pickable = '[data-edit], [data-story], [data-roll], [data-note], .story-row, .about-portrait, .hero';
  let picking = true;
  let hovered, arranging = false, selected, gesture;
  const style = document.createElement('style');
  style.textContent = `
    [data-picked] { outline: 3px solid #33a8ff !important; outline-offset: 4px; cursor: pointer !important; }
    .hero[data-picked] { outline-offset: -5px; }
    html:is(.picking,.arranging) #view-cursor { display:none }
    html:is(.picking,.arranging) .profile-hero .container:has(.edition-art) { pointer-events:none }
    html:is(.picking,.arranging) .profile-hero :is(.profile-intro, .profile-panel, .edition-art) { pointer-events:auto }
    html.arranging body { user-select:none }
    html.arranging .profile-art { pointer-events:auto !important }
    html.arranging :is([data-place], [data-place] *) { cursor:grab !important; touch-action:none }
    html.arranging [data-picked] { outline:2px dashed #3492ff !important; outline-offset:2px }
    html.arranging.moving body * { cursor:grabbing !important }
    #place-box, #place-box > * { position:fixed; pointer-events:none; z-index:2147483647 }
    #place-box { outline:2px solid #1576ef; outline-offset:1px; border-radius:2px; color:#1576ef }
    #place-box > i { position:absolute; width:10px; height:10px; background:white; border:2px solid; border-radius:2px;
      pointer-events:auto; cursor:grab; touch-action:none }
    #place-box > i:nth-child(odd) { left:-5px }
    #place-box > i:nth-child(even) { right:-5px }
    #place-box > i:nth-child(-n+2) { top:-5px }
    #place-box > i:nth-child(n+3) { bottom:-5px }
    #place-box > b { background:#eb52a6 }
    #place-box > b:first-of-type { inset:0 auto 0 -1px; width:1px }
    #place-box > b:last-of-type { inset:-1px 0 auto; height:1px }
    #place-box > span { background:#0969d4; color:white; border-radius:5px; padding:4px 9px;
      font:600 12px/17px system-ui; font-variant-numeric:tabular-nums; white-space:pre; box-shadow:0 2px 8px #002d7026 }
    html { scrollbar-width: thin; scroll-behavior:auto }
  `;
  document.head.appendChild(style);
  // 独立选框可跨越图片的裁剪区域，不更改站点布局或图层顺序。
  const box = document.createElement('div');
  box.id = 'place-box';
  box.hidden = true;
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<i></i><i></i><i></i><i></i><b></b><b></b><span></span>';
  document.body.appendChild(box);
  const guides = box.querySelectorAll('b'), badge = box.lastChild;
  const find = key => key && document.querySelector('[data-place="' + CSS.escape(key) + '"]');
  const key = () => selected?.dataset.place || null;
  const xy = () => selected && window.BlogPlacement.get(selected);
  const clamp = (n, min, max) => Math.max(min, Math.min(max, Math.round(n)));
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };

  function paint() {
    const rect = selected?.getBoundingClientRect();
    box.hidden = !rect?.width || !rect.height || rect.bottom < 0 || rect.top > innerHeight;
    if (box.hidden) return;
    const { left, top, width, height } = rect;
    Object.assign(box.style, { left:left+'px', top:top+'px', width:width+'px', height:height+'px' });
    badge.textContent = 'X  ' + xy()[0] + '    Y  ' + xy()[1];
    badge.style.left = clamp(left, 6, innerWidth - badge.offsetWidth - 8) + 'px';
    badge.style.top = clamp(top < 36 ? rect.bottom + 9 : top - 34, 6, innerHeight - 31) + 'px';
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
  function list() {
    const items = Array.from(document.querySelectorAll('[data-place]'))
      .filter(el => el.getClientRects().length).map(el => ({key:el.dataset.place, label:label(el)}));
    send({type:'placeList',items});
  }
  matchMedia('(max-width: 760px)').addEventListener('change', () => { if (arranging) list(); });
  function select(el, notify = true) {
    clear();
    observer.disconnect();
    selected = el;
    if (el) observer.observe(el);
    paint();
    if (notify) send({type:'selectPlace', key:key(), xy:xy(), label:el && label(el)});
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
    // 坐标使用 iframe 本身的 CSS 像素。仅在按下时测量同区块可见元素，避免拖动时反复触发布局。
    const scope = selected.closest('section, header, footer') || document.body;
    const lines = [new Set([innerWidth / 2]), new Set()];
    for (const el of [scope, ...scope.querySelectorAll('[data-place]')]) {
      if (selected.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
      anchors(r).forEach((axis,i) => axis.forEach(n => lines[i].add(n)));
    }
    gesture = { id:e.pointerId, origin:xy(), pointer:[e.clientX,e.clientY], points:anchors(selected.getBoundingClientRect()), lines };
  }
  function apply(next) {
    const value = next.map(n => clamp(n,-2000,2000));
    window.BlogPlacement.set(selected,value);
    paint();
    send({type:'dragPlace', key:key(), xy:value});
  }
  function drag(e) {
    const {pointer, points, lines, origin} = gesture;
    const delta = [e.clientX - pointer[0], e.clientY - pointer[1]];
    if (!gesture.moved && Math.hypot(...delta) < 3) return;
    gesture.moved = true;
    root.classList.add('moving');
    apply(delta.map((n,i) => {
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
    const {origin, id} = gesture;
    gesture = null;
    root.classList.remove('moving');
    guides.forEach(el => el.removeAttribute('style'));
    if (id != null && selected.hasPointerCapture(id)) selected.releasePointerCapture(id);
    if (cancel) apply(origin);
    else if (xy().some((n,i) => n !== origin[i])) send({type:'commitPlace',key:key(),xy:xy()});
  }
  document.addEventListener('pointerdown', start, true);
  document.addEventListener('dragstart', e => { if (arranging) stop(e); }, true);
  document.addEventListener('pointerup', e => { if (gesture?.id === e.pointerId) finish(); }, true);
  for (const type of ['pointercancel','lostpointercapture']) {
    document.addEventListener(type, e => { if (gesture?.id === e.pointerId) finish(true); }, true);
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
    apply(xy().map((n,i) => n + direction[i] * (e.shiftKey ? 10 : 1)));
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
    const story = el.closest('.story-row')?.querySelector('[data-story]');
    const field = el.dataset.edit;
    const entry = story ? ['works', Number(story.dataset.story)] :
      el.hasAttribute('data-note') ? ['notes', Number(el.dataset.note)] :
      el.hasAttribute('data-roll') ? ['frames', Number(el.dataset.roll)] :
      el.matches('.hero') ? ['hero'] : el.matches('.about-portrait') ? ['about'] : null;
    e.preventDefault();
    e.stopImmediatePropagation();
    clear();
    send({ type: 'pick', field, entry });
  }, true);

  // 只提示移动后新增的越界和遮挡。与原始布局比较，避免把模板自带的叠放报成问题。
  async function inspectLayout() {
    await document.fonts.ready;
    const rect = el => el.getBoundingClientRect();
    const elements = Array.from(document.querySelectorAll('[data-place]')).filter(el => rect(el).width && rect(el).height);
    const moved = elements.filter(el => BlogPlacement.get(el).some(Boolean)).map(el => [el,BlogPlacement.get(el)]);
    const bounds = () => new Map(elements.map(el => [el,rect(el)]));
    const after = bounds();
    for (const [el] of moved) BlogPlacement.set(el,[0,0]);
    const before = bounds();
    const issues = [];
    const outside = r => Math.max(-r.left, r.right - innerWidth, -r.top, 0);
    const overlap = (a,b) => Math.min(Math.min(a.right,b.right)-Math.max(a.left,b.left),
      Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
    for (const [el] of moved) {
      const key = el.dataset.place;
      const old = before.get(el), now = after.get(el);
      let problem;
      if (outside(now) > outside(old) + 2 || now.top > document.documentElement.scrollHeight) problem = '可能超出页面';
      else if (key !== 'cover') {
        const hit = elements.find(other => other.dataset.place !== 'cover' && !other.contains(el) && !el.contains(other) &&
          overlap(now,after.get(other)) > 5 && overlap(old,before.get(other)) <= 1);
        if (hit) problem = '可能挡住「' + label(hit) + '」';
      }
      if (problem) issues.push({key, text:'「' + label(el) + '」' + problem});
    }
    send({type:'layoutReport', issues});
  }

  window.addEventListener('message', e => {
    if (e.source !== parent || (e.origin !== 'file://' && e.origin !== 'null')) return;
    const { content, section, pick, arrange, place, xy:position, locate } = e.data || {};
    clear();
    if (content || place !== undefined || arrange === false) finish(true);
    if (typeof arrange === 'boolean') {
      arranging = arrange;
      root.classList.toggle('arranging', arrange);
      if (!arrange) select(null, false);
      else document.querySelectorAll('dialog[open]').forEach(d => d.close());
    }
    if (typeof pick === 'boolean') {
      picking = pick;
      root.classList.toggle('picking', pick);
    }
    if (content) {
      const previous = key();
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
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
      select(el, false);
    }
    if (section) {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      const target = document.getElementById(section);
      if (target && !target.hidden) target.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  });
  send({type: 'ready'});
};
