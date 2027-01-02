/* 仅使用本地网页。运行需要 playwright-core 和 Chrome（或设置 CHROME_PATH）。 */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const design = require('../app/site/design');
const { withPublicSite } = require('../app/public-site');

const file = rel => pathToFileURL(path.resolve(__dirname, '..', rel)).href;
const home = file('app/site/index.html');
const serialize = data => 'window.MAOZI_CONTENT = ' + JSON.stringify(data) + ';\n';

async function run() {
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const p = await browser.newPage({ reducedMotion:'reduce' });
    p.setDefaultTimeout(5500);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('requestfailed', req => { if (!req.failure().errorText.endsWith('ERR_ABORTED')) errors.push(req.url()); });
    await p.goto(file('模板预览.html'));
    const frame = p.frameLocator('iframe');
    await frame.locator('html[data-role=engineer]').waitFor();
    await p.click('#shelf');
    assert.equal(await p.locator('[data-edition]').count(),50);
    await p.click('[data-edition=coast]');
    await frame.locator('html[data-theme=coast]').waitFor();
    await p.click('[data-step="1"]');
    await frame.locator('html[data-theme=orbit]').waitFor();
    await p.click('[data-kind=blog]');
    await frame.locator('html[data-theme=orbit][data-role=""]').waitFor();
    await p.click('[data-kind=campus]');
    await frame.locator('html[data-role=campus]').waitFor();
    await p.selectOption('#look','landscape');
    await frame.locator('html[data-theme=landscape]').waitFor();
    await p.click('[data-device=mobile]');
    assert.equal(await p.locator('iframe').evaluate(e => e.clientWidth),390);
    await p.click('[data-kind=blog]');
    // 之前已给图文博客选过黑胶，切回时保留它。再明确选回原图文外观。
    await frame.locator('html[data-theme=orbit][data-role=""]').waitFor();
    await p.selectOption('#blog','paper');
    await frame.locator('html[data-theme=paper]').waitFor();
    await p.selectOption('#blog','diary');
    await frame.locator('html[data-theme=diary]').waitFor();
    await p.setViewportSize({width:320, height:720});
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth),320);
    console.log('✓ 离线预览页切换身份、版式、宽度和图文博客');

    for (const key of design.jobs) {
      for (const look of ['auto', 'folio', 'landscape', 'chronicle']) {
        await p.goto(home + '?sample=' + key + '&look=' + look);
        assert.equal(await p.locator('html').getAttribute('data-role'), key);
        assert.equal(await p.locator('html').getAttribute('data-theme'), look === 'auto' ? key : look);
        assert.equal(await p.locator('.profile-block').count(),3);
        assert.ok((await p.locator('#hero-title').innerText()).trim());
        for (const width of [320,390,768,1024,1440]) {
          await p.setViewportSize({width,height:860});
          const size = await p.evaluate(async () => {
            await document.fonts.ready;
            return document.documentElement.scrollWidth;
          });
          assert.equal(size,width,key + ' ' + look + ' 页面超宽');
        }
        await p.locator('[data-note]').first().click();
        await p.locator('#reading-dialog[open]').waitFor();
        await p.keyboard.press('Escape');
        await p.locator('#reading-dialog[open]').waitFor({state:'hidden'});
        console.log('✓', key, look, '五档宽度和文章阅读');
      }
    }

    // 用实际导出的页面验证独立运行，不带任一职业的内置示例库。
    const data = await p.evaluate(() => window.BlogProfiles.create('engineer'));
    data.design.hidden.push('contact-sheet','contact');
    data.site.email = 'private-test@example.com';
    data.design.profile.blocks[1].items[0][1] = 'private-test';
    data.design.profile.blocks[0].items[0][5] = 'javascript:private-test';
    data.design.profile.blocks[0].items[0][1] = '测试 <a> & 项目';
    data.design.profile.blocks[0].items[0][8] = 'assets/images/s4-b.webp';
    await withPublicSite(path.resolve(__dirname,'../app/site'),data,serialize,async dir => {
      await p.goto(file(path.join(dir,'index.html')) + '?sample=campus');
      assert.equal(await p.locator('html').getAttribute('data-role'),'engineer');
      assert.equal(await p.locator('#stories h3').first().innerText(),'测试 <a> & 项目');
      assert.equal(await p.locator('#contact-sheet').isVisible(),false);
      assert.equal(await p.locator('#contact').isVisible(),false);
      assert.equal(await p.evaluate(() => window.BlogRoles),undefined);
      const saved = await p.evaluate(() => window.MAOZI_CONTENT);
      assert.equal(design.problem(saved.design),'');
      assert.doesNotMatch(serialize(saved), /private-test/);
      const img = p.locator('.profile-cover').first();
      await img.scrollIntoViewIfNeeded();
      await img.evaluate(e => e.decode());
      assert.ok((await img.getAttribute('src')).endsWith('s4-b.webp'));
    });
    assert.deepEqual(errors,[]);
    console.log('✓ 公开页面可离线阅读，项目图片、链接和隐藏内容均正确处理');
  } finally { await browser.close(); }
}
run().catch(error => {console.error(error); process.exitCode = 1;});
