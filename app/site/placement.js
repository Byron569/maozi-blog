/* 电脑和手机独立排版。仅在编辑或存在微调时标记可移动对象。 */
window.BlogPlacement = (() => {
  const mobile = matchMedia('(max-width: 760px)');
  const positions = new WeakMap();
  const get = el => positions.get(el)?.xy || [0, 0];
  const fonts = {serif:'"Noto Serif SC", "Songti SC", Georgia, serif', sans:'var(--font-ui)', hand:'"Ma Shan Zheng", "Noto Serif SC", cursive'};
  let current;
  const targets = new Map();

  // 只撤回编辑器改过的属性，保留模板在渲染中更新的标题宽度、图片和动画变量。
  function clear(el) {
    const saved = positions.get(el);
    if (!saved) return;
    for (const [style, prop, value, priority] of saved.rules) style.setProperty(prop, value, priority);
    for (const node of saved.bare) if (!node.style.length) node.removeAttribute('style');
    positions.delete(el);
  }

  function set(el, xy) {
    if (!BlogDesign.validPosition(xy)) return;
    clear(el);
    const [x, y, opts = {}] = xy;
    if (!x && !y && !xy[2]) return;
    const rules = [], bare = [];
    positions.set(el, {xy, rules, bare});
    function put(prop, value, node = el) {
      const style = node.style;
      if (!node.hasAttribute('style')) bare.push(node);
      rules.push([style, prop, style.getPropertyValue(prop), style.getPropertyPriority(prop)]);
      style.setProperty(prop, value, 'important');
    }

    // 单独设置变换，不重写模板 transform。普通行内文字只移动时仍可跨行。
    const css = getComputedStyle(el);
    const inline = el.tagName !== 'IMG' && css.display === 'inline';
    const transform = opts.scale || opts.turn;
    const relative = inline && !transform && (x || y);
    const angle = opts.turn && (parseFloat(css.rotate) || 0);
    if ((relative || opts.layer) && css.position === 'static') put('position', 'relative');
    if (relative) {
      put('left', x + 'px');
      put('top', y + 'px');
    } else if (x || y) put('translate', x + 'px ' + y + 'px');
    if (inline && transform) put('display', 'inline-block');
    if (transform) put('transform-origin', 'center');
    if (opts.scale) put('scale', String(opts.scale / 100));
    if (opts.turn) put('rotate', (angle + opts.turn) + 'deg');
    if (opts.opacity) put('opacity', String(opts.opacity / 100));
    if (opts.layer) put('z-index', String(opts.layer));

    // 标题、链接等可内含有独立样式的片段。另一个可选元素仍使用它自己的设置。
    if (opts.color || opts.font || opts.bold) {
      for (const node of [el, ...el.querySelectorAll('*')]) {
        if (node !== el && node.closest('[data-place]') !== el) continue;
        if (opts.color) put('color', opts.color, node);
        if (opts.font) put('font-family', fonts[opts.font], node);
        if (opts.bold) put('font-weight', '700', node);
      }
    }
  }

  function apply() {
    if (!current) return;
    const offsets = current.offsets[BlogDesign.layoutKey(current, mobile.matches)] || {};
    for (const [key, el] of targets) set(el, offsets[key] || [0,0]);
  }
  mobile.addEventListener('change', apply);

  function bind({works, notes}, design, editing) {
    for (const el of targets.values()) clear(el);
    targets.clear();
    current = design;
    if (!editing && !Object.keys(design.offsets).length) return;
    const mark = (el, key, label) => {
      if (!el) return;
      el.dataset.place = key;
      if (label) el.dataset.placeLabel = label;
      targets.set(key, el);
    };
    for (const el of document.querySelectorAll('[data-edit]')) {
      if (el.closest('dialog, .story-row, .note-card, .profile-list') || el.dataset.edit === 'profileImage') continue;
      const region = el.closest('section, header.site-header, footer')?.id || 'page';
      mark(el, el.id || region + '.' + el.dataset.edit);
    }
    for (const [selector, key, label] of [
      ['.hero-bg, .profile-photo, .landscape-photo, .profile-art, .edition-art','cover','首屏图片'],
      ['.portrait-frame','portrait','关于我 · 肖像'], ['#works-range','range','作品数量'],
    ]) mark(document.querySelector(selector), key, label);
    for (const el of document.querySelectorAll('.yeyu-extra[data-place]')) targets.set(el.dataset.place, el);

    // 作品、手记绑定内容编号，其他列表绑定版式中的格位，配图和正文可以分别微调。
    function rows(selector, prefix, fields, id = (_,i) => i) {
      document.querySelectorAll(selector).forEach((row,i) => {
        const group = prefix + '.' + id(row,i);
        for (const [part, name] of Object.entries(fields)) {
          mark(row.querySelector(part), group + '.' + name);
        }
      });
    }
    rows('.story-row','work', {
      '.story-media':'image', '.story-no':'number', '.story-info .eyebrow':'category', 'h3':'title',
      '.story-meta':'meta', '.story-excerpt':'excerpt', '.story-link':'link',
    }, (_,i) => works[i].id);
    rows('.note-card','note', {
      '.note-media':'image', 'h3':'title', '.note-meta':'meta', '.note-excerpt':'excerpt', '.note-read':'link',
    }, (_,i) => notes[i].id);
    rows('.roll-frame','frame', {'.roll-top':'number', '.roll-img':'image', '.roll-cap':'caption'});
    rows('.profile-list article','profile', {
      '.profile-cover':'image', 'small':'meta', 'h3':'title', 'p':'text', '.profile-tags':'tags', '.profile-links':'links',
    }, row => row.dataset.edit);
    apply();
  }
  return {bind, get, set};
})();
