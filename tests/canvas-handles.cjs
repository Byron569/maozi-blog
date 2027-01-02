// 离线 Chrome。测试视口边界与实际命中区域，桌面端历史和文件持久化另见 style-editor.cjs。
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

async function run() {
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage({offline:true, reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript({path:path.resolve(__dirname,'../app/renderer/preview.js')});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../app/site/index.html')).href);
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.events = [];
      window.addEventListener('message', ({data}) => { if (data?.type) events.push(data); });
      const design = BlogDesign.create({theme:'dark'});
      design.extras.dark = {'extra.test':{section:'top',text:'小'}};
      window.postMessage({content:{...MAOZI_CONTENT,design}, arrange:true, pick:false},'*');
    });
    await page.waitForFunction(() => events.some(e => e.type === 'placeList'));
    const select = async (place, opts, canvasScale) => {
      await page.evaluate(payload => { events.length = 0; window.postMessage(payload,'*'); },
        {place,xy:[0,0,opts],locate:true,canvasScale});
      await page.waitForFunction(() => events.some(e => e.type === 'selectPlace'));
      return page.evaluate(() => {
        const handles = [...document.querySelectorAll('#place-box [data-handle]')];
        const hit = handles.filter(h => {
          const r = h.getBoundingClientRect();
          return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
            document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) === h;
        });
        return {count:hit.length, ...events.find(e => e.type === 'selectPlace')};
      });
    };
    for (const [width,scale] of [[320,.65],[390,.7],[1280,.4]]) {
      await page.setViewportSize({width,height:840});
      const cover = await select('cover',{scale:230,turn:-40},scale);
      assert.equal(cover.text,false);
      assert.equal(cover.count,5,'大图手柄越界 '+width);
      for (const key of ['brand-cn','extra.test','hero-title-cn']) {
        const title = await select(key,{scale:25,color:'#2b82ed'},scale);
        assert.equal(title.count,5,'小尺寸手柄无法点选 '+key+' '+width);
        assert.equal(title.text,true);
        assert.equal(title.ink,'#2b82ed');
      }
    }
    console.log('✓ 320、390、1280 像素下超出画面的封面、单字、导航和小标题五个手柄均可命中');

    const style = {turn:12,opacity:83,bold:true,color:'#833f87'};
    await select('extra.test',style,.4);
    const handle = await page.locator('#place-box [data-handle=scale]').first().boundingBox();
    const x = handle.x + handle.width/2, y = handle.y + handle.height/2;
    const position = () => page.locator('.yeyu-extra').evaluate(el => BlogPlacement.get(el));
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-170,y+10);
    await page.mouse.up();
    assert.deepEqual(await position(),[0,0,{...style,scale:300}]);
    await page.keyboard.press('Shift+ArrowDown');
    assert.deepEqual(await position(),[0,10,{...style,scale:300}]);
    await page.evaluate(() => window.postMessage({arrange:false, pick:true},'*'));
    await page.locator('#place-box').waitFor({state:'hidden'});
    await page.locator('.yeyu-extra').click();
    await page.waitForFunction(() => events.some(e => e.type === 'pickExtra' && e.key === 'extra.test'));
    console.log('✓ 角点缩放限制、方向键微移保留样式，点选编辑可返回自由元素');

    async function inspect(extras,offsets) {
      await page.evaluate(([extras,offsets]) => {
        scrollTo(0,0);
        events.length = 0;
        const design = BlogDesign.create({theme:'dark', extras:{dark:extras}, offsets:{'dark-desktop':offsets}});
        window.postMessage({content:{...MAOZI_CONTENT,design},arrange:false,inspect:true},'*');
      },[extras,offsets]);
      const report = await page.waitForFunction(() => events.find(e => e.type === 'layoutReport'));
      return Object.fromEntries((await report.jsonValue()).issues.map(({key,text}) => [key,text]));
    }
    assert.deepEqual(await inspect({},{'hero-title-cn':[0,0,{opacity:85}]}),{});
    const issues = await inspect({
      'extra.label':{section:'top',text:'新标题'},
      'extra.photo':{section:'top',text:'新配图',image:'assets/images/hero.webp'},
      'extra.below':{section:'top',text:'底部'},
      'extra.left':{section:'top',text:'左侧'},
    },{'extra.below':[0,800],'extra.left':[-1000,0]});
    assert.match(issues['extra.label'],/挡住/);
    assert.match(issues['extra.photo'],/挡住/);
    assert.match(issues['extra.below'],/边缘裁切/);
    assert.match(issues['extra.left'],/超出页面/);
    console.log('✓ 新增文字与图片没有位移也检查重叠，可区分栏目裁切和超出页面，不误报模板原有叠放');
    const photo = page.locator('img.yeyu-extra'), original = await photo.elementHandle();
    await inspect({'extra.photo':{section:'about',text:'改过的说明',image:'assets/images/hero.webp'}}, {});
    assert.ok(await photo.evaluate((node,old) => node === old && node.closest('#about') && node.alt === '改过的说明', original));
    await inspect({'extra.photo':{section:'about',text:'另一张',image:'assets/images/about.webp'}}, {});
    assert.equal(await photo.getAttribute('src'),'assets/images/about.webp');
    await inspect({'extra.photo':{section:'about',text:'同一编号改成文字'}}, {});
    assert.equal(await photo.count(),0);
    assert.equal(await page.locator('.yeyu-extra').textContent(),'同一编号改成文字');
    await inspect({}, {});
    assert.equal(await page.locator('.yeyu-extra').count(),0);
    assert.deepEqual(errors,[]);
    console.log('✓ 保留未换图的节点，更新说明和所在栏目，换图、改成文字及删除不留旧内容');
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode=1; });
