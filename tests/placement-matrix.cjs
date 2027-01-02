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
  // 减少动画模式仍有 0.01ms 的首帧位移。待其结束后再比较缩放中心。
  for (const animation of document.getAnimations()) {
    if (Number.isFinite(animation.effect.getComputedTiming().endTime)) animation.finish();
  }
  const all = [...document.querySelectorAll(photo ? '#top [data-place]' : '[data-place]')];
  const keys = all.map(el => el.dataset.place);
  if (keys.length !== new Set(keys).size || !keys.every(BlogDesign.validTarget)) throw Error('无效或重复的目标');
  const visible = all.filter(el => el.getClientRects().length);
  if (!visible.some(el => el.closest('#top')) || (!photo && visible.length !== items.size)) throw Error('可选目标数量异常');
  let styled = 0;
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
    if (key !== 'cover' && !el.matches('#hero-title [data-place], [data-edit="site.booking"]')) continue;
    const css = getComputedStyle(el), angle = parseFloat(css.rotate) || 0;
    const original = () => [css.font, css.color, css.position, css.scale, css.rotate, css.opacity, css.zIndex, el.style.cssText].join('|');
    const initial = original(), inline = css.display === 'inline' && el.tagName !== 'IMG';
    BlogPlacement.set(el, [0,0,{scale:125}]);
    const scaled = el.getBoundingClientRect();
    if (!inline && (Math.abs(scaled.width-before.width*1.25) > .1 || Math.abs(scaled.height-before.height*1.25) > .1 ||
        Math.abs(scaled.left + scaled.right - before.left - before.right) > .2 ||
        Math.abs(scaled.top + scaled.bottom - before.top - before.bottom) > .2))
      throw Error(key + ' 未按中心等比缩放');
    const style = {scale:125, turn:18, opacity:64, layer:6};
    if (key !== 'cover') Object.assign(style, {color:'#123456', font:'hand', bold:true});
    BlogPlacement.set(el, [0,0,style]);
    const rotated = el.getBoundingClientRect();
    if (css.scale !== '1.25' || css.rotate === 'none' || Math.abs(parseFloat(css.rotate) - angle - 18) > .01 ||
        css.opacity !== '0.64' || css.zIndex !== '6' || (inline && css.display !== 'inline-block'))
      throw Error(key + ' 未正确组合旋转、层级、透明度');
    if (style.color) for (const part of [el, ...el.querySelectorAll('.hero-word')]) {
      const s = getComputedStyle(part);
      if (s.color !== 'rgb(18, 52, 86)' || !s.fontFamily.includes('Ma Shan Zheng') || s.fontWeight !== '700')
        throw Error(key + ' 内嵌文字未应用外观');
    }
    BlogPlacement.set(el, [10,-12,style]);
    const moved = el.getBoundingClientRect();
    if (Math.abs(moved.x-rotated.x-10) > .1 || Math.abs(moved.y-rotated.y+12) > .1)
      throw Error(key + ' 旋转缩放后的位移不准确');
    BlogPlacement.set(el, [0,0]);
    if (initial !== original()) throw Error(key + ' 重置未还原样式');
    styled++;
  }
  for (const el of document.querySelectorAll('#top [data-edit], #top img')) {
    if (el.getClientRects().length && !el.closest('[data-place]') && !el.querySelector('[data-place=cover]'))
      throw Error('首屏字段缺少定位目标 ' + el.outerHTML.slice(0, 100));
  }
  return [visible.length, styled];
}

// 再次绑定同一节点时，只移除微调覆盖，不应回滚渲染器写入的新变量。
function reuse() {
  const el = document.querySelector('#hero-title-main'), word = el.querySelector('em');
  el.style.cssText = '--title-units:4; color:blue!important; opacity:.6; transform:rotate(-6deg); scale:.4; font:400 13px serif';
  word.style.cssText = 'color:green!important; letter-spacing:3px';
  const snapshot = () => [el,word].map(n => n.style.cssText).join('|');
  const initial = snapshot();
  BlogPlacement.set(el, [55,19,{font:'hand',bold:true,color:'#123456',scale:160,turn:9,opacity:53,layer:2}]);
  el.style.setProperty('--title-units', '8');
  BlogPlacement.bind(MAOZI_CONTENT, BlogDesign.create({theme:'paper'}), true);
  if (el.style.getPropertyValue('--title-units') !== '8' || BlogPlacement.get(el).some(Boolean)) throw Error('复用时未清除微调或错误回滚变量');
  el.style.setProperty('--title-units', '4');
  if (snapshot() !== initial) throw Error('复用元素或其子元素的内联样式丢失');
}

async function run() {
  assert.ok(samples.length >= 66);
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage({offline:true, reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript({path:path.resolve(__dirname, '../app/renderer/preview.js')});
    const url = pathToFileURL(path.resolve(__dirname, '../app/site/index.html')).href;
    await page.goto(url);
    for (const width of [390, 1280]) {
      await page.setViewportSize({width, height:880});
      await page.evaluate(() => new Promise(requestAnimationFrame));
      for (const photo of [false, true]) {
        let checked = 0, styled = 0;
        for (const sample of samples) {
          try {
            const [moved, combined] = await page.evaluate(inspect, {...sample, photo});
            checked += moved;
            styled += combined;
          }
          catch (e) { throw Error([width, sample.role || 'blog', sample.look, photo ? '照片' : '默认', e.message].join(' / ')); }
        }
        assert.deepEqual(errors, []);
        assert.ok(styled >= 2 * samples.length);
        console.log('✓', width + 'px', samples.length, photo ? '款照片首屏' : '款默认整页', checked, '次位移复原，', styled, '次样式与变换组合检查');
      }
    }
    await page.goto(url + '?sample=dark');
    await page.evaluate(reuse);
    assert.deepEqual(errors, []);
    console.log('✓ 重用节点时保留原内联样式、优先级与更新后的变量');
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
