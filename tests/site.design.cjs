/*
 * 运行 node tests/site.design.cjs，需要 playwright-core 和 Chrome。
 * 可设置 CHROME_PATH 指向其他 Chromium 浏览器。仅在浏览器内替换测试数据，
 * 不写入站点或用户目录，不启动服务器，也不会调用邮件客户端。
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const design = require('../app/site/design.js');

const root = path.join(__dirname, '..', 'app', 'site');
const home = pathToFileURL(path.join(root, 'index.html')).href;
const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
const sample = JSON.parse(source.slice(source.indexOf('{'), source.lastIndexOf('}') + 1));
const themes = ['dark', 'paper', 'studio', 'diary'];
const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };
const order = ['journal', 'about', 'stories', 'contact-sheet', 'contact'];

function fixture(theme) {
  const data = structuredClone(sample);
  data.site.name = '爱旅行的小叶和朋友们';
  data.site.brandEn = 'TRAVEL NOTES FROM THE COAST';
  data.design = {
    theme, order, primaryTarget: 'journal', secondaryTarget: 'about',
    copy: {
      'nav-journal': '旅行日志', 'sub-journal': 'Trips', journalTitle: '路上\n<随记>',
      formName: '你的称呼', formType: '话题', types: '读者来信\n活动邀请',
      messageHint: '在这里写留言', submit: '准备邮件', storyAuthor: '创作者',
    },
    links: [['主页 & 作品', 'https://example.com/?a=1&b=2'], ['不支持的链接', 'about:blank']],
    stats: [['12', '座城市']], services: [['旅行', 'Travel', '走遍四季']],
    history: [['2025', '第一站', '春天']], clients: [['合作伙伴', '青山社']],
    details: [['值班日', '周一', '下午']],
  };
  data.notes[0].hideImage = true;
  data.notes[1].hideImage = false;
  data.works[1].gallery = [];
  return data;
}

async function inspectLayout(page) {
  const issues = await page.evaluate(async () => {
    await document.fonts.ready;
    const issues = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width + 1) issues.push('页面横向溢出');
    const ids = Array.from(document.querySelectorAll('[id]'), el => el.id);
    if (ids.length !== new Set(ids).size) issues.push('存在重复 ID');
    const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    for (const a of document.querySelectorAll('a[href^="#"]')) {
      if (visible(a) && !visibleTarget(a.hash)) issues.push('锚点没有可见目标 ' + a.hash);
    }
    function visibleTarget(hash) {
      const target = document.getElementById(hash.slice(1));
      return target && visible(target);
    }
    // 部分模板会裁切背景图。单独检查可操作的按钮、标题与弹窗，避免 body 的 overflow 掩盖问题。
    for (const el of document.querySelectorAll('.brand, .header-cta, .hero-actions a, .menu-toggle, .menu-close, .menu-nav a, h1, h2, h3, dialog[open], .form-submit')) {
      if (!visible(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.right > width + 1) issues.push((el.id || el.className || el.tagName) + ' 超出可视区');
    }
    for (const dialog of document.querySelectorAll('dialog[open]:not(.mobile-menu)')) {
      if (dialog.scrollWidth > dialog.clientWidth + 1) issues.push(dialog.id + ' 内容溢出');
    }
    return issues;
  });
  assert.deepEqual(issues, []);
}

async function checkNavigation(page, expected, mobileView, navTitle) {
  const getTargets = selector => page.locator(selector + ' a').evaluateAll(links => links.map(a => a.hash.slice(1)));
  const sections = await page.locator('#main > section:visible').evaluateAll(nodes => nodes.map(el => el.id));
  assert.deepEqual(sections, ['top', ...expected]);
  assert.deepEqual(await getTargets('.footer-nav'), expected);
  assert.deepEqual(await getTargets('.menu-nav'), expected);
  assert.deepEqual(await getTargets('.primary-nav'), expected.filter(id => id !== 'contact'));
  if (mobileView) {
    await page.locator('.menu-toggle').click();
    await page.locator('#mobile-menu[open]').waitFor();
    await inspectLayout(page);
  }
  const selector = mobileView ? '.menu-nav' : '.primary-nav';
  const link = page.locator(selector + ' a[href="#journal"]');
  assert.ok((await link.textContent()).includes(navTitle));
  await link.click();
  await page.waitForURL(url => url.hash === '#journal');
  await page.locator('#mobile-menu').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => {
    const target = document.querySelector('#journal-title').getBoundingClientRect();
    return target.top >= 0 && target.top < innerHeight;
  });
}

async function checkDialogs(page, data) {
  const reading = page.locator('#reading-dialog');
  for (const index of [0, 1]) {
    await page.locator(`[data-note="${index}"]`).click();
    await reading.waitFor();
    assert.equal(await reading.locator('#reading-title').textContent(), data.notes[index].title);
    const imageCount = data.design.textNotes || data.notes[index].hideImage ? 0 : 1;
    assert.equal(await page.locator(`[data-note="${index}"] img`).count(), imageCount);
    assert.equal(await reading.locator('img').count(), imageCount);
    await inspectLayout(page);
    await page.keyboard.press('Escape');
    await reading.waitFor({ state: 'hidden' });
  }
  for (const index of [0, 1]) {
    const button = index ? '.story-link' : '.story-media';
    await page.locator(`${button}[data-story="${index}"]`).click();
    await reading.waitFor();
    const work = data.works[index];
    assert.ok((await reading.locator('#reading-title').textContent()).includes(work.title));
    const gallery = await reading.locator('.reading-gallery img').evaluateAll(nodes => nodes.map(el => el.getAttribute('src')));
    if (work.gallery.length) assert.deepEqual(gallery.slice(-work.gallery.length), work.gallery);
    else assert.deepEqual(gallery, []);
    assert.ok((await reading.locator('.reading-facts').textContent()).includes(data.design.copy.storyAuthor));
    await inspectLayout(page);
    await reading.locator('[data-close-dialog]').click();
    await reading.waitFor({ state: 'hidden' });
  }
  await page.locator('[data-roll="0"]').click();
  await page.locator('#lightbox[open]').waitFor();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#lightbox-caption').textContent(), data.frames.at(-1).caption);
  await page.locator('[data-lightbox-next]').click();
  assert.equal(await page.locator('#lightbox-img').getAttribute('src'), data.frames[0].image);
  await inspectLayout(page);
  await page.locator('[data-close-lightbox]').click();
  await page.locator('#lightbox').waitFor({ state: 'hidden' });
}

async function checkContact(page, data) {
  const copy = data.design.copy;
  const links = page.locator('.social-links a');
  assert.equal(await links.count(), 1);
  assert.equal(await links.getAttribute('href'), data.design.links[0][1]);
  assert.ok((await links.textContent()).includes(data.design.links[0][0]));
  assert.match(await links.getAttribute('rel'), /\bnoopener\b/);
  assert.ok((await page.locator('.contact-details').textContent()).includes(data.design.details[0][1]));
  assert.deepEqual(await page.locator('#sf-type option').allTextContents(), copy.types.split('\n'));
  assert.equal(await page.locator('#sf-message').getAttribute('placeholder'), copy.messageHint);
  assert.ok((await page.locator('.form-submit').textContent()).includes(copy.submit));
  await page.locator('.form-submit').click();
  assert.equal(await page.locator('#contact-form .is-invalid').count(), 3);
  await page.locator('#sf-name').fill('访客');
  await page.locator('#sf-email').fill('guest@example.com');
  await page.locator('#sf-message').fill('一条留言');
  await page.locator('#sf-type').selectOption({ index: 1 });
  assert.equal(await page.locator('#contact-form .is-invalid').count(), 0);
  assert.ok(await page.locator('#contact-form').evaluate(form => form.checkValidity()));
}

async function checkTheme(page, data, mobileView) {
  const { theme, copy } = data.design;
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
  assert.equal(await page.locator('.hero-actions .btn--gold').getAttribute('href'), '#journal');
  assert.equal(await page.locator('.hero-actions .btn--ghost').getAttribute('href'), '#about');
  assert.equal(await page.locator('#journal-title').textContent(), data.design.copy.journalTitle.replace('\n', ''));
  for (const [selector, key] of [['.story-row', 'works'], ['.roll-frame', 'frames'], ['.note-card', 'notes']]) {
    assert.equal(await page.locator(selector).count(), data[key].length);
  }
  for (const [selector, key] of [['.about-stats', 'stats'], ['.commission-grid', 'services'], ['.credential-list', 'history'], ['.client-list', 'clients']]) {
    const block = page.locator(selector);
    assert.equal(await block.locator(':scope > *').count(), 1);
    assert.ok((await block.textContent()).includes(data.design[key][0][1]));
  }
  await checkNavigation(page, order, mobileView, copy['nav-journal']);
  await checkDialogs(page, data);
  await checkContact(page, data);
  // 除了主题标记，样式表也应生效，且与编辑器显示的默认强调色一致。
  const color = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--gold').trim());
  assert.equal(color.toLowerCase(), design.themes[theme][2].toLowerCase(), '模板默认强调色与编辑器不一致');
}

async function main() {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  const errors = [];
  async function run(label, viewport, data, check) {
    const mobileView = viewport.width < 600;
    const page = await browser.newPage({ viewport, isMobile: mobileView, hasTouch: mobileView, locale: 'zh-CN', reducedMotion: 'reduce' });
    const faults = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => faults.push(error.message));
    page.on('requestfailed', request => faults.push(request.url() + ' ' + request.failure()?.errorText));
    page.on('console', msg => { if (msg.type() === 'error') faults.push(msg.text()); });
    try {
      if (data) {
        assert.equal(design.problem(data.design), '');
        await page.route('**/content.js', route => route.fulfill({
          contentType: 'application/javascript', body: 'window.MAOZI_CONTENT = ' + JSON.stringify(data) + ';',
        }));
      }
      await page.goto(home);
      await inspectLayout(page);
      await check(page, data, mobileView);
      await inspectLayout(page);
      assert.deepEqual(faults, []);
      console.log('✓', label);
    } catch (error) {
      console.error('✗', label, error.stack, faults);
      errors.push(label);
    } finally {
      await page.close();
    }
  }
  try {
    await run('原始 content.js 直接打开', desktop, null, async page => {
      assert.equal(await page.title(), sample.site.seoTitle || sample.site.name);
      assert.equal(await page.locator('#brand-cn').textContent(), sample.site.name);
      assert.equal(await page.locator('.story-row').count(), sample.works.length);
      assert.ok(await page.locator('#hero-image').evaluate(img => img.complete && img.naturalWidth > 0));
    });
    for (const theme of themes) {
      for (const viewport of [desktop, mobile]) {
        await run(`${theme} / ${viewport.width}px`, viewport, fixture(theme), checkTheme);
      }
    }
    const simple = fixture('paper');
    simple.site.brandEn = simple.hero.titleEn = simple.hero.role = simple.site.email = '';
    Object.assign(simple.design, { hidden: ['contact', 'stories'], primaryTarget: 'stories', secondaryTarget: 'contact',
      textNotes: true, font: 'sans', accent: '#853840', motion: false });
    simple.design.copy.prefix = '';
    await run('隐藏栏目、单标题、纯文字手记', { width: 320, height: 720 }, simple, async page => {
      await checkNavigation(page, ['journal', 'about', 'contact-sheet'], true, simple.design.copy['nav-journal']);
      for (const sel of ['.hero-actions', '.header-cta', '#brand-en', '#hero-title-main', '#hero-role', '#hero-prefix', '#notes-grid img']) {
        assert.equal(await page.locator(sel).isVisible(), false, sel);
      }
      assert.ok(await page.locator('#hero-title-cn').isVisible());
      assert.equal(await page.locator('html').getAttribute('data-font'), 'sans');
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--gold').trim()), simple.design.accent);
      await page.locator('[data-note="1"]').click();
      await page.locator('#reading-dialog[open]').waitFor();
      assert.equal(await page.locator('#reading-content img').count(), 0);
    });
    const empty = structuredClone(sample);
    empty.works = []; empty.frames = []; empty.notes = [];
    empty.site.city = empty.site.wechat = '';
    empty.design = { showForm: false, ...Object.fromEntries(Object.keys(design.lists).map(key => [key, []])),
      copy: { storiesEmpty: '作品待补', sheetEmpty: '图片待补', journalEmpty: '文章待补' } };
    await run('全部列表留空、关闭表单', mobile, empty, async page => {
      assert.deepEqual(await page.locator('main .empty-state:visible').allTextContents(), Object.values(empty.design.copy));
      for (const sel of ['.about-stats', '.about-lower', '.contact-details', '.social-links', '.sheet-hint', '.contact-form-wrap']) {
        assert.equal(await page.locator(sel).isVisible(), false, sel);
      }
    });
    const noEmail = fixture('studio');
    noEmail.site.email = '';
    noEmail.design.copy['nav-about'] = '';
    await run('邮箱与导航名称留空', desktop, noEmail, async page => {
      assert.ok(await page.locator('#contact').isVisible());
      assert.ok(await page.locator('.social-links a').isVisible());
      assert.equal(await page.locator('.contact-email, .contact-form-wrap').filter({ visible: true }).count(), 0);
      assert.equal(await page.locator('nav a[href="#about"]').count(), 0);
      assert.ok(await page.locator('#about').isVisible());
      assert.equal(await page.locator('.hero-actions .btn--ghost').getAttribute('href'), '#about');
    });
    const old = structuredClone(sample);
    delete old.design;
    await run('旧数据不含外观设置', { width: 1024, height: 768 }, old, async page => {
      assert.equal(await page.locator('html').getAttribute('data-theme'), design.create().theme);
      const menu = await page.locator('.menu-toggle').isVisible();
      await checkNavigation(page, Object.keys(design.sections), menu, design.create().copy['nav-journal']);
    });
  } finally {
    await browser.close();
  }
  if (errors.length) throw new Error('失败的浏览器场景 ' + errors.join(' / '));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
