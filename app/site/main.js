/* 毛子个人博客 — 数据驱动的前端展示逻辑
   内容来源：同目录 content.js 中的 window.MAOZI_CONTENT
   所有文本和图片均由 content.js 提供，不在此文件中硬编码作品内容。 */
(function () {
  'use strict';

  const { create, problem, validLink } = window.BlogDesign;
  let site, hero, works, frames, notes, about, contact, design, copy, siteName, brandEn, email, wechat, city;
  const editing = typeof window.initBlogEditor === 'function';
  const reduceMotion = editing || window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.MAOZI_CONTENT?.design?.motion === false;

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const FALLBACK_COVER = 'assets/images/placeholder-cover.webp';
  const FALLBACK_GALLERY = 'assets/images/placeholder-gallery.webp';

  /* ---------- basic helpers ---------- */
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
      if (ch === '&') return '&amp;';
      if (ch === '<') return '&lt;';
      if (ch === '>') return '&gt;';
      if (ch === '"') return '&quot;';
      return '&#39;';
    });
  }

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function toParagraphs(text) {
    return String(text == null ? '' : text)
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  function toLines(text) {
    return String(text == null ? '' : text)
      .split(/\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function setText(selector, value) {
    const el = $(selector);
    if (el) el.textContent = value == null ? '' : String(value);
  }

  function attachImageFallback(img, fallback) {
    if (!img || img.dataset.hasFallback) return;
    img.dataset.hasFallback = 'yes';
    img.addEventListener('error', function onError() {
      if (img.dataset.fallbackApplied === '1') return;
      img.dataset.fallbackApplied = '1';
      img.src = fallback;
    });
  }

  function attachAllImageFallbacks(root, fallback) {
    if (!root) return;
    $$('img', root).forEach((img) => attachImageFallback(img, fallback));
  }

  // data-edit 只保存字段标识。仅桌面编辑器的本地预览会安装点选事件。
  const edit = key => `data-edit="${key}"`;
  function write(sel, key, value, markup) {
    const el = $(sel);
    el.dataset.edit = key;
    el.hidden = !String(value ?? '').trim();
    el.innerHTML = markup ?? esc(value).replace(/\n/g, '<br>');
    return el;
  }
  function label(sel, key, prefix = '', suffix = '') {
    return write(sel, key, copy[key], prefix + esc(copy[key]).replace(/\n/g, '<br>') + suffix);
  }
  function heading(sel, key) {
    const lines = toLines(copy[key]);
    const html = lines.map(esc);
    if (html.length > 1) html.splice(1, html.length - 1, '<em>' + html.slice(1).join('<br>') + '</em>');
    write(sel, key, copy[key], html.join('<br>'));
  }
  function setImage(img, path, fallback) {
    if (img.getAttribute('src') === path) return;
    attachImageFallback(img, fallback);
    img.dataset.fallbackApplied = '';
    img.src = path || fallback;
  }

  const classic = ['top', ...window.BlogProfiles.ids].map(id => document.getElementById(id));
  function switchModules(d) {
    classic.forEach(section => {
      const profile = d.profile || (section.id === 'top' && Object.hasOwn(window.BlogDesign.editions, d.look));
      const current = document.getElementById(section.id);
      if (profile && current === section) {
        const block = document.createElement('section');
        block.id = section.id;
        current.replaceWith(block);
      } else if (!profile && current !== section) current.replaceWith(section);
    });
  }

  function renderHeader() {
    const title = site.seoTitle || siteName;
    const desc = site.seoDescription || site.tagline || hero.lede || '';
    document.title = title;
    $('meta[name="description"]').content = desc;
    $('meta[property="og:title"]').content = title;
    $('meta[property="og:description"]').content = desc;
    $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--black').trim() || '#ffffff';
    write('#brand-seal', 'site.name', Array.from(siteName)[0]);
    write('#brand-cn', 'site.name', siteName);
    write('#brand-en', 'site.brandEn', brandEn);
    $('#brand-link').setAttribute('aria-label', siteName + ' — 返回首页');

    const visible = design.order.filter(id => !design.hidden.includes(id));
    design.order.forEach((id, index) => {
      const section = $('#' + id);
      section.hidden = !visible.includes(id);
      const before = $('#main').children[index + 1];
      if (before !== section) $('#main').insertBefore(section, before);
    });
    const nav = visible.filter(id => copy['nav-' + id].trim());
    const link = id => `href="#${id}" ${edit('nav-' + id)}`;
    const name = id => esc(copy['nav-' + id]);
    const sub = id => copy['sub-' + id];
    const hasCTA = visible.includes('contact') && copy.headerButton.trim();
    $('.primary-nav').innerHTML = nav.filter(id => id !== 'contact' || !hasCTA).map(id =>
      `<a ${link(id)}>${name(id)} ${esc(sub(id).toUpperCase())}</a>`).join('');
    $('.footer-nav').innerHTML = nav.map(id => `<a ${link(id)}>${name(id)}</a>`).join('');
    $('.menu-nav').innerHTML = nav.map((id, i) =>
      `<a ${link(id)} data-close-menu><span>${pad(i+1)}</span>${name(id)}<em ${edit('sub-' + id)}>${esc(sub(id))}</em></a>`).join('');
    $('.menu-toggle').hidden = !nav.length;
    label('.menu-label', 'menuTitle');
    label('#menu-watermark', 'mark');
    const arrow = ' <span aria-hidden="true">↗</span>';
    label('.header-cta', 'headerButton', '', arrow).hidden = !hasCTA;

    for (const key of ['journal', 'contact']) {
      label('.' + key + (key === 'contact' ? '-top' : '-head') + ' .eyebrow', key + 'Kicker', '<span class="eyebrow-line" aria-hidden="true"></span>');
      heading('#' + key + '-title', key + 'Title');
    }
    label('.journal-aside', 'journalIntro');
    if (design.profile || Object.hasOwn(window.BlogDesign.editions, design.look)) {
      window.BlogProfiles.render({hero, design}, esc);
      attachImageFallback($('.landscape-photo, .profile-photo'), FALLBACK_COVER);
      $$('.profile-cover').forEach(el => attachImageFallback(el, FALLBACK_GALLERY));
      if (design.profile) return;
    } else renderClassicCover(visible, arrow);
    renderClassicHeaders();
  }

  function renderClassicCover(visible, arrow) {
    setImage($('#hero-image'), hero.image, FALLBACK_COVER);
    write('#hero-kicker', 'hero.kicker', hero.kicker);
    write('#hero-topright', 'hero.topRight', hero.topRight);
    write('#hero-role', 'hero.role', hero.role);
    write('#hero-title-cn', 'hero.titleCn', hero.titleCn);
    write('#hero-lede', 'hero.lede', hero.lede);
    label('#hero-prefix', 'prefix');
    const words = String(hero.titleEn || '').trim().split(/\s+/).filter(Boolean);
    const markup = words.map((word, index) => {
      if (word === '&' || word === '＆') return '<span class="hero-amp">&amp;</span>';
      const gold = index === words.length - 1 ? ' hero-word--gold' : '';
      return `<span class="word-mask"><em class="hero-word${gold}">${esc(word)}</em></span>`;
    }).join(' ');
    write('#hero-title-main', 'hero.titleEn', hero.titleEn, `<span class="hero-title-text">${markup}</span>`);
    const units = Array.from(hero.titleEn).reduce((sum, c) => sum + (/[\u2E80-\u9FFF\uFF00-\uFFEF]/u.test(c) ? 2 : 1), 0);
    $('#hero-title-main').style.setProperty('--title-units', Math.max(1, units));
    $('#hero-title').classList.toggle('single-title', !words.length);
    const buttons = [
      ['.hero-actions .btn--gold', 'primary', design.primaryTarget, ' <span aria-hidden="true">↓</span>'],
      ['.hero-actions .btn--ghost', 'secondary', design.secondaryTarget, arrow],
      ['.hero-scroll', 'scroll', visible[0], ' <span class="hero-scroll-line" aria-hidden="true"></span>'],
    ];
    for (const [sel, key, id, icon] of buttons) {
      const el = label(sel, key, '', icon);
      el.hidden ||= !visible.includes(id);
      if (el.hidden) el.removeAttribute('href');
      else el.href = '#' + id;
    }
    write('.hero-roll', 'roll', copy.roll, toLines(copy.roll).map(s => `<span>${esc(s)}</span>`).join(''));
    label('.hero-coords', 'coords');
    for (const sel of ['.hero-top', '.hero-actions', '.hero-bottom', '.hero-foot']) {
      $(sel).hidden = !$(sel + ' > :not([hidden])');
    }
  }

  function renderClassicHeaders() {
    for (const [sel, key] of [['.stories-head', 'stories'], ['.sheet-head', 'sheet'], ['.about-copy', 'about']]) {
      label(sel + ' .eyebrow', key + 'Kicker', '<span class="eyebrow-line" aria-hidden="true"></span>');
      if (key !== 'about') heading('#' + key + '-title', key + 'Title');
    }
    label('.stories-aside p', 'storiesIntro');
    $('.stories-end').hidden = label('.stories-end p', 'storiesQuote').hidden;
    label('.sheet-aside p', 'sheetIntro');
    label('.sheet-hand', 'sheetHand');
    label('.sheet-hint', 'sheetHint').hidden ||= !frames.length;
  }

  /* ---------- works ---------- */
  function renderWorks() {
    const container = $('#works-list');
    if (!container) return;
    if (!works.length) {
      container.innerHTML = `<p class="empty-state" ${edit('storiesEmpty')}>${esc(copy.storiesEmpty)}</p>`;
      setText('#works-range', '');
      return;
    }
    const years = [...new Set(works.map((w) => String(w.year || '').trim()).filter(Boolean))].sort();
    const rangeText = years.length ? `${pad(works.length)} ${copy.storiesUnit} · ${years[0]}${years.length > 1 ? '—' + years[years.length - 1] : ''}` : `${pad(works.length)} ${copy.storiesUnit}`;
    setText('#works-range', rangeText);

    container.innerHTML = works
      .map((raw, index) => {
        const w = raw || {};
        const title = String(w.title || '未命名作品');
        const titleEn = String(w.titleEn || '');
        const category = String(w.category || '');
        const metaParts = [w.location, w.year, w.frames].map((v) => String(v || '').trim()).filter(Boolean);
        const reverse = index % 2 === 1 ? ' story-row--reverse' : '';
        return `
          <article class="story-row${reverse} reveal">
            <button class="story-media" type="button" data-story="${index}" data-cursor-label="${esc(copy.storyView)}" aria-label="进入影像故事：${esc(title)}">
              <img src="${esc(w.cover || FALLBACK_COVER)}" width="1600" height="1100" loading="lazy" decoding="async" alt="${esc(title)} 封面图">
              <span class="story-filmmark" aria-hidden="true"><span>${esc(copy.storyLabel)} ${pad(index + 1)}</span><span>${esc(String(w.frames || 'VIEW').trim() || 'VIEW')}</span></span>
              <span class="story-open" aria-hidden="true">${esc(copy.storyView)} <svg><use href="#icon-arrow"/></svg></span>
            </button>
            <div class="story-info">
              <span class="story-no" aria-hidden="true">${pad(index + 1)}</span>
              <p class="eyebrow">${esc(category)}</p>
              <h3>${esc(title)}${titleEn ? ` <em>${esc(titleEn)}</em>` : ''}</h3>
              <p class="story-meta">${esc(metaParts.join(' / '))}</p>
              <p class="story-excerpt">${esc(w.excerpt || '')}</p>
              <button class="story-link" type="button" data-story="${index}" ${edit("storyRead")}>${esc(copy.storyRead)} <span aria-hidden="true">↗</span></button>
            </div>
          </article>`;
      })
      .join('');
    attachAllImageFallbacks(container, FALLBACK_COVER);
  }

  /* ---------- contact sheet ---------- */
  function renderFrames() {
    const container = $('#frames-grid');
    if (!container) return;
    if (!frames.length) {
      container.innerHTML = `<p class="empty-state" ${edit('sheetEmpty')}>${esc(copy.sheetEmpty)}</p>`;
      return;
    }
    container.innerHTML = frames
      .map((raw, index) => {
        const f = raw || {};
        const caption = String(f.caption || '未命名印相');
        return `
          <button class="roll-frame reveal" type="button" data-roll="${index}" style="--delay:${((index % 5) * 0.04).toFixed(2)}s" data-cursor-label="VIEW" aria-label="查看印相 ${pad(index + 1)}：${esc(caption)}">
            <span class="roll-top" aria-hidden="true"><span>${esc(copy.frameLabel)}</span><span>${esc(copy.frameNumber)} ${pad(index + 1)}</span></span>
            <span class="roll-img"><img src="${esc(f.image || FALLBACK_GALLERY)}" width="700" height="880" loading="lazy" decoding="async" alt="${esc(caption)}"></span>
            <span class="roll-cap"><span>${pad(index + 1)}</span>${esc(caption)}</span>
          </button>`;
      })
      .join('');
    attachAllImageFallbacks(container, FALLBACK_GALLERY);
  }

  /* ---------- about ---------- */
  function renderRows(selector, key, render) {
    const el = $(selector);
    el.innerHTML = design[key].map((row, index) => {
      if (!row.some(s => s.trim())) return '';
      return render(row.map(esc), edit(key + '.' + index), index);
    }).join('');
    el.hidden = !el.childElementCount;
    return !el.hidden;
  }

  function renderAbout() {
    const portrait = $('#about-portrait');
    setImage(portrait, about.portrait, FALLBACK_GALLERY);
    portrait.alt = siteName + '的肖像';
    write('#about-caption-name', 'site.name', siteName);
    write('#about-caption-meta', 'portraitCaption', [city, copy.portraitCaption].filter(Boolean).join(' · '));
    label('.portrait-mark', 'portraitMark');
    const lines = toLines(about.title);
    write('#about-title', 'about.title', about.title, lines.map((s, i) =>
      lines.length > 1 && i === lines.length - 1 ? `<em>${esc(s)}</em>` : esc(s)).join('<br>'));
    write('#about-lead', 'about.lead', about.lead);
    write('#about-body', 'about.body', about.body, toParagraphs(about.body).map(s => `<p>${esc(s)}</p>`).join(''));
    write('#about-signature', 'about.signature', about.signature);
    write('#about-signature-en', 'about.signatureEn', about.signatureEn);
    $('.signature').hidden = !about.signature && !about.signatureEn;
    renderRows('.about-stats', 'stats', ([value, name], attr) =>
      `<div ${attr}><dt>${name}</dt><dd>${value}</dd></div>`);
    label('.commission-block h3', 'servicesTitle');
    label('.credential-block:first-child h3', 'historyTitle');
    label('.credential-block:last-child h3', 'clientsTitle');
    label('.client-note', 'clientsNote');
    const services = renderRows('.commission-grid', 'services', ([title, sub, desc], attr, i) =>
      `<article ${attr}><span>${pad(i+1)}</span><h4>${title} <em>${sub}</em></h4><p>${desc}</p></article>`);
    const history = renderRows('.credential-list', 'history', ([year, name, desc], attr) =>
      `<li ${attr}><span>${year}</span><p>${name}<small>${desc}</small></p></li>`);
    const clients = renderRows('.client-list', 'clients', ([name, sub], attr) =>
      `<li ${attr}>${name} <span>${sub}</span></li>`);
    $('.commission-block').hidden = !services;
    $('.credential-block:first-child').hidden = !history;
    $('.credential-block:last-child').hidden = !clients;
    $('.credentials-grid').hidden = !history && !clients;
    $('.about-lower').hidden = !history && !clients && !services;
  }


  /* ---------- journal notes ---------- */
  function renderNotes() {
    const container = $('#notes-grid');
    if (!container) return;
    if (!notes.length) {
      container.innerHTML = `<p class="empty-state" ${edit('journalEmpty')}>${esc(copy.journalEmpty)}</p>`;
      return;
    }
    container.innerHTML = notes
      .map((raw, index) => {
        const n = raw || {};
        const textOnly = design.textNotes || n.hideImage;
        const title = String(n.title || '未命名手记');
        const metaParts = String(n.meta || '')
          .split('·')
          .map((part) => part.trim())
          .filter(Boolean);
        return `
          <article class="note-card reveal${textOnly ? ' no-image' : ''}"  style="--delay:${((index % 3) * 0.08).toFixed(2)}s">
            <button class="note-open" type="button" data-note="${index}" data-cursor-label="READ" aria-label="阅读手记：${esc(title)}">
              ${textOnly ? '' : `<div class="note-media">
                <img src="${esc(n.image || FALLBACK_GALLERY)}" width="1000" height="1250" loading="lazy" decoding="async" alt="${esc(title)} 配图">
                <span class="note-index" aria-hidden="true">N° ${pad(index + 1)}</span>
              </div>`}
              <div class="note-body">
                <p class="note-meta">${metaParts.map((part) => `<span>${esc(part)}</span>`).join('')}</p>
                <h3>${esc(title)}</h3>
                <p class="note-excerpt">${esc(n.excerpt || '')}</p>
                <span class="note-read" ${edit("noteRead")}>${esc(copy.noteRead)} <span aria-hidden="true">↗</span></span>
              </div>
            </button>
          </article>`;
      })
      .join('');
    attachAllImageFallbacks(container, FALLBACK_GALLERY);
  }

  /* ---------- contact & footer ---------- */
  function renderContactAndFooter() {
    $('#contact').dataset.mark = copy.mark;
    $('.contact-avail').hidden = write('#contact-availability', 'site.booking', site.booking).hidden;
    write('#contact-lede', 'contact.lede', contact.lede);
    $('.contact-email').hidden = !email;
    label('.contact-email > span', 'emailLabel');
    write('#contact-email-link', 'site.email', email, esc(email) + ' <span aria-hidden="true">↗</span>').href = 'mailto:' + email;
    label('#contact-copy-email', 'copyEmail').dataset.copy = email;
    const dl = $('.contact-details');
    const wechatRow = wechat ? `<div><dt ${edit('wechatLabel')}>${esc(copy.wechatLabel)}</dt><dd><span id="contact-wechat-text" ${edit('site.wechat')}>${esc(wechat)}</span>
      ${copy.copyAccount ? `<button class="copy-btn copy-btn--small" type="button" id="contact-copy-wechat" data-copy="${esc(wechat)}" ${edit('copyAccount')}>${esc(copy.copyAccount)}</button>` : ''}</dd></div>` : '';
    const cityRow = city ? `<div><dt ${edit('cityLabel')}>${esc(copy.cityLabel)}</dt><dd><span id="contact-city-text" ${edit('site.city')}>${esc(city)}</span> <span ${edit('cityNote')}>${esc(copy.cityNote)}</span></dd></div>` : '';
    renderRows('.contact-details', 'details', ([title, value, extra], attr) =>
      `<div ${attr}><dt>${title}</dt><dd>${value} <span>${extra}</span></dd></div>`);
    dl.insertAdjacentHTML('afterbegin', wechatRow + cityRow);
    dl.hidden = !dl.childElementCount;
    renderRows('.social-links', 'links', ([name, url], attr, i) => !validLink(design.links[i][1]) ? '' :
      `<a href="${url}" target="_blank" rel="noopener noreferrer" ${attr}>${name || url} ↗</a>`);
    $('.contact-form-wrap').hidden = !design.showForm || !email;
    label('.form-kicker span:first-child', 'formKicker');
    label('.form-kicker span:last-child', 'formTitle');
    for (const id of ['name', 'email', 'place', 'message', 'type']) {
      const input = $('#sf-' + id);
      const key = 'form' + id[0].toUpperCase() + id.slice(1);
      const value = copy[key].trim() || {name:'姓名', email:'邮箱', message:'留言'}[id] || '';
      write(`label[for="sf-${id}"]`, key, value, esc(value) + (input.required ? ' <span>*</span>' : ''));
      input.dataset.edit = id === 'type' ? 'types' : id + 'Hint';
      if (id !== 'type') input.placeholder = copy[id + 'Hint'];
      input.closest('.field').hidden = !value || (id === 'type' && !copy.types.trim());
    }
    $('#sf-type').innerHTML = toLines(copy.types).map(s => `<option>${esc(s)}</option>`).join('');
    write('.form-submit', 'submit', copy.submit || '生成邮件', esc(copy.submit || '生成邮件') + ' <span aria-hidden="true">↗</span>');
    label('.form-note', 'formNote', '', ` <button type="button" class="inline-copy" id="form-inline-email" data-copy="${esc(email)}">${esc(email)}</button>`);
    write('#menu-email', 'site.email', email).href = 'mailto:' + email;
    write('#menu-city', 'site.city', city);
    $('.menu-foot').hidden = design.hidden.includes('contact');
    write('#footer-copy', 'site.copyright', site.copyright || siteName);
    label('#footer-rights', 'rights', ' · ');
    label('.footer-disclaimer', 'disclaimer');
    label('.back-top', 'backTop', '', ' <svg aria-hidden="true"><use href="#icon-arrow-up"/></svg>');
    write('.footer-issue', 'issue', copy.issue, esc(brandEn) + '<br><span>' + esc(copy.issue) + '</span>');
    const motto = [site.tagline, copy.mottoEnd].filter(Boolean);
    write('#footer-motto', 'site.tagline', motto.join(''), motto.map(esc).join('<br>'));
    write('#footer-brand-link', 'site.name', siteName, `${esc(siteName)} <em id="footer-brand-en" ${edit('site.brandEn')}>${esc(brandEn)}</em>`);
    write('#footer-wordmark', 'site.brandEn', brandEn.split(/\s+/)[0].toUpperCase());
    setText('#footer-year', new Date().getFullYear());
    label('.footer-clocks', 'clockLabel', '', ' <span id="site-time">--:--</span>');
    updateClocks();
  }

  function render(data) {
    ({ site, hero, works, frames, notes, about, contact } = data);
    design = create(problem(data.design) ? undefined : data.design);
    copy = design.copy;
    siteName = site.name.trim() || '个人博客';
    brandEn = site.brandEn.trim();
    email = site.email.trim();
    wechat = site.wechat.trim();
    city = site.city.trim();
    const root = document.documentElement;
    root.dataset.theme = design.look === 'auto' ? design.theme : design.look;
    root.dataset.role = design.profile ? design.theme : '';
    root.classList.toggle('edition', Object.hasOwn(window.BlogDesign.editions, design.look));
    root.dataset.font = design.font;
    root.classList.toggle('text-notes', design.textNotes);
    root.classList.toggle('no-motion', reduceMotion || !design.motion);
    const color = design.accent;
    for (const name of ['--gold', '--gold-bright', '--gold-deep', '--accent-text']) root.style.removeProperty(name);
    if (color) {
      const [r, g, b] = color.slice(1).match(/../g).map(v => parseInt(v, 16));
      const light = (r*299 + g*587 + b*114) > 150000;
      root.style.setProperty('--gold', color);
      root.style.setProperty('--gold-bright', color);
      root.style.setProperty('--gold-deep', color);
      root.style.setProperty('--accent-text', light ? '#141414' : '#fff');
    }
    switchModules(design);
    renderHeader();
    if (!design.profile) {
      renderWorks();
      renderFrames();
      renderAbout();
    }
    renderNotes();
    renderContactAndFooter();
    window.BlogPlacement.bind(data, design, editing);
  }
  // 本地样板页只读示例，编辑器及发布后的网站均直接使用保存的内容。
  function initialPage() {
    const saved = window.MAOZI_CONTENT;
    if (location.protocol !== 'file:' || !window.BlogRoles) return saved;
    const query = new URLSearchParams(location.search);
    const sample = query.get('sample');
    if (window.BlogDesign.jobs.includes(sample)) {
      const data = window.BlogProfiles.create(sample);
      const look = query.get('look');
      if (Object.hasOwn(window.BlogDesign.looks, look)) data.design.look = look;
      return data;
    }
    if (Object.hasOwn(window.BlogDesign.editions, sample)) return {...saved, design: create({look:sample})};
    if (Object.hasOwn(window.BlogDesign.themes, sample)) return {...saved, design: create({theme:sample})};
    return saved;
  }
  render(initialPage());
  if (editing) window.initBlogEditor(render);


  /* ---------- dialogs & shared state ---------- */
  const allDialogs = $$('dialog');
  const mobileMenu = $('#mobile-menu');
  const menuToggle = $('.menu-toggle');
  const readingDialog = $('#reading-dialog');
  const readingContent = $('#reading-content');
  const readingKicker = $('#reading-kicker');
  const lightbox = $('#lightbox');
  const viewCursor = $('#view-cursor');
  const viewCursorLabel = viewCursor ? $('span', viewCursor) : null;
  const heroParallaxImage = $('#hero-image');

  function hideViewCursor() {
    if (viewCursor) viewCursor.classList.remove('is-visible');
  }

  function syncUI() {
    const anyOpen = Boolean(document.querySelector('dialog[open]'));
    document.body.classList.toggle('modal-open', anyOpen);
    if (anyOpen) hideViewCursor();
  }

  allDialogs.forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', syncUI);
  });

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      mobileMenu.showModal();
      menuToggle.setAttribute('aria-expanded', 'true');
      syncUI();
    });
    mobileMenu.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-menu]')) mobileMenu.close();
    });
    mobileMenu.addEventListener('close', () => {
      menuToggle.setAttribute('aria-expanded', 'false');
      syncUI();
    });
  }

  /* ---------- header, progress & clocks ---------- */
  const header = $('#site-header');
  const progressBar = $('#page-progress-bar');

  function onScrollHeader() {
    const y = window.scrollY || window.pageYOffset;
    if (header) header.classList.toggle('is-scrolled', y > 30);
    if (progressBar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progressBar.style.width = (max > 0 ? Math.min(100, Math.max(0, (y / max) * 100)) : 0) + '%';
    }
  }
  window.addEventListener('scroll', onScrollHeader, { passive: true });
  window.addEventListener('resize', onScrollHeader);
  onScrollHeader();

  function updateClocks() {
    try {
      const time = new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(new Date());
      $$('#site-time, #menu-time').forEach((el) => {
        el.textContent = time;
      });
    } catch (error) {
      /* Intl time zones are available in all supported browsers; fail quietly if not. */
    }
  }
  updateClocks();
  window.setInterval(updateClocks, 30000);

  /* ---------- scroll spy ---------- */
  const navLinks = $$('.primary-nav a');
  const spySections = navLinks
    .map((a) => {
      const href = a.getAttribute('href');
      return href && href.startsWith('#') ? document.querySelector(href) : null;
    })
    .filter(Boolean);
  const contactSection = $('#contact');
  if (contactSection && !spySections.includes(contactSection)) spySections.push(contactSection);

  if ('IntersectionObserver' in window && spySections.length) {
    const spyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          navLinks.forEach((a) => {
            a.classList.toggle('is-current', a.getAttribute('href') === '#' + entry.target.id);
          });
        });
      },
      { rootMargin: '-38% 0px -55% 0px', threshold: 0 }
    );
    spySections.forEach((section) => spyObserver.observe(section));
  }

  /* ---------- hero parallax ---------- */
  let heroTick = false;
  function updateHeroParallax() {
    if (!heroParallaxImage) return;
    const y = window.scrollY || window.pageYOffset;
    const viewport = window.innerHeight || 800;
    const offset = Math.min(viewport * 0.16, Math.max(0, y) * 0.26);
    heroParallaxImage.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
    heroTick = false;
  }
  if (!reduceMotion && design.theme === 'dark' && design.look === 'auto') {
    window.addEventListener(
      'scroll',
      () => {
        if (heroTick) return;
        heroTick = true;
        requestAnimationFrame(updateHeroParallax);
      },
      { passive: true }
    );
    window.addEventListener('resize', updateHeroParallax);
    updateHeroParallax();
  }

  /* ---------- reveal ---------- */
  const revealEls = $$('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.04, rootMargin: '0px 0px -3% 0px' }
    );
    revealEls.forEach((el) => revealObserver.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- view cursor labels ---------- */
  if (viewCursor && viewCursorLabel && finePointer && !reduceMotion) {
    window.addEventListener('pointermove', (event) => {
      if (document.querySelector('dialog[open]')) return;
      const target = event.target instanceof Element ? event.target.closest('[data-cursor-label]') : null;
      if (!target) {
        viewCursor.classList.remove('is-visible');
        return;
      }
      viewCursorLabel.textContent = target.dataset.cursorLabel || 'VIEW';
      viewCursor.style.left = event.clientX + 28 + 'px';
      viewCursor.style.top = event.clientY + 26 + 'px';
      viewCursor.classList.add('is-visible');
    });
    document.addEventListener('pointerleave', hideViewCursor);
  }

  /* ---------- reading dialog (works + notes) ---------- */
  function openStory(index) {
    const w = works[index];
    if (!w || !readingDialog || !readingContent) return;
    const title = String(w.title || '未命名作品');
    const titleEn = String(w.titleEn || '');
    const category = String(w.category || '');
    const storyParagraphs = toParagraphs(w.story || w.excerpt || '');
    const gallery = w.gallery?.length ? [w.cover || FALLBACK_COVER, ...w.gallery].filter(Boolean) : [];
    const facts = [
      [copy.storyLocation, w.location],
      [copy.storyYear, w.year],
      [copy.storyFrames, w.frames],
      [copy.storyAuthor, siteName]
    ].filter((row) => row[0].trim() && String(row[1] || '').trim());
    const creditLines = toLines(w.credit || '');

    readingDialog.classList.remove('reading-dialog--note');
    if (readingKicker) readingKicker.textContent = `${copy.storyLabel} ${pad(index + 1)}` + (category ? ' / ' + category.split('/')[0].trim() : '');

    readingContent.innerHTML = `
      <figure class="reading-hero">
        <img src="${esc(w.cover || FALLBACK_COVER)}" width="1600" height="1100" alt="${esc(title)} 封面图" decoding="async">
      </figure>
      <div class="reading-body">
        <header class="reading-head">
          <div>
            <p class="eyebrow">${esc(category)}</p>
            <h2 id="reading-title">${esc(title)}${titleEn ? `<em>${esc(titleEn)}</em>` : ''}</h2>
          </div>
          <p class="reading-lead">${esc(w.excerpt || '')}</p>
        </header>
        <div class="reading-grid">
          <div class="reading-story">
            ${storyParagraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
            ${w.quote ? `<blockquote>${esc(w.quote)}</blockquote>` : ''}
          </div>
          <aside class="reading-facts" aria-label="故事信息">
            <dl>${facts.map((row) => `<div class="reading-fact"><dt>${esc(row[0])}</dt><dd>${esc(row[1])}</dd></div>`).join('')}</dl>
            ${creditLines.length ? `<p class="reading-credit"><strong>${esc(copy.storyCredits)}</strong>${creditLines.map((line) => esc(line)).join('<br>')}</p>` : ''}
          </aside>
        </div>
        ${gallery.length ? `<div class="reading-gallery" aria-label="故事选帧">${gallery
          .map((src, gi) => {
            const imgFallback = gi === 0 ? FALLBACK_COVER : FALLBACK_GALLERY;
            return `<figure><img src="${esc(src)}" width="1000" height="1250" loading="${gi === 0 ? 'eager' : 'lazy'}" alt="${esc(title)} 选帧 ${pad(gi + 1)}" data-fallback="${imgFallback}" decoding="async"></figure>`;
          })
          .join('')}</div>` : ''}
      </div>
    `;

    $$('#reading-content img').forEach((img) => {
      attachImageFallback(img, img.dataset.fallback || FALLBACK_GALLERY);
    });

    readingDialog.showModal();
    readingDialog.scrollTop = 0;
    syncUI();
  }

  function openNote(index) {
    const n = notes[index];
    if (!n || !readingDialog || !readingContent) return;
    const title = String(n.title || '未命名手记');
    const bodyParts = toParagraphs(n.body || n.excerpt || '');
    if (n.quote) bodyParts.splice(2, 0, `__QUOTE__${n.quote}`);
    if (readingKicker) readingKicker.textContent = copy.noteLabel;
    readingDialog.classList.add('reading-dialog--note');

    readingContent.innerHTML = `
      ${design.textNotes || n.hideImage ? '' : `<figure class="reading-hero">
        <img src="${esc(n.image || FALLBACK_GALLERY)}" width="1000" height="1250" alt="${esc(title)} 配图" decoding="async">
      </figure>`}
      <article class="note-article">
        <p class="eyebrow">${esc(n.category || copy.noteLabel)}</p>
        <h2 id="reading-title">${esc(title)}</h2>
        <p class="note-byline">${esc(n.meta || '')}</p>
        <div class="note-text">${bodyParts
          .map((part) =>
            part.startsWith('__QUOTE__')
              ? `<blockquote>${esc(part.slice('__QUOTE__'.length))}</blockquote>`
              : `<p>${esc(part)}</p>`
          )
          .join('')}</div>
        <p class="note-end">${esc(copy.noteEnd)}</p>
      </article>
    `;
    $$('#reading-content img').forEach((img) => attachImageFallback(img, FALLBACK_GALLERY));

    readingDialog.showModal();
    const scrollBox = $('.reading-scroll, #reading-content', readingDialog);
    if (scrollBox) scrollBox.scrollTop = 0;
    readingDialog.scrollTop = 0;
    syncUI();
  }

  /* ---------- lightbox ---------- */
  let currentFrame = 0;
  const lightboxImg = $('#lightbox-img');
  const lightboxCaption = $('#lightbox-caption');
  const lightboxLoc = $('#lightbox-loc');
  const lightboxMeta = $('#lightbox-meta');
  const lightboxCount = $('#lightbox-count');
  if (lightboxImg) attachImageFallback(lightboxImg, FALLBACK_GALLERY);

  function updateLightbox() {
    const item = frames[currentFrame];
    if (!item) return;
    if (lightboxImg) {
      lightboxImg.src = item.image || FALLBACK_GALLERY;
      lightboxImg.alt = String(item.caption || `印相 ${pad(currentFrame + 1)}`);
      lightboxImg.dataset.fallbackApplied = '';
    }
    if (lightboxCaption) lightboxCaption.textContent = item.caption || '';
    if (lightboxLoc) lightboxLoc.textContent = item.location || '';
    if (lightboxMeta) lightboxMeta.textContent = item.meta || '';
    if (lightboxCount) lightboxCount.textContent = `${pad(currentFrame + 1)} / ${pad(frames.length)}`;
  }

  function openLightbox(index) {
    if (!lightbox || !frames.length) return;
    currentFrame = ((index % frames.length) + frames.length) % frames.length;
    updateLightbox();
    lightbox.showModal();
    syncUI();
  }

  function stepLightbox(direction) {
    if (!lightbox || !lightbox.open || !frames.length) return;
    currentFrame = (currentFrame + direction + frames.length) % frames.length;
    updateLightbox();
  }

  if (lightbox) {
    lightbox.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepLightbox(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepLightbox(1);
      }
    });

    let touchStartX = null;
    let touchStartY = null;
    lightbox.addEventListener(
      'touchstart',
      (event) => {
        if (!event.touches.length) return;
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
      },
      { passive: true }
    );
    lightbox.addEventListener(
      'touchend',
      (event) => {
        if (touchStartX === null || !event.changedTouches.length) return;
        const dx = event.changedTouches[0].clientX - touchStartX;
        const dy = event.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) stepLightbox(dx < 0 ? 1 : -1);
        touchStartX = null;
        touchStartY = null;
      },
      { passive: true }
    );
  }

  /* ---------- copy to clipboard ---------- */
  const toast = $('#toast');
  let toastTimer = 0;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2600);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        helper.style.pointerEvents = 'none';
        document.body.appendChild(helper);
        helper.select();
        const ok = document.execCommand('copy');
        helper.remove();
        if (!ok) throw new Error('copy-command-failed');
      }
      showToast(`已复制：${text}`);
    } catch (error) {
      showToast(`请手动复制：${text}`);
    }
  }

  /* ---------- global click delegation ---------- */
  document.addEventListener('click', (event) => {
    const storyTrigger = event.target.closest('[data-story]');
    if (storyTrigger) {
      openStory(Number(storyTrigger.dataset.story));
      return;
    }

    const noteTrigger = event.target.closest('[data-note]');
    if (noteTrigger) {
      openNote(Number(noteTrigger.dataset.note));
      return;
    }

    const rollTrigger = event.target.closest('[data-roll]');
    if (rollTrigger) {
      openLightbox(Number(rollTrigger.dataset.roll));
      return;
    }

    const closeDialogTrigger = event.target.closest('[data-close-dialog]');
    if (closeDialogTrigger && readingDialog) {
      readingDialog.close();
      return;
    }

    if (event.target.closest('[data-lightbox-prev]')) {
      stepLightbox(-1);
      return;
    }
    if (event.target.closest('[data-lightbox-next]')) {
      stepLightbox(1);
      return;
    }
    if (event.target.closest('[data-close-lightbox]') && lightbox) {
      lightbox.close();
      return;
    }

    const copyTrigger = event.target.closest('[data-copy]');
    if (copyTrigger) copyText(copyTrigger.dataset.copy);
  });

  /* ---------- contact form → mailto ---------- */
  const contactForm = $('#contact-form');
  if (contactForm) {
    const status = $('#form-status');
    const nameInput = $('#sf-name');
    const emailInput = $('#sf-email');
    const typeSelect = $('#sf-type');
    const placeInput = $('#sf-place');
    const messageInput = $('#sf-message');
    const requiredFields = [nameInput, emailInput, messageInput].filter(Boolean);

    contactForm.addEventListener('submit', (event) => {
      event.preventDefault();

      requiredFields.forEach((input) => {
        const invalid = !input.checkValidity() || input.value.trim() === '';
        input.classList.toggle('is-invalid', invalid);
      });

      const firstInvalid = requiredFields.find((input) => !input.checkValidity() || input.value.trim() === '');
      if (firstInvalid) {
        if (status) status.textContent = '请先补全标有 * 的项目，并检查邮箱格式。';
        firstInvalid.reportValidity();
        firstInvalid.focus();
        return;
      }

      if (!email || !design.showForm || editing) return;
      const type = copy.formType && typeSelect.value;
      const place = copy.formPlace && placeInput.value.trim();
      const subject = [copy.subject, type, nameInput.value.trim()].filter(Boolean).join('｜');
      const lines = [
        '你好：', '',
        `${copy.formName || '姓名'}：${nameInput.value.trim()}`,
        `${copy.formEmail || '邮箱'}：${emailInput.value.trim()}`,
        ...(type ? [`${copy.formType}：${type}`] : []),
        ...(place ? [`${copy.formPlace}：${place}`] : []),
        '', (copy.formMessage || '留言') + '：', messageInput.value.trim()
      ];
      const mailto =
        `mailto:${email}` +
        '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(lines.join('\n'));

      if (status) status.textContent = '邮件草稿已生成，正在唤起你的邮件客户端……若没有自动打开，请直接复制邮箱写信。';
      showToast('邮件草稿已生成');
      window.location.href = mailto;
    });

    contactForm.addEventListener('input', (event) => {
      const target = event.target;
      if (target.matches('input, textarea')) target.classList.remove('is-invalid');
    });
  }

  syncUI();
})();
