/* 每个版式保留两套相对位移。仅在编辑或存在微调时标记可移动对象。 */
window.BlogPlacement = (() => {
  const mobile = matchMedia('(max-width: 760px)');
  const positions = new WeakMap();
  const get = el => positions.get(el) || [0, 0];
  let current;
  const targets = new Map();

  // 独立 translate 不覆盖模板的旋转、缩放和悬停动画。普通行内文字使用相对定位，保持换行。
  function set(el, [x,y]) {
    const style = el.style;
    if (positions.has(el)) {
      for (const prop of ['translate','left','top','position']) style.removeProperty(prop);
      positions.delete(el);
    }
    if (!x && !y) return;
    positions.set(el, [x,y]);
    if (el.tagName !== 'IMG' && getComputedStyle(el).display === 'inline') {
      style.position = 'relative';
      style.left = x + 'px';
      style.top = y + 'px';
    } else style.translate = x + 'px ' + y + 'px';
  }

  function apply() {
    if (!current) return;
    const offsets = current.offsets[BlogDesign.layoutKey(current, mobile.matches)] || {};
    for (const [key, el] of targets) set(el, offsets[key] || [0,0]);
  }
  mobile.addEventListener('change', apply);

  function bind({works, notes}, design, editing) {
    if (!editing && !Object.keys(design.offsets).length) return;
    current = design;
    targets.clear();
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
