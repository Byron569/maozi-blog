// 用真实站点离线生成选款缩略图。传入若干模板 ID 只更新指定图片。
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('../tests/node_modules/playwright-core');
const {jobs,themes,looks,editions} = require('../app/site/design');
const root = path.resolve(__dirname,'../app');
const home = pathToFileURL(path.join(root,'site/index.html'));
const targets = [...Object.keys(themes),...jobs,...Object.keys(looks).filter(id => id !== 'auto')];

async function main(ids) {
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:1440,height:900}});
    await page.clock.setFixedTime(new Date('2026-12-29T10:26:00Z'));
    for (const id of ids.length ? ids : targets) {
      if (!targets.includes(id)) throw Error('未知模板 ' + id);
      const url = new URL(home);
      url.searchParams.set('sample',Object.hasOwn(looks,id) ? 'engineer' : id);
      if (Object.hasOwn(looks,id)) url.searchParams.set('look',id);
      await page.goto(url.href);
      await page.locator('html[data-theme="'+id+'"]').waitFor();
      await page.evaluate(async id => {
        await document.fonts.ready;
        await Promise.all([...document.querySelectorAll('#top img[src]')].map(img => img.decode()));
        if (!id) return;
        const art = document.querySelector('.edition-art');
        if (!art || !['','::before','::after'].some(part => getComputedStyle(art,part).backgroundImage.includes('/'+id+'.svg'))) {
          throw Error('首屏插画未加载 ' + id);
        }
        const svg = new Image();
        svg.src = 'art/'+id+'.svg';
        await svg.decode();
      },Object.hasOwn(editions,id) && id);
      const png = await page.screenshot({animations:'disabled'});
      const jpeg = await page.evaluate(async data => {
        const img = new Image();
        img.src = 'data:image/png;base64,'+data;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 500; canvas.height = 312;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        return canvas.toDataURL('image/jpeg',.93).split(',')[1];
      },png.toString('base64'));
      fs.writeFileSync(path.join(root,'renderer/themes',id+'.jpg'),Buffer.from(jpeg,'base64'));
      console.log('✓',id);
    }
  } finally { await browser.close(); }
}
main(process.argv.slice(2)).catch(e => {console.error(e);process.exitCode=1;});
