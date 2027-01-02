// 用浏览器模拟 IPC 延迟与故障。无真实网络连接、无文件写入。
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

function mockMain() {
  const config = { host:'first.example', username:'editor', port:22, hasPassword:true };
  const calls = window.calls = { saves:[], preview:0, test:0, deploy:0 };
  window.maozi = {
    onDeployProgress() {},
    onPrepareClose() {},
    getAppInfo: () => ({appVersion:'test'}),
    loadContent: () => ({content:structuredClone(window.MAOZI_CONTENT)}),
    loadConfig: () => ({config}),
    saveConfig: cfg => ({config:{...cfg, password:'', hasPassword:true}}),
    readImage: () => ({ok:false}),
    designer: () => { throw Error('此测试不启动预览服务器'); },
    saveContent(content) {
      calls.saves.push(structuredClone(content));
      if (calls.saves.length === 1) return new Promise(resolve => { calls.release = resolve; });
      if (calls.failSave) throw Error('模拟写入失败');
      return {ok:true};
    },
    saveImage({buffer}) {
      calls.image = new Blob([buffer], { type:'image/webp' });
      return new Promise(resolve => { calls.finishImage = () => resolve({path:'assets/images/test.webp'}); });
    },
    preview() {
      calls.preview++;
      return {ok:true};
    },
    checkSite: () => ({missing:[]}),
    testConnection() {
      calls.test++;
      return {ok:true, checks:[{ok:true, label:'模拟连接'}]};
    },
    deploy() {
      calls.deploy++;
      return {ok:true, files:1, release:'test'};
    },
  };
}

async function run(page) {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(6500);
  await page.addInitScript(mockMain);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../app/renderer/index.html')).href);
  await page.waitForSelector('html[data-app-state=ready]');
  const saved = () => page.waitForSelector('#save-state[data-kind=saved]');
  await page.click('#tab-site');
  await page.fill('#site-name', '第一稿');
  await page.focus('#site-city');
  await page.waitForFunction(() => !!calls.release);
  await page.fill('#site-name', '第二稿');
  await page.click('#btn-preview');
  assert.deepEqual(await page.evaluate(() => [calls.saves.length, calls.preview]), [1, 0]);
  await page.evaluate(() => calls.release({ok:true}));
  await page.waitForFunction(() => calls.preview === 1);
  assert.deepEqual(await page.evaluate(() => calls.saves.map(row => row.site.name)), ['第一稿', '第二稿']);
  await page.evaluate(() => { calls.failSave = true; });
  await page.fill('#site-name', '第三稿');
  await page.click('#btn-preview');
  await page.waitForSelector('#save-state[data-kind=error]');
  assert.equal(await page.evaluate(() => calls.preview), 1);
  await page.evaluate(() => { calls.failSave = false; });
  await page.click('#btn-retry-save');
  await saved();
  assert.equal(await page.evaluate(() => calls.saves.at(-1).site.name), '第三稿');
  console.log('✓ 保存期间继续编辑、预览等待、失败拦截及重试');

  for (const kind of ['work','note']) {
    await page.click('#tab-' + kind + 's');
    const control = '#' + kind + '-visibility';
    const filter = '#' + kind + 's-filter';
    const visible = '#' + kind + 's-list-admin .list-item:visible';
    const count = await page.locator(visible).count();
    assert.equal(await page.inputValue(control), 'public', '旧稿默认沿用公开状态');
    await page.selectOption(filter, 'draft');
    assert.ok(await page.isHidden(control), '空草稿列表不能误编辑公开稿');
    await page.selectOption(filter, 'public');
    await page.click('#btn-add-' + kind);
    assert.equal(await page.inputValue(control), 'draft');
    assert.equal(await page.inputValue(filter), '');
    assert.equal(await page.locator(visible + '.is-active .entry-status').innerText(), '草稿');
    await page.selectOption(filter, 'draft');
    assert.equal(await page.locator(visible).count(), 1);
    await page.selectOption(control, 'public');
    await page.selectOption(filter, 'public');
    assert.equal(await page.locator(visible).count(), count + 1);
    await page.selectOption(control, 'draft');
    await page.selectOption(filter, 'public');
    assert.equal(await page.locator(visible).count(), count);
    await page.selectOption(filter, 'draft');
    assert.equal(await page.inputValue(control), 'draft');
    const title = '#' + kind + '-editor [data-path$=".title"]';
    await page.fill(title, '查找TEST');
    await page.fill('#' + kind + 's-search', '查找test');
    assert.equal(await page.locator(visible).count(), 1);
    await page.fill(title, '替换后');
    assert.equal(await page.locator(visible).count(), 0);
    await page.fill('#' + kind + 's-search', '');
    await page.click('[data-action="' + kind + '-up"]');
    assert.equal(await page.inputValue(title), '替换后');
    if (kind === 'work') {
      await page.click('#btn-add-gallery');
      await page.click('[data-action=gallery-delete]');
      await page.click('#confirm-ok');
      assert.equal(await page.locator('.gallery-card').count(), 0);
    }
    await page.click('[data-action="' + kind + '-delete"]');
    await page.click('#confirm-ok');
    await saved();
    assert.notEqual(await page.inputValue(title), '替换后');
  }
  await page.click('#tab-frames');
  await page.click('#btn-add-frame');
  await page.fill('#frames-admin [data-path$=".caption"]:focus', '新增印相');
  await saved();
  assert.equal(await page.evaluate(() => calls.saves.at(-1).frames.at(-1).caption), '新增印相');
  console.log('✓ 新增、可见范围切换、状态与关键词联合筛选、排序及删除');

  await page.click('#tab-hero');
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    for (const [i, color] of ['red','lime','blue','yellow'].entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(i % 2 * 200, Math.floor(i / 2) * 150, 200, 150);
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([blob], 'test.png', {type:'image/png'}));
    document.querySelector('#hero-image-slot [data-slot]').dispatchEvent(new DragEvent('drop', {dataTransfer, bubbles:true}));
  });
  await page.waitForSelector('#crop-dialog[open]');
  await page.uncheck('#crop-show-guide');
  // 读取四角颜色，高位到低位分别为红、绿、蓝。
  const readColors = canvas => {
    const ctx = canvas.getContext('2d');
    return [0, 1, 2, 3].map(i => {
      const x = canvas.width * (i % 2 ? .8 : .2);
      const y = canvas.height * (i < 2 ? .2 : .8);
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return 4 * (r > 127) + 2 * (g > 127) + (b > 127);
    });
  };
  const canvas = page.locator('#crop-canvas');
  for (const expected of [[4,2,1,6],[1,4,6,2],[6,1,2,4],[2,6,4,1],[4,2,1,6]]) {
    assert.deepEqual(await canvas.evaluate(readColors), expected);
    await page.click('#crop-rotate');
  }
  await page.click('#crop-confirm');
  await page.waitForFunction(() => !!calls.finishImage);
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#crop-dialog').evaluate(dialog => dialog.open), '保存中按 Esc 不应丢掉裁剪结果');
  await page.evaluate(() => calls.finishImage());
  await page.waitForSelector('#crop-dialog', {state:'hidden'});
  assert.equal(await page.evaluate(() => calls.saves.at(-1).hero.image),'assets/images/test.webp');
  console.log('✓ 写入图片时按 Esc 会等保存结束，最新草稿引用裁剪后的图片');
  await page.evaluate(async () => {
    const image = await createImageBitmap(calls.image);
    const target = document.createElement('canvas');
    target.id = 'result';
    target.width = image.width;
    target.height = image.height;
    target.getContext('2d').drawImage(image, 0, 0);
    document.body.append(target);
  });
  const result = page.locator('#result');
  assert.deepEqual(await result.evaluate(el => [el.width, el.height]), [2400, 1500]);
  assert.deepEqual(await result.evaluate(readColors), [1,4,6,2]);
  console.log('✓ 拖入图片，连续旋转五次，预览方向与最终 WebP 四角颜色一致');

  await page.click('#tab-deploy');
  await page.fill('#cfg-host', 'second.example');
  await page.click('#btn-test');
  assert.equal(await page.evaluate(() => calls.test), 0);
  assert.match(await page.innerText('#config-status'), /密码/);
  await page.fill('#cfg-password', 'fixture-only');
  await page.click('#btn-test');
  await page.click('#btn-deploy');
  await page.click('#confirm-cancel');
  assert.equal(await page.evaluate(() => calls.deploy), 0);
  await page.click('#btn-deploy');
  await page.click('#confirm-ok');
  await page.waitForSelector('#deploy-result.is-ok');
  assert.equal(await page.evaluate(() => calls.deploy), 1);
  await page.fill('#cfg-username', 'new-user');
  assert.ok(await page.isDisabled('#btn-deploy'));
  assert.deepEqual(errors, []);
  console.log('✓ 更换主机必须重新输入密码、示例发布二次确认与更换账号后重新测试');
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    await run(await browser.newPage({ viewport:{width:1440, height:900} }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
