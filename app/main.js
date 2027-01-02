/* 页屿 Yeyu · 桌面博客编辑器 — Electron 主进程 */
'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  screen,
  safeStorage,
  Menu,
} = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('node:url');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const deploy = require('./deploy');
const workspace = require('./workspace');
const blogDesign = require('./site/design');
const { withPublicSite, imagePaths, publicContent } = require('./public-site');

const APP_TITLE = require('./package.json').productName;
const IMAGE_PATH_RE = /^assets\/images\/[a-z0-9][a-z0-9-]*\.(webp|png|jpg|jpeg)$/;

// macOS 和 Linux 在 ready 之前用应用名初始化系统加密存储，升级时沿用原来的存储标识。
const profile = workspace.profile(app.getPath('appData'), app.isPackaged, process.env.MAOZI_USER_DATA);
app.setName(process.platform === 'win32' ? APP_TITLE : profile.storageName);
app.setPath('userData', profile.dir);

let mainWindow = null;
let previewServer, previewUrl, firstLaunch;
let mobilePreviewWindow = null;
let allowClose = false;
let closeRequested = false;
let closeTimer = null;
let deploying = false;
let aiRequest;

const userDataDir = () => app.getPath('userData');
const workspaceDir = () => path.join(userDataDir(), 'workspace');
const workspaceSiteDir = () => path.join(workspaceDir(), 'site');
const contentPath = () => path.join(workspaceSiteDir(), 'content.js');
const backupsDir = () => path.join(workspaceDir(), 'backups');
const imageArchiveDir = () => path.join(workspaceDir(), 'image-archive');
const configPath = () => path.join(userDataDir(), 'config.json');
const templateSiteDir = () => path.join(app.isPackaged ? process.resourcesPath : __dirname, 'site');

function logError(label, err) {
  console.error(`[${label}]`, err && err.stack ? err.stack : err);
}

// flush 在临时文件关闭前同步数据。只有写入成功才替换原稿或已导出的 ZIP。
function atomicWrite(filePath, data, mode = 0o600) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(filePath)}.${crypto.randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, data, { flag:'wx', mode, flush:true });
    fs.renameSync(tmp, filePath);
  } finally {
    fs.rmSync(tmp, { force:true });
  }
}

function pad(n) {
  return String(n).padStart(2, '0');
}
function dateStamp(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

// 内容校验与读写
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

function contentError(message) {
  return Object.assign(new Error(message), { isContentError:true });
}
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function checkFields(obj, type, label, required, picture) {
  if (!isPlainObject(obj)) throw contentError(`${label} 内容缺失或格式不正确。`);
  for (const [key, max] of Object.entries(blogDesign.limits[type])) {
    const value = obj[key];
    const field = `${label}「${key}」`;
    if (typeof value !== 'string') throw contentError(field + '必须是文本。');
    if (key === required && !value.trim()) throw contentError(field + '不能为空。');
    if (value.length > max) throw contentError(`${field}太长（最多 ${max} 个字符）。`);
  }
  if (picture && !validImage(obj[picture])) throw contentError(label + '的图片路径无效。');
}

const validImage = value => typeof value === 'string' && IMAGE_PATH_RE.test(value);

function validateContent(content) {
  if (!isPlainObject(content)) throw contentError('内容文件的最外层格式不正确。');
  const { site, hero, works, frames, about, notes, contact } = content;
  checkFields(site, 'site', '站点信息', 'name');
  if (site.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(site.email.trim())) {
    throw contentError('联系邮箱格式不正确，请填写例如 name@example.com。');
  }
  const problem = blogDesign.problem(content.design);
  if (problem) throw contentError(problem);
  checkFields(hero, 'hero', '首页首屏', null, 'image');
  if (!hero.titleEn.trim() && !hero.titleCn.trim()) throw contentError('请至少保留一行首屏标题。');
  checkFields(about, 'about', '关于我', 'title', 'portrait');
  checkFields(contact, 'contact', '联系区');

  for (const [items, type, name, max, picture] of [
    [works, 'work', '作品', 48, 'cover'], [frames, 'frame', '印相墙', 60, 'image'], [notes, 'note', '手记', 100, 'image'],
  ]) {
    if (!Array.isArray(items) || items.length > max) throw contentError(`${name}最多可放 ${max} 项。`);
    const seen = new Set();
    for (const [index, item] of items.entries()) {
      const label = `${name}第 ${index + 1} 项`;
      checkFields(item, type, label, 'title', picture);
      if (type === 'frame') continue;
      if (item.draft !== undefined && typeof item.draft !== 'boolean') throw contentError(label + '的公开状态无效。');
      if (typeof item.id !== 'string' || !ID_RE.test(item.id)) throw contentError(label + '的编号格式无效。');
      if (seen.has(item.id)) throw contentError(name + '编号出现重复，请重新加载软件后再试。');
      seen.add(item.id);
      if (type === 'work') {
        if (!Array.isArray(item.gallery) || item.gallery.length > 8) throw contentError(label + '最多可放 8 张内页图。');
        if (!item.gallery.every(validImage)) throw contentError(label + '的内页图路径无效。');
      } else if (item.hideImage !== undefined && typeof item.hideImage !== 'boolean') {
        throw contentError(label + '的配图显示设置无效。');
      }
    }
  }
  return content;
}

const CONTENT_PREFIX = '/* 页屿内容文件 — 由桌面编辑器自动维护，也可以手动编辑本文件。 */\n';

function parseContentText(text) {
  let s = String(text || '');
  // 去掉 BOM 与开头注释
  s = s.replace(/^\uFEFF/, '').trimStart();
  if (s.startsWith('/*')) {
    const end = s.indexOf('*/');
    if (end !== -1) s = s.slice(end + 2).trimStart();
  }
  const match = s.match(/^window\.MAOZI_CONTENT\s*=\s*/);
  if (!match) throw contentError('内容文件缺少 window.MAOZI_CONTENT = 开头，无法读取。');
  s = s.slice(match[0].length).trim();
  if (s.endsWith(';')) s = s.slice(0, -1).trimEnd();
  let parsed;
  try {
    parsed = JSON.parse(s);
  } catch (err) {
    throw contentError('内容文件不是有效的 JSON，可能被手动改坏了。');
  }
  return validateContent(parsed);
}

function serializeContent(content) {
  return CONTENT_PREFIX + 'window.MAOZI_CONTENT = ' + JSON.stringify(content, null, 2) + ';\n';
}

function readContentFile(filePath) {
  return parseContentText(fs.readFileSync(filePath, 'utf8'));
}

function readContent() {
  return readContentFile(contentPath());
}

function writeContent(content, { backup = true } = {}) {
  const text = serializeContent(validateContent(content));
  const target = contentPath();
  if (backup && fs.existsSync(target)) {
    const previous = fs.readFileSync(target, 'utf8');
    if (previous === text) return []; // 重复保存不能轮掉最后一份有变化的备份
    parseContentText(previous);
    atomicWrite(path.join(backupsDir(), 'content.previous.js'), previous);
    const daily = path.join(backupsDir(), `content-${dateStamp()}.js`);
    if (!fs.existsSync(daily)) {
      atomicWrite(daily, previous);
      trimBackupPattern(/^content-\d{8}\.js$/, 14);
    }
  }
  atomicWrite(target, text);
  try { return cleanupUnusedImages(content); }
  catch (err) { logError('cleanup-images', err); return []; }
}

function trimBackupPattern(regex, keep) {
  try {
    const files = fs.readdirSync(backupsDir()).filter((f) => regex.test(f)).sort((a, b) => {
      // 自动留档的名称含有不同操作，按末尾的时间戳而非操作名排序。
      const stamp = name => Number(name.match(/-(\d{13})\.js$/)?.[1]) || 0;
      return stamp(a) - stamp(b) || a.localeCompare(b);
    });
    for (const old of files.slice(0, -keep)) {
      try { fs.unlinkSync(path.join(backupsDir(), old)); } catch (_) { /* noop */ }
    }
  } catch (_) { /* noop */ }
}

// 限定为实际图片槽位，普通文字即使像文件名也不决定归档和发布。
function referencedNames(content) {
  return new Set(imagePaths(content).map(rel => path.posix.basename(rel)));
}

function cleanupUnusedImages(content) {
  // 旧图移到归档，恢复历史时仍能找回。
  const siteImages = imagesDir();
  if (!fs.existsSync(siteImages)) return [];
  const refs = referencedNames(content);
  const moved = [];
  for (const name of fs.readdirSync(siteImages)) {
    if (refs.has(name) || /^(placeholder-|\.)/.test(name) || !/\.(webp|png|jpe?g|avif|gif)$/i.test(name)) continue;
    try {
      if (!moved.length) fs.mkdirSync(imageArchiveDir(), { recursive:true });
      fs.renameSync(path.join(siteImages,name), path.join(imageArchiveDir(),name));
      moved.push(name);
    } catch (err) {
      logError('cleanup-file', err);
    }
  }
  return moved;
}

/* 恢复内容时，把被归档的旧图片拷回站点 assets/images（不覆盖已存在的文件） */
function restoreArchivedImages(content) {
  const siteImages = imagesDir();
  fs.mkdirSync(siteImages, { recursive: true });
  const restored = [], missing = [];
  for (const name of referencedNames(content)) {
    const dest = path.join(siteImages, name);
    if (fs.existsSync(dest)) continue;
    const src = path.join(imageArchiveDir(), name);
    try {
      fs.copyFileSync(src, dest);
      restored.push(name);
    } catch (err) {
      if (err.code !== 'ENOENT') logError('restore-image', err);
      missing.push(name);
    }
  }
  return { restored, missing };
}

// 本地备份、历史版本恢复
const BACKUP_NAME_RE = /^(content\.previous\.js|content-\d{8}\.js|manual-\d{8}-\d{6}-\d{3}\.js|content-before-(?:recover|reset|restore)-\d+\.js)$/;

function formatLocalDateTime(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function backupKind(name) {
  if (name === 'content.previous.js') return 'previous';
  if (/^content-\d{8}\.js$/.test(name)) return 'daily';
  if (/^manual-/.test(name)) return 'manual';
  if (/^content-before-/.test(name)) return 'before';
  return 'other';
}

function backupLabel(name, kind, mtimeMs) {
  if (kind === 'previous') return '上一次保存前的内容';
  if (kind === 'daily') {
    const m = name.match(/^content-(\d{4})(\d{2})(\d{2})\.js$/);
    return m ? `每日备份 ${m[1]}-${m[2]}-${m[3]}` : '每日备份';
  }
  if (kind === 'manual') return `手动备份 ${formatLocalDateTime(mtimeMs)}`;
  if (kind === 'before') {
    const m = name.match(/^content-before-(recover|reset|restore)-/);
    const action = m && m[1] === 'recover' ? '恢复上一次保存前自动保留' : m && m[1] === 'reset' ? '重置前自动保留' : '恢复内容前自动保留';
    return `${action} ${formatLocalDateTime(mtimeMs)}`;
  }
  return name;
}

// 恢复页可同时列出独立草稿。只从已知身份生成路径，不接受用户传来的路径。
function recoveryDrafts() {
  return new Map(['classic', ...blogDesign.jobs].map(key => ['draft-' + key, projectFile(key)]));
}

function listBackups(includeDrafts = false) {
  const list = [];
  const files = includeDrafts ? recoveryDrafts() : new Map();
  if (fs.existsSync(backupsDir())) {
    for (const name of fs.readdirSync(backupsDir())) {
      if (BACKUP_NAME_RE.test(name)) files.set(name, path.join(backupsDir(), name));
    }
  }
  for (const [name, file] of files) {
    let stat;
    let content;
    try {
      stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      content = readContentFile(file);
    } catch (_) {
      continue; // 损坏或无法解析的备份不在列表里出现，避免用户恢复后仍失败
    }
    const kind = name.startsWith('draft-') ? 'draft' : backupKind(name);
    list.push({
      name,
      kind,
      label: kind === 'draft' ? '切换前保存的草稿' : backupLabel(name, kind, stat.mtimeMs),
      savedAt: stat.mtimeMs,
      bytes: stat.size,
      role: content.design?.profile ? content.design.theme : '',
      entries: content.design?.profile?.blocks.reduce((n, block) => n + block.items.length, 0) || 0,
      works: content.works.length,
      notes: content.notes.length,
      title: content.hero.titleCn || content.site.name || '',
      siteName: content.site.name || '',
    });
  }
  list.sort((a, b) => b.savedAt - a.savedAt);
  return includeDrafts ? list : list.slice(0, 30);
}

function createSnapshot() {
  const content = readContent();
  fs.mkdirSync(backupsDir(), { recursive: true });
  const now = new Date();
  const name = `manual-${dateStamp(now)}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}-${String(now.getMilliseconds()).padStart(3, '0')}.js`;
  atomicWrite(path.join(backupsDir(), name), serializeContent(content));
  trimBackupPattern(/^manual-/, 20);
  return {
    name,
    kind: 'manual',
    label: backupLabel(name, 'manual', now.getTime()),
    savedAt: now.getTime(),
    works: content.works.length,
    notes: content.notes.length,
    title: content.hero.titleCn || content.site.name || '',
  };
}

function projectKey(theme) {
  return blogDesign.jobs.includes(theme) ? theme : 'classic';
}

function projectFile(key) {
  return path.join(workspaceDir(), 'projects', key + '.js');
}

// 恢复时会改变活动草稿。必须先留存原文件以及下次切换可能覆盖的同身份草稿。
// 备份无法写入时让操作失败，保持原稿不变。
function preserveBeforeRestore(next, action, source) {
  const nextKey = projectKey(next.design?.theme);
  const saved = new Set();
  function preserve(file) {
    if (file === source || !fs.existsSync(file)) return;
    const text = fs.readFileSync(file, 'utf8');
    if (saved.has(text)) return;
    saved.add(text);
    fs.mkdirSync(backupsDir(), { recursive: true });
    let stamp = Date.now();
    const target = () => path.join(backupsDir(), `content-before-${action}-${stamp}.js`);
    while (fs.existsSync(target())) stamp++;
    atomicWrite(target(), text);
  }

  let current;
  if (fs.existsSync(contentPath())) {
    preserve(contentPath());
    try { current = readContent(); } catch (err) {
      if (!err.isContentError) throw err;
    }
  }
  if (!current) {
    // 缺失或损坏时，下一次正常保存将轮换 previous，先额外保留原备份。
    preserve(path.join(backupsDir(), 'content.previous.js'));
  }
  if (!current || projectKey(current.design?.theme) !== nextKey) {
    preserve(projectFile(nextKey));
    if (current) atomicWrite(projectFile(projectKey(current.design?.theme)), serializeContent(current));
  }
  trimBackupPattern(/^content-before-/, 12);
}

function restoreBackup(name, action = 'restore') {
  const draft = recoveryDrafts().get(name);
  if (!draft && (typeof name !== 'string' || !BACKUP_NAME_RE.test(name))) {
    throw new Error('备份文件名称无效，无法恢复。');
  }
  const file = draft || path.join(backupsDir(), name);
  if (!fs.existsSync(file)) throw new Error('找不到这个备份文件，可能已被移动或删除。');
  const restored = readContentFile(file);
  preserveBeforeRestore(restored, action, file);
  const images = restoreArchivedImages(restored);
  writeContent(restored, { backup: false });
  return {
    content: restored,
    restoredImages: images.restored,
    missingImages: images.missing,
    name,
    message: '已恢复到所选的历史版本。',
  };
}

// 工作区初始化
// 导入时只在暂存区重建内置文件。正常启动则先处理上次中断的迁移。
function initWorkspace(root = workspaceDir()) {
  if (root === workspaceDir()) workspace.recover(root);
  if (fs.lstatSync(root, {throwIfNoEntry:false})?.isSymbolicLink()) throw new Error('工作区不能使用符号链接。');
  const src = templateSiteDir(), dest = path.join(root, 'site');
  const fresh = !fs.existsSync(root) || !fs.readdirSync(root).length;
  const initial = path.join(src, 'content.js');
  if (!fs.existsSync(initial)) throw new Error(`找不到软件自带的网站模板：${src}`);
  fs.cpSync(src, dest, {
    recursive: true,
    filter(file, target) {
      if (file === initial || path.basename(file).startsWith('.')) return false;
      if (fs.lstatSync(target, {throwIfNoEntry:false})?.isSymbolicLink()) {
        throw new Error('工作区不能使用符号链接：' + target);
      }
      return path.dirname(target) !== path.join(dest,'assets','images') || path.basename(file).startsWith('placeholder-') || !fs.existsSync(target);
    },
  });
  const fonts = path.join(dest, 'fonts');
  for (const name of fs.readdirSync(fonts)) {
    if (name.endsWith('.woff2') && !fs.existsSync(path.join(src, 'fonts', name))) fs.unlinkSync(path.join(fonts, name));
  }
  if (fresh) atomicWrite(path.join(dest,'content.js'), fs.readFileSync(initial));
  return fresh;
}

/* 服务器配置与凭据 */
const secretNames = ['password', 'passphrase'];
let sessionSecrets = {};

function readSettings(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (isPlainObject(data)) return data;
  } catch (err) {
    if (err.code === 'ENOENT') return {};
  }
  throw new Error('无法读取 ' + path.basename(file) + '，请先备份并检查该文件，原配置未被覆盖。');
}

// 打开编辑器不访问系统钥匙串，只有真正要保存、取用登录凭据时才异步查询。
let encryptionAvailable = null;
async function secretState() {
  try {
    encryptionAvailable = await safeStorage.isAsyncEncryptionAvailable() &&
      (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
  } catch { encryptionAvailable = false; }
  return encryptionAvailable;
}

function publicConfig(stored = readSettings(configPath())) {
  const str = key => typeof stored[key] === 'string' ? stored[key] : '';
  return {
    host:str('host'), port:stored.port ?? 22, username:str('username'),
    authMethod:stored.authMethod === 'key' ? 'key' : 'password',
    privateKeyPath:str('privateKeyPath'), remoteDir:str('remoteDir') || '/var/www/yeyu-blog', siteUrl:str('siteUrl'),
  };
}

function configPublicSummary(stored = readSettings(configPath())) {
  return {
    ...publicConfig(stored),
    hasPassword: Boolean(stored.passwordStored || sessionSecrets.password),
    hasPassphrase: Boolean(stored.passphraseStored || sessionSecrets.passphrase),
    security: {
      encryptionAvailable,
      storedInPlainText: secretNames.some(key => stored[key + 'Stored']?.scheme === 'plain'),
      message: encryptionAvailable === false ? '系统加密不可用。新密码和私钥口令仅本次运行有效，退出后需重新输入。'
        : '保存凭据时使用系统加密服务。系统加密不可用时，新凭据仅本次运行有效。',
    },
  };
}

// 密码只用于同一主机、端口和账号。更换私钥时也不得带入原来的口令。
function sameAccount(a, b, key) {
  return a.host === b.host && Number(a.port) === Number(b.port) && a.username === b.username &&
    (key !== 'passphrase' || a.privateKeyPath === b.privateKeyPath);
}

async function saveConfig(input = {}) {
  const stored = readSettings(configPath());
  const previous = publicConfig(stored);
  const next = { ...previous };
  const pending = {};
  for (const [key, max] of Object.entries({host:260, username:64, privateKeyPath:500, remoteDir:300, siteUrl:300})) {
    if (input[key] === undefined) continue;
    const value = input[key];
    if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
      throw new Error('服务器设置格式或长度无效，请检查 ' + key);
    }
    next[key] = value.trim();
  }
  if (input.authMethod !== undefined) next.authMethod = input.authMethod === 'key' ? 'key' : 'password';
  if (input.port !== undefined) next.port = Number(input.port === '' ? 22 : input.port);
  if (!Number.isInteger(next.port) || next.port < 1 || next.port > 65535) throw new Error('端口号应为 1–65535 的整数。');
  if (/\s/.test(next.host + next.username)) throw new Error('服务器地址和用户名不能包含空格。');
  if (next.siteUrl && !blogDesign.validLink(next.siteUrl)) throw new Error('网站地址应以 http:// 或 https:// 开头。');

  for (const key of secretNames) {
    if (key === 'password' ? input.clearPassword : input.clearPassphrase) continue;
    const field = key + 'Stored';
    let secret = typeof input[key] === 'string' ? input[key] : '';
    if (!secret && sameAccount(next, previous, key)) {
      const old = stored[field];
      if (old?.scheme === 'safeStorage') {
        next[field] = old; // 加密暂不可用时也要保留已有密文
        continue;
      }
      secret = old?.scheme === 'plain' ? Buffer.from(old.data, 'base64').toString() : sessionSecrets[key];
    }
    if (!secret) continue;
    if (await secretState()) next[field] = {scheme:'safeStorage', data:(await safeStorage.encryptStringAsync(secret)).toString('base64')};
    else pending[key] = secret;
  }
  atomicWrite(configPath(), JSON.stringify(next, null, 2) + '\n');
  sessionSecrets = pending;
  return configPublicSummary(next);
}

async function verifyHost({host, port, fingerprint}) {
  const file = path.join(userDataDir(), 'ssh-hosts.json');
  const id = `[${host.toLowerCase()}]:${port}`;
  const known = readSettings(file)[id];
  if (known === fingerprint) return true;
  const { response } = await dialog.showMessageBox(mainWindow, {
    type:'warning', title:'核对 SSH 服务器身份',
    message:known ? '服务器指纹已改变，请先联系管理员。' : '首次连接，请先核对服务器指纹。',
    detail:[id, known && '原指纹  ' + known, '新指纹  ' + fingerprint,
      '请通过服务器控制台或管理员独立确认。无法核实时请取消连接。'].filter(Boolean).join('\n\n'),
    buttons:['取消连接', known ? '已核实更换，更新指纹' : '已核实，信任并连接'], defaultId:0, cancelId:0, noLink:true,
  });
  if (response !== 1) return false;
  const latest = readSettings(file);
  if (latest[id] !== known && latest[id] !== fingerprint) return false;
  latest[id] = fingerprint;
  atomicWrite(file, JSON.stringify(latest, null, 2) + '\n');
  return true;
}

async function configWithSecretsForUse(input) {
  const stored = readSettings(configPath());
  const previous = publicConfig(stored);
  const cfg = publicConfig(input || stored);
  const key = cfg.authMethod === 'key' ? 'passphrase' : 'password';
  const old = stored[key + 'Stored'];
  let secret = typeof input?.[key] === 'string' ? input[key] : '';
  if (!secret && sameAccount(cfg, previous, key)) {
    secret = sessionSecrets[key];
    if (old) {
      try {
        const data = Buffer.from(old.data, 'base64');
        if (old.scheme === 'plain') secret = data.toString();
        else if (old.scheme === 'safeStorage' && await secretState()) secret = (await safeStorage.decryptStringAsync(data)).result;
      } catch { secret = null; }
      if (!secret) throw new Error('已保存的凭据无法读取，请重新填写密码或私钥口令。');
    }
  }
  return { ...cfg, [key]:secret || '', verifyHost };
}

function imagesDir() {
  return path.join(workspaceSiteDir(), 'assets', 'images');
}

function bufferFromPayload(value) {
  let buf = value;
  if (buf instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(buf));
  else if (ArrayBuffer.isView(buf)) buf = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  return Buffer.isBuffer(buf) ? buf : null;
}

async function saveImage(payload) {
  const baseName = payload && payload.baseName;
  if (typeof baseName !== 'string' || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(baseName)) {
    throw new Error('图片文件名标识无效。');
  }
  const buf = bufferFromPayload(payload.buffer);
  if (!buf) throw new Error('没有收到图片数据。');
  if (buf.length < 32) throw new Error('图片数据为空或损坏。');
  if (buf.length > 30 * 1024 * 1024) throw new Error('处理后的图片过大（超过 30 MB），请换一张照片。');
  if (buf.slice(0, 4).toString('ascii') !== 'RIFF' || buf.slice(8, 12).toString('ascii') !== 'WEBP') {
    throw new Error('图片格式不是 WebP，无法保存。');
  }
  fs.mkdirSync(imagesDir(), { recursive: true });
  const rand = crypto.randomBytes(2).toString('hex');
  const name = `${baseName}-${Date.now().toString(36)}${rand}.webp`;
  atomicWrite(path.join(imagesDir(), name), buf);
  return { path: `assets/images/${name}`, name, bytes: buf.length };
}

/* HEIC/HEIF 照片在 Chromium 中不能直接解码；先转成 JPEG 再交给裁剪器。
   heic-convert 是纯 JS（libheif WASM），Windows / macOS 行为一致。 */
async function convertHeic(payload) {
  const input = bufferFromPayload(payload && payload.buffer);
  if (!input) throw new Error('没有收到 HEIC 照片数据。');
  if (input.length < 16) throw new Error('HEIC 照片数据为空或损坏。');
  if (input.length > 80 * 1024 * 1024) throw new Error('照片文件超过 80 MB，请先压缩或导出为 JPG 后再选择。');
  let convert;
  try {
    convert = require('heic-convert');
  } catch (err) {
    logError('heic-require', err);
    throw new Error('当前版本缺少 HEIC 转换组件，请先把照片导出为 JPG 再选择。');
  }
  let out;
  try {
    out = await convert({ buffer: input, format: 'JPEG', quality: 0.92 });
  } catch (err) {
    logError('heic-convert', err);
    throw new Error('无法读取这张 HEIC/HEIF 照片。请尝试在相册或手机中导出为 JPG 后再选择。');
  }
  if (!out || out.length < 1000 || out[0] !== 0xff || out[1] !== 0xd8) {
    throw new Error('HEIC 照片转换失败，请尝试导出为 JPG 后再选择。');
  }
  return {
    buffer: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength),
    bytes: out.length,
  };
}

function imageFile(relPath) {
  if (!validImage(relPath)) throw new Error('图片路径无效。');
  const file = path.join(workspaceSiteDir(), relPath);
  if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== path.join(fs.realpathSync(imagesDir()), path.basename(file))) {
    throw new Error('请选择工作区内的普通图片文件。');
  }
  return file;
}

async function readImage(relPath) {
  const data = await fs.promises.readFile(imageFile(relPath));
  const type = mime[path.extname(relPath)];
  return { dataUrl: `data:${type};base64,${data.toString('base64')}`, bytes: data.length };
}

// 本地预览服务器
// 编辑画布需要读草稿，浏览器和手机只允许访问当前公开快照。
const randomPath = () => '/' + crypto.randomBytes(24).toString('hex') + '/';
let previewPath = randomPath(), editorPath = randomPath(), visitor;
function resetPreview() {
  previewPath = randomPath();
  editorPath = randomPath();
  visitor = null;
  if (mobilePreviewWindow && !mobilePreviewWindow.isDestroyed()) mobilePreviewWindow.destroy();
}
function visitorSite() {
  const {ino, mtimeNs, size} = fs.statSync(contentPath(), {bigint:true});
  const stamp = [ino,mtimeNs,size].join('-');
  if (visitor?.stamp !== stamp) {
    const data = publicContent(readContent());
    visitor = {stamp, data, images:new Set(imagePaths(data))};
  }
  return visitor;
}
const mime = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.svg':'image/svg+xml', '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.woff2':'font/woff2',
};

function previewRequest(req, res) {
  const end = code => { res.writeHead(code); res.end(); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
  const editing = req.url.startsWith(editorPath);
  if (req.headers.host !== '127.0.0.1:' + req.socket.localPort || !(editing || req.url.startsWith(previewPath))) return end(404);
  const rel = req.url.slice(previewPath.length).split('?')[0] || 'index.html';
  const ext = path.extname(rel);
  if (!mime[ext] || !/^(?:(?:assets\/images|art|fonts)\/)?[\w-]+\.[a-z0-9]+$/.test(rel)) return end(404);
  try {
    const site = templateSiteDir();
    let body;
    if (editing && rel === '__designer.html') {
      body = fs.readFileSync(path.join(site, 'index.html'), 'utf8')
        .replace('<script src="content.js">', '<script src="__designer.js"></script><script src="content.js">');
    } else if (editing && rel === '__designer.js') {
      body = fs.readFileSync(path.join(__dirname, 'renderer', 'preview.js'));
    } else if (rel === 'content.js') {
      body = serializeContent(editing ? readContent() : visitorSite().data);
    } else if (validImage(rel)) {
      if (!editing && !visitorSite().images.has(rel) && !/^assets\/images\/placeholder-(cover|gallery)\.webp$/.test(rel)) return end(404);
      body = fs.readFileSync(imageFile(rel));
    } else {
      body = fs.readFileSync(path.join(site, rel));
    }
    res.writeHead(200, {
      'Content-Type':mime[ext], 'Content-Length':Buffer.byteLength(body), 'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'Cross-Origin-Resource-Policy':'same-origin',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors file:",
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return end(404);
    logError('preview', err);
    end(500);
  }
}

async function startPreviewServer(editing = false) {
  previewUrl ??= new Promise((resolve, reject) => {
    previewServer = http.createServer(previewRequest);
    previewServer.on('error', err => {
      previewUrl = null;
      reject(new Error('无法启动本地预览服务：' + err.message));
    });
    previewServer.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${previewServer.address().port}`));
  });
  return await previewUrl + (editing ? editorPath : previewPath);
}

async function openMobilePreview() {
  const base = await startPreviewServer();
  const url = `${base}?preview=mobile-${Date.now()}`;
  if (mobilePreviewWindow && !mobilePreviewWindow.isDestroyed()) {
    await mobilePreviewWindow.loadURL(url);
    if (mobilePreviewWindow.isMinimized()) mobilePreviewWindow.restore();
    mobilePreviewWindow.show();
    mobilePreviewWindow.focus();
    return { url, reused: true };
  }
  mobilePreviewWindow = new BrowserWindow({
    width: 390,
    height: 844,
    useContentSize: true,
    minWidth: 320,
    minHeight: 480,
    parent: mainWindow || undefined,
    title: `手机宽度预览 · ${APP_TITLE}`,
    backgroundColor: '#0d0b0a',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mobilePreviewWindow.on('page-title-updated', event => event.preventDefault());
  if (mobilePreviewWindow.setMenuBarVisibility) mobilePreviewWindow.setMenuBarVisibility(false);
  mobilePreviewWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mobilePreviewWindow.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(base)) event.preventDefault();
  });
  mobilePreviewWindow.on('closed', () => { mobilePreviewWindow = null; });
  await mobilePreviewWindow.loadURL(url);
  return { url, reused: false };
}

// 导出 ZIP
async function exportZip() {
  const stamp = dateStamp();
  const defaultPath = path.join(app.getPath('documents'), `${APP_TITLE}-网站-${stamp}.zip`);
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出网站 ZIP',
    defaultPath,
    buttonLabel: '导出',
    filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  let filePath = result.filePath;
  if (!/\.zip$/i.test(filePath)) filePath += '.zip';
  return withPublicSite(workspaceSiteDir(), readContent(), serializeContent, (siteDir) => {
    const files = deploy.listSiteFiles(siteDir);
    if (!files.length) throw new Error('站点目录是空的，没有可导出的内容。');
    const zip = new AdmZip();
    let bytes = 0;
    for (const file of files) {
      const dir = path.posix.dirname(file.rel);
      zip.addLocalFile(file.abs, dir === '.' ? '' : dir, path.posix.basename(file.rel));
      bytes += file.size;
    }
    const archive = zip.toBuffer();
    if (!archive.length) throw new Error('未能生成 ZIP，请检查保存位置。');
    atomicWrite(filePath, archive);
    return { canceled: false, path: filePath, files: files.length, bytes, zipBytes: archive.length };
  });
}

// 窗口与 IPC
async function finishClose(reason) {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  if (!mainWindow) return;
  if (reason) {
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'warning', title: '还有未保存的修改', message: '关闭后可能丢失最近的修改。',
      detail: String(reason), buttons: ['返回编辑', '放弃修改并关闭'], defaultId: 0, cancelId: 0, noLink: true,
    }).catch(() => ({response: 0}));
    if (response !== 1) { closeRequested = false; return; }
  }
  allowClose = true;
  mainWindow?.close();
}

function createWindow() {
  const iconPath = path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  const {width, height} = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    width: Math.max(1040, Math.min(width, 1390)),
    height: Math.max(700, Math.min(height, 860)),
    minWidth: 1040,
    minHeight: 700,
    title: `${APP_TITLE} · 博客工作室`,
    backgroundColor: '#f4f2ee',
    show: false,
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow.on('page-title-updated', event => event.preventDefault());
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => { if (mainWindow) mainWindow.show(); });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (target !== editorUrl) event.preventDefault();
  });

  // 关闭前等待最后一次输入保存完成。校验失败或响应超时时由用户决定是否放弃。
  mainWindow.on('close', (event) => {
    if (allowClose) return;
    event.preventDefault();
    if (deploying) {
      dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: '正在发布',
        message: '正在向服务器发布网站，现在关闭会中断发布。',
        detail: '通常只需要再等几秒钟。建议等发布完成后再关闭软件。',
        buttons: ['继续发布', '仍然退出'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      }).then(({ response }) => {
        if (response === 1) {
          allowClose = true;
          if (mainWindow) mainWindow.close();
        }
      }).catch(() => {});
      return;
    }
    if (closeRequested) return;
    closeRequested = true;
    if (mainWindow) mainWindow.webContents.send('app:prepare-close');
    closeTimer = setTimeout(() => finishClose('保存时间较长，尚未确认最新内容是否写入。'), 10000);
  });

  mainWindow.on('closed', () => {
    aiRequest?.abort();
    if (mobilePreviewWindow && !mobilePreviewWindow.isDestroyed()) {
      try { mobilePreviewWindow.destroy(); } catch (_) { /* noop */ }
    }
    mobilePreviewWindow = null;
    mainWindow = null;
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: APP_TITLE,
      submenu: [
        { role: 'about', label: `关于 ${APP_TITLE}` },
        { type: 'separator' },
        { role: 'hide', label: '隐藏' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: `退出 ${APP_TITLE}` },
      ],
    }] : []),
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front', label: '前置全部窗口' }] : []),
        ...(!app.isPackaged ? [{ type: 'separator' }, { role: 'reload', label: '重新载入' }, { role: 'toggleDevTools', label: '开发者工具' }] : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const editorUrl = pathToFileURL(path.join(__dirname, 'renderer', 'index.html')).href;
function fromEditor(event) {
  return event.sender === mainWindow?.webContents && event.senderFrame === event.sender.mainFrame &&
    event.senderFrame?.url === editorUrl;
}

function registerIpc() {
  let transferring = false;
  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!fromEditor(event)) return {ok:false, error:'请在编辑器主窗口中操作。'};
      if (transferring && /^(project:|content:|image:save|ssh:deploy)/.test(channel)) {
        return {ok:false, error:'正在迁移工程，请稍后再试。'};
      }
      try {
        const result = await fn(...args);
        return isPlainObject(result) ? result : { ok: true, result };
      } catch (err) {
        if (err && err.isContentError) {
          return { ok: false, error: err.message, contentError: true };
        }
        return { ok: false, error: (err && err.message) || String(err) };
      }
    });
  };

  handle('app:info', () => ({
    appVersion: app.getVersion(),
    isPackaged: app.isPackaged,
    electron: process.versions.electron,
    platform: process.platform,
    arch: process.arch,
    workspace: workspaceSiteDir(),
    dataDir: userDataDir(),
    configPath: configPath(),
    secureStorage: encryptionAvailable,
  }));

  handle('app:preview', async () => {
    const url = await startPreviewServer();
    await shell.openExternal(url);
    return { url, opened: true };
  });

  handle('app:designer', async () => ({ url: await startPreviewServer(true) + '__designer.html' }));

  // 桥只开放选款。服务地址和模型从专用配置读取，页面不能随推荐请求覆盖它们。
  const ai = require('./ai-client').createAIClient({
    filename:path.join(userDataDir(),'ai-settings.json'), atomicWrite, safeStorage,
  });
  let recommend;
  const aiHandle = (name, fn) => handle('ai:' + name, async input => {
    try { return await fn(input); }
    catch (err) { return {ok:false,error:err?.userMessage || '暂时无法完成选款，请重试或手动选择。'}; }
  });
  for (const action of ['config','save','clear']) aiHandle(action, async input => {
    if (action !== 'config') aiRequest?.abort();
    return {ok:true,config:await ai[action](input)};
  });
  aiHandle('cancel', () => { aiRequest?.abort(); return {ok:true}; });
  aiHandle('recommend', async input => {
    if (aiRequest && !aiRequest.signal.aborted) return {ok:false,error:'正在推荐，请稍候。'};
    const controller = new AbortController();
    aiRequest = controller;
    try {
      recommend ??= require('./ai-graph').createRecommender(ai);
      const result = await recommend(input,controller.signal);
      controller.signal.throwIfAborted();
      return result;
    } catch (err) {
      if (controller.signal.aborted) return {ok:false,error:'已取消推荐。'};
      throw err;
    } finally {
      if (aiRequest === controller) aiRequest = null;
    }
  });

  handle('app:check-site', async () => {
    const {data, images} = visitorSite();
    const missing = [...images].filter(rel => { try { imageFile(rel); return false; } catch { return true; } });
    const widths = [390,1280].filter(w => Object.keys(data.design?.offsets[blogDesign.layoutKey(data.design, w === 390)] || {}).length);
    if (!widths.length) return {missing};
    return {missing, widths, data, url:await startPreviewServer(true) + '__designer.html'};
  });

  handle('app:preview-mobile', () => openMobilePreview());

  handle('app:export-zip', () => exportZip());

  const api = {backupName:BACKUP_NAME_RE, parseContentText, validateContent, serializeContent, projectKey, initWorkspace, atomicWrite};
  for (const action of ['export','import']) handle('project:' + action, async () => {
    if (deploying) throw new Error('请等待网站发布完成后再迁移工程。');
    transferring = true;
    const cancel = {ok:false, canceled:true};
    const filters = [{name:APP_TITLE + ' 工程', extensions:action === 'export' ? ['yeyu'] : ['yeyu','maozi']}];
    try {
      if (action === 'export') {
        const defaultPath = path.join(app.getPath('documents'), APP_TITLE + '-工程-' + dateStamp() + '.yeyu');
        const {canceled, filePath} = await dialog.showSaveDialog(mainWindow, {title:'导出完整工程', defaultPath, filters});
        if (canceled || !filePath) return cancel;
        const target = /\.yeyu$/i.test(filePath) ? filePath : filePath + '.yeyu';
        if (target !== filePath && fs.existsSync(target)) throw new Error('同名工程已存在，请另选文件名或明确选择要替换的 .yeyu 文件。');
        const stats = await workspace.pack(workspaceDir(), target, api);
        return {ok:true, canceled:false, path:target, ...stats};
      }
      const file = await dialog.showOpenDialog(mainWindow, {title:'导入完整工程', properties:['openFile'], filters});
      if (file.canceled || !file.filePaths[0]) return cancel;
      const result = await workspace.unpack(workspaceDir(), file.filePaths[0], api, async stats => {
        const {siteName, drafts, images, backups, missing} = stats;
        const {response} = await dialog.showMessageBox(mainWindow, {
          type:'warning', title:'导入完整工程', message:'用导入的工程替换当前所有草稿？',
          detail:[`站点「${siteName.replace(/[\r\n]/g, ' ')}」`, `${drafts} 份身份草稿 · ${images} 张图片（含归档） · ${backups} 份历史备份`,
            missing && `有 ${missing} 张引用图片未随工程保存。\n`,
            '当前工作区将完整保留在数据文件夹中。服务器设置和线上网站保持不变。'].filter(Boolean).join('\n'),
          buttons:['取消', '保留旧工程并导入'], defaultId:0, cancelId:0, noLink:true,
        });
        return response === 1;
      });
      if (result.ok) resetPreview();
      return result;
    } finally { transferring = false; }
  });

  handle('app:open-data-folder', async () => {
    const errMsg = await shell.openPath(workspaceDir());
    if (errMsg) throw new Error('无法打开数据文件夹：' + errMsg);
    return { path: workspaceDir() };
  });

  handle('app:open-external', async (url) => {
    if (typeof url !== 'string' || !/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('网址格式无效。');
    await shell.openExternal(url);
    return { url };
  });

  handle('dialog:choose-key', async () => {
    const sshDir = path.join(app.getPath('home'), '.ssh');
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 SSH 私钥文件',
      defaultPath: fs.existsSync(sshDir) ? sshDir : app.getPath('home'),
      properties: ['openFile', 'showHiddenFiles'],
      buttonLabel: '选择',
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true, path: '' };
    return { canceled: false, path: result.filePaths[0] };
  });

  handle('content:load', () => {
    try {
      const content = readContent();
      const welcome = firstLaunch;
      firstLaunch = false;
      return { content, welcome, workspace: workspaceSiteDir() };
    } catch (err) {
      if (err.isContentError || err.code === 'ENOENT') {
        const missing = err.code === 'ENOENT';
        let hasPreviousBackup = false;
        try {
          readContentFile(path.join(backupsDir(), 'content.previous.js'));
          hasPreviousBackup = true;
        } catch (_) { /* 不提供已损坏的快捷恢复项 */ }
        return {
          ok: false,
          contentError: true,
          code: missing ? 'CONTENT_MISSING' : 'CONTENT_INVALID',
          error: missing ? '找不到当前草稿。请从本机备份或其他草稿中选择一份继续编辑。' : err.message,
          hasPreviousBackup,
        };
      }
      throw err;
    }
  });

  // 每个职业保留独立草稿，四款图文外观共用同一篇博客。草稿不会进入网站目录。
  handle('content:project', (theme, initial) => {
    const known = [...blogDesign.jobs, ...Object.keys(blogDesign.themes)];
    if (!known.includes(theme)) throw new Error('未识别的模板。');
    const current = readContent();
    const from = projectKey(current.design?.theme);
    const to = projectKey(theme);
    if (from === to) throw new Error('已在当前项目中。');
    const target = projectFile(to);
    const next = fs.existsSync(target) ? readContentFile(target) : validateContent(initial);
    if (projectKey(next.design?.theme) !== to) throw new Error('草稿与所选模板不匹配。');
    next.design = blogDesign.create(next.design);
    if (next.design.theme !== theme) {
      next.design.accent = '';
      if (to === 'classic') next.design.look = 'auto';
    }
    next.design.theme = theme;
    atomicWrite(projectFile(from), serializeContent(current));
    const images = restoreArchivedImages(next);
    writeContent(next);
    return {content: next, missing: images.missing.length};
  });

  handle('content:save', (content) => {
    const cleaned = writeContent(content);
    return { savedAt: Date.now(), cleaned };
  });

  handle('content:list-backups', (includeDrafts) => ({
    backups: listBackups(includeDrafts === true),
    archiveDir: imageArchiveDir(),
    archiveCount: fs.existsSync(imageArchiveDir()) ? fs.readdirSync(imageArchiveDir()).length : 0,
  }));

  handle('content:snapshot', () => ({ backup: createSnapshot() }));

  handle('content:restore-backup', (name) => restoreBackup(name));

  handle('content:recover', (kind) => {
    if (kind !== 'previous') throw new Error('不支持的恢复方式。');
    return { ...restoreBackup('content.previous.js', 'recover'), message: '已恢复上一次保存的内容。' };
  });

  handle('content:reset', () => {
    const template = readContentFile(path.join(templateSiteDir(), 'content.js'));
    preserveBeforeRestore(template, 'reset');
    // 还原因模板引用、但此前被清理掉的原图（不覆盖仍然存在的同名用户图片）
    const tplImages = path.join(templateSiteDir(), 'assets', 'images');
    fs.mkdirSync(imagesDir(), { recursive: true });
    if (fs.existsSync(tplImages)) {
      for (const name of fs.readdirSync(tplImages)) {
        const src = path.join(tplImages, name);
        const dest = path.join(imagesDir(), name);
        if (!fs.existsSync(dest) && fs.statSync(src).isFile()) {
          try { fs.copyFileSync(src, dest); } catch (err) { logError('reset-copy-image', err); }
        }
      }
    }
    atomicWrite(contentPath(), serializeContent(template));
    try { cleanupUnusedImages(template); } catch (err) { logError('cleanup-reset', err); }
    return { content: template, message: '已恢复为初始示例内容。' };
  });

  handle('image:read', (relPath) => readImage(relPath));

  handle('image:save', (payload) => saveImage(payload));

  handle('image:convert-heic', (payload) => convertHeic(payload));

  handle('config:load', () => ({ config: configPublicSummary() }));

  handle('config:save', async cfg => {
    const config = await saveConfig(cfg);
    return { config, saved:config };
  });
  handle('config:clear-secrets', async () => ({ config:await saveConfig({clearPassword:true, clearPassphrase:true}) }));
  handle('ssh:test', async cfg => deploy.testConnection(await configWithSecretsForUse(cfg)));
  handle('deploy:list-releases', async () => deploy.listReleases(await configWithSecretsForUse()));
  handle('deploy:rollback', async name => deploy.rollbackRelease(await configWithSecretsForUse(), name));

  handle('ssh:deploy', async (cfg) => {
    if (deploying) return { ok: false, error: '上一次发布还没有结束，请稍等片刻。' };
    deploying = true;
    try {
      const resolved = await configWithSecretsForUse(cfg);
      return await withPublicSite(workspaceSiteDir(), readContent(), serializeContent, (siteDir) =>
        deploy.deploy(resolved, siteDir, {
          onProgress: (payload) => {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('deploy:progress', payload);
          },
        })
      );
    } catch (err) {
      return {
        ok: false,
        error: (err && err.message) || '发布失败。',
        stage: err && err.stage,
        online: Boolean(err && err.online),
      };
    } finally {
      deploying = false;
    }
  });
}

// 生命周期
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setName(APP_TITLE);
    try {
      firstLaunch = initWorkspace();
    } catch (err) {
      logError('init-workspace', err);
      dialog.showErrorBox('无法初始化数据文件夹', `${(err && err.message) || err}\n\n请确认磁盘有写入权限后重新打开软件。`);
      return app.quit();
    }
    buildMenu();
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  ipcMain.on('app:close-ready', (event, reason) => {
    if (fromEditor(event) && closeTimer) finishClose(reason);
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('will-quit', () => {
    try { if (previewServer) previewServer.close(); } catch (_) { /* noop */ }
  });
}
