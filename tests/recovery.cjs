/* 丢失或损坏 content.js 后，用户可以从备份和独立草稿找回图文内容。
   只在临时工作区模拟故障。MAOZI_TEST_EXECUTABLE 可指定已打包应用的可执行文件。 */
'use strict';
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appDir = path.resolve(__dirname, '../app');
const executable = process.env.MAOZI_TEST_EXECUTABLE;
if (executable) assert.ok(path.isAbsolute(executable), 'MAOZI_TEST_EXECUTABLE 必须是绝对路径。');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-recovery-'));
const env = { ...process.env, MAOZI_USER_DATA:userData };
delete env.ELECTRON_RUN_AS_NODE;
const workspace = path.join(userData, 'workspace');
const active = path.join(workspace, 'site', 'content.js');
const classic = path.join(workspace, 'projects', 'classic.js');
const backups = path.join(workspace, 'backups');
const previous = path.join(backups, 'content.previous.js');
const oldTitle = '旧版图文手记';
const editedTitle = '切换职业之前的独立图文稿';
const image = 'assets/images/recovery-local.webp';
const localImage = path.join(workspace,'site',image);

function read(file) {
  const source = fs.readFileSync(file, 'utf8');
  const match = source.match(/window\.MAOZI_CONTENT\s*=\s*([\s\S]*?);?\s*$/);
  assert.ok(match, '内容文件格式无效 ' + path.basename(file));
  return JSON.parse(match[1]);
}

async function onRecoveryScreen(check) {
  const app = await _electron.launch({
    executablePath:executable || require(path.join(appDir,'node_modules/electron')),
    args:executable ? ['--disable-gpu'] : ['--disable-gpu',appDir],
    cwd:appDir, env,
  });
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on('pageerror', err => errors.push(err.message));
    // macOS 上两个测试窗口互相遮挡时，后台页可能暂停动画帧。按时间轮询加载状态。
    await p.waitForFunction(() => ['ready','fatal'].includes(document.documentElement.dataset.appState), null, {polling:100});
    await p.bringToFront();
    assert.equal(await p.evaluate(async () => (await window.maozi.getAppInfo()).dataDir), userData);
    assert.equal(await p.getAttribute('html','data-app-state'), 'fatal', '需要显示恢复页，不能静默换成示例稿。');
    const ready = () => p.waitForFunction(() => document.documentElement.dataset.appState === 'ready', null, {polling:100});
    const saved = () => p.waitForSelector('#save-state[data-kind=saved]');
    const engineer = async () => {
      await p.click('#tab-design');
      await p.click('[data-mode=theme]');
      await p.click('button[data-theme=engineer]');
      await p.frameLocator('#live-site').locator('html[data-role=engineer]').waitFor();
      assert.equal(read(active).design.theme, 'engineer');
    };
    await check({p, ready, saved, engineer});
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

async function main() {
  // 上一版文件没有 design。模拟活动稿丢失，唯一的存档和它引用的照片均在工作区外层。
  const legacy = read(path.join(appDir,'site','content.js'));
  delete legacy.design;
  legacy.hero.titleCn = oldTitle;
  legacy.hero.image = image;
  fs.mkdirSync(path.dirname(active), {recursive:true});
  fs.mkdirSync(backups, {recursive:true});
  fs.writeFileSync(previous, 'window.MAOZI_CONTENT = ' + JSON.stringify(legacy) + ';\n');
  const archived = path.join(workspace,'image-archive',path.basename(image));
  fs.mkdirSync(path.dirname(archived), {recursive:true});
  fs.copyFileSync(path.join(appDir,'site/assets/images/placeholder-cover.webp'),archived);
  await onRecoveryScreen(async ({p,ready,saved,engineer}) => {
    assert.deepEqual(read(previous), legacy);
    await p.click('#fatal-recover');
    await ready();
    assert.equal(await p.inputValue('#hero-title-cn'), oldTitle);
    assert.ok(fs.existsSync(localImage),'旧版备份引用的归档照片应自动找回。');
    await p.click('#tab-hero');
    await p.fill('#hero-title-cn', editedTitle);
    await saved();
    assert.equal(read(previous).hero.titleCn, oldTitle);
    assert.equal(read(active).hero.titleCn, editedTitle);
    await engineer();
    await p.click('#tab-site');
    await p.fill('#site-name','工程师临时测试稿');
    await saved();
    assert.equal(read(classic).hero.titleCn, editedTitle);
    assert.equal(read(previous).design.theme, 'engineer');
    console.log('✓ 活动稿丢失时恢复旧版文件和照片，首次保存不覆盖唯一旧稿');
  });

  // 旧 restore 记录已达保留上限。若按文件名排序，新 reset 会先于旧 restore 被误删。
  const earlier = Array.from({length:12}, (_,i) =>
    path.join(backups, 'content-before-restore-' + (1640000000000 + i) + '.js'));
  for (const file of earlier) fs.copyFileSync(previous,file);
  fs.writeFileSync(active, 'window.MAOZI_CONTENT = {');
  await onRecoveryScreen(async ({p,ready,engineer}) => {
    await p.click('#fatal-history');
    const draft = p.locator('#fatal-backup-list .history-item').filter({hasText:editedTitle});
    await draft.locator('.history-item-title').filter({hasText:'草稿'}).first().waitFor();
    await p.click('#fatal-reset');
    await p.click('#confirm-ok');
    await ready();
    assert.equal(fs.readdirSync(backups).filter(name => name.startsWith('content-before-')).length,12);
    assert.ok(!fs.existsSync(earlier[0]) && fs.existsSync(earlier.at(-1)), '应先清理时间最早的记录。');
    await engineer();
    const {backups:entries} = await p.evaluate(() => window.maozi.listBackups());
    const preserved = entries.find(b => /^content-before-reset-\d+\.js$/.test(b.name) &&
      read(path.join(backups,b.name)).hero.titleCn === editedTitle);
    assert.ok(preserved, '恢复示例再切回职业时，应保留原图文草稿的可选备份。');
    assert.equal(read(path.join(backups,preserved.name)).hero.image, image);
    console.log('✓ 职业稿损坏时能看到独立草稿，备份已满时恢复示例仍保留原图文稿');
  });

  fs.writeFileSync(active, 'window.MAOZI_CONTENT = {');
  fs.writeFileSync(previous, 'window.MAOZI_CONTENT = {');
  await onRecoveryScreen(async ({p,ready}) => {
    assert.ok(await p.isDisabled('#fatal-recover'), '上次保存也损坏时应禁用快捷恢复。');
    await p.click('#fatal-history');
    const row = p.locator('#fatal-backup-list .history-item').filter({hasText:editedTitle})
      .filter({has:p.locator('.history-item-title').filter({hasText:'重置'})});
    await row.first().locator('button').click();
    await p.click('#confirm-ok');
    await ready();
    assert.equal(await p.inputValue('#hero-title-cn'), editedTitle);
    assert.equal(read(active).hero.image, image);
    assert.deepEqual(fs.readFileSync(localImage),fs.readFileSync(archived));
    console.log('✓ 从损坏页选取重置前的图文备份，文字与原始照片均恢复');
  });
}

main().catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => fs.rmSync(userData, {recursive:true, force:true, maxRetries:3}));
