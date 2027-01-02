// 用法见 docs/RC8.md。仅传入信任的本地项目目录，脚本会加载该目录的导出模块。
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {pathToFileURL} = require('node:url'), {chromium} = require('playwright-core');
const [baseline, ...only] = process.argv.slice(2);
if (!baseline) throw Error('用法：node tests/compare-exports.cjs 基准项目目录 [classic-paper engineer-auto ...]');
const old = path.resolve(baseline,'app'), current = path.resolve(__dirname,'../app');
const inputs = [[old,process.env.BASE_SITE], [current,process.env.TARGET_SITE]].map(([app,site]) => ({
  exportSite:require(path.join(app,'public-site')).withPublicSite, site:path.resolve(site || path.join(app,'site')),
}));
const D = require(path.join(old,'site/design'));
const read = file => fs.readFileSync(path.join(old,'site',file),'utf8');
const sample = JSON.parse(read('content.js').split('window.MAOZI_CONTENT = ')[1].trim().replace(/;$/,''));
const window = {BlogDesign:D, BlogRoles:Object.fromEntries(D.jobs.map(k => [k,require(path.join(old,'site',k))]))};
vm.runInNewContext(read('roles.js'), {window});
function* cases() {
  // 两次导出始终从同一份旧草稿出发。
  for (const job of ['', ...D.jobs]) {
    const own = job ? ['auto','folio','landscape','chronicle'] : Object.keys(D.themes);
    for (const look of [...own,...Object.keys(D.editions)]) {
      const id = (job || 'classic') + '-' + look;
      if (only.length && !only.includes(id)) continue;
      const data = job ? window.BlogProfiles.create(job) : structuredClone(sample);
      if (job) data.design.look = look;
      else data.design = D.create(Object.hasOwn(D.editions,look) ? {look} : {theme:look});
      yield {id,data};
    }
  }
}
const properties = ('display position fontFamily fontSize fontWeight fontStyle lineHeight letterSpacing textAlign color opacity ' +
  'backgroundColor backgroundImage backgroundSize backgroundPosition borderRadius borderTop borderRight borderBottom borderLeft ' +
  'boxShadow transform objectFit objectPosition filter visibility rotate translate scale transformOrigin whiteSpace padding ' +
  'margin gap flex overflow outline textDecoration textShadow backgroundClip backdropFilter zIndex').split(' ');
async function capture(page, dir, delay) {
  const output = {};
  await page.setViewportSize({width:1320,height:880});
  await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
  await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}'});
  await page.evaluate(() => Promise.all([...document.images].filter(i => i.getAttribute('src')).map(i => {
    i.loading = 'eager'; return i.decode();
  })));
  for (const width of [1320,390]) {
    await page.setViewportSize({width,height:880});
    const rows = await page.evaluate(async props => {
      window.scrollTo(0,0); await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await document.fonts.ready;
      const root = document.documentElement, prefix = new URL('.',document.baseURI).href;
      const style = (el,pseudo) => {
        const s = getComputedStyle(el,pseudo);
        if (pseudo && ['none','normal'].includes(s.content)) return '';
        return [pseudo ? s.content : '', ...props.map(k => s[k].replaceAll(prefix,''))];
      };
      const result = [[root.scrollWidth,root.scrollHeight]];
      for (const el of document.querySelectorAll('body,body *')) {
        if (!el.getClientRects().length) continue;
        const r = el.getBoundingClientRect(), id = el.dataset.place || el.id || el.dataset.edit;
        result.push([el.tagName,id,r.left,r.top,r.width,r.height,style(el),style(el,'::before'),style(el,'::after')]);
      }
      return result;
    }, properties);
    await page.waitForTimeout(delay);
    output[width] = {rows:JSON.stringify(rows), image:await page.screenshot({animations:'disabled'})};
  }
  await page.goto('about:blank');
  return output;
}
async function run() {
  const browser = await chromium.launch({...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
    args:['--disable-gpu','--disable-threaded-animation','--disable-threaded-scrolling','--disable-partial-raster',
      '--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  const errors = [], compared = new Set();
  try {
    const context = await browser.newContext({offline:true,reducedMotion:'reduce'});
    await context.clock.setFixedTime(new Date('2026-12-29T10:26:00Z'));
    const pages = await Promise.all(inputs.map(() => context.newPage()));
    for (const p of pages) {
      p.on('pageerror',e => errors.push(e.message));
      p.on('requestfailed',r => { if (!r.failure()?.errorText.includes('ABORTED')) errors.push(r.url()); });
    }
    const serialize = data => 'window.MAOZI_CONTENT = ' + JSON.stringify(data,null,2) + ';\n';
    for (const {id,data} of cases()) {
      compared.add(id);
      const [a,b] = await Promise.all(inputs.map(({exportSite,site},i) =>
        exportSite(site,structuredClone(data),serialize,dir => capture(pages[i],dir,only.length ? 500 : 160))));
      for (const w of [1320,390]) {
        if (a[w].rows !== b[w].rows) errors.push(id + ' 布局或样式不同 ' + w);
        if (!a[w].image.equals(b[w].image)) errors.push(id + ' 首屏像素不同 ' + w);
      }
      if (compared.size % 10 === 0) console.log('已对比',compared.size,'组');
    }
    for (const id of only) if (!compared.has(id)) errors.push('未知组合 ' + id);
    console.log('共对比',compared.size * 2,'个画面，差异或错误',errors.length);
    if (errors.length) throw Error(errors.join('\n'));
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
