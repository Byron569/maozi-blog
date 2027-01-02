// node tests/placement-matrix.cjs。离线运行真实站点和预览脚本，CHROME_PATH 可指定 Chromium。
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const {jobs, themes, editions} = require('../app/site/design');
const samples = [
  ...jobs.flatMap(role => ['auto', 'folio', 'landscape', 'chronicle', ...Object.keys(editions)].map(look => ({role, look}))),
  ...[...Object.keys(themes), ...Object.keys(editions)].map(look => ({role:'', look})),
];

async function inspect({role, look, photo}) {
  const content = role ? BlogProfiles.create(role) : structuredClone(window.MAOZI_CONTENT);
  if (role) content.design.look = look;
  else content.design = BlogDesign.create(Object.hasOwn(BlogDesign.editions, look) ? {look} : {theme:look});
  if (photo) content.design.coverMode = 'photo';
  const items = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('等待预览目标超时')), 5000);
    window.onmessage = ({data}) => {
      if (data?.type !== 'placeList') return;
      clearTimeout(timeout);
      resolve(new Set(data.items.map(item => item.key)));
    };
    window.postMessage({content, arrange:true, pick:false, place:null}, '*');
  });
  window.scrollTo(0, 0);
  await document.fonts.ready;
  const all = [...document.querySelectorAll(photo ? '#top [data-place]' : '[data-place]')];
  const keys = all.map(el => el.dataset.place);
  if (keys.length !== new Set(keys).size || !keys.every(BlogDesign.validTarget)) throw Error('无效或重复的目标');
  const visible = all.filter(el => el.getClientRects().length);
  if (!visible.some(el => el.closest('#top')) || (!photo && visible.length !== items.size)) throw Error('可选目标数量异常');
  for (const el of visible) {
    const key = el.dataset.place;
    if (!items.has(key)) throw Error('侧栏缺少 ' + key);
    if (el.closest('#top')) {
      el.scrollIntoView({block:'center', behavior:'instant'});
      const r = el.getBoundingClientRect();
      // 封面可能被标题部分遮挡。在九个位置取样，交给真实预览脚本判断命中对象。
      const points = [.05, .5, .95];
      if (!points.some(u => points.some(v => {
        const hit = document.elementFromPoint(r.x + r.width*u, r.y + r.height*v);
        hit?.dispatchEvent(new PointerEvent('pointermove', {bubbles:true}));
        return hit && el.hasAttribute('data-picked');
      }))) throw Error('无法点选 ' + key);
    }
    const before = el.getBoundingClientRect(), font = getComputedStyle(el).font;
    if (!before.width || !before.height) throw Error('目标尺寸为空 ' + key);
    // 旋转的父容器允许 1px 差异。满幅图可移出边缘，原始宽高必须保持。
    for (const delta of [15, 0]) {
      BlogPlacement.set(el, [delta, delta]);
      const r = el.getBoundingClientRect();
      const error = Math.max(Math.abs(r.x-before.x-delta), Math.abs(r.y-before.y-delta));
      if (error > (delta ? 1 : .1) || Math.abs(r.width-before.width) > .1 || Math.abs(r.height-before.height) > .1 ||
          getComputedStyle(el).font !== font) throw Error(key + ' 位移或复原异常，偏差 ' + error);
    }
  }
  for (const el of document.querySelectorAll('#top [data-edit], #top img')) {
    if (el.getClientRects().length && !el.closest('[data-place]') && !el.querySelector('[data-place=cover]'))
      throw Error('首屏字段缺少定位目标 ' + el.outerHTML.slice(0, 100));
  }
  return visible.length;
}

async function run() {
  assert.ok(samples.length >= 66);
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage({offline:true, reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript({path:path.resolve(__dirname, '../app/renderer/preview.js')});
    await page.goto(pathToFileURL(path.resolve(__dirname, '../app/site/index.html')).href);
    for (const width of [390, 1280]) {
      await page.setViewportSize({width, height:880});
      await page.evaluate(() => new Promise(requestAnimationFrame));
      for (const photo of [false, true]) {
        let checked = 0;
        for (const sample of samples) {
          try { checked += await page.evaluate(inspect, {...sample, photo}); }
          catch (e) { throw Error([width, sample.role || 'blog', sample.look, photo ? '照片' : '默认', e.message].join(' / ')); }
        }
        assert.deepEqual(errors, []);
        console.log('✓', width + 'px', samples.length, photo ? '款照片首屏' : '款默认整页', checked, '次位移复原与首屏点选检查');
      }
    }
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
