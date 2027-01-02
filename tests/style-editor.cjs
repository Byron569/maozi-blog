// 隔离工作区。用真实画布和检查器编辑同一元素，再从独立的 Chrome 阅读导出结果。
'use strict';
const { _electron, chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const appDir = path.resolve(__dirname, '../app');
const AdmZip = require(path.join(appDir, 'node_modules/adm-zip'));
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'yeyu-style-'));
const zip = path.join(dir, 'website.zip');
const title = '#hero-title-cn', photo = '.story-media';
const shared = {scale:113, turn:4, opacity:85, layer:3};
const text = {...shared, font:'hand', color:'#fcaf74', bold:true};
const desktop = [23,-7,text], mobile = [0,8,{scale:90, turn:-5}];
const image = [-10,0,shared];
const caption = '我的相册 <b>夏天</b> & 暮色';
const alt = '相机里的夏天';
const extraText = '#about div.yeyu-extra', extraImage = '#stories img.yeyu-extra';

async function extras(view, phone) {
  await view.waitForFunction(([label,image,caption,alt,phone]) => {
    const title = document.querySelector(label), photo = document.querySelector(image);
    return document.querySelectorAll('.yeyu-extra').length === 2 &&
      title?.textContent === caption && !title.querySelector('b') && photo?.alt === alt && photo.naturalWidth > 0 &&
      (parseFloat(getComputedStyle(title).rotate) || 0) === (phone ? 0 : -12);
  }, [extraText,extraImage,caption,alt,phone], {timeout:5000});
}

async function session(edit) {
  const env = {...process.env, MAOZI_USER_DATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const exe = env.MAOZI_TEST_EXECUTABLE;
  const app = await _electron.launch({
    executablePath:exe || require(path.join(appDir, 'node_modules/electron')), env,
    cwd:exe ? path.dirname(exe) : appDir, args:exe ? ['--disable-gpu'] : ['--disable-gpu',appDir],
  });
  try {
    const page = await app.firstWindow(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(8500);
    await page.bringToFront();
    await page.waitForSelector('html[data-app-state=ready] #preview-status[hidden]', {state:'attached'});
    assert.equal(await page.evaluate(async () => (await window.maozi.getAppInfo()).dataDir), dir);
    if (edit) await page.click('#choose-cancel');
    await page.click('button[data-mode=position]');
    const frame = await (await page.waitForSelector('#live-site')).contentFrame();
    await frame.waitForSelector('html.arranging ' + title + '[data-place]');
    await frame.evaluate(() => document.fonts.ready);
    const click = id => page.click('#place-' + id);
    const choose = async selector => {
      const key = await frame.locator(selector).first().getAttribute('data-place');
      await page.selectOption('#place-element', key);
      await frame.waitForSelector('#place-box');
    };
    const set = async (id, value) => {
      await page.fill('#place-' + id, String(value));
      await page.press('#place-' + id, 'Tab');
    };
    const expect = async (selector, value) => {
      try {
        await frame.waitForFunction(([selector,[x,y,options]]) => {
          const [a,b,style] = BlogPlacement.get(document.querySelector(selector));
          return a === x && b === y && Object.keys(style || {}).length === Object.keys(options || {}).length &&
            Object.entries(options || {}).every(([k,v]) => style?.[k] === v);
        }, [selector,value], {timeout:3200});
      } catch {
        assert.deepEqual(await frame.locator(selector).first().evaluate(el => BlogPlacement.get(el)), value);
      }
    };
    const device = async mobile => {
      await page.click('[data-device=' + (mobile ? 'mobile' : 'desktop') + ']');
      await frame.waitForFunction(w => innerWidth === w, mobile ? 390 : 1280);
    };
    if (edit) {
      await choose(title);
      await handles(page, frame, expect);
      const input = page.locator('#place-turn');
      await input.selectText();
      await input.pressSequentially('123');
      await input.press('Tab');
      await expect(title, [0,0,{turn:123}]);
      await click('undo');
      await expect(title, [0,0]);
      for (const [key,value] of Object.entries({x:23, y:-7, ...shared})) await set(key, value);
      await page.selectOption('#place-font', text.font);
      await set('color', text.color);
      await click('bold');
      assert.equal(await page.getAttribute('#place-bold','aria-pressed'), 'true');
      await expect(title, desktop);
      await click('reset');
      await expect(title, [0,0,text]);
      await click('undo');
      await click('style-reset');
      await expect(title, [23,-7]);
      await click('undo');
      await expect(title, desktop);
      await click('copy');
      await choose(photo);
      await set('x', -10);
      await click('paste');
      await expect(photo, image);
      await click('undo');
      await expect(photo, [-10,0]);
      await click('redo');
      await expect(photo, image);
      await page.click('[data-nudge="1,0"]');
      await expect(photo, [-9,0,shared]);
      await click('undo');
      await expect(photo, image);
      console.log('✓ 连续输入一次撤销，位置和样式分别还原，文字外观粘贴到图片仅应用通用属性');
      await page.selectOption('#jump', 'top');
      await click('add-text');
      await page.waitForSelector('#place-content:focus');
      assert.equal(await page.inputValue('#place-section'), 'top');
      await set('content', caption);
      await page.selectOption('#place-section', 'about');
      await frame.waitForSelector(extraText);
      await set('turn', -12);
      await click('delete');
      await frame.waitForSelector(extraText, {state:'detached'});
      await click('undo');
      await frame.waitForSelector(extraText);
      const upload = async (button, file) => {
        const chooser = page.waitForEvent('filechooser');
        await click(button);
        await (await chooser).setFiles(file);
        await page.click('#crop-confirm');
        await page.waitForSelector('#crop-dialog', {state:'hidden'});
      };
      await upload('add-image', path.join(appDir,'site/assets/images/about.webp'));
      await set('content', alt);
      await page.selectOption('#place-section', 'stories');
      await extras(frame, false);
      // 换成四周透明、中心实色的 2:1 图片，解压后再读像素检查是否保留透明度。
      const png = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 400;
        canvas.height = 200;
        canvas.getContext('2d').fillRect(100,50,200,100);
        return canvas.toDataURL().split(',')[1];
      });
      await upload('replace', {name:'透明.png', mimeType:'image/png', buffer:Buffer.from(png,'base64')});
      await extras(frame, false);
      await click('delete');
      await frame.waitForSelector(extraImage, {state:'detached'});
      await click('undo');
      await extras(frame, false);
      console.log('✓ 自由添加文字和裁剪后的图片，改所属栏目，删除与撤销后内容、替代文字及角度保留');
      await device(true);
      await expect(title, [0,0]);
      await expect(photo, [0,0]);
      await extras(frame, true);
      await choose(extraText);
      await click('delete');
      await frame.waitForSelector(extraText, {state:'detached'});
      await click('undo');
      await extras(frame, true);
      await choose(title);
      await set('y', 8);
      await set('scale', 90);
      await set('turn', -5);
      await expect(title, mobile);
      await device(false);
      await expect(title, desktop);
      await expect(photo, image);
      await extras(frame, false);
      await page.waitForSelector('#save-state[data-kind=saved]');
    } else {
      await expect(title, desktop);
      await expect(photo, image);
      await extras(frame, false);
      await device(true);
      await expect(title, mobile);
      await expect(photo, [0,0]);
      await extras(frame, true);
      await app.evaluate(({dialog},filePath) => {
        dialog.showSaveDialog = async () => ({canceled:false, filePath});
      }, zip);
      const result = await page.evaluate(() => window.maozi.exportZip());
      assert.ok(result.zipBytes > 0, result.error);
      console.log('✓ 重启后电脑与手机的位移、变换和文字样式分别恢复');
    }
    assert.deepEqual(errors, []);
  } finally { await app.close(); }
}

// 手柄坐标先在 iframe 内计算，再投影到真实窗口。绕中心转 28° 应吸附到 30°。
async function handles(page, frame, expect) {
  async function drag(rotate, cancel = false) {
    const {cx,cy,x,y,w} = await frame.evaluate(type => {
      const box = document.querySelector('#place-box');
      const r = box.getBoundingClientRect();
      const h = box.querySelector('[data-handle=' + type + ']').getBoundingClientRect();
      return {cx:r.x+r.width/2, cy:r.y+r.height/2, x:h.x+h.width/2, y:h.y+h.height/2, w:innerWidth};
    }, rotate ? 'turn' : 'scale');
    const rect = await page.locator('#live-site').boundingBox(), scale = rect.width/w;
    const dx = x-cx, dy = y-cy, angle = 28*Math.PI/180;
    const a = rotate ? Math.cos(angle) : 0.8, b = rotate ? Math.sin(angle) : 0;
    const move = (x,y) => page.mouse.move(rect.x+x*scale, rect.y+y*scale, {steps:6});
    await move(x,y);
    if (rotate) await page.keyboard.down('Shift');
    await page.mouse.down();
    await move(cx+dx*a-dy*b, cy+dy*a+dx*b);
    await frame.waitForFunction(() => BlogPlacement.get(document.querySelector('#hero-title-cn')).length === 3);
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
    if (rotate) await page.keyboard.up('Shift');
  }
  await drag(false, true);
  await expect(title, [0,0]);
  assert.ok(await page.isDisabled('#place-undo'));
  await drag(false);
  const percent = Number(await page.inputValue('#place-scale'));
  assert.ok(Math.abs(percent - 80) <= 3, '角点缩放比异常 ' + percent);
  await page.click('#place-undo');
  await expect(title, [0,0]);
  await drag(true);
  await expect(title, [0,0,{turn:30}]);
  await page.click('#place-undo');
  await expect(title, [0,0]);
  console.log('✓ 画布角点缩放、Esc 取消、Shift 旋转吸附与手势撤销');
}

async function reader() {
  const site = path.join(dir, 'reader');
  new AdmZip(zip).extractAllTo(site,true);
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage({offline:true, reducedMotion:'reduce'});
    await page.goto(pathToFileURL(path.join(site, 'index.html')).href);
    for (const width of [1280,390,760,761]) {
      await page.setViewportSize({width,height:900});
      const phone = width <= 760;
      await extras(page, phone);
      await page.waitForFunction(([title,photo,target,picture]) => {
        function matches(selector,[x,y,o={}]) {
          const c = getComputedStyle(document.querySelector(selector));
          const [dx,dy=0] = c.translate === 'none' ? [0] : c.translate.split(' ').map(parseFloat);
          return dx === x && dy === y && (parseFloat(c.scale) || 1) === (o.scale || 100)/100 &&
            (parseFloat(c.rotate) || 0) === (o.turn || 0) && Number(c.opacity) === (o.opacity || 100)/100 &&
            (!o.layer || Number(c.zIndex) === o.layer);
        }
        const c = getComputedStyle(document.querySelector(title));
        const custom = [c.color === 'rgb(252, 175, 116)', c.fontFamily.includes('Ma Shan Zheng'), Number(c.fontWeight) >= 600];
        return matches(title,target) && matches(photo,picture) && custom.every(v => v === Boolean(target[2].bold));
      }, [title,photo,phone ? mobile : desktop,phone ? [0,0] : image], {timeout:4500});
    }
    assert.equal(await page.locator('#place-box').count(), 0);
    const src = await page.locator(extraImage).getAttribute('src');
    assert.match(src,/^assets\/images\/[\w-]+\.webp$/);
    const pixels = await page.evaluate(async data => {
      const img = new Image();
      img.src = 'data:image/webp;base64,' + data;
      await img.decode();
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(img,0,0,200,100);
      return [img.width/img.height,ctx.getImageData(4,4,1,1).data[3],ctx.getImageData(100,50,1,1).data[3]];
    }, fs.readFileSync(path.join(site,src),'base64'));
    assert.deepEqual(pixels,[2,0,255]);
    console.log('✓ 导出网站离线实测文字、图片变换与字体颜色，跨 760/761px 断点不串样式');
    console.log('✓ 换图后导出的 WebP 保留原图比例、透明边角和不透明中心');
  } finally { await browser.close(); }
}

session(true).then(() => session(false)).then(reader)
  .catch(error => {console.error(error); process.exitCode = 1;})
  .finally(() => fs.rmSync(dir, {recursive:true, force:true, maxRetries:3}));
