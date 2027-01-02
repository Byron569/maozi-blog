/* 页屿 · 本地编辑器、离线示例与公开站点共用内容渲染器。 */
(() => {
  'use strict';
  const { create, problem, validLink, editions, jobs, looks, themes } = window.BlogDesign;
  const editing = typeof window.initBlogEditor === 'function';
  const reduceMotion = editing || matchMedia('(prefers-reduced-motion: reduce)').matches || window.MAOZI_CONTENT?.design?.motion === false;
  const root = document.documentElement;
  const $ = selector => document.querySelector(selector);
  const setText = (selector, value) => { $(selector).textContent = value; };
  const $$ = selector => Array.from(document.querySelectorAll(selector));
  const classic = ['top', ...BlogProfiles.ids].map(id => $('#' + id));
  const fields = $$('[data-edit]'); // 仅首屏加载时已有的正文节点。动态列表由各自的渲染函数维护。
  const cover = 'assets/images/placeholder-cover.webp', gallery = 'assets/images/placeholder-gallery.webp';
  const entities = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => entities[c]);
  const inline = value => esc(value).replace(/\n/g, '<br>');
  const pad = value => String(value).padStart(2, '0');
  const lines = (value, separator = '\n') => String(value ?? '').split(separator).map(s => s.trim()).filter(Boolean);
  const paragraphs = text => lines(text, /\n\s*\n/).map(p => `<p>${esc(p)}</p>`);
  const spans = (value, sep) => lines(value, sep).map(s => `<span>${esc(s)}</span>`).join('');
  const edit = key => `data-edit="${key}"`;
  const arrow = ' <span aria-hidden="true">↗</span>';
  let site, hero, works, frames, notes, about, design, copy, siteName, brandEn, email, wechat, city;

  // 只在实时预览缓存上次生成的片段，不用 innerHTML 回读、比较浏览器处理过的属性。
  const previous = new WeakMap();
  function patch(el, html) {
    if (editing && previous.get(el) === html) return;
    el.innerHTML = html;
    if (editing) previous.set(el, html);
  }
  function write(target, key, value = copy[key], markup) {
    const el = typeof target === 'string' ? $(target) : target;
    el.dataset.edit = key;
    el.hidden = !String(value ?? '').trim();
    patch(el, markup ?? inline(value));
    return el;
  }
  function fillFields(data) {
    for (const el of fields) {
      if (!el.isConnected) continue;
      const key = el.dataset.edit, [section, name] = key.split('.'), value = name ? data[section][name] : copy[key];
      let html;
      if (el.matches('h2')) {
        const parts = lines(value).map(esc), split = key === 'about.title' ? parts.length - 1 : 1;
        if (split > 0 && parts.length > 1) parts.splice(split, Infinity, `<em>${parts.slice(split).join('<br>')}</em>`);
        html = parts.join('<br>');
      } else if (el.matches('.eyebrow')) {
        html = '<span class="eyebrow-line" aria-hidden="true"></span>' + inline(value);
      }
      write(el, key, value, html);
    }
  }
  // error 不冒泡，捕获一次即可覆盖列表重建、弹窗及切换模板后的新图片。
  document.addEventListener('error', ({target:img}) => {
    if (!(img instanceof HTMLImageElement) || img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = '1';
    img.src = img.dataset.fallback || (img.matches('#hero-image,.story-media img,.landscape-photo,.profile-photo') ? cover : gallery);
  }, true);
  function setImage(img, path, alt = '') {
    img.alt = alt;
    if (img.getAttribute('src') !== path) {
      img.dataset.fallbackApplied = '';
      img.src = path;
    }
  }

  function renderHeader(visible) {
    document.title = $('meta[property="og:title"]').content = site.seoTitle || siteName;
    $('meta[name="description"]').content = $('meta[property="og:description"]').content = site.seoDescription || site.tagline || hero.lede || '';
    $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--black').trim() || '#ffffff';
    write('#brand-seal', 'site.name', Array.from(siteName)[0]);
    write('#brand-cn', 'site.name', siteName);
    write('#brand-en', 'site.brandEn', brandEn);
    $('#brand-link').setAttribute('aria-label', siteName + ' — 返回首页');
    const hasCTA = visible.includes('contact') && copy.headerButton.trim();
    const nav = visible.filter(id => copy['nav-' + id].trim()).map(id => ({
      id, link:`href="#${id}" ${edit('nav-' + id)}`, name:esc(copy['nav-' + id]), sub:copy['sub-' + id],
    }));
    patch($('.primary-nav'), nav.filter(({id}) => id !== 'contact' || !hasCTA)
      .map(({link,name,sub}) => `<a ${link}>${name} ${esc(sub.toUpperCase())}</a>`).join(''));
    patch($('.footer-nav'), nav.map(({link,name}) => `<a ${link}>${name}</a>`).join(''));
    patch($('.menu-nav'), nav.map(({id,link,name,sub},i) =>
      `<a ${link} data-close-menu><span>${pad(i+1)}</span>${name}<em ${edit('sub-' + id)}>${esc(sub)}</em></a>`).join(''));
    $('.menu-toggle').hidden = !nav.length;
    write('.header-cta', 'headerButton', copy.headerButton, inline(copy.headerButton) + arrow).hidden = !hasCTA;
    write('#menu-email', 'site.email', email).href = 'mailto:' + email;
    write('#menu-city', 'site.city', city);
    $('.menu-foot').hidden = !visible.includes('contact');
  }

  function renderClassicCover(visible) {
    setImage($('#hero-image'), hero.image || cover);
    const words = lines(hero.titleEn, /\s+/), markup = words.map((word, i) => {
      if (word === '&' || word === '＆') return '<span class="hero-amp">&amp;</span>';
      const gold = i === words.length - 1 ? ' hero-word--gold' : '';
      return `<span class="word-mask"><em class="hero-word${gold}">${esc(word)}</em></span>`;
    }).join(' ');
    write('#hero-title-main', 'hero.titleEn', hero.titleEn, `<span class="hero-title-text">${markup}</span>`);
    $('#hero-title').classList.toggle('single-title', !words.length);
    for (const [sel, key, id, icon] of [
      ['.hero-actions .btn--gold', 'primary', design.primaryTarget, ' <span aria-hidden="true">↓</span>'],
      ['.hero-actions .btn--ghost', 'secondary', design.secondaryTarget, arrow],
      ['.hero-scroll', 'scroll', visible[0], ' <span class="hero-scroll-line" aria-hidden="true"></span>'],
    ]) {
      const el = write(sel, key, copy[key], inline(copy[key]) + icon);
      el.hidden ||= !visible.includes(id);
      if (el.hidden) el.removeAttribute('href');
      else el.href = '#' + id;
    }
    write('.hero-roll', 'roll', copy.roll, spans(copy.roll));
    for (const el of $$('.hero-top,.hero-actions,.hero-bottom,.hero-foot')) el.hidden = !el.querySelector(':scope > :not([hidden])');
  }

  function cards(selector, items, emptyKey, card) {
    patch($(selector), items.length ? items.map(card).join('') :
      `<p class="empty-state" ${edit(emptyKey)}>${esc(copy[emptyKey])}</p>`);
  }
  function renderPortfolio() {
    $('.stories-end').hidden = $('.stories-end p').hidden;
    $('.sheet-hint').hidden ||= !frames.length;
    const years = [...new Set(works.map(w => String(w.year || '').trim()).filter(Boolean))].sort();
    const range = years.length ? ' · ' + years[0] + (years.length > 1 ? '—' + years.at(-1) : '') : '';
    setText('#works-range', works.length ? pad(works.length) + ' ' + copy.storiesUnit + range : '');
    cards('#works-list', works, 'storiesEmpty', (w,i) => {
      const title = esc(w.title || '未命名作品'), number = pad(i+1);
      const meta = [w.location,w.year,w.frames].map(v => String(v || '').trim()).filter(Boolean).join(' / ');
      return `<article class="story-row${i % 2 ? ' story-row--reverse' : ''} reveal">
        <button class="story-media" type="button" data-story="${i}" data-cursor-label="${esc(copy.storyView)}" aria-label="进入影像故事：${title}">
          <img src="${esc(w.cover || cover)}" width="1600" height="1100" loading="lazy" decoding="async" alt="${title} 封面图">
          <span class="story-filmmark" aria-hidden="true"><span>${esc(copy.storyLabel)} ${number}</span><span>${esc(String(w.frames || '').trim() || 'VIEW')}</span></span>
          <span class="story-open" aria-hidden="true">${esc(copy.storyView)} <svg><use href="#icon-arrow"/></svg></span>
        </button>
        <div class="story-info">
          <span class="story-no" aria-hidden="true">${number}</span>
          <p class="eyebrow">${esc(w.category)}</p>
          <h3>${title}${w.titleEn ? ` <em>${esc(w.titleEn)}</em>` : ''}</h3>
          <p class="story-meta">${esc(meta)}</p>
          <p class="story-excerpt">${esc(w.excerpt)}</p>
          <button class="story-link" type="button" data-story="${i}" data-edit="storyRead">${esc(copy.storyRead)}${arrow}</button>
        </div></article>`;
    });
    cards('#frames-grid', frames, 'sheetEmpty', (frame,i) => {
      const caption = esc(frame.caption || '未命名印相'), number = pad(i+1);
      return `<button class="roll-frame reveal" type="button" data-roll="${i}" style="--delay:${((i%5)*.04).toFixed(2)}s" data-cursor-label="VIEW" aria-label="查看印相 ${number}：${caption}">
        <span class="roll-top" aria-hidden="true"><span>${esc(copy.frameLabel)}</span><span>${esc(copy.frameNumber)} ${number}</span></span>
        <span class="roll-img"><img src="${esc(frame.image || gallery)}" width="700" height="880" loading="lazy" decoding="async" alt="${caption}"></span>
        <span class="roll-cap"><span>${number}</span>${caption}</span></button>`;
    });
  }
  const noPhoto = note => design.textNotes || note.hideImage;
  function renderNotes() {
    cards('#notes-grid', notes, 'journalEmpty', (note,i) => {
      const title = esc(note.title || '未命名手记'), textOnly = noPhoto(note);
      return `<article class="note-card reveal${textOnly ? ' no-image' : ''}" style="--delay:${((i%3)*.08).toFixed(2)}s">
        <button class="note-open" type="button" data-note="${i}" data-cursor-label="READ" aria-label="阅读手记：${title}">
          ${textOnly ? '' : `<div class="note-media">
            <img src="${esc(note.image || gallery)}" width="1000" height="1250" loading="lazy" decoding="async" alt="${title} 配图">
            <span class="note-index" aria-hidden="true">N° ${pad(i+1)}</span></div>`}
          <div class="note-body">
            <p class="note-meta">${spans(note.meta,'·')}</p>
            <h3>${title}</h3>
            <p class="note-excerpt">${esc(note.excerpt)}</p>
            <span class="note-read" data-edit="noteRead">${esc(copy.noteRead)}${arrow}</span>
          </div></button></article>`;
    });
  }

  function rows(selector, key, template, prefix = '') {
    const el = $(selector);
    patch(el, prefix + design[key].map((row, i) => !row.some(s => s.trim()) ? '' :
      template(row.map(esc), edit(key + '.' + i), i)).join(''));
    el.hidden = !el.childElementCount;
    return !el.hidden;
  }
  function renderAbout() {
    setImage($('#about-portrait'), about.portrait || gallery, siteName + '的肖像');
    write('#about-caption-name', 'site.name', siteName);
    write('#about-caption-meta', 'portraitCaption', [city, copy.portraitCaption].filter(Boolean).join(' · '));
    write('#about-body', 'about.body', about.body, paragraphs(about.body).join(''));
    $('.signature').hidden = !about.signature && !about.signatureEn;
    rows('.about-stats', 'stats', ([value,name], attr) =>
      `<div ${attr}><dt>${name}</dt><dd>${value}</dd></div>`);
    const services = rows('.commission-grid', 'services', ([title,sub,desc], attr, i) =>
      `<article ${attr}><span>${pad(i+1)}</span><h4>${title} <em>${sub}</em></h4><p>${desc}</p></article>`);
    const history = rows('.credential-list', 'history', ([year,name,desc], attr) =>
      `<li ${attr}><span>${year}</span><p>${name}<small>${desc}</small></p></li>`);
    const clients = rows('.client-list', 'clients', ([name,sub], attr) => `<li ${attr}>${name} <span>${sub}</span></li>`);
    $('.commission-block').hidden = !services;
    $('.credential-block:first-child').hidden = !history;
    $('.credential-block:last-child').hidden = !clients;
    $('.credentials-grid').hidden = !history && !clients;
    $('.about-lower').hidden = !history && !clients && !services;
  }

  const form = $('#contact-form'), requiredLabels = {name:'姓名', email:'邮箱', message:'留言'};
  const formKey = id => 'form' + id[0].toUpperCase() + id.slice(1);
  const formLabel = id => copy[formKey(id)].trim() || requiredLabels[id] || '';
  function renderContact() {
    $('#contact').dataset.mark = copy.mark;
    $('.contact-avail').hidden = $('#contact-availability').hidden;
    $('.contact-email').hidden = !email;
    write('#contact-email-link', 'site.email', email, esc(email) + arrow).href = 'mailto:' + email;
    $('#contact-copy-email').dataset.copy = email;
    const account = copy.copyAccount ? `<button class="copy-btn copy-btn--small" type="button" id="contact-copy-wechat" data-copy="${esc(wechat)}" data-edit="copyAccount">${esc(copy.copyAccount)}</button>` : '';
    const detail = (key, value, extra) => !value ? '' : `<div><dt ${edit(key+'Label')}>${esc(copy[key+'Label'])}</dt>
      <dd><span id="contact-${key}-text" ${edit('site.'+key)}>${esc(value)}</span> ${extra}</dd></div>`;
    rows('.contact-details', 'details', ([title,value,extra], attr) =>
      `<div ${attr}><dt>${title}</dt><dd>${value} <span>${extra}</span></dd></div>`,
      detail('wechat', wechat, account) + detail('city', city, `<span data-edit="cityNote">${esc(copy.cityNote)}</span>`));
    rows('.social-links', 'links', ([name,url], attr, i) => !validLink(design.links[i][1]) ? '' :
      `<a href="${url}" target="_blank" rel="noopener noreferrer" ${attr}>${name || url} ↗</a>`);
    $('.contact-form-wrap').hidden = !design.showForm || !email;
    for (const input of form.querySelectorAll('[name]')) {
      const id = input.name, value = formLabel(id);
      write(input.labels[0], formKey(id), value, esc(value) + (input.required ? ' <span>*</span>' : ''));
      input.dataset.edit = id === 'type' ? 'types' : id + 'Hint';
      if (id !== 'type') input.placeholder = copy[id + 'Hint'];
      input.closest('.field').hidden = !value || (id === 'type' && !copy.types.trim());
    }
    patch($('#sf-type'), lines(copy.types).map(s => `<option>${esc(s)}</option>`).join(''));
    const submit = copy.submit || '生成邮件';
    write('.form-submit', 'submit', submit, esc(submit) + arrow);
    write('.form-note', 'formNote', copy.formNote, inline(copy.formNote) +
      ` <button type="button" class="inline-copy" id="form-inline-email" data-copy="${esc(email)}">${esc(email)}</button>`);
  }

  let clock;
  function updateClocks() {
    try {
      clock ??= new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false});
      const time = clock.format(new Date());
      for (const el of $$('#site-time,#menu-time')) el.textContent = time;
    } catch { /* 旧浏览器可能缺少时区数据。 */ }
  }
  function renderFooter() {
    write('#footer-copy', 'site.copyright', site.copyright || siteName);
    write('#footer-rights', 'rights', copy.rights, ' · ' + inline(copy.rights));
    write('.back-top', 'backTop', copy.backTop, inline(copy.backTop) + ' <svg aria-hidden="true"><use href="#icon-arrow-up"/></svg>');
    write('.footer-issue', 'issue', copy.issue, `${esc(brandEn)}<br><span>${esc(copy.issue)}</span>`);
    const motto = [site.tagline, copy.mottoEnd].filter(Boolean);
    write('#footer-motto', 'site.tagline', motto.join(''), motto.map(esc).join('<br>'));
    write('#footer-brand-link', 'site.name', siteName, `${esc(siteName)} <em id="footer-brand-en" data-edit="site.brandEn">${esc(brandEn)}</em>`);
    write('#footer-wordmark', 'site.brandEn', brandEn.split(/\s+/)[0].toUpperCase());
    setText('#footer-year', new Date().getFullYear());
    write('.footer-clocks', 'clockLabel', copy.clockLabel, inline(copy.clockLabel) + ' <span id="site-time">--:--</span>');
    updateClocks();
  }

  // 自由添加的图文跟随所在栏目。位置使用栏目内的相对原点，换栏目顺序后仍能找到。
  let extraNodes = new Map();
  function renderExtras() {
    const items = design.extras[BlogDesign.layoutName(design)] || {};
    const old = extraNodes;
    extraNodes = new Map();
    for (const [key, {section,text,image}] of Object.entries(items)) {
      const host = $('#' + section);
      if (!host || host.hidden || (!editing && !image && !text.trim())) continue;
      // 输入其它正文时复用原有图片，避免载入同一张大图。图文类型改变时创建新节点。
      const tag = image ? 'IMG' : 'DIV', previous = old.get(key);
      const reuse = previous?.tagName === tag && (!image || previous.getAttribute('src') === image);
      const el = reuse ? previous : document.createElement(tag);
      if (!reuse) {
        el.className = 'yeyu-extra';
        el.dataset.place = key;
        if (image) el.src = image;
      } else delete el.dataset.picked;
      if (image) { el.alt = text; el.dataset.placeLabel = text || '自由图片'; }
      else el.textContent = text.trim() ? text : '输入文字';
      host.appendChild(el);
      extraNodes.set(key, el);
    }
  }
  function render(data) {
    for (const el of extraNodes.values()) el.remove();
    ({site, hero, works, frames, notes, about} = data);
    design = create(problem(data.design) ? undefined : data.design);
    copy = design.copy;
    siteName = site.name.trim() || '个人博客';
    [brandEn, email, wechat, city] = [site.brandEn, site.email, site.wechat, site.city].map(s => s.trim());
    const {theme, look, profile, accent, order, hidden} = design, edition = Object.hasOwn(editions, look);
    Object.assign(root.dataset, {theme:look === 'auto' ? theme : look, role:profile ? theme : '', font:design.font});
    root.classList.toggle('edition', edition);
    root.classList.toggle('gallery-theme', BlogDesign.gallery(look));
    root.classList.toggle('night-theme', BlogDesign.night(look));
    root.classList.toggle('text-notes', design.textNotes);
    root.classList.toggle('no-motion', reduceMotion || !design.motion);
    for (const key of ['--gold','--gold-bright','--gold-deep']) root.style.setProperty(key,accent);
    const [r,g,b] = accent.slice(1).match(/../g)?.map(v => parseInt(v,16)) || [];
    root.style.setProperty('--accent-text', !accent ? '' : r*299 + g*587 + b*114 > 150000 ? '#141414' : '#fff');

    // 切换职业版式时临时移走经典栏目，切回后原有字段引用仍有效。
    for (const section of classic) {
      const current = $('#' + section.id);
      if (profile || (edition && section.id === 'top')) {
        if (current === section) section.replaceWith(Object.assign(document.createElement('section'), {id:section.id}));
      } else if (current !== section) current.replaceWith(section);
    }
    const main = $('#main'), visible = order.filter(id => !hidden.includes(id));
    order.forEach((id, i) => {
      const el = $('#' + id), before = main.children[i+1];
      el.hidden = hidden.includes(id);
      if (el !== before) main.insertBefore(el, before);
    });
    fillFields(data);
    renderHeader(visible);
    if (profile || edition) BlogProfiles.render({hero, design}, esc, patch);
    else renderClassicCover(visible);
    const units = Array.from(hero.titleEn).reduce((sum,c) => sum + (/[\u2E80-\u9FFF\uFF00-\uFFEF]/u.test(c) ? 2 : 1), 0);
    $(profile || edition ? '#hero-title' : '#hero-title-main').style.setProperty('--title-units', Math.max(1,units));
    if (!profile) { renderPortfolio(); renderAbout(); }
    renderNotes(); renderContact(); renderFooter(); renderExtras();
    BlogPlacement.bind(data, design, editing);
  }
  function initialPage() {
    const saved = window.MAOZI_CONTENT;
    if (location.protocol !== 'file:' || !window.BlogRoles) return saved;
    const query = new URLSearchParams(location.search), sample = query.get('sample'), look = query.get('look');
    if (jobs.includes(sample)) {
      const data = BlogProfiles.create(sample);
      if (Object.hasOwn(looks, look)) data.design.look = look;
      return data;
    }
    if (Object.hasOwn(editions, sample)) return {...saved, design:create({look:sample})};
    if (Object.hasOwn(themes, sample)) return {...saved, design:create({theme:sample})};
    return saved;
  }
  render(initialPage());
  if (editing) window.initBlogEditor(render);
  setInterval(updateClocks, 30000);

  // 顶栏、阅读进度和暗房首屏视差每帧只计算一次滚动位置。
  const header = $('#site-header'), progress = $('#page-progress-bar');
  const parallax = !reduceMotion && root.dataset.theme === 'dark' && $('#hero-image');
  let pending = false;
  function onScroll() {
    pending = false;
    const max = root.scrollHeight - innerHeight, y = Math.max(0,scrollY);
    header.classList.toggle('is-scrolled', y > 30);
    progress.style.width = (max > 0 ? Math.min(100, y / max * 100) : 0) + '%';
    if (parallax) parallax.style.transform = `translate3d(0, ${Math.min(innerHeight*.16,y*.26).toFixed(2)}px, 0)`;
  }
  window.addEventListener('scroll', () => {
    if (!pending) { pending = true; requestAnimationFrame(onScroll); }
  }, {passive:true});
  window.addEventListener('resize', onScroll);
  onScroll();

  function observe(elements, options, enter) {
    const observer = new IntersectionObserver(entries => {
      for (const {target,isIntersecting} of entries) if (isIntersecting) enter(target,observer);
    }, options);
    for (const el of elements) observer.observe(el);
  }
  const reveal = $$('.reveal'), canObserve = 'IntersectionObserver' in window;
  if (canObserve) {
    const links = $$('.primary-nav a');
    observe(new Set([...links.map(a => $(a.hash)), $('#contact')]), {rootMargin:'-38% 0px -55% 0px'}, section => {
      for (const a of links) a.classList.toggle('is-current', a.hash === '#' + section.id);
    });
  }
  if (!reduceMotion && canObserve) {
    observe(reveal, {threshold:.04, rootMargin:'0px 0px -3% 0px'}, (el,observer) => {
      el.classList.add('is-in'); observer.unobserve(el);
    });
  } else for (const el of reveal) el.classList.add('is-in');

  const menu = $('#mobile-menu'), toggle = $('.menu-toggle'), cursor = $('#view-cursor');
  const reading = $('#reading-dialog'), content = $('#reading-content'), lightbox = $('#lightbox');
  const hideCursor = () => cursor.classList.remove('is-visible');
  if (!reduceMotion && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    window.addEventListener('pointermove', event => {
      if (document.body.classList.contains('modal-open')) return;
      const target = event.target.closest('[data-cursor-label]');
      if (!target) return hideCursor();
      cursor.firstElementChild.textContent = target.dataset.cursorLabel || 'VIEW';
      cursor.style.left = event.clientX + 28 + 'px';
      cursor.style.top = event.clientY + 26 + 'px';
      cursor.classList.add('is-visible');
    });
    document.addEventListener('pointerleave', hideCursor);
  }
  function syncDialogs() {
    document.body.classList.toggle('modal-open', !!$('dialog[open]'));
    toggle.setAttribute('aria-expanded', String(menu.open));
    hideCursor();
  }
  function openDialog(dialog) { if (!dialog.open) dialog.showModal(); syncDialogs(); }
  for (const dialog of $$('dialog')) dialog.addEventListener('close', syncDialogs);
  toggle.addEventListener('click', () => openDialog(menu));

  function storyHtml(work,title) {
    const facts = [[copy.storyLocation,work.location], [copy.storyYear,work.year],
      [copy.storyFrames,work.frames], [copy.storyAuthor,siteName]]
      .filter(([label,value]) => label.trim() && String(value || '').trim())
      .map(([label,value]) => `<div class="reading-fact"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`);
    const credit = lines(work.credit).map(esc).join('<br>');
    const images = work.gallery?.length ? [work.cover || cover,...work.gallery].filter(Boolean) : [];
    const pictures = images.map((src,i) => `<figure><img src="${esc(src)}" width="1000" height="1250" loading="${i ? 'lazy' : 'eager'}"
      alt="${title} 选帧 ${pad(i+1)}" data-fallback="${i ? gallery : cover}" decoding="async"></figure>`);
    return `<div class="reading-body">
      <header class="reading-head">
        <div><p class="eyebrow">${esc(work.category)}</p><h2 id="reading-title">${title}${work.titleEn ? `<em>${esc(work.titleEn)}</em>` : ''}</h2></div>
        <p class="reading-lead">${esc(work.excerpt)}</p>
      </header>
      <div class="reading-grid">
        <div class="reading-story">${paragraphs(work.story || work.excerpt).join('')}
          ${work.quote ? `<blockquote>${esc(work.quote)}</blockquote>` : ''}</div>
        <aside class="reading-facts" aria-label="故事信息"><dl>${facts.join('')}</dl>
          ${credit ? `<p class="reading-credit"><strong>${esc(copy.storyCredits)}</strong>${credit}</p>` : ''}</aside>
      </div>
      ${pictures.length ? `<div class="reading-gallery" aria-label="故事选帧">${pictures.join('')}</div>` : ''}
    </div>`;
  }
  function noteHtml(note,title) {
    const body = paragraphs(note.body || note.excerpt);
    if (note.quote) body.splice(2,0,`<blockquote>${esc(note.quote)}</blockquote>`);
    return `<article class="note-article">
      <p class="eyebrow">${esc(note.category || copy.noteLabel)}</p>
      <h2 id="reading-title">${title}</h2>
      <p class="note-byline">${esc(note.meta)}</p>
      <div class="note-text">${body.join('')}</div>
      <p class="note-end">${esc(copy.noteEnd)}</p></article>`;
  }
  function read(item, index, isNote) {
    if (!item) return;
    const title = esc(item.title || (isNote ? '未命名手记' : '未命名作品'));
    const src = isNote ? item.image || gallery : item.cover || cover;
    const size = isNote ? 'width="1000" height="1250"' : 'width="1600" height="1100"';
    const picture = isNote && noPhoto(item) ? '' : `<figure class="reading-hero">
      <img src="${esc(src)}" ${size} alt="${title} ${isNote ? '配图' : '封面图'}" decoding="async"></figure>`;
    $('#reading-kicker').textContent = isNote ? copy.noteLabel :
      copy.storyLabel + ' ' + pad(index+1) + (item.category ? ' / ' + item.category.split('/')[0].trim() : '');
    reading.classList.toggle('reading-dialog--note',isNote);
    content.innerHTML = picture + (isNote ? noteHtml(item,title) : storyHtml(item,title));
    openDialog(reading);
    content.scrollTop = reading.scrollTop = 0;
  }

  let currentFrame = 0, touch;
  function showFrame(index) {
    if (!frames.length) return;
    currentFrame = (index + frames.length) % frames.length;
    const item = frames[currentFrame], number = pad(currentFrame + 1);
    setImage($('#lightbox-img'), item.image || gallery, item.caption || '印相 ' + number);
    setText('#lightbox-caption', item.caption || '');
    setText('#lightbox-loc', item.location || '');
    setText('#lightbox-meta', item.meta || '');
    setText('#lightbox-count', number + ' / ' + pad(frames.length));
    openDialog(lightbox);
  }
  lightbox.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    showFrame(currentFrame + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  lightbox.addEventListener('touchstart', e => { touch = e.touches[0]; }, {passive:true});
  lightbox.addEventListener('touchend', e => {
    const end = e.changedTouches[0];
    if (!touch || !end) return;
    const dx = end.clientX - touch.clientX, dy = end.clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > Math.max(45, Math.abs(dy)*1.3)) showFrame(currentFrame - Math.sign(dx));
  }, {passive:true});

  const toast = $('#toast');
  let toastTimer;
  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'),2600);
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else {
        const helper = document.createElement('textarea');
        Object.assign(helper,{value:text,readOnly:true});
        Object.assign(helper.style,{position:'fixed',opacity:'0',pointerEvents:'none'});
        document.body.append(helper);
        helper.select();
        try { if (!document.execCommand('copy')) throw Error(); }
        finally { helper.remove(); }
      }
      showToast('已复制：' + text);
    } catch { showToast('请手动复制：' + text); }
  }

  document.addEventListener('click', ({target}) => {
    if (target.matches('dialog')) return target.close();
    const trigger = target.closest('button,a');
    if (!trigger) return;
    const d = trigger.dataset;
    if ('story' in d) read(works[d.story], +d.story, false);
    else if ('note' in d) read(notes[d.note], +d.note, true);
    else if ('roll' in d) showFrame(+d.roll);
    else if ('lightboxPrev' in d) showFrame(currentFrame - 1);
    else if ('lightboxNext' in d) showFrame(currentFrame + 1);
    else if ('closeLightbox' in d || 'closeDialog' in d || 'closeMenu' in d) trigger.closest('dialog').close();
    else if ('copy' in d) copyText(d.copy);
  });

  form.addEventListener('input', e => e.target.classList.remove('is-invalid'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const status = $('#form-status');
    let invalid;
    for (const input of form.querySelectorAll('[required]')) {
      const missing = !input.checkValidity() || !input.value.trim();
      input.classList.toggle('is-invalid', missing);
      if (missing) invalid ||= input;
    }
    if (invalid) {
      status.textContent = '请先补全标有 * 的项目，并检查邮箱格式。';
      invalid.reportValidity();
      invalid.focus();
      return;
    }
    if (!email || !design.showForm || editing) return;
    const value = id => form.elements.namedItem(id).value.trim();
    const type = copy.formType && value('type'), place = copy.formPlace && value('place');
    const subject = [copy.subject, type, value('name')].filter(Boolean).join('｜');
    const label = id => (copy[formKey(id)] || requiredLabels[id]) + '：';
    const body = ['你好：', '', label('name') + value('name'), label('email') + value('email')];
    if (type) body.push(copy.formType + '：' + type);
    if (place) body.push(copy.formPlace + '：' + place);
    body.push('', label('message'), value('message'));
    status.textContent = '邮件草稿已生成，正在唤起你的邮件客户端……若没有自动打开，请直接复制邮箱写信。';
    showToast('邮件草稿已生成');
    location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.join('\n'))}`;
  });
})();
