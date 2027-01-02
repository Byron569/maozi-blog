/* 手机双列。NODE_PATH 指向含 playwright-core 的 node_modules，CHROME_PATH 可指定 Chrome。
   在一个离线 file:// 页面里调用真实站点的渲染入口。测试数据只在页面内存中变更。 */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const design = require('../app/site/design');

const site = pathToFileURL(path.resolve(__dirname, '../app/site/index.html')).href;
const widths = [320, 390, 430, 760];
const editions = Object.keys(design.editions);
const samples = [
  ...design.jobs.flatMap(role => ['auto', 'folio', 'landscape', 'chronicle', ...editions].map(look => ({role, look}))),
  ...[...Object.keys(design.themes), ...editions].map(look => ({role:'', look})),
];

async function inspect({role, look, width, custom}) {
  const blog = role ? BlogProfiles.create(role) : structuredClone(window.MAOZI_CONTENT);
  if (role) blog.design.look = look;
  else blog.design = BlogDesign.create(Object.hasOwn(BlogDesign.editions, look) ? {look} : {theme:look});
  const ids = BlogProfiles.ids;
  const longTitle = '一次横跨城市与乡野的长期记录 · ' + 'PhotoJournal2026';
  const longWord = 'FieldObservationsWithoutSpaces'.repeat(2);
  // 职业示例通常未填联系方式，补齐两个可见条目才能验证双列。
  if (!blog.design.details.length) blog.design.details = [['常驻','上海',''], ['回复','两个工作日内','']];
  blog.design.links = [['个人主页','https://example.com/'], ['作品集','https://example.com/work']];
  if (custom) {
    blog.design.details[0][1] = longWord;
    blog.design.details.push(['合作','欢迎来信','']);
    blog.design.links[0][0] = longWord;
    blog.design.links.push(['访谈','https://example.com/notes']);
    // 职业稿同时测试有图和无图的条目；图文稿测试单数作品、单数照片和全局纯文字。
    if (role) {
      for (const block of blog.design.profile.blocks) {
        block.items[0] = ['个人项目', longTitle, '夏日沿海散步记录。'.repeat(8), '标签,' + longWord,
          '查看完整记录', 'https://example.com/read', '附录', 'https://example.com/info', blog.hero.image];
        block.items[1][1] = longWord;
        block.items.at(-1)[8] = blog.hero.image;
      }
      blog.notes[0].hideImage = false;
      blog.notes[0].image = blog.hero.image;
    } else {
      blog.works.length = 3;
      blog.works[0].title = longTitle;
      blog.works[0].year = '';
      blog.works[0].gallery = blog.works[0].gallery.slice(0,1);
      blog.frames.length = 5;
      blog.frames[1].caption = longWord;
      blog.design.services[0][1] = longWord;
      blog.design.clients[0][0] = longTitle;
      blog.design.textNotes = true;
    }
    Object.assign(blog.notes[0], {title:longTitle, meta:longWord, excerpt:'在不同的城市做了一些记录。'.repeat(9)});
  }
  const problem = BlogDesign.problem(blog.design);
  if (problem) throw Error(problem);
  window.renderGridSample(blog);
  const doc = document.documentElement;
  // 强制字体请求在测量前开始，避免刚切换主题时按回退字体量宽。
  doc.getBoundingClientRect();
  await document.fonts.ready;
  if (custom && width === 320) {
    await Promise.all([...document.querySelectorAll('.profile-cover,.note-media img,.story-media img,.roll-img img')].map(async img => {
      img.loading = 'eager';
      await img.decode();
      if (!img.naturalWidth || img.dataset.fallbackApplied) throw Error('无法加载配图 ' + img.src);
    }));
  }
  const issues = [];
  const check = (ok, msg) => { if (!ok) issues.push(msg); };
  check(doc.dataset.theme === (look === 'auto' ? role : look) && doc.dataset.role === role, '模板与样例不符');
  check(doc.clientWidth === width && doc.scrollWidth <= width + 1, '页面宽度 ' + doc.scrollWidth);
  const rect = el => el.getBoundingClientRect();
  const visible = el => !!el && rect(el).width > 0 && rect(el).height > 0 && getComputedStyle(el).visibility !== 'hidden';

  function grid(selector, count, required) {
    const list = document.querySelector(selector);
    const cards = [...list.children];
    const boxes = cards.map(rect);
    check(cards.length === count && count >= 2, selector + ' 条目数错误');
    const bounds = rect(list);
    // 直接比较卡片几何位置，兼容 flex、grid、相框倾斜与末项跨列。
    for (let i = 0; i < boxes.length; i += 2) {
      const a = boxes[i], b = boxes[i+1];
      const line = selector + ' 第' + (i/2 + 1) + '行';
      if (i) check(a.top >= Math.max(boxes[i-1].bottom,boxes[i-2].bottom) - 5, line + ' 与上一行重叠');
      if (!b) continue;
      check(Math.abs(a.top - b.top) <= 16 && a.right <= b.left + 4 &&
        a.width >= bounds.width * .31 && b.width >= bounds.width * .31, line + ' 不是双列');
    }
    cards.forEach((card,i) => {
      const box = boxes[i];
      const name = selector + '[' + (i+1) + ']';
      check(visible(card) && box.left >= -1 && box.right <= width + 1, name + ' 未显示或超出屏幕');
      for (const key of required) check(visible(card.querySelector(key)), name + ' 未显示 ' + key);
      for (const el of card.querySelectorAll('h3, img, a, button, dt, dd, .profile-list p, .profile-tags, .profile-tags span, .profile-links, .roll-cap, .note-body, .note-meta')) {
        if (!visible(el)) continue;
        const r = rect(el);
        const tag = name + ' ' + (el.className || el.tagName);
        check(r.left >= box.left - 4 && r.right <= box.right + 4, tag + ' 超出卡片');
        if (el.matches('h3,a,dt,dd,.profile-list p,.profile-tags,.profile-tags span,.note-meta,.note-body,.roll-cap') && el.clientWidth) {
          check(el.scrollWidth <= el.clientWidth + 2 || getComputedStyle(el).overflowX === 'hidden', tag + ' 内容超宽');
        }
      }
    });
    return cards;
  }

  if (role) {
    if (role === 'tutor' && look === 'auto') {
      const lessons = blog.design.profile.panel.split('\n').filter(line => line.trim()).length;
      if (lessons >= 2) grid('#top .profile-panel ol', lessons, []);
    }
    for (const [i,id] of ids.entries()) {
      const items = blog.design.profile.blocks[i].items;
      const cards = grid('#' + id + ' .profile-list', items.length, ['h3']);
      items.forEach((row,j) => {
        const card = cards[j];
        const urls = [row[5],row[7]].filter(BlogDesign.validLink);
        const links = [...card.querySelectorAll('.profile-links a')];
        check(links.length === urls.length && links.every((el,k) => visible(el) && el.getAttribute('href') === urls[k] &&
          getComputedStyle(el).pointerEvents !== 'none'),
          id + ' 条目链接不符');
        check(visible(card.querySelector('.profile-cover')) === Boolean(row[8]), id + ' 条目配图不符');
      });
    }
  } else {
    grid('#works-list', blog.works.length, ['.story-media','h3']);
    grid('#frames-grid', blog.frames.length, ['.roll-img','.roll-cap']);
    grid('#about .about-stats', blog.design.stats.length, ['dt','dd']);
    grid('#about .commission-grid', blog.design.services.length, ['h4','p']);
    grid('#about .credential-list', blog.design.history.length, ['p']);
    grid('#about .client-list', blog.design.clients.length, []);
    const work = blog.works[0];
    document.querySelector('.story-media').click();
    const dialog = document.querySelector('#reading-dialog[open]');
    try {
      const images = work.gallery.length ? 1 + work.gallery.length : 0;
      const facts = [work.location,work.year,work.frames,blog.site.name].filter(Boolean).length;
      if (images >= 2) grid('.reading-gallery', images, ['img']);
      if (facts >= 2) grid('.reading-facts dl', facts, ['dt','dd']);
      check(dialog.scrollWidth <= dialog.clientWidth + 1, '作品弹窗超宽');
    } finally {
      dialog.close();
    }
  }
  const details = blog.design.details.length + Number(!!blog.site.wechat) + Number(!!blog.site.city);
  grid('.contact-details', details, ['dt','dd']);
  const links = grid('.social-links', blog.design.links.length, []);
  check(links.every((el,i) => el.getAttribute('href') === blog.design.links[i][1] &&
    el.scrollWidth <= el.clientWidth + 2), '社交链接网址错误或内容超宽');
  const notes = grid('#notes-grid', blog.notes.length, ['.note-open','h3']);
  notes.forEach((el,i) => {
    const expected = !blog.design.textNotes && !blog.notes[i].hideImage;
    check(visible(el.querySelector('.note-media')) === expected, '文章配图模式不符');
  });
  if (role && custom && width === 320) {
    // 不打开外部站点。检测两条相邻链接的实际触控区域，防止被其他卡片覆盖。
    for (const a of document.querySelectorAll('#stories article:first-child .profile-links a')) {
      a.scrollIntoView({block:'center',behavior:'instant'});
      const r = rect(a);
      check(a.contains(document.elementFromPoint(r.left + r.width/2, r.top + r.height/2)), '项目链接无法触控');
    }
  }
  return {issues, note:blog.notes[0].title, work:blog.works[0]?.title, frame:blog.frames[1]?.caption};
}

async function tap(page, selector) {
  // 用真实触摸事件检验点击位置，避免直接调用元素 click() 跳过遮挡问题。
  const point = await page.locator(selector).first().evaluate(async el => {
    el.scrollIntoView({block:'center', behavior:'instant'});
    // 等滚动和弹窗的合成层完成绘制，再按实际坐标触摸。保留元素命中检查。
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const r = el.getBoundingClientRect();
    const x = r.left + r.width/2, y = r.top + r.height/2;
    if (!el.contains(document.elementFromPoint(x,y))) throw Error('触控位置被遮挡 ' + el.className);
    return {x,y};
  });
  await page.touchscreen.tap(point.x,point.y);
}

async function interact(page, data, classic) {
  await tap(page, '.note-open');
  assert.equal(await page.locator('#reading-dialog[open] #reading-title').innerText(), data.note);
  assert.ok(await page.locator('#reading-dialog .note-text p').first().isVisible(), '文章正文未显示');
  await tap(page, '#reading-dialog .dialog-close');
  await page.locator('#reading-dialog').waitFor({state:'hidden'});
  if (classic) {
    await tap(page, '.story-media');
    assert.ok((await page.locator('#reading-dialog[open] #reading-title').innerText()).startsWith(data.work));
    await page.keyboard.press('Escape');
    await page.locator('#reading-dialog').waitFor({state:'hidden'});
    await tap(page, '.roll-frame');
    await tap(page, '[data-lightbox-next]');
    await page.locator('#lightbox[open] #lightbox-caption').filter({hasText:data.frame}).waitFor();
    await tap(page, '[data-close-lightbox]');
    await page.locator('#lightbox').waitFor({state:'hidden'});
  }
  assert.equal(await page.locator('dialog[open]').count(), 0, '弹窗未关闭');
}

async function run() {
  assert.ok(samples.length >= 116 && editions.length >= 20);
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const p = await browser.newPage({offline:true, isMobile:true, hasTouch:true, reducedMotion:'reduce'});
    p.setDefaultTimeout(4500);
    const errors = [];
    let label = '首页';
    const fail = reason => errors.push(label + ' ' + reason);
    p.on('pageerror', e => fail(e.message));
    p.on('requestfailed', r => { if (r.failure().errorText !== 'net::ERR_ABORTED') fail('资源加载失败 ' + r.url()); });
    await p.addInitScript(() => { window.initBlogEditor = render => { window.renderGridSample = render; }; });
    await p.goto(site);
    let cases = 0;
    for (const width of widths) {
      const before = errors.length;
      await p.setViewportSize({width, height:844});
      for (const custom of (width === 320 || width === 760) ? [false,true] : [false]) {
        for (const sample of samples) {
          label = [width,sample.role || 'blog',sample.look,custom ? '长文' : '示例'].join('/');
          cases++;
          try {
            const data = await p.evaluate(inspect, {...sample, width, custom});
            if (data.issues.length) fail([...new Set(data.issues)].slice(0,5).join('，'));
            if (width === 390) await interact(p,data,!sample.role);
          } catch (e) {
            fail(e.message);
            await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
          }
        }
      }
      console.log(errors.length === before ? '✓' : '✗', width + 'px', samples.length, '款身份与版式组合');
    }
    if (errors.length) throw Error(errors.length + ' 项未通过\n' + errors.slice(0,35).join('\n'));
    console.log('✓', cases, '组双列排版，涵盖课表、联系信息、社交链接和作品弹窗。390px 下另测文章、作品与相册触控。');
  } finally { await browser.close(); }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
