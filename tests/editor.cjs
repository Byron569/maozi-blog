/* 在临时目录启动两次真实编辑器，不读取日常工作区，不连接服务器。 */
'use strict';
const { _electron } = require('playwright-core');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const appDir = path.resolve(__dirname, '../app');
const AdmZip = require(path.join(appDir,'node_modules/adm-zip'));
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-editor-'));
const env = { ...process.env, MAOZI_USER_DATA:userData };
delete env.ELECTRON_RUN_AS_NODE;
const zip = path.join(userData,'preview.zip');
const errors = [];
const executable = process.env.MAOZI_TEST_EXECUTABLE;
if (executable) assert.ok(path.isAbsolute(executable));
const version = require('../app/package.json').version;
const editions = Object.keys(require('../app/site/design').editions);

async function run(check) {
  const app = await _electron.launch({
    executablePath:executable || require(path.join(appDir,'node_modules/electron')),
    cwd:executable ? path.dirname(executable) : appDir, env,
    args:executable ? ['--disable-gpu'] : ['--disable-gpu',appDir],
  });
  try {
    // 固定导出位置，验证关窗时的默认选项，不弹系统对话框。
    await app.evaluate(({dialog, shell}, filePath) => {
      shell.openExternal = async url => { globalThis.externalPreview = url; };
      dialog.showSaveDialog = async () => ({canceled:false, filePath});
      dialog.showMessageBox = async (_window,options) => {
        globalThis.lastPrompt = options;
        return {response:options.defaultId};
      };
    }, zip);
    const p = await app.firstWindow();
    p.setDefaultTimeout(6500);
    p.on('pageerror', e => errors.push(e.message));
    await p.waitForFunction(() => document.documentElement.dataset.appState === 'ready' && document.querySelector('#preview-status').hidden, null, {polling:100});
    const info = await p.evaluate(() => window.maozi.getAppInfo());
    assert.equal(info.isPackaged, Boolean(executable));
    assert.equal(info.appVersion, version);
    assert.equal(info.dataDir, userData);
    assert.equal(await p.locator('#app-version').textContent(), (executable ? '版本 ' : '开发版 · ') + version);
    const f = p.frameLocator('#live-site');
    const tab = t => p.click('#tab-' + t);
    const select = async (theme, look=theme) => {
      await tab('design');
      await p.click('[data-mode=theme]');
      await p.click('[data-theme=' + theme + ']');
      await f.locator('html[data-theme=' + look + ']').waitFor();
    };
    const saved = () => p.waitForSelector('#save-state[data-kind=saved]');
    await check({p,f,tab,select,saved,app});
    assert.deepEqual(errors,[]);
  } finally { await app.close(); }
}

async function main() {
  await run(async ({p,f,tab,select,saved,app}) => {
    await p.click('#choose-cancel');
    const choose = async key => {
      await p.click('[data-lookbook]');
      await p.locator('.book-grid img').evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
      assert.equal(await p.locator('.book-grid [data-edition]').count(), editions.length);
      await p.click('[data-edition=' + key + ']');
      await f.locator('html[data-theme=' + key + ']').waitFor();
      assert.equal(await p.inputValue('#design-look'),key);
    };
    await choose('coast');
    const count = await f.locator('#works-list .story-row').count();
    assert.ok(count > 0);
    await choose('cutout');
    assert.equal(await f.locator('#works-list .story-row').count(), count);
    await saved();
    await select('campus');
    await select('dark','cutout');
    await p.selectOption('#design-look','auto');
    await f.locator('html[data-theme=dark] .hero #hero-image').waitFor();
    console.log('✓ 图文博客切换风格、切回草稿和还原经典版式');
    await select('engineer');
    await p.waitForSelector('#start-blog');
    await choose('ink');
    await saved();
    if (process.env.EDITOR_SHOT) {
      await p.mouse.move(2,2);
      await f.locator('html').evaluate(async () => {await document.fonts.ready;});
      await p.screenshot({path:process.env.EDITOR_SHOT,scale:'css',type:'jpeg',quality:94});
    }
    for (const key of editions) {
      await choose(key);
      await f.locator('.edition-art').evaluate(async el => {
        const links = [null,'::before','::after'].map(pseudo => getComputedStyle(el,pseudo).backgroundImage).join(' ');
        const url = links.match(/url\("([^"]+\.svg[^"]*)"\)/)?.[1];
        if (!url) throw Error('没有插画');
        const img = new Image();
        img.src = url;
        await img.decode();
      });
    }
    await saved();
    const exported = await p.evaluate(() => window.maozi.exportZip());
    assert.ok(exported.zipBytes > 0, exported.error);
    const bookZip = new AdmZip(zip);
    const artwork = bookZip.getEntries().map(entry => entry.entryName).filter(name => name.startsWith('art/'));
    assert.deepEqual(artwork, ['art/' + editions.at(-1) + '.svg']);
    assert.ok(!bookZip.getEntry('assets/images/s4-b.webp'));
    console.log('✓ 编辑器共用版式、插画与独立网站资源');
    await f.locator('.edition-art').evaluate(el => el.click());
    await p.selectOption('#cover-mode','photo');
    await tab('design');
    await f.locator('.profile-photo').waitFor();
    await f.locator('.profile-photo').evaluate(el => el.decode());
    await f.locator('#stories h3').nth(1).evaluate(el => el.click());
    const entry = p.locator('.role-card[open]');
    assert.equal(await entry.getAttribute('data-index'),'1');
    await entry.locator('[data-path$=".1"]').fill('非示例项目');
    const url = entry.locator('[data-path$=".5"]');
    await url.fill('example');
    assert.equal(await url.getAttribute('aria-invalid'),'true');
    await url.fill('https://example.com');
    assert.equal(await url.getAttribute('aria-invalid'),'false');
    await saved();
    assert.equal(await p.locator('#start-blog').isVisible(),false);
    await tab('design');
    await p.selectOption('#design-look','folio');
    await f.locator('html[data-theme=folio]').waitFor();
    assert.equal(await f.locator('#stories h3').nth(1).innerText(),'非示例项目');
    await tab('history');
    await p.click('#btn-snapshot');
    await p.locator('.history-item').filter({hasText:'手动备份'}).waitFor();
    await select('campus');
    await tab('hero');
    await p.fill('#hero-title-cn','学生的修改');
    await saved();
    await tab('history');
    const backup = p.locator('.history-item').filter({hasText:'手动备份'}).filter({hasText:'软件工程师'});
    await backup.locator('button').click();
    await p.click('#confirm-ok');
    await p.waitForFunction(() => document.querySelector('#tab-works .tab-label').textContent === '项目');
    await select('engineer','folio');
    assert.equal(await f.locator('#stories h3').nth(1).innerText(),'非示例项目');
    await select('campus');
    assert.match(await f.locator('#hero-title').innerText(),/学生的修改/);
    console.log('✓ 点选编辑、配图、链接、换版式、独立草稿和跨身份恢复');
    await select('agency');
    await select('tutor');
    await select('paper');
    await select('engineer','folio');
    await p.selectOption('#design-look','lunar');
    await f.locator('.profile-photo').waitFor();
    await saved();
    const result = await p.evaluate(() => window.maozi.exportZip());
    assert.ok(result.zipBytes > 0, result.error);
    const site = new AdmZip(zip);
    assert.ok(site.getEntry('index.html'));
    for (const file of ['mobile.css','mobile-classic.css','mobile-profile.css']) {
      assert.ok(site.getEntry(file)?.header.size > 0, '导出网站缺少手机样式 ' + file);
      assert.ok(site.readAsText('index.html').includes('href="' + file + '"'));
    }
    assert.ok(site.getEntry('assets/images/s4-b.webp'));
    assert.ok(!site.getEntry('engineer.js'));
    assert.match(site.readAsText('content.js'),/非示例项目/);
    assert.doesNotMatch(site.readAsText('content.js'),/学生的修改/);
    console.log('✓ 网站 ZIP 只保留当前稿和可见配图');
    await p.click('#btn-preview');
    const offline = path.join(userData, '导出网站');
    site.extractAllTo(offline, true);
    const loaded = await app.evaluate(async ({BrowserWindow}, file) => {
      const view = new BrowserWindow({
        show:false, width:1440, height:900,
        webPreferences:{sandbox:true, nodeIntegration:false, contextIsolation:true},
      });
      const url = globalThis.externalPreview;
      if (!/^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{48}\/$/.test(url)) throw Error('预览地址异常');
      const collect = () => view.webContents.executeJavaScript(`(async () => {
        await document.querySelector('.profile-photo').decode();
        return [document.documentElement.dataset.theme, document.querySelectorAll('#stories h3')[1].textContent];
      })()`);
      try {
        await view.loadURL(url);
        const online = await collect();
        await view.loadFile(file);
        return [online, await collect()];
      } finally {
        view.destroy();
      }
    }, path.join(offline, 'index.html'));
    assert.deepEqual(loaded,[['lunar','非示例项目'], ['lunar','非示例项目']]);
    console.log('✓ 电脑预览地址和已解压的离线网站均能加载项目与照片');
    const [mobile] = await Promise.all([app.waitForEvent('window',{timeout:8000}), p.click('#btn-preview-mobile')]);
    mobile.setDefaultTimeout(8000);
    mobile.on('pageerror', e => errors.push(e.message));
    await mobile.locator('html[data-role=engineer][data-theme=lunar] .profile-photo').waitFor();
    assert.equal(new URL(mobile.url()).hostname,'127.0.0.1');
    assert.equal(await mobile.evaluate(() => innerWidth),390);
    // 直接验证编辑器生成的本机站点和实际导出的网站，避免仅源码目录能显示双列。
    const checkColumns = () => mobile.evaluate(async () => {
      await document.fonts.ready;
      for (const list of document.querySelectorAll('.profile-list, #notes-grid')) {
        const [left,right] = list.children;
        if (!right) throw new Error('示例未正常加载');
        const a = left.getBoundingClientRect(), b = right.getBoundingClientRect();
        if (!a.width || Math.abs(a.top - b.top) > 2 || a.right > b.left) throw new Error('未显示双列 ' + list.parentElement.innerText.slice(0,24));
      }
    });
    await checkColumns();
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await mobile.locator('#stories h3').nth(1).innerText(),'非示例项目');
    assert.ok((await p.evaluate(() => window.maozi.previewMobile())).reused);
    await mobile.waitForLoadState('load');
    await mobile.close();
    const offlineColumns = await app.evaluate(async ({BrowserWindow}, file) => {
      const view = new BrowserWindow({show:false, useContentSize:true, width:390, height:844,
        webPreferences:{sandbox:true, nodeIntegration:false, contextIsolation:true}});
      try {
        await view.loadFile(file);
        return await view.webContents.executeJavaScript(`[...document.querySelectorAll('.profile-list, #notes-grid')].map(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)`);
      } finally { view.destroy(); }
    },path.join(offline, 'index.html'));
    assert.deepEqual(offlineColumns,[2,2,2,2]);
    console.log('✓ 手机预览与实际导出 ZIP 的项目、技术栈、经历、文章均为双列');
    console.log('✓ 独立手机预览窗口宽度、内容和刷新');
    await tab('site');
    await p.fill('#site-email','invalid-mail');
    await p.waitForSelector('#save-state[data-kind=pending]');
    await tab('hero');
    const images = path.join(userData,'workspace','site','assets','images');
    const initialFiles = fs.readdirSync(images).sort();
    const chooser = p.waitForEvent('filechooser');
    await p.click('#hero-image-slot [data-change-image]');
    await (await chooser).setFiles(path.join(appDir,'site/assets/images/hero.webp'));
    await p.click('#crop-confirm');
    await p.locator('#crop-error').waitFor();
    assert.match(await p.innerText('#crop-error'), /邮箱.*取消裁剪/);
    assert.deepEqual(fs.readdirSync(images).sort(),initialFiles);
    await p.click('#crop-cancel');
    await tab('site');
    console.log('✓ 表单无效时裁剪提供修正提示，未新增无用图片');
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].close());
    await p.waitForTimeout(350);
    const prompt = await app.evaluate(() => globalThis.lastPrompt);
    assert.equal(prompt.buttons[prompt.defaultId],'返回编辑');
    await p.fill('#site-email','new@example.com');
    await saved();
    console.log('✓ 保存失败时默认返回编辑器');
    if (process.env.MAOZI_TEST_HEIC) {
      await tab('hero');
      const selectFile = p.waitForEvent('filechooser');
      await p.click('#hero-image-slot [data-change-image]');
      await (await selectFile).setFiles(process.env.MAOZI_TEST_HEIC);
      await p.waitForSelector('#crop-dialog[open]',{timeout:15000});
      assert.ok((await p.innerText('#crop-source')).includes(path.basename(process.env.MAOZI_TEST_HEIC)));
      await p.click('#crop-rotate');
      await p.click('#crop-confirm');
      await p.waitForSelector('#crop-dialog[open]',{state:'hidden',timeout:15000});
      await saved();
      const {content} = await p.evaluate(() => window.maozi.loadContent());
      const photo = fs.readFileSync(path.join(userData,'workspace','site',content.hero.image));
      assert.match(content.hero.image,/^assets\/images\/hero-.*\.webp$/);
      assert.equal(photo.toString('ascii',8,12),'WEBP');
      console.log('✓ HEIC 读取、旋转、裁剪和 WebP 输出');
    }
  });
  await run(async ({p,f,tab,select,saved}) => {
    await f.locator('html[data-role=engineer][data-theme=lunar]').waitFor();
    await f.locator('.profile-photo').waitFor();
    assert.equal(await f.locator('#stories h3').nth(1).innerText(),'非示例项目');
    await tab('site');
    assert.equal(await p.inputValue('#site-email'),'new@example.com');
    await select('tutor');
    await p.click('#start-blog');
    await p.fill('#start-name','王老师');
    await p.selectOption('#start-kind','journal');
    await p.click('#start-submit');
    await p.locator('#start-dialog').waitFor({state:'hidden'});
    await saved();
    await f.getByRole('heading',{level:1,name:'王老师'}).waitFor();
    assert.equal(await f.locator('.profile-block:visible').count(),0);
    assert.equal(await f.locator('.profile-list article').count(),0);
    assert.equal(await f.locator('[data-note]').count(),0);
    const {backups} = await p.evaluate(() => window.maozi.listBackups());
    assert.ok(backups.some(b => b.kind === 'manual' && b.role === 'tutor'));
    console.log('✓ 重新打开编辑器、快速开始和自动备份');
  });
}
main().catch(e => {console.error(e); process.exitCode = 1;})
  .finally(() => fs.rmSync(userData, {recursive:true,force:true,maxRetries:3}));
