/* 上传到同一文件系统的独立目录。校验后再原子切换 current → releases/<版本号>，保留最近 5 个版本。 */
'use strict';

const fs = require('fs');
const path = require('path');
const { createHash, randomUUID } = require('node:crypto');
const { promisify } = require('node:util');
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

function normalizeConfig(input) {
  const cfg = input && typeof input === 'object' ? input : {};
  const text = key => String(cfg[key] ?? '').trim();
  const host = text('host'), username = text('username'), siteUrl = text('siteUrl');
  const port = Number(cfg.port === '' ? 22 : cfg.port ?? 22);
  const keyed = cfg.authMethod === 'key', remote = text('remoteDir') || '/var/www/yeyu-blog';
  const invalid = message => { throw new DeployError(message, 'validate'); };
  const badName = (value, limit) => value.length > limit || /[\s\u0000-\u001f\u007f]/.test(value);
  if (!host) invalid('请填写服务器地址（IP 或域名）。');
  if (badName(host,253)) invalid('服务器地址格式不正确，请不要包含空格或换行。');
  if (!Number.isInteger(port) || port < 1 || port > 65535) invalid('端口号应为 1–65535 的整数（SSH 默认是 22）。');
  if (!username) invalid('请填写 SSH 用户名。');
  if (badName(username,64)) invalid('SSH 用户名格式不正确，请不要包含空格或换行。');
  if (!keyed && (typeof cfg.password !== 'string' || !cfg.password)) invalid('请填写服务器 SSH 密码，或改用私钥登录。');
  if (keyed && (typeof cfg.privateKeyPath !== 'string' || !cfg.privateKeyPath.trim()))
    invalid('请选择 SSH 私钥文件（例如 id_ed25519），或改用密码登录。');
  if (!remote.startsWith('/')) invalid('服务器上的网站目录必须是绝对路径，例如 /var/www/yeyu-blog。');
  if (/[\u0000-\u001f\u007f]/.test(remote)) invalid('服务器上的网站目录不能包含换行或控制字符。');
  if (remote.length > 300) invalid('服务器上的网站目录过长，请缩短一些。');
  const segments = remote.split('/').filter(Boolean);
  if (!segments.length) invalid('不能直接发布到服务器根目录，请使用例如 /var/www/yeyu-blog 这样的目录。');
  if (segments.some(s => s === '.' || s === '..')) invalid('服务器上的网站目录不能包含 . 或 .. 这样的相对路径。');
  if (/['"`\\]/.test(remote)) invalid('服务器上的网站目录请不要包含引号、反引号或反斜杠。');
  if (siteUrl && (!/^https?:\/\/[^\s]+$/i.test(siteUrl) || !URL.canParse(siteUrl)))
    invalid('网站地址应以 http:// 或 https:// 开头，例如 https://blog.example.com；不需要可以留空。');
  return {
    host, port, username, siteUrl, verifyHost:cfg.verifyHost, remoteDir:'/' + segments.join('/'),
    authMethod:keyed ? 'key' : 'password', privateKeyPath:keyed ? cfg.privateKeyPath : '',
    password:keyed ? '' : cfg.password, passphrase:keyed && typeof cfg.passphrase === 'string' ? cfg.passphrase : '',
  };
}

function readPrivateKey(cfg) {
  let key;
  try {
    const stat = fs.statSync(cfg.privateKeyPath);
    if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('Invalid private key file');
    key = fs.readFileSync(cfg.privateKeyPath);
  } catch (err) {
    let hint = '无法读取私钥，请选择不超过 1 MB 的私钥文件：' + cfg.privateKeyPath;
    if (err && err.code === 'ENOENT') hint = '找不到私钥文件：' + cfg.privateKeyPath + '。请重新选择。';
    else if (err && err.code === 'EACCES') hint = '没有权限读取私钥文件：' + cfg.privateKeyPath + '。';
    throw new DeployError(hint, 'validate', err);
  }
  if (!key.length) throw new DeployError('私钥文件是空的，请重新选择正确的私钥文件。', 'validate');
  return key;
}

function friendlyError(error, {host, port, authMethod} = {}) {
  const msg = String(error?.message || error || '');
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(msg)) return `找不到服务器“${host}”，请检查服务器地址是否填写正确、电脑是否已联网。`;
  if (/ECONNREFUSED/i.test(msg)) return `服务器拒绝了连接：请确认服务器地址和端口（当前 ${port}）正确，并且服务器已开启 SSH 服务。`;
  if (/EHOSTUNREACH|ENETUNREACH/i.test(msg)) return '无法访问服务器网络，请确认电脑已联网、服务器地址正确。';
  if (/Timed out while waiting for handshake|Handshake failed|ETIMEDOUT|timeout/i.test(msg))
    return `连接服务器超时：请检查服务器地址、端口（当前 ${port}）以及防火墙是否放行 SSH。`;
  const passphrase = /Encrypted private key|Passphrase|bad decrypt/i.test(msg);
  const key = /privateKey/i.test(msg);
  if (passphrase || key || error?.level === 'client-authentication' || /authentication methods failed|client-authentication|Cannot parse/i.test(msg)) {
    if (authMethod !== 'key') return '服务器拒绝了用户名或密码。请核对 SSH 用户名和密码（注意不是网站后台密码）。';
    if (passphrase) return '私钥口令不正确，或私钥已加密但没有填写口令。请核对后重试。';
    if (key) return '私钥文件格式不正确，或服务器不接受这个私钥。请确认选择了正确的私钥文件（如 id_ed25519），并已把公钥添加到服务器。';
    return '私钥认证失败：请确认私钥正确、公钥已加入服务器 authorized_keys，且服务器允许该用户登录。';
  }
  if (/host key/i.test(msg)) return '服务器身份校验失败（主机密钥发生变化）。请确认连接的是自己的服务器。';
  if (error?.code === 'ECONNRESET' || /ECONNRESET/i.test(msg)) return '与服务器的连接被意外断开，请检查网络后重试。';
  return msg || '连接服务器时发生未知错误。';
}

// POSIX 单引号转义，所有外部路径均以单个参数传入。
const quote = value => "'" + String(value).replace(/'/g, "'\\''") + "'";

// 桌面端在发送认证信息前确认主机指纹。回调支持异步原生对话框。
function connect(cfg) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    const { host, port, username, verifyHost } = cfg;
    let verificationError;
    function fail(error) {
      const message = verificationError || friendlyError(error, cfg);
      reject(error instanceof DeployError ? error : new DeployError(message, 'connect', error));
    }
    conn.on('error', fail);
    conn.once('close', () => fail(new Error('与服务器的连接已关闭。')));
    conn.once('ready', () => resolve(conn));
    conn.on('keyboard-interactive', (_, __, ___, prompts, done) =>
      done(prompts.length === 1 && !prompts[0].echo ? [cfg.password] : []));
    const opts = {
      host, port, username, readyTimeout: verifyHost ? 90000 : 20000,
      tryKeyboard: cfg.authMethod === 'password', keepaliveInterval: 10000, keepaliveCountMax: 3,
    };
    if (verifyHost) opts.hostVerifier = (key, done) => {
      const fingerprint = 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '');
      Promise.resolve().then(() => verifyHost({host, port, fingerprint})).then(approved => {
        if (approved !== true) verificationError = '未确认服务器身份，已取消连接。';
        done(approved === true);
      }, err => {
        verificationError = err?.message || '无法校验服务器身份，已取消连接。';
        done(false);
      }).catch(fail);
    };
    try {
      if (cfg.authMethod === 'key') {
        opts.privateKey = readPrivateKey(cfg);
        if (cfg.passphrase) opts.passphrase = cfg.passphrase;
      } else opts.password = cfg.password;
      conn.connect(opts);
    } catch (err) { fail(err); }
  });
}

async function withConnection(input, use) {
  const cfg = normalizeConfig(input), conn = await connect(cfg);
  try { return await use(conn, cfg); }
  finally { conn.end(); }
}

async function exec(conn, command) {
  const stream = await promisify(conn.exec).call(conn, command);
  return new Promise((resolve, reject) => {
    let stdout = '', stderr = '';
    const timer = setTimeout(() => {
      reject(new DeployError('服务器执行命令超时，请检查线上版本和网络后重试。', 'command'));
      stream.close();
    }, 60000);
    stream.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    stream.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    stream.on('error', err => {
      clearTimeout(timer);
      reject(err);
    });
    stream.on('close', code => {
      clearTimeout(timer);
      resolve({ code: typeof code === 'number' ? code : -1, stdout, stderr });
    });
  });
}

// 只处理普通文件和真实子目录；保留 POSIX 相对路径供 ZIP、SFTP 共用。
function listSiteFiles(siteDir) {
  const files = [], root = path.resolve(siteDir);
  function walk(dir, prefix) {
    for (const item of fs.readdirSync(dir, {withFileTypes:true})) {
      if (/^\.|\.tmp$|^(?:Thumbs\.db|desktop\.ini)$/.test(item.name)) continue;
      const abs = path.join(dir,item.name), rel = prefix + item.name;
      if (item.isDirectory()) walk(abs, rel + '/');
      else if (item.isFile()) files.push({abs, rel, size:fs.statSync(abs).size});
    }
  }
  walk(root, '');
  const {compare} = new Intl.Collator('en');
  return files.sort((a,b) => compare(a.rel, b.rel));
}

function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return date.getFullYear() + p(date.getMonth() + 1) + p(date.getDate()) + '-' +
    p(date.getHours()) + p(date.getMinutes()) + p(date.getSeconds());
}

function releaseLabel(name) {
  const m = String(name).match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(\d+))?$/);
  if (!m) return String(name);
  const suffix = m[7] ? `（第 ${m[7]} 次发布）` : '';
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}${suffix}`;
}

// POSIX ERE 与 JS 共用同一版本号规则。读取列表不创建目录。
const RELEASE_NAME_RE = /^[0-9]{8}-[0-9]{6}(-[0-9]+)?$/;
const currentCommand = `
  if [ -L current ]; then
    echo link
    readlink current || exit 1
  elif [ -e current ]; then echo notlink
  else echo absent
  fi`;

async function inspectRemoteTarget(conn, B, test = false) {
  const base = quote(B);
  const { code, stdout } = await exec(conn, `
    if [ -f ${base} ]; then echo file
    elif ! mkdir -p ${base}/releases || ! cd ${base}; then echo blocked
    elif [ -L releases ] || [ ! -w releases ] ${test ? '|| [ ! -w . ]' : ''}; then echo blocked
    elif [ -L current ] && { [ ! -f current/index.html ] || [ -L "$(readlink current)" ]; }; then echo ready; echo invalid
    else echo ready; ${currentCommand}
    fi`);
  const [status, currentState, currentTarget = '', ...extra] = stdout.trimEnd().split('\n');
  const writable = code === 0 && status === 'ready';
  const validLink = currentState === 'link' && !extra.length &&
    ['releases/', B + '/releases/'].some(prefix =>
      currentTarget.startsWith(prefix) && RELEASE_NAME_RE.test(currentTarget.slice(prefix.length)));
  let error;
  if (status === 'file') error = `服务器上的 ${B} 是一个文件而不是文件夹，请更换网站目录。`;
  else if (!writable) error = `无法创建或写入服务器目录 ${B}，可能没有权限。请检查目录属主，并确认 releases 是可写的真实目录。`;
  else if (!validLink && currentState !== 'absent') {
    error = `服务器上的 ${B}/current 已经存在，但它不是软件管理的版本链接。请让管理员检查并备份后再试。`;
  }
  return { currentState, currentTarget, writable, error };
}

const check = (key, label, detail, ok = true) => ({key, label, detail, ok});
function testConnection(input) {
  return withConnection(input, async (conn, {host, port, username, remoteDir}) => {
    const login = `${username}@${host}:${port}`, result = await exec(conn, 'printf MAOZI_OK');
    if (result.code !== 0 || !result.stdout.includes('MAOZI_OK'))
      throw new DeployError('SSH 已连上，但服务器无法执行命令。请换用有终端权限的 SSH 账号。', 'test');
    const {currentState, currentTarget, writable, error} = await inspectRemoteTarget(conn, remoteDir, true);
    const checks = [
      check('login', 'SSH 登录', login), check('shell', '服务器终端命令', '可以执行终端命令'),
      check('dir', '网站目录可写', writable ? remoteDir + '/releases 可以写入' : error, writable),
      check('current', '线上版本链接', error || (currentTarget ? '已上线：current → ' + currentTarget : '尚未发布，首次发布会创建 current'), !error),
    ];
    const message = error ? 'SSH 登录成功，但发布条件检查未通过。' : `检查通过：SSH 登录、目录权限与线上版本状态都正常（${login}）。`;
    return {ok:!error, host, port, username, remoteDir, checks, currentState, currentTarget, error, message};
  });
}

// 只让 ls 排序已筛选的真实版本目录。排除无关命名、符号链接及未完成的上传。
function releaseList(forCleanup = false) {
  return `
    set --
    for d in *; do
      case "$d" in *[!0-9-]*) continue ;; esac
      [ -d "$d" ] && [ ! -L "$d" ] && [ -f "$d/index.html" ] || continue
      ${forCleanup ? '[ -f "$d/content.js" ] && [ "$d" != "$name" ] || continue' : ''}
      set -- "$@" "$d"
    done
    # 上面已排除非数字和非短横线字符；批量验证版本号，避免每个版本单独启动 grep。
    set -- $(printf '%s\\n' "$@" | grep -E '${RELEASE_NAME_RE.source}')
    if [ "$#" -gt 0 ]; then
      names=$(ls -1dt "$@") || exit 1
      ${forCleanup ? '' : 'printf "%s\\n" "$names"'}
    else names=''
    fi`;
}

function listReleases(input) {
  return withConnection(input, async (conn, { remoteDir }) => {
    const { code, stdout } = await exec(conn, `
      if [ ! -d ${quote(remoteDir)} ]; then echo absent; exit; fi
      cd ${quote(remoteDir)} || exit 1
      ${currentCommand}
      if [ -d releases ] && [ ! -L releases ]; then cd releases || exit 1; ${releaseList()}; fi`);
    if (code !== 0) throw new DeployError('无法读取服务器版本列表，请检查目录权限。', 'list');
    const lines = stdout.trimEnd().split('\n');
    const currentState = lines.shift();
    const currentTarget = currentState === 'link' ? lines.shift() || '' : '';
    const current = currentTarget ? path.posix.basename(currentTarget) : '';
    const releases = lines.filter(name => RELEASE_NAME_RE.test(name))
      .map(name => ({ name, label: releaseLabel(name), current: name === current }));
    return { ok: true, remoteDir, currentState, current, currentTarget, releases };
  });
}

// 在同一个远端临界区内检查、切换、校验和清理。即使客户端丢失回执，也不会删除线上版本。
async function switchRelease(conn, B, previous, name, staging) {
  const stage = staging ? 'switch' : 'rollback';
  const prepare = `
    n=1
    while [ -e "releases/$name" ] || [ -L "releases/$name" ]; do
      n=$((n + 1))
      name=${name}-$n
    done
    mv ${quote(staging)} "releases/$name" || exit 3`;
  const { code, stdout } = await exec(conn, `
    cd ${quote(B)} && [ ! -L releases ] && mkdir .maozi-lock || exit 2
    trap 'rm -f .maozi-lock/next; rmdir .maozi-lock' EXIT
    previous=${quote(previous)}
    if [ -n "$previous" ]; then
      [ -L current ] && [ "$(readlink current)" = "$previous" ] || exit 4
    else
      [ ! -e current ] && [ ! -L current ] || exit 4
    fi
    name=${quote(name)}
    ${staging ? prepare : ''}
    target="releases/$name"
    [ ! -L "$target" ] && [ -f "$target/index.html" ] && [ ! -L "$target/index.html" ] || exit 5
    replace_link() {
      ln -s "$1" .maozi-lock/next || return 1
      case "$(uname -s)" in
        Darwin|FreeBSD) mv -hf .maozi-lock/next current ;;
        *) mv -Tf .maozi-lock/next current ;;
      esac
    }
    if ! replace_link "$target"; then
      ${staging ? `mv "$target" ${quote(staging)} || exit 6` : ''}
      exit 6
    fi
    [ "$(readlink current)" = "$target" ] || exit 7
    if [ ! -f current/index.html ]; then
      if [ -n "$previous" ]; then replace_link "$previous" || exit 7
      else rm -f current || exit 7
      fi
      exit 8
    fi
    echo "$name"
    ${staging ? `(
      cd releases || exit 1
      ${releaseList(true)}
      keep=${RELEASE_KEEP - 1}
      for d in $names; do
        if [ "$keep" -gt 0 ]; then keep=$((keep - 1))
        else rm -rf "./$d" || exit 1
        fi
      done
    ) || echo CLEAN_FAILED` : ''}`);
  const [release, warning] = stdout.trim().split('\n');
  const errors = {
    2: '无法锁定目录切换版本。请确认没有其他发布任务，并检查目录权限和 .maozi-lock。',
    3: '无法准备新版本目录，请检查磁盘和目录权限。',
    4: '其他操作已更改线上版本，请刷新版本列表后重试。',
    5: `服务器上没有完整可用的版本 ${name}，请重新读取版本列表后再试。`,
    6: '无法切换网站版本链接，请检查目录权限和系统命令。',
    7: '切换后无法确认线上状态，请立即让管理员检查 current。',
    8: '切换后校验失败，已恢复原有状态。',
  };
  if (code !== 0 || !RELEASE_NAME_RE.test(release)) {
    const failedStage = staging && [7, 8].includes(code) ? 'verify' : stage;
    throw new DeployError(errors[code] || '未收到切换结果，请重新读取线上版本。', failedStage);
  }
  return { release, warning };
}

async function rollbackRelease(input, releaseName) {
  if (typeof releaseName !== 'string' || !RELEASE_NAME_RE.test(releaseName)) {
    throw new DeployError('版本号格式无效，无法回滚。', 'rollback');
  }
  return withConnection(input, async (conn, { remoteDir }) => {
    const { currentTarget, error } = await inspectRemoteTarget(conn, remoteDir);
    if (error) throw new DeployError(error, 'rollback');
    await switchRelease(conn, remoteDir, currentTarget, releaseName);
    const label = releaseLabel(releaseName);
    return { ok: true, release: releaseName, label, previous: currentTarget || null, remoteDir, message: `已回滚到 ${label}。` };
  });
}

// 本机访问网站只作提示，检查失败不撤销已完成的发布。
async function checkWebsite(siteUrl, timeoutMs = 4500) {
  if (!siteUrl) return {checked:false, ok:null, status:0, message:'未填写网站访问地址，未检查网站是否可访问。'};
  try {
    const res = await fetch(siteUrl, {
      signal:AbortSignal.timeout(timeoutMs), headers:{'user-agent':'Mozilla/5.0 (compatible; YeyuBlogManager; local-preview-check)'},
    });
    try { await res.body?.cancel(); } catch { /* 已收到状态码 */ }
    const status = res.status, ok = status >= 200 && status < 400;
    const message = ok ? `网站地址可以访问（HTTP ${status}）。` :
      `网站地址返回 HTTP ${status}，请检查域名解析、HTTPS 与 Nginx 配置。服务器上的发布操作已经完成。`;
    return {checked:true, ok, status, finalUrl:res.url || siteUrl, message};
  } catch {
    return {checked:true, ok:false, status:0,
      message:'暂时无法从本机访问该网站地址（可能是域名未生效、HTTPS 未配置或网络原因）。服务器上的文件已经发布成功。'};
  }
}

function checkCancelled(signal) {
  if (signal?.aborted) throw new DeployError('已取消上传，原有线上版本没有被改动。', 'upload');
}

// 只建立一次父目录。4 个上传任务共享迭代器；出错时等在途请求全部返回后再清理暂存目录。
async function upload(conn, staging, files, totalBytes, progress, signal) {
  const sftp = await promisify(conn.sftp).call(conn);
  sftp.on('error', () => sftp.end());
  const put = promisify(sftp.fastPut).bind(sftp), mkdir = promisify(sftp.mkdir).bind(sftp);
  const pending = files.values(), total = files.length, directories = new Set();
  let bytes = 0, uploaded = 0, failure;
  async function worker() {
    for (const {abs, rel, size} of pending) {
      if (failure) return;
      checkCancelled(signal);
      try { await put(abs, staging + '/' + rel, {concurrency:4, chunkSize:32768}); }
      catch (err) { throw new DeployError(`上传文件 ${rel} 失败：${err.message}。原有线上版本没有被改动。`, 'upload', err); }
      if (failure) return;
      uploaded++;
      bytes += size;
      const percent = 14 + Math.round(bytes / Math.max(1, totalBytes) * 66);
      progress('upload', percent, `正在上传 ${rel}（${uploaded}/${total}）`, {file:rel, uploaded, total});
    }
  }
  try {
    for (const {rel} of files) {
      for (let dir = path.posix.dirname(rel); dir !== '.' && !directories.has(dir); dir = path.posix.dirname(dir))
        directories.add(dir);
    }
    for (const dir of [...directories].sort()) await mkdir(staging + '/' + dir);
    progress('upload', 14, `开始上传 ${total} 个文件……`, {file:'', uploaded, total});
    await Promise.all(Array.from({length:Math.min(total,4)}, () => worker().catch(err => { failure ??= err; })));
    if (failure) throw failure;
    checkCancelled(signal);
  } finally { sftp.end(); }
}

async function deploy(input, siteDir, { onProgress, signal } = {}) {
  const cfg = normalizeConfig(input);
  const { remoteDir, siteUrl } = cfg;
  const files = fs.existsSync(siteDir) ? listSiteFiles(siteDir) : [];
  if (!['index.html', 'content.js'].every(name => files.some(f => f.rel === name))) {
    throw new DeployError('本地站点文件不完整（缺少 index.html 或 content.js），无法发布。', 'local');
  }
  const bytes = files.reduce((sum, file) => sum + file.size, 0);
  const progress = (stage, percent, message, details) => {
    try { onProgress?.({ stage, percent, message, ...details }); } catch (_) { /* 界面异常不影响发布 */ }
  };
  let conn, staging, online = false;
  try {
    progress('connect', 2, `正在连接服务器 ${cfg.host}:${cfg.port}……`);
    conn = await connect(cfg);
    progress('connect', 6, '已连接服务器。');
    progress('check', 8, '正在检查服务器上的网站目录……');
    const { currentTarget, error } = await inspectRemoteTarget(conn, remoteDir);
    if (error) throw new DeployError(error, 'check');
    progress('check', 10, '网站目录检查通过。');

    const dir = remoteDir + '/releases/.upload-' + randomUUID();
    if ((await exec(conn, 'mkdir ' + quote(dir))).code !== 0) {
      throw new DeployError('无法创建暂存目录，请检查磁盘空间和写入权限。', 'prepare');
    }
    staging = dir;
    progress('prepare', 12, '已准备新版本暂存目录。');
    await upload(conn, staging, files, bytes, progress, signal);
    progress('upload', 82, `已上传 ${files.length} 个文件，正在设置文件权限……`);
    if ((await exec(conn, 'chmod -R u+rwX,go+rX ' + quote(staging))).code !== 0) {
      throw new DeployError('设置文件权限失败，原有线上版本没有被改动。', 'chmod');
    }
    progress('switch', 88, '正在切换到新版本……');
    checkCancelled(signal);
    const { release, warning } = await switchRelease(conn, remoteDir, currentTarget, stamp(), staging);
    online = true;
    staging = null;
    progress('verify', 93, '新版本已上线并通过校验。');
    progress('cleanup', 96, `已检查旧版本（保留最近 ${RELEASE_KEEP} 个）。`);
    const warnings = warning ? ['旧版本清理没有完成（不影响网站访问）。'] : [];
    progress('sitecheck', 98, '服务器上的新版本已上线，正在检查网站地址是否可访问……');
    const siteCheck = await checkWebsite(siteUrl);
    const checks = [
      check('upload', '站点文件已上传', `${files.length} 个文件`),
      check('link', '线上版本已切换', `current → releases/${release}`),
      check('index', '首页文件校验', 'current/index.html 存在且版本链接一致'),
      check('site', '网站地址访问', siteCheck.message, siteCheck.ok),
    ];
    progress('done', 100, '发布成功！', { release, url: siteUrl, siteCheck });
    return {
      ok: true, release, remoteDir, url: siteUrl, files: files.length, bytes,
      keptReleases: RELEASE_KEEP, warnings, checks, siteCheck,
    };
  } catch (err) {
    // 只清理自己成功创建的隐藏暂存目录。最终版本名可能已经上线，不能按版本号删除。
    if (staging) await exec(conn, 'rm -rf ' + quote(staging)).catch(() => {});
    const message = err instanceof DeployError ? err.message : friendlyError(err, cfg);
    const wrapped = new DeployError(message, err.stage || 'deploy', err);
    wrapped.online = online;
    wrapped.stageLabel = {
      connect: '连接服务器', check: '检查服务器目录', prepare: '准备版本目录',
      upload: '上传文件', chmod: '设置文件权限', switch: '切换网站版本', verify: '校验上线结果',
      cleanup: '清理旧版本', sitecheck: '检查网站地址', local: '检查本地文件', validate: '检查配置',
    }[err.stage] || '';
    progress('error', 0, message, { online, error: message });
    throw wrapped;
  } finally {
    conn?.end();
  }
}

module.exports = {
  DeployError, RELEASE_KEEP, normalizeConfig, friendlyError, quote, connect, exec, listSiteFiles,
  stamp, releaseLabel, testConnection, listReleases, rollbackRelease, checkWebsite, deploy,
};
