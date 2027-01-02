/* 两次启动独立的 Electron 工作区。一次性 SSH 服务仅在本机返回固定检查结果，不执行命令。 */
'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { Server, utils } = require('../app/node_modules/ssh2');

const appDir = path.resolve(__dirname, '../app');
const executable = process.env.MAOZI_TEST_EXECUTABLE;
if (executable) assert.ok(path.isAbsolute(executable));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-privacy-'));
const env = { ...process.env, MAOZI_USER_DATA:dir };
delete env.ELECTRON_RUN_AS_NODE;

async function run(check) {
  const app = await _electron.launch({
    executablePath:executable || require(path.join(appDir, 'node_modules/electron')),
    cwd:executable ? path.dirname(executable) : appDir, env,
    args:executable ? ['--disable-gpu'] : ['--disable-gpu', appDir],
  });
  try {
    await app.evaluate(({ safeStorage, dialog }) => {
      safeStorage.isAsyncEncryptionAvailable = async () => false;
      globalThis.prompts = [];
      dialog.showMessageBox = async (_, options) => {
        globalThis.prompts.push(options);
        return { response:globalThis.answer ?? options.defaultId };
      };
    });
    const page = await app.firstWindow();
    await page.waitForFunction(() => document.documentElement.dataset.appState === 'ready', null,
      {polling:100, timeout:12000});
    const call = (name, arg) => page.evaluate(([method, input]) => window.maozi[method](input), [name, arg]);
    const info = await call('getAppInfo');
    assert.equal(info.dataDir, dir);
    assert.equal(info.secureStorage, null, '编辑器启动不应查询钥匙串');
    const preview = new URL((await call('designer')).url);
    assert.equal(preview.hostname, '127.0.0.1');
    return await check({ app, call, info, preview });
  } finally { await app.close(); }
}

async function previewAndBackup({ call, info, preview }) {
  const get = (file, method) => fetch(new URL(file, preview), {method});
  const token = new URL('.', preview).pathname;
  assert.match(token, /^\/[a-f0-9]{48}\/$/);
  const page = await get('index.html');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.equal((await get('content.js', 'POST')).status, 405);
  fs.writeFileSync(path.join(info.workspace, 'private.js'), 'temporary private notes');
  for (const file of ['/content.js', 'private.js', 'config.json', 'workspace/site/content.js']) {
    assert.equal((await get(file)).status, 404, file);
  }
  const cover = 'assets/images/placeholder-cover.webp';
  assert.equal((await get(cover)).status, 200);
  if (process.platform !== 'win32') {
    const link = 'assets/images/test-link.webp';
    fs.symlinkSync(path.join(info.workspace, 'private.js'), path.join(info.workspace, link));
    assert.equal((await call('readImage', link)).ok, false);
    assert.ok((await get(link)).status >= 400);
    fs.unlinkSync(path.join(info.workspace, link));
  }
  const {content} = await call('loadContent');
  const previous = path.join(dir, 'workspace/backups/content.previous.js');
  const before = fs.readFileSync(path.join(info.workspace, 'content.js'), 'utf8');
  content.hero.titleCn = '临时隔离草稿';
  for (let i = 0; i < 2; i++) {
    assert.ok((await call('saveContent', content)).savedAt);
    assert.equal(fs.readFileSync(previous, 'utf8'), before);
  }
  assert.match(await (await get('content.js')).text(), /临时隔离草稿/);
  console.log('✓ 预览限定随机地址和公开资源，重复保存保留上一份不同的稿件');
  return token;
}

async function authentication({ app, call, info }) {
  const password = randomUUID(), passphrase = randomUUID();
  let attempts = 0;
  const ssh = new Server({ hostKeys:[utils.generateKeyPairSync('ed25519').private] }, client => {
    client.on('error', () => {}); // 取消主机指纹确认会断开握手
    client.on('authentication', auth => {
      if (auth.method !== 'password') return auth.reject(['password']);
      attempts++;
      if (auth.username === 'author' && auth.password === password) auth.accept();
      else auth.reject();
    });
    client.on('ready', () => client.on('session', accept => accept().on('exec', (open, _, {command}) => {
      const channel = open();
      channel.write(command.includes('MAOZI_OK') ? 'MAOZI_OK' : 'ready\nabsent\n');
      channel.exit(0);
      channel.end();
    })));
  });
  ssh.listen(0, '127.0.0.1');
  await once(ssh, 'listening');
  try {
    const cfg = { host:'127.0.0.1', port:ssh.address().port, username:'author', authMethod:'password' };
    const save = () => call('saveConfig', { ...cfg, password, passphrase });
    const {config} = await save();
    assert.ok(config.hasPassword && config.hasPassphrase);
    assert.equal(config.security.encryptionAvailable, false);
    const disk = fs.readFileSync(info.configPath, 'utf8');
    assert.doesNotMatch(disk, /passwordStored|passphraseStored/);
    for (const secret of [password, passphrase]) {
      assert.ok(!disk.includes(secret) && !disk.includes(Buffer.from(secret).toString('base64')));
      assert.ok(!JSON.stringify(config).includes(secret));
    }
    const hosts = path.join(dir, 'ssh-hosts.json');
    const connect = () => call('testConnection', cfg);
    const answer = id => app.evaluate((_, value) => { globalThis.answer = value; }, id);
    const prompts = () => app.evaluate(() => globalThis.prompts);
    assert.equal((await connect()).ok, false);
    assert.equal(attempts, 0);
    assert.equal(fs.existsSync(hosts), false);
    const [first] = await prompts();
    assert.equal(first.defaultId, 0);
    assert.equal(first.cancelId, 0);
    assert.match(first.detail, /SHA256:/);
    await answer(1);
    assert.equal((await connect()).ok, true);
    const trusted = fs.readFileSync(hosts, 'utf8');
    assert.equal((await connect()).ok, true);
    assert.equal((await prompts()).length, 2);
    const previous = trusted.replace(/SHA256:[\w+/]+/, 'SHA256:previous');
    fs.writeFileSync(hosts, previous);
    await answer(null);
    assert.equal((await connect()).ok, false);
    assert.equal(attempts, 2);
    assert.equal(fs.readFileSync(hosts, 'utf8'), previous);
    const changed = (await prompts()).at(-1);
    assert.match(changed.message, /改变/);
    assert.equal(changed.defaultId, 0);
    await answer(1);
    assert.equal((await connect()).ok, true);
    assert.equal(fs.readFileSync(hosts, 'utf8'), trusted);
    console.log('✓ 首次或主机指纹变化时默认取消，明确同意后保存，相同指纹免重复确认');

    for (const change of [{username:'other'}, {port:cfg.port === 65535 ? 65534 : cfg.port + 1}, {host:'localhost'}]) {
      assert.match((await call('testConnection', {...cfg, ...change})).error, /请填写服务器 SSH 密码/);
    }
    assert.equal(attempts, 3);
    const changedKey = await call('saveConfig', {privateKeyPath:path.join(dir, 'different-key')});
    assert.equal(changedKey.config.hasPassphrase, false);
    assert.equal(changedKey.config.hasPassword, true);
    const other = await call('saveConfig', { username:'other' });
    assert.ok(!other.config.hasPassword && !other.config.hasPassphrase);
    await save();
    assert.equal((await call('clearSecrets')).config.hasPassword, false);
    console.log('✓ 禁用系统加密时凭据不写入配置，隔离不同主机、端口与账号，可主动清除');

    // 只模拟系统 API 的异步往返，测试进程不读写真机钥匙串。
    await app.evaluate(({ safeStorage }) => {
      const vault = new Map();
      safeStorage.isAsyncEncryptionAvailable = async () => true;
      safeStorage.getSelectedStorageBackend = () => 'mock';
      safeStorage.encryptStringAsync = async value => {
        const key = String(vault.size + 1);
        vault.set(key, value);
        return Buffer.from(key);
      };
      safeStorage.decryptStringAsync = async bytes => ({result:vault.get(bytes.toString()), shouldReEncrypt:false});
    });
    assert.equal((await save()).config.security.encryptionAvailable, true);
    const stored = JSON.parse(fs.readFileSync(info.configPath, 'utf8'));
    for (const key of ['passwordStored', 'passphraseStored']) {
      assert.equal(stored[key].scheme, 'safeStorage');
      assert.match(Buffer.from(stored[key].data, 'base64').toString(), /^[12]$/);
    }
    assert.equal((await connect()).ok, true);
    await app.evaluate(({safeStorage}) => { safeStorage.isAsyncEncryptionAvailable = async () => false; });
    assert.match((await connect()).error, /凭据无法读取/);
    await call('saveConfig', cfg);
    assert.deepEqual(JSON.parse(fs.readFileSync(info.configPath, 'utf8')).passwordStored, stored.passwordStored);
    await call('clearSecrets');
    await save();
    console.log('✓ 模拟系统加密服务，验证凭据能取回登录，服务不可用时保留旧密文并提示重新输入');
  } finally { ssh.close(); }
}

async function main() {
  const token = await run(async context => {
    await authentication(context);
    return previewAndBackup(context);
  });
  await run(async ({ call, preview, info }) => {
    const {config} = await call('loadConfig');
    assert.equal(config.hasPassword, false);
    assert.equal(config.hasPassphrase, false);
    assert.notEqual(new URL('.', preview).pathname, token);
    assert.equal((await fetch(new URL(token + 'content.js', preview))).status, 404);
    console.log('✓ 重启后会话凭据已失效，旧预览路径无法读取新会话内容');

    const old = JSON.parse(fs.readFileSync(info.configPath, 'utf8'));
    old.passwordStored = {scheme:'plain', data:Buffer.from(randomUUID()).toString('base64')};
    fs.writeFileSync(info.configPath, JSON.stringify(old));
    assert.equal((await call('loadConfig')).config.security.storedInPlainText, true);
    assert.equal((await call('saveConfig', {})).config.hasPassword, true);
    assert.doesNotMatch(fs.readFileSync(info.configPath, 'utf8'), /passwordStored/);
    fs.writeFileSync(info.configPath, '{');
    assert.equal((await call('saveConfig', {})).ok, false);
    assert.equal(fs.readFileSync(info.configPath, 'utf8'), '{');
    console.log('✓ 保存旧配置会移除明文凭据，损坏的配置文件不会被静默重写');
  });
}

main().catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => fs.rmSync(dir, {recursive:true, force:true, maxRetries:3}));
