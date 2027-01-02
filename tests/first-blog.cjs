// 从新工作区走完第一次建站流程。只替换文件对话框，不连接外部服务。
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { _electron } = require('playwright-core');
const AdmZip = require('../app/node_modules/adm-zip');
const root = path.resolve(__dirname, '../app');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-first-'));
const exe = process.env.MAOZI_TEST_EXECUTABLE;

async function run() {
  const env = {...process.env, MAOZI_USER_DATA:path.join(tmp,'user')};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath:exe || require(path.join(root,'node_modules/electron')),
    cwd:exe ? path.dirname(exe) : root, env,
    args:exe ? ['--disable-gpu'] : ['--disable-gpu',root],
  });
  const errors = [];
  try {
    await app.evaluate(({dialog, shell}, folder) => {
      dialog.showSaveDialog = async (_, options) => ({filePath:folder + '/blog.' + options.filters[0].extensions[0]});
      dialog.showOpenDialog = async () => ({filePaths:[folder + '/blog.yeyu']});
      dialog.showMessageBox = async () => ({response:1});
      shell.openExternal = async url => { globalThis.preview = url; };
    },tmp);
    const p = await app.firstWindow();
    p.on('pageerror',e => errors.push(e.message));
    p.setDefaultTimeout(11000);
    const click = s => p.locator(s).click();
    const saved = () => p.waitForSelector('#save-state[data-kind=saved]');
    const data = () => p.evaluate(async () => (await window.maozi.loadContent()).content);
    const shot = async name => {
      if (env.MAOZI_FIRST_SHOTS) await p.screenshot({path:path.join(env.MAOZI_FIRST_SHOTS,name+'.jpg'), quality:91});
    };
    const choose = async key => {
      if (!await p.locator('#blog-chooser[open]').count()) await click('#btn-choose-blog');
      await click('[data-choice='+key+']');
      await p.frameLocator('#blog-chooser iframe').locator('html[data-theme='+key+']').waitFor();
      await click('#choose-confirm');
      await p.waitForSelector('#blog-chooser',{state:'detached'});
    };
    await p.bringToFront();
    await p.locator('#blog-chooser .choose-device').waitFor();
    await shot('welcome');
    await choose('ink');
    await p.fill('#start-name','阿栗');
    await p.fill('#start-bio','记下周末的山水和读过的书。');
    await click('#first-note summary');
    await p.fill('#first-title','初春的山路');
    await p.fill('#first-body','山里起了雾。\n\n沿着溪水，慢慢往前走。');
    await click('#start-repick');
    await click('[data-choice=coast]');
    await click('#choose-confirm');
    assert.equal(await p.inputValue('#first-title'),'初春的山路');
    await shot('start');
    await click('#start-submit');
    await p.waitForSelector('#start-dialog', {state:'hidden'});
    await saved();
    const init = await data();
    assert.equal(init.design.look,'coast');
    assert.equal(init.notes.length,1);
    assert.ok(init.notes[0].draft);
    assert.equal(init.site.name,'阿栗');
    await click('#btn-preview');
    const visitor = await app.evaluate(() => globalThis.preview);
    const source = await (await fetch(visitor+'content.js')).text();
    assert.doesNotMatch(source,/初春的山路|山里起了雾/);
    assert.equal((await fetch(visitor+'__designer.html')).status,404);
    await click('#blog-check');
    await p.waitForSelector('#check-next:enabled');
    assert.match(await p.innerText('#check-stats'),/0 篇公开文章/);
    await click('#check-items button');
    await p.selectOption('#note-visibility','public');
    await saved();
    await click('#tab-design');
    await choose('ink');
    await p.frameLocator('#live-site').locator('html[data-theme=ink]').waitFor();
    await saved();
    const current = await data();
    assert.equal(current.design.look,'ink');
    assert.equal(current.notes[0].id, init.notes[0].id);
    assert.equal(current.notes[0].body, init.notes[0].body);
    assert.ok(!current.notes[0].draft);
    console.log('✓ 选款、换款保留初次输入、私密首篇、访客预览、检查跳转和公开');
    const frame = p.frameLocator('#live-site');
    await click('[data-mode=position]');
    const title = frame.locator('html.arranging [data-place="top.hero.titleCn"]');
    await title.waitFor();
    await title.evaluate(async () => { await document.fonts.ready; });
    // Playwright 的子框架坐标没有包含外层画布的缩放。
    const {x,y} = await title.evaluate(el => {
      const r = el.getBoundingClientRect();
      return {x:(r.x+r.width/2)/innerWidth, y:(r.y+r.height/2)/innerHeight};
    });
    const box = await p.locator('#live-site').boundingBox();
    await p.mouse.click(box.x + box.width*x, box.y + box.height*y);
    await p.waitForFunction(() => document.getElementById('place-element').value === 'top.hero.titleCn');
    await p.fill('#place-x','1600');
    await p.press('#place-x','Enter');
    await saved();
    await click('#btn-export');
    await p.waitForSelector('#check-next:enabled');
    await shot('check');
    const item = p.locator('#check-items button').filter({hasText:'超出页面'});
    assert.equal(await item.count(),1,await p.innerText('#check-items'));
    await item.click();
    await p.waitForFunction(() => document.getElementById('place-x').value === '1600');
    await click('#place-reset');
    await saved();
    await click('#btn-export');
    await p.waitForSelector('#check-next:enabled');
    assert.doesNotMatch(await p.innerText('#check-items'), /超出页面/);
    await click('#check-next');
    await click('#confirm-ok');
    const zip = new AdmZip(path.join(tmp,'blog.zip'));
    assert.match(zip.readAsText('content.js'),/初春的山路/);
    assert.doesNotMatch(zip.readAsText('content.js'),/MAOZI_STUDIO|\.(?:maozi|yeyu)|hello@maozi/);
    console.log('✓ 画布越界提醒、定位和单项恢复，ZIP 仅含新博客的公开内容');
    await click('#tab-history');
    await click('#project-export');
    await click('#confirm-ok');
    assert.ok(fs.existsSync(path.join(tmp,'blog.yeyu')));
    await click('#tab-hero');
    await p.fill('#hero-title-cn','备份后的改动');
    await saved();
    await click('#tab-history');
    await click('#project-import');
    await p.waitForSelector('#confirm-dialog[open]');
    assert.equal(await p.innerText('#confirm-title'),'已导入项目',await p.innerText('#confirm-message'));
    await Promise.all([p.waitForEvent('load'), click('#confirm-ok')]);
    await p.waitForSelector('#btn-choose-blog');
    assert.equal((await data()).hero.titleCn,'阿栗');
    assert.equal((await fetch(visitor+'content.js')).status,404);
    await frame.locator('html[data-theme=ink]').waitFor();
    await shot('created');
    assert.deepEqual(errors,[]);
    console.log('✓ UI 导出、导入、旧地址失效、新工作区重载');
  } finally {
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(()=>{});
    await app.close();
  }
}
run().catch(e => {console.error(e); process.exitCode=1;})
  .finally(() => fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3}));
