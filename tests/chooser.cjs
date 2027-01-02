// 运行 node tests/chooser.cjs。在隔离的 Electron 新用户目录中试选，不写真实草稿。
'use strict';
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'maozi-chooser-'));
const root = path.resolve(__dirname,'../app');
const shared = Object.keys(require('../app/site/design').editions).length;
const blogCount = shared + 4, roleCount = shared + 4;
const exe = process.env.MAOZI_TEST_EXECUTABLE;

async function run() {
  const env = {...process.env, MAOZI_USER_DATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath:exe || require(path.join(root,'node_modules/electron')),
    cwd:exe ? path.dirname(exe) : root, env, args:exe ? ['--disable-gpu'] : ['--disable-gpu',root],
  });
  try {
    const p = await app.firstWindow(), errors = [];
    p.setDefaultTimeout(8000);
    p.on('pageerror',e => { errors.push(e.message); console.error(e.message); });
    const click = s => p.locator(s).click();
    const choose = '#blog-chooser';
    const preview = async () => (await p.waitForSelector(choose+' iframe')).contentFrame();
    const shoot = async (name, jpg = false) => {
      if (!env.MAOZI_CHOOSER_SHOTS) return;
      await p.mouse.move(4,4);
      await (await preview()).evaluate(async () => {
        await document.fonts.ready;
        await Promise.allSettled([...document.images].filter(img => img.loading !== 'lazy').map(img => img.decode()));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const file = name + (jpg ? '.jpg' : '.png');
      await p.screenshot({path:path.join(env.MAOZI_CHOOSER_SHOTS,file),quality:jpg ? 95 : undefined});
    };
    const read = () => p.evaluate(() => window.maozi.loadContent());
    const count = () => p.locator('[data-choice]:visible').count();
    const expectKey = (frame,key) => frame.waitForSelector(`html[data-theme="${key}"]`);
    const fit = async () => {
      await p.waitForFunction(() => {
        const rect = el => el.getBoundingClientRect();
        const dlg = document.getElementById('blog-chooser');
        const d = rect(dlg), stage = rect(dlg.querySelector('.choose-stage')), device = rect(dlg.querySelector('.choose-device'));
        return ['#choose-cancel','#choose-confirm','.choose-page','.choose-devices'].every(id => {
          const b = rect(dlg.querySelector(id));
          return b.width && b.left >= d.left && b.right <= d.right && b.top >= d.top && b.bottom <= d.bottom;
        }) && device.width > 180 && device.width <= stage.width && device.height <= stage.height;
      });
    };
    await p.bringToFront();
    await p.waitForSelector('html[data-app-state=ready] #btn-choose-blog');
    assert.equal(await p.evaluate(async () => (await window.maozi.getAppInfo()).dataDir),dir);
    const before = await read();
    await p.waitForSelector('#blog-chooser[open]');
    const frame = await preview();
    await fit();
    assert.equal(blogCount,50);
    assert.equal(await count(),8);
    assert.equal(await p.locator('.choose-card img[src]').count(),8);
    await expectKey(frame,'paper');
    await p.waitForFunction(() => document.querySelector('.choose-brand img')?.naturalWidth > 0);
    await shoot('desktop');
    await p.focus('[data-choice=paper]');
    await p.keyboard.press('ArrowRight');
    await expectKey(frame,'coast');
    assert.equal(await p.locator('[data-choice=coast]:focus[aria-pressed=true]').count(),1);
    await click('#choose-save');
    assert.equal(await p.getAttribute('[data-save=coast]','aria-pressed'),'true');
    await shoot('chooser',true);
    await click('#choose-library');
    assert.equal(await count(),blogCount);
    const search = p.locator('.choose-search input'), category = p.locator('.choose-search select');
    await search.fill('火星');
    await expectKey(frame,'rover');
    assert.equal(await count(),1);
    await search.fill('完全不存在的模板名称');
    assert.ok(await p.locator('#choose-confirm').isDisabled());
    await search.press('Escape');
    assert.equal(await count(),blogCount);
    for (const [value,n] of [['atlas',9],['culture',9],['lab',8]]) {
      await category.selectOption(value);
      assert.equal(await count(),n);
    }
    await category.selectOption('');
    await p.waitForFunction(() => [...document.querySelectorAll('.choose-card img')].every(img => img.naturalWidth>0));
    await shoot('library');
    const keys = await p.locator('[data-choice]').evaluateAll(buttons => buttons.map(b => b.querySelector('img').naturalWidth ? b.dataset.choice : null));
    assert.equal(new Set(keys).size,blogCount);
    for (const k of keys) {
      await click(`[data-choice="${k}"]`);
      await expectKey(frame,k);
    }
    await category.selectOption('write');
    assert(await count() > 1 && await count() < blogCount);
    await click('[data-filter=saved]');
    assert.equal(await count(),1);
    await expectKey(frame,'coast');
    await click('#choose-cancel');
    await p.waitForSelector(choose,{state:'detached'});
    assert.deepEqual(await read(),before);
    assert.match(await p.textContent('#btn-choose-blog'),/打开模板库/);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(1040,700));
    await click('#btn-choose-blog');
    const small = await preview();
    assert.equal(await count(),50);
    await expectKey(small,'paper');
    await shoot('small-gallery');
    await click('[data-filter=saved]');
    await expectKey(small,'coast');
    await fit();
    await shoot('small');
    await click('#blog-chooser [data-device=mobile]');
    await small.waitForFunction(() => innerWidth === 390);
    await fit();
    await shoot('phone');
    await click('#choose-zoom');
    await p.waitForSelector(choose+'.expanded');
    await p.waitForFunction(() => document.querySelector('#blog-chooser iframe').getBoundingClientRect().width >= 389);
    await fit();
    await shoot('phone-expanded');
    await click('#choose-zoom');
    await click('#blog-chooser [data-device=desktop]');
    await small.waitForFunction(() => innerWidth === 1280);
    await click('[data-save=coast]');
    await p.waitForSelector('.choose-empty:visible');
    await click('.choose-empty button');
    await click('[data-choice=ink]');
    await click('#choose-confirm');
    await p.waitForSelector('#start-dialog[open]');
    assert.match(await p.textContent('#start-style'),/墨色远山/);
    await click('#start-cancel');
    assert.deepEqual(await read(),before);

    // 角色草稿的原版式和 通用外观，确认返回值与预览一致，保留临时输入。
    await p.evaluate(async () => {
      const content = window.BlogProfiles.create('engineer');
      content.hero.titleCn = '临时姓名';
      window.chosen = window.chooseBlog({current:content.design,content,previewUrl:(await window.maozi.designer()).url});
    });
    const job = await preview();
    assert.equal(await count(),8);
    await click('#choose-library');
    assert.equal(await count(),roleCount);
    for (const key of ['engineer','folio','landscape','chronicle','stamp','riad','jazz','sonar','stamp']) {
      await click(`[data-choice="${key}"]`);
      await expectKey(job,key);
      await job.waitForFunction(() => document.getElementById('top').textContent.includes('临时姓名'));
    }
    await click('#choose-confirm');
    assert.deepEqual(await p.evaluate(() => window.chosen),{theme:'engineer',look:'stamp'});
    assert.deepEqual(await read(),before);
    await click('button[data-theme=engineer]');
    await p.frameLocator('#live-site').locator('html[data-theme=engineer]').waitFor();
    await click('#btn-choose-blog');
    const firstJob = await preview();
    assert.equal(await count(),roleCount);
    await expectKey(firstJob,'engineer');
    await click('[data-choice=landscape]');
    await expectKey(firstJob,'landscape');
    await click('#choose-confirm');
    await p.waitForSelector('#start-dialog[open]');
    assert.match(await p.textContent('#start-style'),/山间来信/);
    assert.match(await p.textContent('#start-title'),/软件工程师/);
    await click('#start-cancel');
    assert.deepEqual(errors,[]);
    console.log('选款通过：图文和职业模板、筛选与本机收藏、电脑/手机、最小窗口、取消不写草稿。');
  } finally { await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(win => win.destroy())).catch(() => {}); await app.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => fs.rmSync(dir,{recursive:true,force:true}));
