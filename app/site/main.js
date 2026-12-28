/* 毛子个人博客 — 数据驱动的前端展示逻辑
   内容来源：同目录 content.js 中的 window.MAOZI_CONTENT
   所有文本和图片均由 content.js 提供，不在此文件中硬编码作品内容。 */
(function () {
  'use strict';

  const DATA = window.MAOZI_CONTENT || {};
  const site = DATA.site || {};
  const hero = DATA.hero || {};
  const works = Array.isArray(DATA.works) ? DATA.works.slice() : [];
  const frames = Array.isArray(DATA.frames) ? DATA.frames.slice() : [];
  const notes = Array.isArray(DATA.notes) ? DATA.notes.slice() : [];
  const about = DATA.about || {};
  const contact = DATA.contact || {};

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    if (!img) return;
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

  /* ---------- SEO / brand ---------- */
  const siteName = String(site.name || '毛子').trim() || '毛子';
  const brandEn = String(site.brandEn || 'MAOZI PHOTOGRAPHY').trim() || 'MAOZI PHOTOGRAPHY';
  const email = String(site.email || 'hello@maozi.photo').trim() || 'hello@maozi.photo';
  const wechat = String(site.wechat || 'MAOZI_STUDIO').trim() || 'MAOZI_STUDIO';
  const city = String(site.city || '杭州 · 上海').trim() || '杭州 · 上海';
  const seoTitle = String(site.seoTitle || `${siteName}个人博客 — 摄影师 / 影像叙事者`).trim();
  const seoDesc = String(site.seoDescription || `${siteName}的摄影作品、暗房印相与影像手记。`).trim();

  document.title = seoTitle;
  const metaDesc = $('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', seoDesc);
  const ogTitle = $('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', seoTitle);
  const ogDesc = $('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', seoDesc);

  setText('#brand-seal', siteName.slice(0, 1));
  setText('#brand-cn', siteName);
  setText('#brand-en', brandEn);
  const brandLink = $('#brand-link');
  if (brandLink) brandLink.setAttribute('aria-label', `${siteName} — 返回首页`);

  /* ---------- hero ---------- */
  const heroImage = $('#hero-image');
  if (heroImage) {
    heroImage.src = hero.image || FALLBACK_COVER;
    attachImageFallback(heroImage, FALLBACK_COVER);
  }
  setText('#hero-kicker', hero.kicker || 'PORTFOLIO');
  setText('#hero-topright', hero.topRight || '');
  setText('#hero-role', hero.role || `${siteName} · 摄影师 / 影像叙事者`);
  setText('#hero-title-cn', hero.titleCn || site.tagline || '在光与暗之间');
  const heroLede = $('#hero-lede');
  if (heroLede) heroLede.textContent = hero.lede || '';

  (function renderHeroTitle() {
    const target = $('#hero-title-main');
    if (!target) return;
    const raw = String(hero.titleEn || 'Light & Dark').trim() || 'Light & Dark';
    const words = raw.split(/\s+/).filter(Boolean);
    const markup = words
      .map((word, index) => {
        if (word === '&' || word === '＆') return '<span class="hero-amp">&amp;</span>';
        const isLast = index === words.length - 1;
        return `<span class="word-mask"><em class="hero-word${isLast ? ' hero-word--gold' : ''}">${esc(word)}</em></span>`;
      })
      .join(' ');
    target.innerHTML = `<span class="hero-title-text">${markup}</span>`;
  })();

  /* ---------- works ---------- */
  function renderWorks() {
    const container = $('#works-list');
    if (!container) return;
    if (!works.length) {
      container.innerHTML = '<p class="empty-state">作品整理中，敬请期待。</p>';
      setText('#works-range', 'PORTFOLIO');
      return;
    }
    const years = [...new Set(works.map((w) => String(w.year || '').trim()).filter(Boolean))].sort();
    const rangeText = years.length ? `${pad(works.length)} STORIES · ${years[0]}${years.length > 1 ? '—' + years[years.length - 1] : ''}` : `${pad(works.length)} STORIES`;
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
            <button class="story-media" type="button" data-story="${index}" data-cursor-label="VIEW STORY" aria-label="进入影像故事：${esc(title)}">
              <img src="${esc(w.cover || FALLBACK_COVER)}" width="1600" height="1100" loading="lazy" decoding="async" alt="${esc(title)} 封面图">
              <span class="story-filmmark" aria-hidden="true"><span>STORY ${pad(index + 1)}</span><span>${esc(String(w.frames || 'VIEW').trim() || 'VIEW')}</span></span>
              <span class="story-open" aria-hidden="true">VIEW STORY <svg><use href="#icon-arrow"/></svg></span>
            </button>
            <div class="story-info">
              <span class="story-no" aria-hidden="true">${pad(index + 1)}</span>
              <p class="eyebrow">${esc(category)}</p>
              <h3>${esc(title)}${titleEn ? ` <em>${esc(titleEn)}</em>` : ''}</h3>
              <p class="story-meta">${esc(metaParts.join(' / '))}</p>
              <p class="story-excerpt">${esc(w.excerpt || '')}</p>
              <button class="story-link" type="button" data-story="${index}">阅读影像故事 <span aria-hidden="true">↗</span></button>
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
      container.innerHTML = '<p class="empty-state">暗房印相整理中。</p>';
      return;
    }
    container.innerHTML = frames
      .map((raw, index) => {
        const f = raw || {};
        const caption = String(f.caption || '未命名印相');
        return `
          <button class="roll-frame reveal" type="button" data-roll="${index}" style="--delay:${((index % 5) * 0.04).toFixed(2)}s" data-cursor-label="VIEW" aria-label="查看印相 ${pad(index + 1)}：${esc(caption)}">
            <span class="roll-top" aria-hidden="true"><span>MAOZI CONTACT</span><span>FRAME ${pad(index + 1)}</span></span>
            <span class="roll-img"><img src="${esc(f.image || FALLBACK_GALLERY)}" width="700" height="880" loading="lazy" decoding="async" alt="${esc(caption)}"></span>
            <span class="roll-cap"><span>${pad(index + 1)}</span>${esc(caption)}</span>
          </button>`;
      })
      .join('');
    attachAllImageFallbacks(container, FALLBACK_GALLERY);
  }

  /* ---------- about ---------- */
  function renderAbout() {
    const portrait = $('#about-portrait');
    if (portrait) {
      portrait.src = about.portrait || FALLBACK_GALLERY;
      portrait.alt = `${siteName}的肖像`;
      attachImageFallback(portrait, FALLBACK_GALLERY);
    }
    setText('#about-caption-name', siteName);
    setText('#about-caption-meta', `${city} · 肖像`);

    const titleEl = $('#about-title');
    if (titleEl) {
      const lines = toLines(about.title);
      if (!lines.length) {
        titleEl.textContent = '';
      } else {
        titleEl.innerHTML = lines
          .map((line, index) => (lines.length > 1 && index === lines.length - 1 ? `<em>${esc(line)}</em>` : esc(line)))
          .join('<br>');
      }
    }
    const leadEl = $('#about-lead');
    if (leadEl) leadEl.textContent = about.lead || '';
    const bodyEl = $('#about-body');
    if (bodyEl) {
      bodyEl.innerHTML = toParagraphs(about.body)
        .map((p) => `<p>${esc(p)}</p>`)
        .join('');
    }
    setText('#about-signature', about.signature || siteName);
    setText('#about-signature-en', about.signatureEn || '— Maozi');
  }

  /* ---------- journal notes ---------- */
  function renderNotes() {
    const container = $('#notes-grid');
    if (!container) return;
    if (!notes.length) {
      container.innerHTML = '<p class="empty-state">手记整理中，敬请期待。</p>';
      return;
    }
    container.innerHTML = notes
      .map((raw, index) => {
        const n = raw || {};
        const title = String(n.title || '未命名手记');
        const metaParts = String(n.meta || '')
          .split('·')
          .map((part) => part.trim())
          .filter(Boolean);
        return `
          <article class="note-card reveal" style="--delay:${((index % 3) * 0.08).toFixed(2)}s">
            <button class="note-open" type="button" data-note="${index}" data-cursor-label="READ" aria-label="阅读手记：${esc(title)}">
              <div class="note-media">
                <img src="${esc(n.image || FALLBACK_GALLERY)}" width="1000" height="1250" loading="lazy" decoding="async" alt="${esc(title)} 配图">
                <span class="note-index" aria-hidden="true">N° ${pad(index + 1)}</span>
              </div>
              <div class="note-body">
                <p class="note-meta">${metaParts.map((part) => `<span>${esc(part)}</span>`).join('')}</p>
                <h3>${esc(title)}</h3>
                <p class="note-excerpt">${esc(n.excerpt || '')}</p>
                <span class="note-read">阅读手记 <span aria-hidden="true">↗</span></span>
              </div>
            </button>
          </article>`;
      })
      .join('');
    attachAllImageFallbacks(container, FALLBACK_GALLERY);
  }

  /* ---------- contact & footer ---------- */
  function renderContactAndFooter() {
    setText('#contact-availability', site.booking || '档期请来信咨询');
    setText('#contact-lede', contact.lede || '');
    const emailLink = $('#contact-email-link');
    if (emailLink) {
      emailLink.href = `mailto:${email}`;
      emailLink.innerHTML = `${esc(email)} <span aria-hidden="true">↗</span>`;
    }
    setText('#contact-wechat-text', wechat);
    setText('#contact-city-text', city);
    const copyEmail = $('#contact-copy-email');
    if (copyEmail) copyEmail.dataset.copy = email;
    const copyWechat = $('#contact-copy-wechat');
    if (copyWechat) copyWechat.dataset.copy = wechat;
    const inlineEmail = $('#form-inline-email');
    if (inlineEmail) {
      inlineEmail.textContent = email;
      inlineEmail.dataset.copy = email;
    }

    const menuEmail = $('#menu-email');
    if (menuEmail) {
      menuEmail.href = `mailto:${email}`;
      menuEmail.textContent = email;
    }
    setText('#menu-city', city);

    setText('#footer-brand-en', brandEn);
    setText('#footer-copy', site.copyright || `${siteName}个人博客`);
    const footerMotto = $('#footer-motto');
    if (footerMotto) {
      footerMotto.innerHTML = `${esc(site.tagline || '在光与暗之间')}，<br>拍下那些停留得久一点的东西。`;
    }
    const footerBrandLink = $('#footer-brand-link');
    if (footerBrandLink) footerBrandLink.setAttribute('aria-label', `${siteName} — 返回顶部`);
    // The footer brand text needs to stay in sync with the editable blog name.
    if (footerBrandLink) {
      footerBrandLink.innerHTML = `${esc(siteName)} <em id="footer-brand-en">${esc(brandEn)}</em>`;
    }
    const wordmark = $('#footer-wordmark');
    if (wordmark) wordmark.textContent = brandEn.split(/\s+/)[0].toUpperCase();
    const year = $('#footer-year');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  renderWorks();
  renderFrames();
  renderAbout();
  renderNotes();
  renderContactAndFooter();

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

  const clockEls = [$('#hangzhou-time'), $('#shanghai-time'), $('#menu-time')].filter(Boolean);
  function updateClocks() {
    try {
      const time = new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(new Date());
      clockEls.forEach((el) => {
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
  if (!reduceMotion) {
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
    const gallery = [w.cover || FALLBACK_COVER, ...(Array.isArray(w.gallery) ? w.gallery : [])].filter(Boolean);
    const facts = [
      ['地点', w.location],
      ['年份', w.year],
      ['成片', w.frames],
      ['摄影', siteName]
    ].filter((row) => String(row[1] || '').trim());
    const creditLines = toLines(w.credit || '');

    readingDialog.classList.remove('reading-dialog--note');
    if (readingKicker) readingKicker.textContent = `STORY ${pad(index + 1)} / ${category.split('/')[0].trim() || 'WORK'}`;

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
            ${creditLines.length ? `<p class="reading-credit"><strong>CREDITS / 制作</strong>${creditLines.map((line) => esc(line)).join('<br>')}</p>` : ''}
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
    if (readingKicker) readingKicker.textContent = 'FIELD NOTE / 影像手记';
    readingDialog.classList.add('reading-dialog--note');

    readingContent.innerHTML = `
      <figure class="reading-hero">
        <img src="${esc(n.image || FALLBACK_GALLERY)}" width="1000" height="1250" alt="${esc(title)} 配图" decoding="async">
      </figure>
      <article class="note-article">
        <p class="eyebrow">${esc(n.category || 'FIELD NOTE / 影像手记')}</p>
        <h2 id="reading-title">${esc(title)}</h2>
        <p class="note-byline">${esc(n.meta || '')}</p>
        <div class="note-text">${bodyParts
          .map((part) =>
            part.startsWith('__QUOTE__')
              ? `<blockquote>${esc(part.slice('__QUOTE__'.length))}</blockquote>`
              : `<p>${esc(part)}</p>`
          )
          .join('')}</div>
        <p class="note-end">— 完 —</p>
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

      const subject = `拍摄委托｜${typeSelect ? typeSelect.value : '摄影'}｜${nameInput.value.trim()}`;
      const lines = [
        '你好：',
        '',
        `我是 ${nameInput.value.trim()}。`,
        `邮箱：${emailInput.value.trim()}`,
        `拍摄类型：${typeSelect ? typeSelect.value : '待定'}`,
        `城市与时间：${placeInput && placeInput.value.trim() ? placeInput.value.trim() : '待定'}`,
        '',
        '想拍下的故事：',
        messageInput.value.trim(),
        '',
        '期待你的回复。'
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
