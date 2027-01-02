// 两次运行真实 Electron，只使用临时工作区。预览与 ZIP 均从访客视角核对。
'use strict';

const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appDir = path.resolve(__dirname, '../app');
const AdmZip = require(path.join(appDir, 'node_modules/adm-zip'));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-visibility-'));
const zip = path.join(dataDir, 'site.zip');
const pictures = ['story-1', 's1-a', 's1-c', 'note-1'].map(name => 'assets/images/' + name + '.webp');
let draftPhoto;
const markers = /只留本地|draft-work-77|draft-note-77|新增私稿|用来验证自动换行/;
const saved = page => page.waitForSelector('#save-state[data-kind=saved]');

async function run(check) {
  const executable = process.env.MAOZI_TEST_EXECUTABLE;
  const env = {...process.env, MAOZI_USER_DATA:dataDir};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath: executable || require(path.join(appDir, 'node_modules/electron')),
    cwd: executable ? path.dirname(executable) : appDir, env,
    args: executable ? ['--disable-gpu'] : ['--disable-gpu', appDir],
  });
  try {
    await app.evaluate(({dialog, shell}, filePath) => {
      dialog.showSaveDialog = async () => ({canceled:false, filePath});
      dialog.showMessageBox = async (_, options) => ({response: options.title === '还有未保存的修改' ? 1 : options.cancelId});
      shell.openExternal = async () => {};
    }, zip);
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(9000);
    await page.bringToFront();
    await page.waitForSelector('html[data-app-state=ready] #preview-status[hidden]', {state:'attached'});
    assert.equal(await page.evaluate(async () => (await window.maozi.getAppInfo()).dataDir), dataDir);
    await check(page, app);
    assert.deepEqual(errors, []);
  } finally { await app.close(); }
}

async function visitor(page, isPublic) {
  const {url} = await page.evaluate(() => window.maozi.preview());
  assert.equal(new URL(url).hostname, '127.0.0.1');
  const text = await (await fetch(new URL('content.js', url))).text();
  const result = await page.evaluate(() => window.maozi.exportZip());
  assert.ok(result.zipBytes > 0, result.error);
  const archive = new AdmZip(zip);
  assert.ok(!archive.getEntry(draftPhoto), '只被草稿引用的上传照片不能打包');
  assert.equal((await fetch(new URL(draftPhoto, url))).status, 404);
  const published = archive.readAsText('content.js');
  assert.equal(published, text, '导出与本机访客预览必须使用同一份公开内容');
  if (!isPublic) assert.doesNotMatch(published, markers);
  else {
    assert.match(published, /draft-work-77/);
    assert.match(published, /draft-note-77/);
    assert.match(published, /只留本地/);
    assert.doesNotMatch(published, /新增私稿|用来验证自动换行/);
  }
  for (const file of pictures) {
    assert.equal(!!archive.getEntry(file), isPublic, file);
    assert.equal((await fetch(new URL(file, url))).status, isPublic ? 200 : 404, file);
  }
}

const draftTitle = kind => '新增私稿-' + kind + '长标题'.repeat(10);
const draftBody = '用来验证自动换行和草稿保存的正文。\n\n'.repeat(30);

async function writeDraft(page, kind) {
  const panel = page.locator('#panel-' + kind + 's');
  const title = panel.locator('.entry-title textarea');
  const body = panel.locator('.entry-prose textarea');
  await page.click('#btn-add-' + kind);
  assert.equal(await page.inputValue('#' + kind + '-visibility'), 'draft');
  await title.fill(draftTitle(kind));
  assert.ok(await title.evaluate(el => el.clientHeight > parseFloat(getComputedStyle(el).lineHeight)));
  await title.press('Enter');
  assert.ok(await body.evaluate(el => el === document.activeElement));
  await body.fill(draftBody);
  const count = draftBody.replace(/\s/g, '').length;
  assert.equal(await panel.locator('.writing-stats').textContent(), count + ' 字 · 约 2 分钟读完');
  await panel.locator('.writing-focus').click();
  assert.ok(await panel.locator('.list-col').isHidden());
  assert.ok(await body.evaluate(el => el.scrollHeight <= el.clientHeight + 1));
  await body.fill('字'.repeat(5000));
  assert.equal(await panel.locator('.writing-limit').textContent(), '已达字数上限');
  await body.fill(draftBody);
  assert.ok(await panel.locator('.writing-limit').isHidden());
  await page.keyboard.press('Escape');
  assert.ok(await panel.locator('.list-col').isVisible());
  assert.equal(await body.inputValue(), draftBody);
  await panel.locator('.entry-jump').click();
  assert.ok(await panel.locator('.entry-details input:focus').isVisible());
  assert.ok(await panel.locator('.editor-col:visible').evaluate(el => el.scrollWidth <= el.clientWidth));
  await saved(page);
}

async function makePrivate(page, app) {
  await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(1040, 700));
  // 首项没有 draft 字段，模拟从旧版迁移并已设置过位置。
  for (const kind of ['note', 'work']) {
    await page.click('#tab-' + kind + 's');
    const active = page.locator('#' + kind + 's-list-admin .is-active');
    await active.press('ArrowDown');
    assert.equal(await active.getAttribute('data-index'), '1');
    await page.keyboard.press('Home');
    assert.equal(await active.getAttribute('data-index'), '0');
    const control = '#' + kind + '-visibility';
    assert.equal(await page.inputValue(control), 'public');
    await page.selectOption(control, 'draft');
    await saved(page);
    await writeDraft(page, kind);
    if (kind === 'note') {
      assert.ok(await page.isChecked('#note-hide-image'));
      assert.ok(await page.isHidden('#note-image-slot'));
      await page.uncheck('#note-hide-image');
      const chooser = page.waitForEvent('filechooser');
      await page.click('#note-image-slot [data-change-image]');
      await (await chooser).setFiles(path.join(appDir, 'site/assets/images/hero.webp'));
      await page.click('#crop-confirm');
      await page.waitForSelector('#crop-dialog', {state:'hidden'});
      const {content} = await page.evaluate(() => window.maozi.loadContent());
      const entry = content.notes.at(-1);
      assert.equal(entry.hideImage, false);
      assert.ok(!content.design.textNotes);
      draftPhoto = entry.image;
      assert.match(draftPhoto, /^assets\/images\/note-n-.*\.webp$/);
    }
  }
  await page.click('#tab-design');
  const canvas = page.frameLocator('#live-site');
  await canvas.getByText(draftTitle('note'), {exact:true}).first().waitFor();
  await canvas.getByText(draftTitle('work'), {exact:true}).first().waitFor();
  console.log('✓ 1040 × 700 窗口支持列表键盘导航、长标题换行、专注写作、实时统计和资料跳转');
  await visitor(page, false);
  console.log('✓ 新建文章默认纯文字，单篇可取消隐藏并裁剪配图。新旧草稿仅画布可见，访客预览与 ZIP 均排除私有图文');
}

async function reopen(page, app) {
  const {content} = await page.evaluate(() => window.maozi.loadContent());
  assert.equal(content.notes.at(-1).image, draftPhoto);
  assert.equal(content.notes.at(-1).body, draftBody);
  assert.equal(content.works.at(-1).story, draftBody);
  const [mobile] = await Promise.all([app.waitForEvent('window'), page.evaluate(() => window.maozi.previewMobile())]);
  await mobile.waitForSelector('#notes-grid .note-card');
  assert.doesNotMatch(await mobile.evaluate(() => JSON.stringify(window.MAOZI_CONTENT)), markers);
  await mobile.close();
  for (const kind of ['note', 'work']) {
    await page.click('#tab-' + kind + 's');
    const prefix = '#' + kind + 's-';
    await page.selectOption(prefix + 'filter', 'draft');
    const rows = page.locator(prefix + 'list-admin .list-item:visible');
    assert.equal(await rows.count(), 2);
    await page.fill(prefix + 'search', '只留本地');
    assert.equal(await rows.count(), 1);
    await rows.first().click();
    assert.equal(await page.inputValue('#' + kind + '-visibility'), 'draft');
    await page.selectOption('#' + kind + '-visibility', 'public');
    await saved(page);
  }
  await visitor(page, true);
  console.log('✓ 重启后保留草稿，手机预览不含草稿，按可见范围和关键词筛选后可重新公开');

  for (const kind of ['note', 'work']) {
    await page.click('#tab-' + kind + 's');
    await page.selectOption('#' + kind + '-visibility', 'draft');
    await saved(page);
  }
  await visitor(page, false);
  const invalid = await page.evaluate(async () => {
    const {content} = await window.maozi.loadContent();
    content.notes[0].draft = 'false';
    return window.maozi.saveContent(content);
  });
  assert.equal(invalid.ok, false);
  console.log('✓ 再次设为草稿后访客预览与导出同步移除，拒绝非布尔状态');
}

(async () => {
  const source = fs.readFileSync(path.join(appDir, 'site/content.js'), 'utf8');
  const data = JSON.parse(source.slice(source.indexOf('{'),source.lastIndexOf('}')+1));
  Object.assign(data.works[0], {id:'draft-work-77', title:'只留本地的作品'});
  Object.assign(data.notes[0], {id:'draft-note-77', title:'只留本地的文章'});
  data.design = { offsets:{'dark-desktop':{'work.draft-work-77.image':[4,3], 'note.draft-note-77.title':[7,5]}} };
  const site = path.join(dataDir, 'workspace/site');
  fs.mkdirSync(site, {recursive:true});
  fs.writeFileSync(path.join(site, 'content.js'), 'window.MAOZI_CONTENT = ' + JSON.stringify(data) + ';');
  await run(makePrivate);
  await run(reopen);
})().catch(err => {console.error(err); process.exitCode = 1;})
  .finally(() => fs.rmSync(dataDir, {recursive:true, force:true, maxRetries:3}));
