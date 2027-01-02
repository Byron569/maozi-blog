// 真实 Electron、两个临时用户目录。仅替换系统的文件选择与确认框。
'use strict';
const assert = require('node:assert/strict');
const {createHash, randomUUID} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {_electron} = require('playwright-core');
const {profile} = require('../app/workspace');

const appDir = path.resolve(__dirname, '../app'), exe = process.env.MAOZI_TEST_EXECUTABLE;
if (exe) assert.ok(path.isAbsolute(exe));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yeyu-migration-'));
const bundle = path.join(tmp, '跨设备工程.yeyu'), legacy = path.join(tmp, '旧版.maozi'), secret = randomUUID();
const magic = Buffer.from('YEYU/1\n');
const photo = 'assets/images/original.webp';
const freePhoto = 'assets/images/free.webp';
const freeStyle = [16,-8,{turn:12,scale:75,opacity:85,layer:4}];
let snapshot, original, active, archive;

function profileTest() {
  for (const packaged of [true, false]) {
    const suffix = packaged ? '' : '-设计版';
    const old = path.join(tmp, '毛子个人博客' + suffix), current = path.join(tmp, '页屿' + suffix);
    const choose = () => profile(tmp, packaged);
    assert.deepEqual(choose(), {dir:current, storageName:'页屿'});
    fs.mkdirSync(old);
    fs.mkdirSync(current);
    for (const name of ['workspace', 'workspace.importing', 'config.json', 'ssh-hosts.json']) {
      fs.writeFileSync(path.join(old, name), secret);
      assert.deepEqual(choose(), {dir:old, storageName:'毛子个人博客'});
      fs.unlinkSync(path.join(old, name));
    }
    for (const dir of [old,current]) fs.mkdirSync(path.join(dir, 'workspace'));
    assert.equal(choose().dir, current);
    assert.equal(profile(tmp, packaged, tmp).dir, tmp);
  }
  console.log('✓ 正式版与设计版分离，新装、沿用旧目录、迁移中断、双目录共存和显式路径优先');
}

async function run(id, check) {
  const dir = path.join(tmp, id), env = {...process.env, MAOZI_USER_DATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  fs.mkdirSync(dir, {recursive:true});
  const app = await _electron.launch({
    executablePath:exe || require(path.join(appDir,'node_modules/electron')),
    cwd:exe ? path.dirname(exe) : appDir, env,
    args:exe ? ['--disable-gpu'] : ['--disable-gpu', appDir],
  });
  try {
    await app.evaluate(({dialog}, {file, savePath}) => {
      globalThis.prompts = [];
      dialog.showSaveDialog = async (_, options) => {
        const filePath = globalThis.saveOptions ? file : savePath;
        globalThis.saveOptions = options;
        return {filePath};
      };
      dialog.showOpenDialog = async (_, options) => {
        globalThis.openOptions = options;
        return {filePaths:[globalThis.selected || file]};
      };
      dialog.showMessageBox = async (_, options) => {
        globalThis.prompts.push(options);
        return {response:globalThis.answer ?? options.defaultId};
      };
    }, {file:bundle, savePath:fs.existsSync(bundle) ? bundle : bundle.slice(0, -'.yeyu'.length)});
    const page = await app.firstWindow();
    page.setDefaultTimeout(9500);
    const ready = () => page.waitForFunction(() => document.documentElement.dataset.appState === 'ready', null,
      {polling:100, timeout:15000});
    await ready();
    const call = (...args) => page.evaluate(([name,...values]) => window.maozi[name](...values), args);
    const info = await call('getAppInfo');
    assert.equal(info.dataDir, dir);
    const ui = await app.evaluate(({app, BrowserWindow, Menu}) => ({
      name:app.getName(), title:BrowserWindow.getAllWindows()[0].getTitle(),
      menu:Menu.getApplicationMenu()?.items[0]?.label,
    }));
    assert.equal(ui.name, '页屿');
    assert.match(ui.title, /^页屿/);
    if (process.platform === 'darwin') assert.equal(ui.menu, '页屿');
    await check({app, page, ready, call, dir, root:path.dirname(info.workspace), site:info.workspace});
  } finally { await app.close(); }
}

async function exportTest({app, call, page, dir, root, site}) {
  assert.equal((await call('loadConfig')).config.remoteDir, '/var/www/yeyu-blog');
  const {content} = await call('loadContent');
  original = fs.readFileSync(path.join(site, content.hero.image));
  fs.writeFileSync(path.join(site, photo), original);
  content.hero.image = photo;
  content.site.name = '我的图文草稿';
  content.notes[0].draft = true;
  assert.ok((await call('saveContent', content)).savedAt);
  snapshot = (await call('snapshotContent')).backup;
  for (const theme of ['campus', 'agency', 'tutor', 'engineer']) {
    if (theme === 'campus') fs.writeFileSync(path.join(site, freePhoto), original);
    const data = await page.evaluate(key => window.BlogProfiles.create(key), theme);
    data.design.extras[theme] = {
      'extra.picture':{section:'top',text:'自由图片',image:freePhoto},
      'extra.caption':{section:'about',text:theme + ' 的文字'},
    };
    data.design.offsets = {[theme + '-mobile']:{cover:[12,-8],'extra.picture':freeStyle}};
    data.site.name = '草稿-' + theme;
    active = (await call('switchProject', theme, data)).content;
    assert.deepEqual(active, data);
  }
  fs.writeFileSync(path.join(dir,'config.json'), JSON.stringify({username:secret}));
  fs.writeFileSync(path.join(dir,'ssh-hosts.json'), secret);
  fs.writeFileSync(path.join(site,'main.js'), secret);
  fs.writeFileSync(path.join(root,'backups/content-before-reset-1234567890123.js'), '损坏历史记录');
  fs.writeFileSync(path.join(root,'backups/extra.js'), secret);
  const result = await call('exportProject');
  assert.ok(result.ok, result.error);
  assert.equal(result.path, bundle);
  const save = await app.evaluate(() => globalThis.saveOptions);
  assert.match(path.basename(save.defaultPath), /^页屿-工程-.+\.yeyu$/);
  assert.deepEqual(save.filters[0].extensions, ['yeyu']);
  assert.equal(result.drafts, 5);
  assert.equal(result.skipped, 1);
  assert.equal(result.missing, 0);
  archive = fs.readFileSync(bundle);
  assert.deepEqual(archive.subarray(0, magic.length), magic);
  // 旧版 v1 使用相同清单与数据块，只有格式标记不同。
  fs.writeFileSync(legacy, Buffer.concat([Buffer.from('MAOZI/1\n'), archive.subarray(magic.length)]));
  assert.equal(result.bytes, archive.length);
  assert.ok(!archive.includes(secret) && !archive.includes('window.MAOZI_CONTENT ='));
  assert.deepEqual(fs.readFileSync(path.join(root,'image-archive/original.webp')), original);
  const badPhoto = path.join(site, 'assets/images/invalid.webp');
  fs.writeFileSync(badPhoto, '无效的 WebP 图片');
  assert.equal((await call('exportProject')).ok, false);
  assert.deepEqual(fs.readFileSync(bundle), archive, '导出失败应保留同名工程包');
  fs.unlinkSync(badPhoto);
  console.log('✓ 五份身份稿、位置、私密手记、图片与历史归档导出，忽略损坏的历史和服务器配置');
}

const hash = data => createHash('sha256').update(data).digest();
function changed(edit) {
  const pos = archive.length - 36 - archive.readUInt32LE(archive.length - 4);
  const payload = Buffer.from(archive.subarray(0,pos));
  const manifest = JSON.parse(archive.subarray(pos,-36));
  edit(manifest.files, payload);
  const index = Buffer.from(JSON.stringify(manifest)), length = Buffer.alloc(4);
  length.writeUInt32LE(index.length);
  return Buffer.concat([payload,index,hash(index),length]);
}

async function importTest({app, page, ready, call, dir, root, site}) {
  const userConfig = JSON.stringify({username:'本机配置', remoteDir:'/var/www/maozi-blog',
    passwordStored:{scheme:'safeStorage', data:'ZW5jcnlwdGVk'}});
  fs.writeFileSync(path.join(dir,'config.json'), userConfig);
  const {config} = await call('loadConfig');
  assert.equal(config.remoteDir, '/var/www/maozi-blog');
  assert.equal(config.hasPassword, true);
  const initial = fs.readFileSync(path.join(site,'content.js'));
  const checkUntouched = () => {
    assert.deepEqual(fs.readFileSync(path.join(site,'content.js')), initial);
    assert.equal(fs.readdirSync(dir).filter(n => n.startsWith('workspace')).length, 1);
  };
  for (const data of [
    archive.subarray(0,-1),
    changed((_, payload) => { payload[0] ^= 1; }),
    changed((_, payload) => { payload[10] ^= 1; }),
    changed(files => { files[1].name = files[0].name; }),
    changed(files => { files[0].name = '../config.json'; }),
    changed(files => { files[0].name = 'site/main.js'; }),
    changed(files => { files[0].size = 2 ** 31; }),
    changed(files => { files.find(f => f.name.endsWith('.webp')).name = 'site/assets/images/unsupported.jpg'; }),
    changed(files => { files.find(f => f.name.endsWith('/classic.json')).name = 'projects/engineer.json'; }),
    changed(([file], payload) => {
      const json = payload.subarray(magic.length, magic.length + file.size);
      json.write('window.MAOZI_CONTENT = ');
      file.sha256 = hash(json).toString('hex');
    }),
  ]) {
    fs.writeFileSync(bundle, data);
    const result = await call('importProject');
    assert.equal(result.ok, false);
    assert.ok(result.error && !result.canceled);
    checkUntouched();
  }
  assert.equal(await app.evaluate(() => globalThis.prompts.length), 0);
  console.log('✓ 截断、内容校验错误、重复、越界、模板、超限和脚本均在确认前拦截，原工作区未动');
  fs.writeFileSync(bundle,archive);
  assert.ok((await call('importProject')).canceled);
  checkUntouched();
  const prompt = await app.evaluate(() => globalThis.prompts[0]);
  assert.equal(prompt.cancelId, 0);
  assert.equal(prompt.defaultId, 0);
  assert.match(prompt.detail,/草稿-engineer/);
  const mobile = await call('previewMobile');
  const oldUrl = (await call('designer')).url;
  await app.evaluate((_, file) => { globalThis.answer = 1; globalThis.selected = file; }, legacy);
  const result = await call('importProject');
  assert.deepEqual(await app.evaluate(() => globalThis.openOptions.filters[0].extensions), ['yeyu','maozi']);
  assert.ok(result.ok, result.error);
  assert.equal(result.drafts, 5);
  assert.deepEqual(fs.readFileSync(path.join(result.backupPath, 'site/content.js')), initial);
  assert.equal(fs.readFileSync(path.join(dir,'config.json'),'utf8'), userConfig);
  assert.equal(fs.existsSync(path.join(dir,'ssh-hosts.json')), false);
  assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length), 1);
  for (const url of [oldUrl, mobile.url]) assert.equal((await fetch(url)).status,404);
  await page.reload();
  await ready();
  assert.deepEqual((await call('loadContent')).content,active);
  assert.deepEqual(fs.readFileSync(path.join(site,'main.js')),exe ? require('../app/scripts/release').compile('site/main.js') : fs.readFileSync(path.join(appDir,'site/main.js')));
  assert.ok((await call('listBackups')).backups.some(b => b.name === snapshot.name));
  const recovered = (await call('restoreBackup', snapshot.name)).content;
  assert.equal(recovered.site.name,'我的图文草稿');
  assert.equal(recovered.notes[0].draft,true);
  assert.deepEqual(fs.readFileSync(path.join(site,photo)),original);
  console.log('✓ 新版默认取消，旧版 .maozi 导入、凭据与路径保留、隔离预览、模板、历史与图片恢复');
  for (const theme of ['campus','agency','tutor','engineer']) {
    const {content} = await call('switchProject',theme);
    assert.equal(content.site.name,'草稿-' + theme);
    assert.deepEqual(content.design.offsets[theme+'-mobile'].cover,[12,-8]);
    assert.deepEqual(content.design.offsets[theme+'-mobile']['extra.picture'],freeStyle);
    assert.equal(content.design.extras[theme]['extra.caption'].text,theme + ' 的文字');
    assert.deepEqual(fs.readFileSync(path.join(site,content.design.extras[theme]['extra.picture'].image)),original);
  }
  console.log('✓ 工程迁移后四种职业模板的自由文字、独立图片及手机样式保留');
}

async function main() {
  profileTest();
  await run('first', exportTest);
  await run('second', importTest);
  const root = path.join(tmp,'second/workspace'), id = randomUUID();
  fs.writeFileSync(root + '.importing', id);
  fs.mkdirSync(root + '.stage-' + id);
  fs.renameSync(root, root + '-before-import-' + id);
  await run('second', async ({call, page, app, ready}) => {
    assert.deepEqual((await call('loadContent')).content,active);
    assert.ok(!fs.existsSync(root + '.importing') && !fs.existsSync(root + '.stage-' + id));
    console.log('✓ 模拟目录替换时进程中断，重新启动自动找回旧工作区');
    await page.click('#tab-history');
    await page.click('#project-export');
    await page.waitForSelector('#confirm-dialog[open]');
    assert.match(await page.textContent('#confirm-title'), /已保存/);
    await page.click('#confirm-ok');
    await page.click('#tab-hero');
    await page.fill('#hero-title-cn', '导入前的修改');
    await page.click('#tab-history');
    await app.evaluate(() => { globalThis.answer = 1; });
    await page.click('#project-import');
    await page.waitForSelector('#confirm-dialog[open]');
    assert.match(await page.textContent('#confirm-title'), /已导入/);
    await Promise.all([page.waitForEvent('framenavigated', f => f === page.mainFrame()), page.click('#confirm-ok')]);
    await ready();
    assert.equal((await call('loadContent')).content.hero.titleCn, active.hero.titleCn);
    assert.equal(await page.inputValue('#hero-title-cn'), active.hero.titleCn);
    console.log('✓ 从备份面板导出，修改后经界面导入，编辑器重载显示原稿');
  });
}
main().catch(err => {console.error(err); process.exitCode = 1;})
  .finally(() => fs.rmSync(tmp,{recursive:true, force:true, maxRetries:3}));
