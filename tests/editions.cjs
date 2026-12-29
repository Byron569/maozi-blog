/* 运行 node tests/editions.cjs，需要 playwright-core 和 Chrome，可用 CHROME_PATH 指定浏览器。
 * 复用一个离线网页，依次测试每套版式的四种身份和图文博客。导出测试仅使用临时目录。 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const design = require('../app/site/design');
const { withPublicSite } = require('../app/public-site');

const root = path.resolve(__dirname, '../app/site');
const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
const classic = JSON.parse(source.slice(source.indexOf('{'), source.lastIndexOf('}') + 1));
const serialize = data => 'window.MAOZI_CONTENT = ' + JSON.stringify(data) + ';\n';
const widths = [1440, 390, 320];
const looks = Object.keys(design.editions);

function expected(theme) {
  if (theme === 'dark') {
    return {
      role: '', name: classic.site.name, title: [classic.hero.titleEn, classic.hero.titleCn],
      blocks: [], works: classic.works.length, frames: classic.frames.length,
      notes: classic.notes.map(n => n.title),
    };
  }
  const role = require(path.join(root, theme + '.js'));
  return {
    role: theme, name: role.name, title: [role.titleEn, role.titleCn],
    blocks: role.blocks.map(b => [b.title, b.items.length]), works: 0, frames: 0,
    notes: role.notes.map(n => n.title),
  };
}

async function inspectContent(page) {
  return page.evaluate(async () => {
    // 即使没有滚到页面底部，也要检测懒加载图片和意外触发的占位图回退。
    const all = selector => Array.from(document.querySelectorAll(selector));
    await Promise.all(all('main img').map(async img => {
      img.loading = 'eager';
      await img.decode();
      if (!img.naturalWidth || img.dataset.fallbackApplied) throw Error('图片加载失败 ' + img.src);
    }));
    return {
      theme: document.documentElement.dataset.theme,
      edition: document.documentElement.classList.contains('edition'),
      role: document.documentElement.dataset.role,
      name: document.querySelector('#brand-cn').textContent,
      title: all('#hero-title > *').map(el => el.textContent),
      blocks: all('.profile-block').map(b => [b.querySelector('h2').textContent, b.querySelectorAll('article').length]),
      works: all('#works-list .story-row').length,
      frames: all('#frames-grid [data-roll]').length,
      notes: all('#notes-grid h3').map(el => el.textContent),
      cover: document.querySelector('.profile-panel').dataset.cover,
      pictures: all('.profile-photo').map(img => img.getAttribute('src')),
    };
  });
}

async function inspectLayout(page, look, cover, width) {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
  await page.evaluate(async ({ look, cover, width }) => {
    await document.fonts.ready;
    const doc = document.documentElement;
    if (doc.scrollWidth !== width) throw Error('页面宽度为 ' + doc.scrollWidth);
    const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    for (const selector of ['#hero-title', '#stories', '#contact-sheet', '#about', '#journal', '#contact', '.note-open']) {
      if (!visible(document.querySelector(selector))) throw Error('未显示 ' + selector);
    }
    // 插画可延伸到屏幕外，标题和操作按钮必须在可见范围内。
    for (const el of document.querySelectorAll('#hero-title, .hero-actions .btn, .menu-toggle, .note-open, .form-submit')) {
      if (!visible(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.right > width + 1) throw Error('元素超宽 ' + (el.id || el.className));
    }
    const art = document.querySelector('.edition-art');
    if (cover !== 'art') {
      if (art || (cover === 'photo' && !visible(document.querySelector('.profile-photo')))) {
        throw Error('首屏图片模式不正确');
      }
      return;
    }
    if (!visible(art) || !art.offsetWidth || !art.offsetHeight) throw Error('未显示首屏插画');
    // 有的插画由左右两个伪元素共同绘制，也可能与渐变叠放。
    const urls = new Set();
    for (const pseudo of [null, '::before', '::after']) {
      const bg = getComputedStyle(art, pseudo).backgroundImage;
      for (const [, url] of bg.matchAll(/url\("([^"]+)"\)/g)) urls.add(url);
    }
    const target = new URL('art/' + look + '.svg', location.href).href;
    if (![...urls].some(url => url.split('#')[0] === target)) throw Error('插画来源与版式不符 ' + [...urls]);
    for (const url of urls) {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw Error('无法解码 ' + url);
    }
  }, { look, cover, width });
}

async function run() {
  assert.ok(looks.length >= 10);
  assert.equal(design.jobs.length, 4);
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
    const errors = [];
    let base, label;
    const fail = reason => errors.push(label + ' ' + reason);
    page.on('request', req => {
      if (!req.url().startsWith(base) && !req.url().startsWith('data:')) fail('站点外资源 ' + req.url());
    });
    page.on('requestfailed', req => {
      if (req.failure().errorText !== 'net::ERR_ABORTED') fail('加载失败 ' + req.url());
    });
    page.on('pageerror', e => fail(e.message));
    page.on('console', msg => { if (msg.type() === 'error') fail(msg.text()); });

    async function check(dir, look, theme, mode = 'art') {
      const exported = dir !== root;
      base = pathToFileURL(dir + path.sep).href;
      label = [look, theme, mode].join('/');
      const params = theme === 'dark' ? { sample: look } : { sample: theme, look };
      const query = exported ? '' : '?' + new URLSearchParams(params);
      try {
        await page.goto(base + 'index.html' + query);
        assert.deepEqual(await inspectContent(page), {
          theme: look, edition: true, ...expected(theme), cover: mode,
          pictures: mode === 'photo' ? [classic.hero.image] : [],
        });
        if (exported) {
          const data = await page.evaluate(() => window.MAOZI_CONTENT);
          assert.equal(data.design.theme, theme);
          assert.equal(data.design.look, look);
          assert.equal(design.problem(data.design), '');
          assert.equal(data.hero.image, mode === 'photo' ? classic.hero.image : '');
          assert.equal(fs.existsSync(path.join(dir, classic.hero.image)), mode === 'photo');
        }
      } catch (e) {
        fail(e.message);
        return;
      }
      for (const width of widths) {
        try { await inspectLayout(page, look, mode, width); }
        catch (e) { fail(width + 'px ' + e.message); }
      }
    }

    for (const look of looks) {
      const before = errors.length;
      for (const theme of [...design.jobs, 'dark']) await check(root, look, theme);
      console.log(before === errors.length ? '✓' : '✗', look, '四种身份和图文博客', widths.join('/'));
    }
    // 验证真实的公开副本不依赖源码目录或示例参数，且只在用户选择照片时保留原图。
    for (const coverMode of ['art', 'photo', 'none']) {
      const data = { ...classic, design: design.create({ theme: 'dark', look: 'ink', coverMode }) };
      await withPublicSite(root, data, serialize, dir => check(dir, 'ink', 'dark', coverMode));
    }
    assert.deepEqual(errors, [], errors.join('\n'));
    console.log('✓ 墨色远山导出后独立显示插画、照片或无图首页');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
