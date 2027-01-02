/* 毛子个人博客 · SSH 发布集成测试
 *
 * 在本机随机端口启动一次性 SSH 服务，使用临时密码和密钥。
 * 安装 asyncssh 后运行 MAOZI_PYTHON=/path/to/python node tests/deploy.integration.js
 * 已有本机测试服务器可用 MAOZI_TEST_PORT、MAOZI_TEST_USER、MAOZI_TEST_PASS 和 MAOZI_TEST_KEY 指定。
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const deploy = require('../app/deploy');

const HOST = '127.0.0.1';
const PORT = Number(process.env.MAOZI_TEST_PORT || 0);
const USERNAME = process.env.MAOZI_TEST_USER || 'deploy';
const PASSWORD = PORT ? process.env.MAOZI_TEST_PASS : crypto.randomUUID();

const SITE = path.join(__dirname, '..', 'app', 'site');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-deploy-test-'));

const KEY_PATH = PORT ? process.env.MAOZI_TEST_KEY : path.join(ROOT, 'client');
let server;
async function startSSH() {
  if (PORT) return;
  server = spawn(process.env.MAOZI_PYTHON || 'python3', [path.join(__dirname, 'test_ssh_server.py'), '0'], {
    env: { ...process.env, MAOZI_TEST_PASS: PASSWORD, MAOZI_TEST_KEY: KEY_PATH },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const [data] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => { throw new Error('本地 SSH 服务启动失败，请确认 Python 已安装 asyncssh。'); }),
  ]);
  const [port, expected] = data.toString().trim().split(' ');
  base.port = Number(port);
  assert.match(expected, /^SHA256:/);
  base.verifyHost = async ({ host, port, fingerprint }) => host === HOST && port === base.port && fingerprint === expected;
}

const base = {
  host: HOST,
  port: PORT,
  username: USERNAME,
  authMethod: 'password',
  password: PASSWORD,
  remoteDir: path.join(ROOT, 'main', 'maozi-blog'),
  siteUrl: 'https://maozi.example.com',
};

let passed = 0;
function ok(name) {
  passed += 1;
  console.log('  ✓ ' + name);
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function releases(dir) {
  const r = path.join(dir, 'releases');
  return fs.existsSync(r) ? fs.readdirSync(r).sort() : [];
}
function currentTarget(dir) {
  const c = path.join(dir, 'current');
  return fs.lstatSync(c).isSymbolicLink() ? fs.readlinkSync(c) : null;
}
async function expectDeployError(promise, pattern, stage) {
  let error = null;
  try { await promise; } catch (e) { error = e; }
  assert.ok(error, '应该抛出发布错误');
  assert.match(error.message, pattern);
  if (stage) assert.equal(error.stage, stage, `错误阶段应为 ${stage}，实际 ${error.stage}`);
  return error;
}

function verifySiteMatches(dir) {
  const current = path.join(dir, 'current');
  const localFiles = deploy.listSiteFiles(SITE);
  for (const file of localFiles) {
    const remote = path.join(current, file.rel);
    assert.ok(fs.existsSync(remote), '缺少远端文件: ' + file.rel);
    assert.equal(sha256(remote), sha256(file.abs), '文件内容不一致: ' + file.rel);
  }
  assert.ok(fs.existsSync(path.join(current, 'index.html')));
  assert.ok(fs.existsSync(path.join(current, 'content.js')));
  return localFiles.length;
}

async function main() {
  console.log('测试根目录:', ROOT);
  await startSSH();
  // 本地 HTTP 服务：用于发布后的网站地址检查（避免测试依赖外网域名）
  const webServer = http.createServer((req, res) => {
    if (req.url === '/ok') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>ok</title>moazi test');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('not found');
    }
  });
  await new Promise((resolve) => webServer.listen(0, '127.0.0.1', resolve));
  webServer.unref();
  const webPort = webServer.address().port;
  base.siteUrl = `http://127.0.0.1:${webPort}/ok`;

  console.log('\n[1] 配置校验');
  await expectDeployError(deploy.deploy({ ...base, host: '' }, SITE), /请填写服务器地址/, 'validate');
  await expectDeployError(deploy.deploy({ ...base, remoteDir: 'relative/path' }, SITE), /必须是绝对路径/, 'validate');
  await expectDeployError(deploy.deploy({ ...base, remoteDir: '/' }, SITE), /不能直接发布到服务器根目录/, 'validate');
  await expectDeployError(deploy.deploy({ ...base, authMethod: 'key', privateKeyPath: '/no/such/key' }, SITE), /找不到私钥文件/, 'validate');
  await expectDeployError(deploy.deploy({ ...base, password: '' }, SITE), /请填写服务器 SSH 密码/, 'validate');
  await expectDeployError(deploy.deploy(base, path.join(ROOT, 'no-site')), /本地站点文件不完整/, 'local');
  ok('非法配置与缺失本地文件会在连接前被拦截');

  console.log('\n[2] 连接测试');
  await assert.rejects(deploy.testConnection({ ...base, verifyHost: () => false }), /未确认服务器身份/);
  await assert.rejects(deploy.testConnection({
    ...base, verifyHost: async () => { throw new Error('主机指纹发生变化'); },
  }), /主机指纹发生变化/);
  ok('首次拒绝及已保存指纹变更均会阻断认证，显示具体原因');
  const t = await deploy.testConnection(base);
  assert.equal(t.ok, true);
  assert.ok(Array.isArray(t.checks) && t.checks.length >= 4, '应返回逐项检查结果');
  assert.ok(t.checks.some((c) => c.key === 'login' && c.ok));
  assert.ok(t.checks.some((c) => c.key === 'dir' && c.ok));
  assert.ok(t.checks.some((c) => c.key === 'current' && c.ok && c.detail.includes('尚未发布')));
  ok('密码认证连接成功，且返回 SSH / 终端 / 目录 / 线上版本链接 逐项检查');
  const tk = await deploy.testConnection({ ...base, authMethod: 'key', privateKeyPath: KEY_PATH, password: '' });
  assert.equal(tk.ok, true);
  ok('公钥认证连接成功');
  await assert.rejects(deploy.testConnection({ ...base, password: 'wrong-password' }), /拒绝了用户名或密码/);
  ok('错误密码返回中文提示');
  await assert.rejects(deploy.testConnection({ ...base, port: 2299 }), /拒绝了连接/);
  ok('错误端口返回中文提示');

  // 目录不可写：登录能成功，但检查结果应为失败，而不是“绿灯”
  const blockedParent = path.join(ROOT, 'blocked-parent');
  fs.writeFileSync(blockedParent, 'this is a file, not a directory');
  const badDirRes = await deploy.testConnection({ ...base, remoteDir: path.join(blockedParent, 'maozi-blog') });
  assert.equal(badDirRes.ok, false);
  assert.match(badDirRes.error, /无法创建或写入/);
  assert.ok(badDirRes.checks.some((c) => c.key === 'login' && c.ok));
  assert.ok(badDirRes.checks.some((c) => c.key === 'dir' && c.ok === false));
  ok('网站目录不可写时，测试连接返回失败与逐项原因（不再显示可以发布）');

  // 网站地址检查
  const siteOk = await deploy.checkWebsite(base.siteUrl);
  assert.equal(siteOk.checked, true);
  assert.equal(siteOk.ok, true);
  assert.equal(siteOk.status, 200);
  const site404 = await deploy.checkWebsite(base.siteUrl.replace(/\/ok$/, '/missing'));
  assert.equal(site404.checked, true);
  assert.equal(site404.ok, false);
  assert.equal(site404.status, 404);
  const siteEmpty = await deploy.checkWebsite('');
  assert.equal(siteEmpty.checked, false);
  assert.equal(siteEmpty.ok, null);
  ok('发布后网站地址检查：200 判定可访问，404 判定异常，未填地址则跳过');

  console.log('\n[3] 首次发布（密码认证）');
  const events = [];
  const r1 = await deploy.deploy(base, SITE, { onProgress: (p) => events.push(p) });
  assert.equal(r1.ok, true);
  assert.match(r1.release, /^\d{8}-\d{6}(-\d+)?$/);
  assert.equal(r1.release, path.basename(r1.release));
  assert.equal(currentTarget(base.remoteDir), 'releases/' + r1.release);
  assert.ok(fs.lstatSync(path.join(base.remoteDir, 'current')).isSymbolicLink());
  const count = verifySiteMatches(base.remoteDir);
  assert.equal(count, deploy.listSiteFiles(SITE).length);
  ok(`上传 ${count} 个文件，内容逐个 SHA-256 校验一致`);
  ok('current 为符号链接并指向 releases/' + r1.release);
  const stages = [...new Set(events.map((e) => e.stage))];
  for (const s of ['connect', 'check', 'prepare', 'upload', 'switch', 'verify', 'cleanup', 'sitecheck', 'done']) {
    assert.ok(stages.includes(s), '缺少进度阶段: ' + s);
  }
  assert.equal(events[events.length - 1].percent, 100);
  const percents = events.filter((e) => e.stage !== 'error').map((e) => e.percent);
  for (let i = 1; i < percents.length; i += 1) assert.ok(percents[i] >= percents[i - 1], '进度应单调递增');
  ok('进度事件包含全部阶段且百分比单调递增');
  const fileMode = fs.statSync(path.join(base.remoteDir, 'current', 'index.html')).mode & 0o777;
  assert.ok((fileMode & 0o444) === 0o444, '文件应对其他用户可读: ' + fileMode.toString(8));
  ok('发布文件权限可读 (mode ' + fileMode.toString(8) + ')');
  assert.equal(r1.url, base.siteUrl);
  assert.equal(r1.siteCheck.ok, true);
  assert.ok(r1.checks.some((c) => c.key === 'site' && c.ok === true));
  assert.ok(r1.checks.some((c) => c.key === 'link' && c.ok === true));
  assert.equal(r1.warnings.length, 0);
  ok('返回值包含版本号、访问地址、发布后检查项与警告列表');

  console.log('\n[4] 再次发布（公钥认证）与版本切换');
  const r2 = await deploy.deploy({ ...base, authMethod: 'key', privateKeyPath: KEY_PATH, password: undefined }, SITE);
  assert.equal(currentTarget(base.remoteDir), 'releases/' + r2.release);
  assert.notEqual(r2.release, r1.release);
  assert.equal(releases(base.remoteDir).length, 2);
  verifySiteMatches(base.remoteDir);
  ok('第二次发布切换到新版本 ' + r2.release + '，文件内容正确');
  assert.ok(fs.existsSync(path.join(base.remoteDir, 'releases', r1.release, 'index.html')));
  ok('上一版本仍完整保留（用于回滚）');

  console.log('\n[5] 连续发布与旧版本清理（保留最近 5 个）');
  const all = [r1.release, r2.release];
  for (let i = 0; i < 5; i += 1) {
    const r = await deploy.deploy(base, SITE);
    all.push(r.release);
    assert.equal(currentTarget(base.remoteDir), 'releases/' + r.release);
  }
  const list = releases(base.remoteDir);
  assert.equal(list.length, 5, '应只保留 5 个版本，实际: ' + list.join(', '));
  assert.equal(new Set(all).size, 7, '每次发布版本号应唯一: ' + all.join(', '));
  const newest5 = [...all].sort().slice(-5);
  assert.deepEqual(list.sort(), newest5.sort());
  ok('7 次连续发布后只保留最新 5 个版本，版本号唯一（含同秒后缀）');
  verifySiteMatches(base.remoteDir);
  ok('清理旧版本后线上文件仍完整');

  console.log('\n[6] current 是普通目录时拒绝发布');
  const plain = path.join(ROOT, 'plain', 'maozi-blog');
  fs.mkdirSync(path.join(plain, 'current'), { recursive: true });
  fs.writeFileSync(path.join(plain, 'current', 'important.txt'), 'do not delete');
  const e6 = await expectDeployError(deploy.deploy({ ...base, remoteDir: plain }, SITE), /current 已经存在/, 'check');
  assert.match(e6.message, /不是软件管理的版本链接/);
  assert.equal(fs.readFileSync(path.join(plain, 'current', 'important.txt'), 'utf8'), 'do not delete');
  assert.equal(releases(plain).length, 0);
  ok('拒绝覆盖普通目录，原有文件完好，未创建任何版本');

  console.log('\n[7] 切换阶段失败：线上旧版本不受影响');
  const failDir = path.join(ROOT, 'switch-fail', 'maozi-blog');
  const f1 = await deploy.deploy({ ...base, remoteDir: failDir }, SITE);
  const oldTarget = currentTarget(failDir);
  fs.chmodSync(failDir, 0o555);
  const beforeReleases = releases(failDir);
  const e7 = await expectDeployError(deploy.deploy({ ...base, remoteDir: failDir }, SITE), /切换/, 'switch');
  assert.equal(e7.online, false);
  assert.equal(currentTarget(failDir), oldTarget, '切换失败后 current 应保持原版本');
  assert.equal(releases(failDir).length, beforeReleases.length, '未完成的版本目录应被清理');
  assert.equal(fs.readFileSync(path.join(failDir, 'current', 'index.html'), 'utf8'), fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'));
  ok('切换失败时 current 未变、旧版本可访问、半成品目录被清理');
  fs.chmodSync(failDir, 0o755);
  const f2 = await deploy.deploy({ ...base, remoteDir: failDir }, SITE);
  assert.equal(currentTarget(failDir), 'releases/' + f2.release);
  ok('权限恢复后可重新发布成功');

  console.log('\n[8] 目录不可写时给出明确错误，不破坏现有站点');
  const roDir = path.join(ROOT, 'readonly', 'maozi-blog');
  const ro1 = await deploy.deploy({ ...base, remoteDir: roDir }, SITE);
  fs.chmodSync(path.join(roDir, 'releases'), 0o555);
  const e8 = await expectDeployError(deploy.deploy({ ...base, remoteDir: roDir }, SITE), /没有权限/, 'check');
  assert.equal(currentTarget(roDir), 'releases/' + ro1.release);
  assert.equal(e8.online, false);
  ok('releases 目录不可写时在检查阶段失败，线上版本不变');
  fs.chmodSync(path.join(roDir, 'releases'), 0o755);

  console.log('\n[9] 远端目录不存在时自动创建');
  const autoDir = path.join(ROOT, 'auto', 'nested', 'maozi-blog');
  const a1 = await deploy.deploy({ ...base, remoteDir: autoDir + '/' }, SITE);
  assert.equal(base.remoteDir.length > 0, true);
  const normalized = autoDir.replace(/\/+$/, '');
  assert.ok(fs.existsSync(path.join(normalized, 'current', 'index.html')));
  assert.equal(currentTarget(normalized), 'releases/' + a1.release);
  ok('自动创建多级目录并发布成功（尾部斜杠已规范化）');

  console.log('\n[10] 版本列表、测试连接对 current 的检查与线上回滚');
  const plainCheck = await deploy.testConnection({ ...base, remoteDir: plain });
  assert.equal(plainCheck.ok, false);
  assert.match(plainCheck.error, /current 已经存在/);
  assert.ok(plainCheck.checks.some((c) => c.key === 'login' && c.ok));
  assert.ok(plainCheck.checks.some((c) => c.key === 'current' && c.ok === false));
  ok('测试连接能提前发现 current 是普通目录，给出逐项原因');

  const rbDir = path.join(ROOT, 'rollback', 'maozi-blog');
  const rbReleases = [];
  for (let i = 0; i < 3; i += 1) {
    const r = await deploy.deploy({ ...base, remoteDir: rbDir }, SITE);
    rbReleases.push(r.release);
  }
  let rbList = await deploy.listReleases({ ...base, remoteDir: rbDir });
  assert.equal(rbList.ok, true);
  assert.equal(rbList.currentState, 'link');
  assert.equal(rbList.releases.length, 3);
  assert.equal(rbList.releases.filter((r) => r.current).length, 1);
  assert.equal(rbList.current, rbList.releases[0].name);
  assert.equal(rbList.releases[0].current, true);
  assert.match(rbList.releases[0].label, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  ok('版本列表按最新在前返回，并准确标出当前线上版本与可读时间');

  const older = rbList.releases[rbList.releases.length - 1].name;
  const rollbackRes = await deploy.rollbackRelease({ ...base, remoteDir: rbDir }, older);
  assert.equal(rollbackRes.ok, true);
  assert.equal(currentTarget(rbDir), 'releases/' + older);
  assert.equal(fs.readFileSync(path.join(rbDir, 'current', 'index.html'), 'utf8'), fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'));
  rbList = await deploy.listReleases({ ...base, remoteDir: rbDir });
  assert.equal(rbList.current, older);
  assert.equal(rbList.releases.length, 3, '回滚不应删除任何版本');
  assert.equal(rbList.releases.find((r) => r.name === older).current, true);
  ok('线上回滚：current 切换到旧版本并通过 index.html 校验，其他版本保留');

  await assert.rejects(deploy.rollbackRelease({ ...base, remoteDir: rbDir }, '20200101-000000'), /没有完整可用的版本/);
  await assert.rejects(deploy.rollbackRelease({ ...base, remoteDir: rbDir }, '../bad'), /版本号格式无效/);
  await assert.rejects(deploy.rollbackRelease({ ...base, remoteDir: plain }, '20260101-000000'), /不是软件管理的版本链接/);
  ok('回滚拒绝不存在的版本、非法版本号与 current 为普通目录的情况');

  console.log('\n[11] 并发保护、取消与清理范围');
  const previous = currentTarget(base.remoteDir);
  const abort = new AbortController();
  await expectDeployError(deploy.deploy(base, SITE, {
    signal: abort.signal,
    onProgress(event) { if (event.uploaded === 1) abort.abort(); },
  }), /已取消/, 'upload');
  assert.equal(currentTarget(base.remoteDir), previous);
  assert.deepEqual(releases(base.remoteDir), list);
  ok('上传中断只清理本次暂存，保留所有旧版本');

  const lock = path.join(base.remoteDir, '.maozi-lock');
  fs.mkdirSync(lock);
  await assert.rejects(deploy.rollbackRelease(base, list[0]), /无法锁定/);
  assert.equal(currentTarget(base.remoteDir), previous);
  fs.rmdirSync(lock);
  ok('另一个客户端正在切换时拒绝回滚，保留对方的锁');

  const replacement = 'releases/' + list[0];
  await expectDeployError(deploy.deploy(base, SITE, {
    onProgress({ stage }) {
      if (stage !== 'switch') return;
      const link = path.join(base.remoteDir, 'current');
      fs.unlinkSync(link);
      fs.symlinkSync(replacement, link);
    },
  }), /其他操作已更改/, 'switch');
  assert.equal(currentTarget(base.remoteDir), replacement);
  assert.deepEqual(releases(base.remoteDir), list);
  ok('上传期间线上版本已改变时保留新指向，阻止过期的发布覆盖它');

  const dest = path.join(base.remoteDir, 'releases');
  const unmanaged = path.join(dest, 'archive');
  const alias = path.join(dest, '20000101-000000');
  fs.mkdirSync(unmanaged);
  fs.writeFileSync(path.join(unmanaged, 'index.html'), 'archive');
  fs.writeFileSync(path.join(unmanaged, 'content.js'), 'keep');
  fs.utimesSync(unmanaged, 1, 1);
  fs.symlinkSync('archive', alias);
  await assert.rejects(deploy.rollbackRelease(base, path.basename(alias)), /没有完整可用/);
  await deploy.deploy(base, SITE);
  assert.equal(fs.readFileSync(path.join(unmanaged, 'content.js'), 'utf8'), 'keep');
  assert.equal(fs.readlinkSync(alias), 'archive');
  assert.equal((await deploy.listReleases(base)).releases.length, 5);
  ok('不清理非版本目录和符号链接，回滚拒绝转向符号链接');

  console.log(`\n全部通过：${passed} 项断言组。测试目录 ${ROOT}`);
  await new Promise((resolve) => webServer.close(resolve));
}

main().catch((err) => {
  console.error('\n测试失败:', err && err.stack ? err.stack : err);
  process.exitCode = 1;
}).finally(async () => {
  if (server?.pid && server.exitCode === null) {
    server.stdin.end();
    await once(server, 'exit');
  }
  fs.rmSync(ROOT, { recursive: true, force: true });
});
