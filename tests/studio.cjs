// 页屿的导航、居中画布与右侧检查器。用空白临时用户目录测试真实窗口。
const { _electron }=require('playwright-core');
const path=require('node:path'), fs=require('node:fs'), os=require('node:os');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../app'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'yeyu-shell-'));
const exe=process.env.MAOZI_TEST_EXECUTABLE, out=process.env.YEYU_SHOTS;
async function studio() {
  const env={...process.env, MAOZI_USER_DATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({executablePath:exe||require(root+'/node_modules/electron'),env,
    cwd:exe?path.dirname(exe):root,args:exe?['--disable-gpu']:['--disable-gpu',root]});
  try {
    const page=await app.firstWindow(), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(8500);
    const frame=page.frameLocator('#live-site');
    const click=sel=>page.locator(sel).click();
    const shot=async name=>{
      if(!out)return;
      await page.waitForTimeout(350);
      await page.mouse.move(3,3);
      await page.screenshot({path:path.join(out,name+'.jpg'),quality:93});
    };
    const size=async (width,height)=>{
      await app.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[width,height]);
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    };
    const fit=async()=>{
      const faults=await page.evaluate(()=>[...document.querySelectorAll('.topbar,.sidebar,#canvas,#inspector,#design-options,#quick-blog,.brand,.canvas-bar,.topbar-actions,#place-panel,.content,.panel:not([hidden]),.modal[open]')].filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>[el.id||el.className,el.clientWidth,el.scrollWidth]));
      assert.deepEqual(faults,[]);
    };
    await page.waitForSelector('#blog-chooser[open]');
    assert.equal(await page.title(),'页屿 · 博客工作室');
    await size(1390,850);
    await click('[data-choice=coast]');
    await page.frameLocator('#blog-chooser iframe').locator('html[data-theme=coast]').waitFor();
    await shot('choose');
    await click('#choose-confirm');
    await page.fill('#start-name','林夏');
    await page.fill('#start-title-text','海边散步的人');
    await page.fill('#start-bio','住在海边，喜欢拍照。这里收着我的旅行手记、胶片和沿途的风景。');
    await click('#first-note summary');
    await page.fill('#first-title','沿着海岸，走到灯塔');
    await page.fill('#first-body','很早就醒了。窗外的光落在白墙上，像一张还没写字的明信片。\n\n我把相机挂在肩上，沿着潮水退去的地方往前走。');
    await click('#first-public');
    await shot('start');
    await click('#start-submit');
    await frame.locator('html[data-theme=coast]').waitFor();
    await frame.locator('body').evaluate(()=>document.fonts.ready);
    await page.waitForSelector('#save-state[data-kind=saved]');
    await fit();
    if(out) await page.locator('.toasts .toast').first().waitFor({state:'detached'});
    await page.selectOption('#jump','journal');
    await frame.locator('html').evaluate(()=>new Promise(done=>requestAnimationFrame(done)));
    await page.selectOption('#jump','top');
    await frame.locator('body').evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    assert.equal(await frame.locator('html').evaluate(()=>window.scrollY),0);
    await shot('studio');
    const width=()=>page.locator('#stage').evaluate(e=>e.clientWidth);
    const original=await width(), previewWidth=(await page.locator('#preview-box').boundingBox()).width;
    await click('#rail-toggle');
    assert.ok(await width()>original);
    await click('#expand-canvas');
    assert.ok(await width()>original+200);
    assert.equal(await page.isVisible('#inspector'),false);
    await page.waitForFunction(w=>document.querySelector('#preview-box').getBoundingClientRect().width>w,previewWidth);
    await shot('large');
    await page.keyboard.press('Escape');
    assert.ok(await page.isVisible('#inspector'));
    await click('#rail-toggle');
    await click('[data-device=mobile]');
    await click('button[data-mode=position]');
    await fit();
    await shot('phone');
    await click('[data-device=desktop]');
    await click('button[data-mode=theme]');
    await size(1040,700);
    await fit();
    await shot('small');
    for(const mode of ['text','position','layout','theme']) {
      await click('#design-mode [data-mode='+mode+']');
      await fit();
    }
    for(const tab of ['hero','works','frames','about','notes','site','deploy','history']) {
      await click('#tab-'+tab);
      await fit();
      await shot(tab+'-small');
      if(tab==='deploy') {
        assert.ok(!await page.isVisible('#cfg-host'));
        await click('#server-settings > summary');
        assert.ok(await page.isVisible('#cfg-host'));
        await fit();
      }
    }
    await size(1390,850);
    await click('#tab-notes');
    await shot('notes');
    assert.deepEqual(errors,[]);
    console.log('✓ 页屿 · 首次创建、导航折叠、画布放大和恢复、四种调节工具及 1040×700 各页宽度');
  } finally {await app.close();}
}
studio().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
