/* 毛子个人博客 · SSH 发布模块
 *
 * 发布模型（原子切换，失败不影响线上）：
 *   远端目录 B = remoteDir
 *   B/releases/<YYYYMMDD-HHmmss>/   本次上传的完整站点
 *   B/current -> releases/<...>     只有全部上传完成并 chmod 后才切换
 *   保留最近 5 个版本
 *
 * 该模块只依赖 Node.js 与 ssh2，可被主进程和测试脚本直接引用。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { Client } = require('ssh2');

const RELEASE_KEEP = 5;

class DeployError extends Error {
  constructor(message, stage, cause) {
    super(message);
    this.name = 'DeployError';
    this.stage = stage || '';
    this.cause = cause || null;
  }
}

/* ---------------- 配置校验 ---------------- */

function normalizeConfig(input) {
  const cfg = input && typeof input === 'object' ? input : {};
  const host = String(cfg.host == null ? '' : cfg.host).trim();
  const username = String(cfg.username == null ? '' : cfg.username).trim();
  const authMethod = cfg.authMethod === 'key' ? 'key' : 'password';
  const port = Number(cfg.port === '' || cfg.port == null ? 22 : cfg.port);
  let remoteDir = String(cfg.remoteDir == null ? '' : cfg.remoteDir).trim();
  const siteUrl = String(cfg.siteUrl == null ? '' : cfg.siteUrl).trim();

  if (!host) throw new DeployError('请填写服务器地址（IP 或域名）。', 'validate');
  if (host.length > 253 || /[\s\u0000-\u001f\u007f]/.test(host)) {
    throw new DeployError('服务器地址格式不正确，请不要包含空格或换行。', 'validate');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new DeployError('端口号应为 1–65535 的整数（SSH 默认是 22）。', 'validate');
  }
  if (!username) throw new DeployError('请填写 SSH 用户名。', 'validate');
  if (username.length > 64 || /[\s\u0000-\u001f\u007f]/.test(username)) {
    throw new DeployError('SSH 用户名格式不正确，请不要包含空格或换行。', 'validate');
  }

  if (authMethod === 'password') {
    if (typeof cfg.password !== 'string' || cfg.password === '') {
      throw new DeployError('请填写服务器 SSH 密码，或改用私钥登录。', 'validate');
    }
  } else {
    if (typeof cfg.privateKeyPath !== 'string' || !cfg.privateKeyPath.trim()) {
      throw new DeployError('请选择 SSH 私钥文件（例如 id_ed25519），或改用密码登录。', 'validate');
    }
  }

  if (!remoteDir) remoteDir = '/var/www/maozi-blog';
  if (!remoteDir.startsWith('/')) {
    throw new DeployError('服务器上的网站目录必须是绝对路径，例如 /var/www/maozi-blog。', 'validate');
  }
  if (/[\u0000-\u001f\u007f]/.test(remoteDir) || /[\r\n]/.test(remoteDir)) {
    throw new DeployError('服务器上的网站目录不能包含换行或控制字符。', 'validate');
  }
  if (remoteDir.length > 300) throw new DeployError('服务器上的网站目录过长，请缩短一些。', 'validate');
  // 规范化：合并重复斜杠、去掉尾部斜杠
  remoteDir = remoteDir.replace(/\/+/g, '/').replace(/\/+$/, '');
  if (remoteDir === '') {
    throw new DeployError('不能直接发布到服务器根目录，请使用例如 /var/www/maozi-blog 这样的目录。', 'validate');
  }
  const segments = remoteDir.split('/').filter(Boolean);
  if (segments.some((s) => s === '.' || s === '..')) {
    throw new DeployError('服务器上的网站目录不能包含 . 或 .. 这样的相对路径。', 'validate');
  }
  // 为降低 shell 层风险，不允许引号与反斜杠（没有人会用这些字符命名网站目录）
  if (/['"`\\]/.test(remoteDir)) {
    throw new DeployError('服务器上的网站目录请不要包含引号、反引号或反斜杠。', 'validate');
  }
  if (siteUrl && !/^https?:\/\/[^\s]+$/i.test(siteUrl)) {
    throw new DeployError('网站地址应以 http:// 或 https:// 开头，例如 https://maozi.photo；不需要可以留空。', 'validate');
  }

  return {
    host,
    port,
    username,
    authMethod,
    password: authMethod === 'password' ? cfg.password : '',
    privateKeyPath: authMethod === 'key' ? cfg.privateKeyPath : '',
    passphrase: authMethod === 'key' && typeof cfg.passphrase === 'string' ? cfg.passphrase : '',
    remoteDir,
    siteUrl,
  };
}

function readPrivateKey(cfg) {
  let key;
  try {
    key = fs.readFileSync(cfg.privateKeyPath);
  } catch (err) {
    let hint = '无法读取私钥文件：' + cfg.privateKeyPath;
    if (err && err.code === 'ENOENT') hint = '找不到私钥文件：' + cfg.privateKeyPath + '。请重新选择。';
    else if (err && err.code === 'EACCES') hint = '没有权限读取私钥文件：' + cfg.privateKeyPath + '。';
    throw new DeployError(hint, 'validate', err);
  }
  if (!key.length) throw new DeployError('私钥文件是空的，请重新选择正确的私钥文件。', 'validate');
  return key;
}

/* ---------------- 友好错误 ---------------- */

function friendlyError(error, cfg) {
  const msg = String((error && error.message) || error || '');
  const level = error && error.level;
  const code = error && error.code;

  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(msg)) {
    return `找不到服务器“${cfg.host}”，请检查服务器地址是否填写正确、电脑是否已联网。`;
  }
  if (/ECONNREFUSED/i.test(msg)) {
    return `服务器拒绝了连接：请确认服务器地址和端口（当前 ${cfg.port}）正确，并且服务器已开启 SSH 服务。`;
  }
  if (/EHOSTUNREACH|ENETUNREACH/i.test(msg)) {
    return '无法访问服务器网络，请确认电脑已联网、服务器地址正确。';
  }
  if (/Timed out while waiting for handshake|Handshake failed|ETIMEDOUT|timeout/i.test(msg)) {
    return `连接服务器超时：请检查服务器地址、端口（当前 ${cfg.port}）以及防火墙是否放行 SSH。`;
  }
  if (
    /authentication methods failed|client-authentication|Cannot parse privateKey|Encrypted private key|bad decrypt|Passphrase|privateKey|Cannot parse/i.test(msg) ||
    level === 'client-authentication'
  ) {
    if (cfg.authMethod === 'key') {
      if (/Encrypted private key|Passphrase|bad decrypt/i.test(msg)) {
        return '私钥口令不正确，或私钥已加密但没有填写口令。请核对后重试。';
      }
      if (/Cannot parse privateKey|privateKey/i.test(msg)) {
        return '私钥文件格式不正确，或服务器不接受这个私钥。请确认选择了正确的私钥文件（如 id_ed25519），并已把公钥添加到服务器。';
      }
      return '私钥认证失败：请确认私钥正确、公钥已加入服务器 authorized_keys，且服务器允许该用户登录。';
    }
    return '服务器拒绝了用户名或密码。请核对 SSH 用户名和密码（注意不是网站后台密码）。';
  }
  if (/All configured authentication methods failed/i.test(msg)) {
    return '服务器拒绝了登录：请核对 SSH 用户名、密码或私钥，以及服务器是否允许该用户通过 SSH 登录。';
  }
  if (/Host key verification|host key/i.test(msg)) {
    return '服务器身份校验失败（主机密钥发生变化）。请确认连接的是自己的服务器。';
  }
  if (code === 'ECONNRESET' || /ECONNRESET/i.test(msg)) {
    return '与服务器的连接被意外断开，请检查网络后重试。';
  }
  return msg || '连接服务器时发生未知错误。';
}

/* ---------------- 连接与命令 ---------------- */

function quote(value) {
  // POSIX 单引号转义：' -> '\''
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

function connect(cfg) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      try { conn.end(); } catch (_) { /* noop */ }
      finish(reject, new DeployError(`连接服务器超时（${cfg.host}:${cfg.port}）。请检查地址、端口与网络。`, 'connect'));
    }, 30000);

    conn.on('keyboard-interactive', (name, instructions, lang, prompts, done) => {
      done(prompts.map(() => cfg.password || ''));
    });
    conn.on('ready', () => finish(resolve, conn));
    conn.on('error', (err) => finish(reject, new DeployError(friendlyError(err, cfg), 'connect', err)));

    const opts = {
      host: cfg.host,
      port: cfg.port,
      username: cfg.username,
      readyTimeout: 20000,
      tryKeyboard: true,
      keepaliveInterval: 10000,
      keepaliveCountMax: 3,
    };
    try {
      if (cfg.authMethod === 'key') {
        opts.privateKey = readPrivateKey(cfg);
        if (cfg.passphrase) opts.passphrase = cfg.passphrase;
      } else {
        opts.password = cfg.password;
      }
      conn.connect(opts);
    } catch (err) {
      const friendly = err instanceof DeployError ? err : new DeployError(friendlyError(err, cfg), 'connect', err);
      finish(reject, friendly);
    }
  });
}

function closeConnection(conn) {
  try { conn.end(); } catch (_) { /* noop */ }
}

function exec(conn, command) {
  return new Promise((resolve, reject) => {
    conn.exec(command, (err, stream) => {
      if (err) return reject(err);
      let stdout = '';
      let stderr = '';
      stream.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
      stream.on('stderr', (chunk) => { stderr += chunk.toString('utf8'); });
      stream.on('error', (streamErr) => reject(streamErr));
      stream.on('close', (code) => {
        resolve({ code: typeof code === 'number' ? code : -1, stdout, stderr });
      });
    });
  });
}

function openSftp(conn) {
  return new Promise((resolve, reject) => {
    conn.sftp((err, sftp) => (err ? reject(err) : resolve(sftp)));
  });
}

function sftpCall(sftp, method, ...args) {
  return new Promise((resolve, reject) => {
    sftp[method](...args, (err, result) => (err ? reject(err) : resolve(result)));
  });
}

async function ensureRemoteDir(sftp, absDir) {
  const parts = absDir.split('/').filter(Boolean);
  let current = '';
  for (const part of parts) {
    current += '/' + part;
    try {
      await sftpCall(sftp, 'mkdir', current);
    } catch (err) {
      // 目录可能已存在：用 stat 确认确实是目录
      let stat = null;
      try { stat = await sftpCall(sftp, 'stat', current); } catch (_) { /* ignore */ }
      if (!stat || !stat.isDirectory()) {
        throw new DeployError(`无法在服务器上创建目录 ${current}：${friendlyError(err, { host: '', port: 0 })}`, 'upload', err);
      }
    }
  }
}

/* ---------------- 本地文件枚举 ---------------- */

function listSiteFiles(siteDir) {
  const root = path.resolve(siteDir);
  const out = [];
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (entry.name.startsWith('.')) continue;
      if (entry.name === 'Thumbs.db' || entry.name === 'desktop.ini') continue;
      if (entry.name.endsWith('.tmp')) continue;
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.isFile()) {
        out.push({ abs, rel, size: fs.statSync(abs).size });
      }
    }
  }
  walk(root);
  out.sort((a, b) => a.rel.localeCompare(b.rel, 'en'));
  return out;
}

/* ---------------- 时间戳与版本号 ---------------- */

function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    date.getFullYear() +
    p(date.getMonth() + 1) +
    p(date.getDate()) +
    '-' +
    p(date.getHours()) +
    p(date.getMinutes()) +
    p(date.getSeconds())
  );
}

/* ---------------- 对外接口 ---------------- */

const RELEASE_NAME_RE = /^\d{8}-\d{6}(?:-\d+)?$/;

function releaseLabel(name) {
  const m = String(name).match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(\d+))?$/);
  if (!m) return String(name);
  const suffix = m[7] ? `（第 ${m[7]} 次发布）` : '';
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}${suffix}`;
}

/* 检查服务器上网站目录与 current 链接状态。返回一组可展示给用户的检查结果。 */
async function inspectRemoteTarget(conn, B) {
  const q = quote(B);
  const res = await exec(
    conn,
    `if [ -d ${q} ]; then echo DIR_OK; elif [ -f ${q} ]; then echo DIR_IS_FILE; else echo DIR_MISSING; fi; ` +
      `mkdir -p ${quote(B + '/releases')} 2>/dev/null && [ -w ${quote(B + '/releases')} ] && echo DIR_WRITABLE || echo DIR_NOT_WRITABLE; ` +
      `if [ -L ${quote(B + '/current')} ]; then echo CURRENT_LINK; readlink ${quote(B + '/current')}; ` +
      `elif [ -d ${quote(B + '/current')} ] || [ -f ${quote(B + '/current')} ]; then echo CURRENT_NOTLINK; else echo CURRENT_ABSENT; fi`
  );
  const lines = res.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
  const isLink = lines.includes('CURRENT_LINK');
  const linkIndex = lines.indexOf('CURRENT_LINK');
  const currentTarget = isLink ? (lines[linkIndex + 1] || '') : '';
  return {
    dirState: lines.includes('DIR_IS_FILE') ? 'file' : lines.includes('DIR_OK') ? 'dir' : 'missing',
    writable: lines.includes('DIR_WRITABLE'),
    lines,
    currentState: lines.includes('CURRENT_NOTLINK') ? 'notlink' : isLink ? 'link' : 'absent',
    currentTarget,
  };
}

/**
 * 检查连接与发布前置条件：SSH 登录、终端命令、网站目录可写性、current 链接状态。
 * 返回 checks 数组，供界面逐项展示；目录/链接问题返回 { ok:false, error, checks } 而不是抛异常，
 * 只有在 SSH 连接/认证/命令执行失败时才抛错。
 */
async function testConnection(input) {
  const cfg = normalizeConfig(input);
  const conn = await connect(cfg);
  try {
    const checks = [
      { key: 'login', label: 'SSH 登录', ok: true, detail: `${cfg.username}@${cfg.host}:${cfg.port}` },
    ];
    const result = await exec(conn, 'printf MAOZI_OK');
    if (result.code !== 0 || !result.stdout.includes('MAOZI_OK')) {
      throw new DeployError(
        'SSH 已连上，但服务器无法执行命令（可能该账号被限制为仅 SFTP）。请换用可以登录终端的 SSH 账号。',
        'test'
      );
    }
    checks.push({ key: 'shell', label: '服务器终端命令', ok: true, detail: '可以执行 mkdir / ln 等发布命令' });

    const B = cfg.remoteDir;
    let info = await inspectRemoteTarget(conn, B);
    const base = { host: cfg.host, port: cfg.port, username: cfg.username, remoteDir: B, checks };

    if (!info.writable) {
      checks.push({
        key: 'dir',
        label: '网站目录可写',
        ok: false,
        detail: info.dirState === 'file' ? `${B} 是一个文件，不是文件夹` : `${B}（或其 releases 子目录）无法创建或写入`,
      });
      checks.push({ key: 'current', label: '线上版本链接', ok: false, detail: '目录不可写，无法检查' });
      return {
        ...base,
        ok: false,
        message: 'SSH 登录成功，但网站目录检查未通过。',
        error:
          info.dirState === 'file'
            ? `服务器上的 ${B} 是一个文件而不是文件夹，无法作为网站目录。请更换目录，例如 /var/www/maozi-blog。`
            : `无法创建或写入服务器目录 ${B}（以及其 releases 子目录）。请确认 SSH 用户对该位置有写入权限（例如把 /var/www/maozi-blog 的所有者设为该用户），或改用一个有权限的目录。`,
      };
    }
    checks.push({ key: 'dir', label: '网站目录可写', ok: true, detail: `${B}/releases 可以写入` });

    if (info.currentState === 'notlink') {
      checks.push({
        key: 'current',
        label: '线上版本链接',
        ok: false,
        detail: 'current 已存在，但不是软件创建的链接',
      });
      return {
        ...base,
        ok: false,
        message: 'SSH 登录与目录检查通过，但线上版本链接状态异常。',
        error: `服务器上的 ${B}/current 已经存在，但它不是软件管理的版本链接。为了不破坏原有文件，暂时不能发布。请让服务器管理员备份并移走 ${B}/current 后再试，或改用其他网站目录。`,
      };
    }
    checks.push({
      key: 'current',
      label: '线上版本链接',
      ok: true,
      detail: info.currentState === 'link' ? `已上线：current → ${info.currentTarget || '（未知目标）'}` : '尚未发布，首次发布会创建 current',
    });

    return {
      ...base,
      ok: true,
      currentState: info.currentState,
      currentTarget: info.currentTarget,
      message: `检查通过：SSH 登录、目录权限与线上版本状态都正常（${cfg.username}@${cfg.host}:${cfg.port}）。`,
    };
  } finally {
    closeConnection(conn);
  }
}

/**
 * 读取服务器上保留的发布版本（最新在前）。不修改远端任何文件。
 */
async function listReleases(input) {
  const cfg = normalizeConfig(input);
  const conn = await connect(cfg);
  try {
    const B = cfg.remoteDir;
    const res = await exec(
      conn,
      `if [ -L ${quote(B + '/current')} ]; then echo CURRENT_LINK; readlink ${quote(B + '/current')}; ` +
        `elif [ -d ${quote(B + '/current')} ] || [ -f ${quote(B + '/current')} ]; then echo CURRENT_NOTLINK; else echo CURRENT_ABSENT; fi; ` +
        `if [ -d ${quote(B + '/releases')} ]; then echo RELEASES_BEGIN; ls -1t ${quote(B + '/releases')} 2>/dev/null; echo RELEASES_END; fi`
    );
    const lines = res.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
    const linkIndex = lines.indexOf('CURRENT_LINK');
    const currentState = lines.includes('CURRENT_NOTLINK') ? 'notlink' : linkIndex !== -1 ? 'link' : 'absent';
    const target = currentState === 'link' ? (lines[linkIndex + 1] || '') : '';
    const currentName = target ? target.replace(/\/+$/, '').split('/').pop() : '';
    const begin = lines.indexOf('RELEASES_BEGIN');
    const end = lines.indexOf('RELEASES_END');
    const names = begin !== -1 && end !== -1
      ? lines.slice(begin + 1, end).filter((name) => RELEASE_NAME_RE.test(name))
      : [];
    return {
      ok: true,
      remoteDir: B,
      currentState,
      current: currentName,
      currentTarget: target,
      releases: names.map((name) => ({ name, label: releaseLabel(name), current: name === currentName })),
    };
  } finally {
    closeConnection(conn);
  }
}

/**
 * 把线上 current 切换到服务器 releases 中已经存在的一个版本。
 * 不修改本地内容；切换前校验目标版本，切换后校验链接。
 */
async function rollbackRelease(input, releaseName) {
  if (typeof releaseName !== 'string' || !RELEASE_NAME_RE.test(releaseName)) {
    throw new DeployError('版本号格式无效，无法回滚。', 'rollback');
  }
  const cfg = normalizeConfig(input);
  const conn = await connect(cfg);
  try {
    const B = cfg.remoteDir;
    const state = await inspectRemoteTarget(conn, B);
    if (state.currentState === 'notlink') {
      throw new DeployError(
        `服务器上的 ${B}/current 不是软件管理的版本链接，不能自动回滚。请让服务器管理员检查该目录。`,
        'rollback'
      );
    }
    if (!state.writable && state.currentState === 'absent') {
      throw new DeployError(`服务器目录 ${B} 不可写，无法回滚。`, 'rollback');
    }
    const prevTarget = state.currentState === 'link' ? state.currentTarget : null;
    const targetRel = `releases/${releaseName}`;
    let res = await exec(
      conn,
      `[ -d ${quote(B + '/' + targetRel)} ] && [ -f ${quote(B + '/' + targetRel + '/index.html')} ] && echo TARGET_OK || echo TARGET_MISSING`
    );
    if (!res.stdout.includes('TARGET_OK')) {
      throw new DeployError(`服务器上没有完整可用的版本 ${releaseName}，无法回滚。请重新读取版本列表后再试。`, 'rollback');
    }
    res = await exec(conn, `ln -sfn ${quote(targetRel)} ${quote(B + '/current')} && echo LINK_OK || echo LINK_FAIL`);
    if (!res.stdout.includes('LINK_OK')) {
      throw new DeployError('无法切换线上版本链接（可能没有权限）。原有线上版本没有被改动。', 'rollback');
    }
    res = await exec(
      conn,
      `if [ -L ${quote(B + '/current')} ] && [ -f ${quote(B + '/current/index.html')} ]; then echo VERIFY_OK; readlink ${quote(B + '/current')}; else echo VERIFY_FAIL; fi`
    );
    const vLines = res.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
    if (!vLines.includes('VERIFY_OK') || (vLines[vLines.indexOf('VERIFY_OK') + 1] || '') !== targetRel) {
      // 尝试恢复原链接，尽量保证线上不受影响
      let rollbackMsg = '自动恢复原版本失败，请尽快联系服务器管理员。';
      if (prevTarget) {
        const restore = await exec(conn, `ln -sfn ${quote(prevTarget)} ${quote(B + '/current')} && echo RB_OK || echo RB_FAIL`);
        if (restore.stdout.includes('RB_OK')) rollbackMsg = `已恢复到回滚前的版本（${prevTarget}）。`;
      }
      throw new DeployError(`回滚后的链接校验失败。${rollbackMsg}`, 'rollback');
    }
    return {
      ok: true,
      release: releaseName,
      label: releaseLabel(releaseName),
      previous: prevTarget,
      remoteDir: B,
      message: `已回滚到 ${releaseLabel(releaseName)}。`,
    };
  } finally {
    closeConnection(conn);
  }
}

/* 发布后从本机检查网站地址是否可访问（仅作提示，不影响“文件已发布”的结论） */
async function checkWebsite(siteUrl, timeoutMs = 4500) {
  if (!siteUrl) {
    return { checked: false, ok: null, status: 0, message: '未填写网站访问地址，未检查网站是否可访问。' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(siteUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; MaoziBlogManager/1.1; local-preview-check)' },
    });
    const status = res.status;
    try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (_) { /* ignore */ }
    const ok = status >= 200 && status < 400;
    return {
      checked: true,
      ok,
      status,
      finalUrl: res.url || siteUrl,
      message: ok
        ? `网站地址可以访问（HTTP ${status}）。`
        : `网站地址返回 HTTP ${status}，请检查域名解析、HTTPS 与 Nginx 配置。服务器上的发布操作已经完成。`,
    };
  } catch (err) {
    return {
      checked: true,
      ok: false,
      status: 0,
      message: '暂时无法从本机访问该网站地址（可能是域名未生效、HTTPS 未配置或网络原因）。服务器上的文件已经发布成功。',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 原子发布。
 * @param {object} input 原始配置
 * @param {string} siteDir 本地站点目录
 * @param {{onProgress?: (p: object) => void, signal?: {aborted?: boolean}}} options
 */
async function deploy(input, siteDir, options = {}) {
  const cfg = normalizeConfig(input);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const emit = (payload) => {
    try { onProgress(payload); } catch (_) { /* 回调异常不影响发布 */ }
  };
  const root = path.resolve(siteDir);
  if (!fs.existsSync(path.join(root, 'index.html')) || !fs.existsSync(path.join(root, 'content.js'))) {
    throw new DeployError('本地站点文件不完整（缺少 index.html 或 content.js），无法发布。', 'local');
  }
  const files = listSiteFiles(root);
  if (!files.length) throw new DeployError('本地站点目录是空的，无法发布。', 'local');
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  let conn = null;
  let releaseName = '';
  let remoteRelease = '';
  let switched = false;
  let previousTarget = null;
  let sftp = null;
  const warnings = [];

  try {
    /* 1. 连接 */
    emit({ stage: 'connect', percent: 2, message: `正在连接服务器 ${cfg.host}:${cfg.port}……` });
    conn = await connect(cfg);
    emit({ stage: 'connect', percent: 6, message: '已连接服务器。' });

    const B = cfg.remoteDir;

    /* 2. 检查远端目录与 current 状态 */
    emit({ stage: 'check', percent: 8, message: '正在检查服务器上的网站目录……' });
    let res = await exec(
      conn,
      `if [ -d ${quote(B)} ]; then echo ISDIR; elif [ -f ${quote(B)} ]; then echo ISFILE; else mkdir -p ${quote(B)} && echo CREATED || echo MKDIR_FAILED; fi`
    );
    const dirState = res.stdout.trim();
    if (dirState === 'ISFILE') {
      throw new DeployError(`服务器上的 ${B} 是一个文件而不是文件夹，无法作为网站目录。请更换目录，例如 /var/www/maozi-blog。`, 'check');
    }
    if (dirState === 'MKDIR_FAILED' || res.code !== 0) {
      throw new DeployError(
        `无法创建或访问服务器目录 ${B}。请确认 SSH 用户对该位置有写入权限（例如把 /var/www/maozi-blog 的所有者设为该用户），或改用一个有权限的目录。`,
        'check'
      );
    }

    res = await exec(
      conn,
      `mkdir -p ${quote(B + '/releases')} 2>/dev/null && [ -w ${quote(B + '/releases')} ] && echo READY || echo NOWRITE; ` +
        `if [ -L ${quote(B + '/current')} ]; then echo LINK; elif [ -d ${quote(B + '/current')} ] || [ -f ${quote(B + '/current')} ]; then echo NOTLINK; else echo ABSENT; fi; ` +
        `if [ -L ${quote(B + '/current')} ]; then readlink ${quote(B + '/current')}; fi`
    );
    const lines = res.stdout.split('\n').map((s) => s.trim());
    if (!lines.includes('READY')) {
      throw new DeployError(
        `没有权限在服务器目录 ${B} 中创建文件。请把 ${B} 的所有者设为 SSH 登录用户，或改用有写入权限的目录。`,
        'check'
      );
    }
    if (lines.includes('NOTLINK')) {
      throw new DeployError(
        `服务器上的 ${B}/current 已经存在，但它不是软件管理的版本链接。为了不破坏您原有的文件，本次发布已取消。请让服务器管理员备份并移走 ${B}/current 后重试，或改用其他网站目录。`,
        'check'
      );
    }
    const linkIndex = lines.indexOf('LINK');
    if (linkIndex !== -1) {
      const target = lines[linkIndex + 1] || '';
      if (target) previousTarget = target;
    }
    emit({ stage: 'check', percent: 10, message: '网站目录检查通过。' });

    /* 3. 准备版本目录 */
    const baseName = stamp();
    releaseName = baseName;
    for (let i = 2; i < 100; i += 1) {
      res = await exec(conn, `[ -e ${quote(B + '/releases/' + releaseName)} ] && echo EXISTS || echo FREE`);
      if (res.stdout.trim() !== 'EXISTS') break;
      releaseName = `${baseName}-${i}`;
    }
    remoteRelease = `${B}/releases/${releaseName}`;
    res = await exec(conn, `mkdir -p ${quote(remoteRelease)} && echo OK || echo FAIL`);
    if (res.stdout.trim() !== 'OK' || (res.code !== 0 && res.code !== undefined)) {
      // 部分服务器 mkdir -p 成功但退出码读取异常时，以再次检查目录为准
      res = await exec(conn, `[ -d ${quote(remoteRelease)} ] && echo OK || echo FAIL`);
    }
    if (res.stdout.trim() !== 'OK') {
      throw new DeployError(`无法在服务器上创建版本目录 ${remoteRelease}，请检查磁盘空间和写入权限。`, 'prepare');
    }
    emit({ stage: 'prepare', percent: 12, message: `已准备新版本目录 releases/${releaseName}。` });

    /* 4. 上传 */
    sftp = await openSftp(conn);
    const remoteDirs = new Set();
    for (const file of files) {
      const dir = path.posix.dirname(file.rel);
      if (dir && dir !== '.') remoteDirs.add(dir);
    }
    for (const dir of [...remoteDirs].sort((a, b) => a.split('/').length - b.split('/').length)) {
      await ensureRemoteDir(sftp, `${remoteRelease}/${dir}`);
    }
    emit({ stage: 'upload', percent: 14, message: `开始上传 ${files.length} 个文件……`, file: '', uploaded: 0, total: files.length });

    let uploadedBytes = 0;
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const remotePath = `${remoteRelease}/${file.rel}`;
      await new Promise((resolve, reject) => {
        sftp.fastPut(file.abs, remotePath, { concurrency: 4, chunkSize: 32768 }, (err) => (err ? reject(err) : resolve()));
      }).catch((err) => {
        throw new DeployError(
          `上传文件 ${file.rel} 失败：${friendlyError(err, cfg)} 线上旧版本没有被改动，可以稍后重试。`,
          'upload',
          err
        );
      });
      uploadedBytes += file.size;
      const percent = 14 + Math.round((uploadedBytes / Math.max(1, totalBytes)) * 66);
      emit({
        stage: 'upload',
        percent,
        message: `正在上传 ${file.rel}（${i + 1}/${files.length}）`,
        file: file.rel,
        uploaded: i + 1,
        total: files.length,
      });
    }
    emit({ stage: 'upload', percent: 82, message: `已上传 ${files.length} 个文件，正在设置文件权限……` });

    /* 5. 权限 */
    res = await exec(conn, `chmod -R u+rwX,go+rX ${quote(remoteRelease)} && echo CHMOD_OK || echo CHMOD_FAIL`);
    if (!res.stdout.includes('CHMOD_OK')) {
      throw new DeployError('设置新版本文件权限失败。线上旧版本没有被改动，可以稍后重试。', 'chmod');
    }

    /* 6. 原子切换 */
    emit({ stage: 'switch', percent: 88, message: '正在切换到新版本……' });
    res = await exec(conn, `ln -sfn ${quote('releases/' + releaseName)} ${quote(B + '/current')} && echo LINK_OK || echo LINK_FAIL`);
    if (!res.stdout.includes('LINK_OK')) {
      throw new DeployError('无法切换网站版本链接（可能没有权限）。线上旧版本没有被改动。', 'switch');
    }
    switched = true;

    /* 7. 验证 */
    res = await exec(
      conn,
      `if [ -L ${quote(B + '/current')} ] && [ -f ${quote(B + '/current/index.html')} ]; then echo VERIFY_OK; readlink ${quote(B + '/current')}; else echo VERIFY_FAIL; fi`
    );
    const verifyLines = res.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
    if (!verifyLines.includes('VERIFY_OK')) {
      // 回滚：优先恢复之前的链接；之前不存在则删除本次链接
      let rollbackMsg = '';
      if (previousTarget) {
        const rb = await exec(conn, `ln -sfn ${quote(previousTarget)} ${quote(B + '/current')} && echo RB_OK || echo RB_FAIL`);
        rollbackMsg = rb.stdout.includes('RB_OK') ? '已恢复到上一个版本。' : '自动恢复上一版本失败，请尽快联系服务器管理员。';
      } else {
        const rb = await exec(conn, `rm -f ${quote(B + '/current')} && echo RB_OK || echo RB_FAIL`);
        rollbackMsg = rb.stdout.includes('RB_OK') ? '已撤销本次失败的上线。' : '撤销本次失败的链接时遇到问题，请尽快联系服务器管理员。';
      }
      throw new DeployError(`新版本切换后校验失败。${rollbackMsg}`, 'verify');
    }
    const actualTarget = verifyLines[verifyLines.indexOf('VERIFY_OK') + 1] || '';
    if (actualTarget && actualTarget !== `releases/${releaseName}`) {
      throw new DeployError(
        `校验发现网站链接指向了意外的位置（${actualTarget}）。请让服务器管理员检查 ${B}/current。`,
        'verify'
      );
    }
    emit({ stage: 'verify', percent: 93, message: '新版本已上线并通过校验。' });

    /* 8. 清理旧版本（保留最近 5 个） */
    emit({ stage: 'cleanup', percent: 96, message: '正在清理旧版本（保留最近 5 个）……' });
    try {
      res = await exec(
        conn,
        `cd ${quote(B + '/releases')} && ls -1t | tail -n +${RELEASE_KEEP + 1} | while IFS= read -r d; do ` +
          `if [ "$d" != ${quote(releaseName)} ] && [ -d "$d" ]; then rm -rf "$d" || exit 1; fi; done; echo CLEAN_DONE`
      );
      if (!res.stdout.includes('CLEAN_DONE')) warnings.push('旧版本清理没有完成（不影响网站访问）。');
    } catch (_) {
      warnings.push('旧版本清理失败（不影响网站访问）。');
    }

    /* 9. 从本机检查网站地址（仅提示，不影响已完成的发布） */
    emit({ stage: 'sitecheck', percent: 98, message: '服务器上的新版本已上线，正在检查网站地址是否可访问……' });
    const siteCheck = await checkWebsite(cfg.siteUrl);
    const checks = [
      { key: 'upload', label: '站点文件已上传', ok: true, detail: `${files.length} 个文件` },
      { key: 'link', label: '线上版本已切换', ok: true, detail: `current → releases/${releaseName}` },
      { key: 'index', label: '首页文件校验', ok: true, detail: 'current/index.html 存在且版本链接一致' },
      {
        key: 'site',
        label: '网站地址访问',
        ok: siteCheck.checked ? Boolean(siteCheck.ok) : null,
        detail: siteCheck.message,
      },
    ];
    emit({
      stage: 'done',
      percent: 100,
      message: '发布成功！',
      release: releaseName,
      url: cfg.siteUrl || '',
      siteCheck,
    });
    return {
      ok: true,
      release: releaseName,
      remoteDir: B,
      url: cfg.siteUrl || '',
      files: files.length,
      bytes: totalBytes,
      keptReleases: RELEASE_KEEP,
      warnings,
      checks,
      siteCheck,
    };
  } catch (err) {
    // 切换前失败：尽量清理本次未完成的目录，不影响线上
    if (sftp) { try { sftp.end(); } catch (_) { /* noop */ } }
    if (conn && !switched && remoteRelease) {
      try {
        await exec(conn, `rm -rf ${quote(remoteRelease)} 2>/dev/null; true`);
      } catch (_) { /* noop */ }
    }
    const stageLabel = {
      connect: '连接服务器',
      check: '检查服务器目录',
      prepare: '准备版本目录',
      upload: '上传文件',
      chmod: '设置文件权限',
      switch: '切换网站版本',
      verify: '校验上线结果',
      cleanup: '清理旧版本',
      sitecheck: '检查网站地址',
      local: '检查本地文件',
      validate: '检查配置',
    }[err.stage] || '';
    const message = err instanceof DeployError ? err.message : friendlyError(err, cfg);
    const wrapped = new DeployError(message, err.stage || 'deploy', err);
    wrapped.stageLabel = stageLabel;
    wrapped.online = switched;
    emit({ stage: 'error', percent: 0, message: message, online: switched, error: message });
    throw wrapped;
  } finally {
    if (sftp) { try { sftp.end(); } catch (_) { /* noop */ } }
    if (conn) closeConnection(conn);
  }
}

module.exports = {
  DeployError,
  RELEASE_KEEP,
  normalizeConfig,
  friendlyError,
  quote,
  connect,
  exec,
  listSiteFiles,
  stamp,
  releaseLabel,
  testConnection,
  listReleases,
  rollbackRelease,
  checkWebsite,
  deploy,
};
