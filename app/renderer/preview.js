/* 本机的 iframe 只收父编辑器发送的网站内容，不接触文件、服务器配置或桌面接口。 */
window.initBlogEditor = (render) => {
  const root = document.documentElement;
  const send = payload => parent.postMessage(payload, '*');
  const pickable = '[data-edit], [data-story], [data-roll], [data-note], .story-row, .about-portrait, .hero';
  let picking = true;
  let hovered;
  const style = document.createElement('style');
  style.textContent = `
    [data-picked] { outline: 3px solid #33a8ff !important; outline-offset: 4px; cursor: pointer !important; }
    .hero[data-picked] { outline-offset: -5px; }
    html.picking #view-cursor { display:none }
    html.picking .profile-hero .container:has(.edition-art) { pointer-events:none }
    html.picking .profile-hero :is(.profile-intro, .profile-panel, .edition-art) { pointer-events:auto }
    html { scrollbar-width: thin; scroll-behavior:auto }
  `;
  document.head.appendChild(style);
  function clear() {
    hovered?.removeAttribute('data-picked');
    hovered = null;
  }
  document.addEventListener('pointermove', e => {
    if (!picking) return;
    const target = e.target.closest(pickable);
    if (target === hovered) return;
    clear();
    hovered = target;
    hovered?.setAttribute('data-picked', '');
  });
  document.addEventListener('pointerleave', clear);
  document.addEventListener('click', e => {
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

  window.addEventListener('message', e => {
    if (e.source !== parent || (e.origin !== 'file://' && e.origin !== 'null')) return;
    const { content, section, pick } = e.data || {};
    clear();
    if (typeof pick === 'boolean') {
      picking = pick;
      root.classList.toggle('picking', pick);
    }
    if (content) {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      const y = window.scrollY;
      render(content);
      window.scrollTo(0, y);
    }
    if (section) {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      const target = document.getElementById(section);
      if (target && !target.hidden) target.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  });
  send({type: 'ready'});
};
