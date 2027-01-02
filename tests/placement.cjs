// 在隔离工作区验证实际鼠标拖动、历史记录、重启持久化和 ZIP 读者视图。
'use strict';

const { _electron, chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const appDir = path.resolve(__dirname, '../app');
const AdmZip = require(path.join(appDir, 'node_modules/adm-zip'));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-position-'));
const zip = path.join(dataDir, 'website.zip');
const title = '#hero-title-cn';
const photo = '.story-media';
const desktop = [31, -12];
const mobile = [-7, 15];
let photoOffset;

async function editor(check) {
  const executable = process.env.MAOZI_TEST_EXECUTABLE;
  const env = {...process.env, MAOZI_USER_DATA: dataDir};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath: executable || require(path.join(appDir, 'node_modules/electron')),
    cwd: executable ? path.dirname(executable) : appDir, env,
    args: executable ? ['--disable-gpu'] : ['--disable-gpu', appDir],
  });
  try {
    await app.evaluate(({dialog}, filePath) => {
      dialog.showSaveDialog = async () => ({canceled:false, filePath});
    }, zip);
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.bringToFront();
    await page.waitForSelector('html[data-app-state=ready] #preview-status[hidden]', {state:'attached'});
    assert.equal(await page.evaluate(async () => (await window.maozi.getAppInfo()).dataDir), dataDir);
    const iframe = await page.waitForSelector('#live-site');
    const frame = await iframe.contentFrame();
    if (check === edit) await page.click('#choose-cancel');
    await page.click('button[data-mode=position]');
    await frame.waitForSelector('html.arranging ' + title + '[data-place]');
    await check(page, frame);
    assert.deepEqual(errors, []);
  } finally { await app.close(); }
}

async function expectOffset(frame, selector, [x,y]) {
  await frame.waitForFunction(([selector,x,y]) => {
    const el = document.querySelector(selector);
    const offset = el && window.BlogPlacement.get(el);
    return offset && offset[0] === x && offset[1] === y;
  }, [selector,x,y], {polling:50, timeout:3500});
}

// 操作真实 CSS 缩放后的 iframe，先找一个未被其他可拖动元素遮挡的起点。
async function drag(page, frame, selector, dx, dy) {
  const target = frame.locator(selector + '[data-place]').first();
  const point = await target.evaluate(async el => {
    await document.fonts.ready;
    el.scrollIntoView({block:'center', behavior:'instant'});
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = el.getBoundingClientRect();
    for (const v of [0.5, 0.25, 0.75]) for (const u of [0.5, 0.15, 0.85]) {
      const x = r.x + r.width * u, y = r.y + r.height * v;
      if (document.elementFromPoint(x,y)?.closest('[data-place]') === el) return {x, y, width:innerWidth};
    }
  });
  assert.ok(point, '找不到可拖动区域 ' + selector);
  const box = await page.locator('#live-site').boundingBox();
  const scale = box.width / point.width;
  const x = box.x + point.x * scale, y = box.y + point.y * scale;
  await page.mouse.move(x, y);
  await page.keyboard.down('Alt'); // 暂停自动吸附以验证精确位移。
  await page.mouse.down();
  await page.mouse.move(x + dx * scale, y + dy * scale, {steps:8});
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await frame.waitForFunction(selector =>
    window.BlogPlacement.get(document.querySelector(selector)).some(value => value !== 0),
    selector, {polling:50, timeout:3500});
  const [a,b] = await target.evaluate(el => window.BlogPlacement.get(el));
  assert.ok(Math.abs(a - dx) <= 2 && Math.abs(b - dy) <= 2, selector + ' 拖动比例不正确 ' + [a,b]);
  return [a,b];
}

async function edit(page, frame) {
  const moveTo = async ([x,y]) => {
    await page.fill('#place-x', String(x));
    await page.fill('#place-y', String(y));
    await page.press('#place-y', 'Tab');
    await expectOffset(frame, title, [x,y]);
  };
  await expectOffset(frame, title, [0,0]);
  assert.ok(await page.isDisabled('#place-x'));
  await page.selectOption('#place-element', 'cover');
  await page.click('[data-nudge="1,0"]', {modifiers:['Shift']});
  await expectOffset(frame, '.hero-bg', [10,0]);
  await page.fill('#place-y', '2001');
  await page.press('#place-y', 'Enter');
  assert.equal(await page.inputValue('#place-y'), '0');
  await page.click('#place-reset');
  await expectOffset(frame, '.hero-bg', [0,0]);
  console.log('✓ 从列表选择背景，面板微移及超出范围的数值保护');
  const offset = await drag(page, frame, title, 39, 17);
  await page.click('#place-undo');
  await expectOffset(frame, title, [0,0]);
  await page.click('#place-redo');
  await expectOffset(frame, title, offset);
  await moveTo(desktop);
  photoOffset = await drag(page, frame, photo, 22, -19);
  await page.keyboard.press('Shift+ArrowDown');
  await expectOffset(frame, photo, [photoOffset[0], photoOffset[1] + 10]);
  await page.keyboard.press('Control+z');
  await expectOffset(frame, photo, photoOffset);
  await page.click('#place-reset');
  await expectOffset(frame, photo, [0,0]);
  await expectOffset(frame, title, desktop);
  await page.click('#place-undo');
  await expectOffset(frame, photo, photoOffset);
  console.log('✓ 缩放画布拖动文字和作品图片，数值调整、撤销、重做、仅还原选中元素');

  await page.click('[data-device=mobile]');
  await frame.waitForFunction(() => innerWidth === 390);
  await expectOffset(frame, title, [0,0]);
  await expectOffset(frame, photo, [0,0]);
  await drag(page, frame, title, -14, 18);
  await moveTo(mobile);
  await page.click('[data-device=desktop]');
  await frame.waitForFunction(() => innerWidth === 1280);
  await expectOffset(frame, title, desktop);
  await expectOffset(frame, photo, photoOffset);
  await page.waitForSelector('#save-state[data-kind=saved]');
  console.log('✓ 手机和电脑分别保存位移，切回后另一端布局保持不变');
}

async function reopen(page, frame) {
  await expectOffset(frame, title, desktop);
  await expectOffset(frame, photo, photoOffset);
  await page.click('[data-device=mobile]');
  await expectOffset(frame, title, mobile);
  const result = await page.evaluate(() => window.maozi.exportZip());
  assert.ok(result.zipBytes > 0, result.error);
  console.log('✓ 重启后两端位置保留，已生成网站 ZIP');

  await page.click('[data-device=desktop]');
  await page.click('button[data-mode=theme]');
  await page.click('button[data-theme=engineer]');
  const heading = '.profile-intro h1 span';
  await frame.waitForSelector('html[data-theme=engineer] ' + heading);
  await page.click('button[data-mode=position]');
  await frame.waitForSelector('html.arranging ' + heading);
  await drag(page, frame, heading, 23, 11);
  await page.waitForSelector('#save-state[data-kind=saved]');
  await page.click('button[data-mode=theme]');
  await page.click('button[data-theme=dark]');
  await frame.waitForSelector('html[data-theme=dark] ' + title);
  await expectOffset(frame, title, desktop);
  console.log('✓ 职业模板标题可拖动，切回图文博客保留原稿位置');
}

async function verifyReader() {
  const site = path.join(dataDir, 'offline');
  new AdmZip(zip).extractAllTo(site, true);
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(pathToFileURL(path.join(site, 'index.html')).href);
    for (const width of [1280,390,760,761]) {
      await page.setViewportSize({width, height:900});
      const expected = width <= 760 ? [mobile, [0,0]] : [desktop, photoOffset];
      // 读最终 CSS 样式，避免仅凭编辑器数据判定位置生效。
      await page.waitForFunction(([selectors, expected]) => selectors.every((selector,i) => {
        const style = getComputedStyle(document.querySelector(selector));
        const [x, y = 0] = style.translate === 'none'
          ? [parseFloat(style.left) || 0, parseFloat(style.top) || 0]
          : style.translate.split(' ').map(parseFloat);
        return x === expected[i][0] && y === expected[i][1];
      }), [[title, photo], expected], {timeout:4000});
    }
    assert.deepEqual(errors, []);
    await page.locator(photo).first().click();
    await page.waitForSelector('dialog[open]');
    console.log('✓ 解压后在 Chrome 实测 1280、390、760、761px 样式，作品图片能打开详情');
  } finally { await browser.close(); }
}

(async () => {
  await editor(edit);
  await editor(reopen);
  await verifyReader();
})().catch(err => {console.error(err); process.exitCode = 1;})
  .finally(() => fs.rmSync(dataDir, {recursive:true, force:true, maxRetries:3}));
