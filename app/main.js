/* 页屿 Yeyu · 桌面博客编辑器 — Electron 主进程 */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, screen, safeStorage, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('node:url');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const deploy = require('./deploy');
const workspace = require('./workspace');
const { createAIClient, encryptionReady } = require('./ai-client');
const blogDesign = require('./site/design');
const { withPublicSite, imagePaths, publicContent } = require('./public-site');

const APP_TITLE = require('./package.json').productName;
const IMAGE_PATH_RE = /^assets\/images\/[a-z0-9][a-z0-9-]*\.(webp|png|jpg|jpeg)$/;

// macOS 和 Linux 在 ready 之前用应用名初始化系统加密存储，升级时沿用原来的存储标识。
const profile = workspace.profile(app.getPath('appData'), app.isPackaged, process.env.MAOZI_USER_DATA);
app.setName(process.platform === 'win32' ? APP_TITLE : profile.storageName);
app.setPath('userData', profile.dir);

let mainWindow, mobilePreviewWindow, previewServer, previewUrl, firstLaunch, closeTimer, aiRequest;
let allowClose = false, closeRequested = false, deploying = false;

const userDataDir = app.getPath('userData');
const workspaceDir = path.join(userDataDir, 'workspace');
const siteDir = path.join(workspaceDir, 'site');
const contentPath = path.join(siteDir, 'content.js');
const imagesDir = path.join(siteDir, 'assets', 'images');
const backupsDir = path.join(workspaceDir, 'backups');
const previousPath = path.join(backupsDir, 'content.previous.js');
const imageArchiveDir = path.join(workspaceDir, 'image-archive');
const configPath = path.join(userDataDir, 'config.json');
const templateSiteDir = path.join(app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : __dirname, 'site');
const logError = (label, err) => console.error(`[${label}]`, err?.stack || err);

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

const dateStamp = () => deploy.stamp().slice(0,8);

// 内容校验与读写
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

const contentError = message => Object.assign(new Error(message), {isContentError:true});
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// 在加载时展开字段定义，读取历史版本和批量导入时复用。
const checks = Object.fromEntries(Object.entries(blogDesign.limits).map(([type, fields]) => [type,Object.entries(fields)]));
function checkFields(obj, type, label, required, picture) {
  if (!isPlainObject(obj)) throw contentError(`${label} 内容缺失或格式不正确。`);
  for (const [key, max] of checks[type]) {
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

// 只接受 JSON 赋值，不执行用户导入的脚本。
function parseContentText(text) {
  const source = String(text || '').trim().replace(/^\/\*[\s\S]*?\*\/\s*/, '');
  const prefix = /^window\.MAOZI_CONTENT\s*=\s*/.exec(source);
  if (!prefix) throw contentError('内容文件缺少 window.MAOZI_CONTENT = 开头，无法读取。');
  let parsed;
  try { parsed = JSON.parse(source.slice(prefix[0].length).replace(/;$/, '').trimEnd()); }
  catch { throw contentError('内容文件不是有效的 JSON，可能被手动改坏了。'); }
  return validateContent(parsed);
}

function serializeContent(content) {
  return CONTENT_PREFIX + 'window.MAOZI_CONTENT = ' + JSON.stringify(content, null, 2) + ';\n';
}

const readContent = (file = contentPath) => parseContentText(fs.readFileSync(file, 'utf8'));

function writeContent(content, { backup = true } = {}) {
  const text = serializeContent(validateContent(content));
  if (backup && fs.existsSync(contentPath)) {
    const previous = fs.readFileSync(contentPath, 'utf8');
    if (previous === text) return []; // 重复保存不能轮掉最后一份有变化的备份
    parseContentText(previous);
    atomicWrite(previousPath, previous);
    const daily = path.join(backupsDir, `content-${dateStamp()}.js`);
    if (!fs.existsSync(daily)) {
      atomicWrite(daily, previous);
      trimBackupPattern(/^content-\d{8}\.js$/, 14);
    }
  }
  atomicWrite(contentPath, text);
  try { return cleanupUnusedImages(content); }
  catch (err) { logError('cleanup-images', err); return []; }
}

function trimBackupPattern(regex, keep) {
  try {
    // 不同操作的自动备份按文件名末尾的时间戳排序。
    const files = fs.readdirSync(backupsDir).filter(f => regex.test(f));
    if (files.length <= keep) return;
    const ordered = files.map(name => ({name, stamp:Number(name.match(/-(\d{13})\.js$/)?.[1]) || 0}))
      .sort((a, b) => a.stamp - b.stamp || a.name.localeCompare(b.name));
    for (const {name} of ordered.slice(0, -keep)) {
      try { fs.unlinkSync(path.join(backupsDir, name)); } catch { /* 保留无法删除的版本 */ }
    }
  } catch (_) { /* noop */ }
}

// 限定为实际图片槽位，普通文字即使像文件名也不决定归档和发布。
const referencedNames = content => new Set(imagePaths(content).map(rel => path.posix.basename(rel)));

function cleanupUnusedImages(content) {
  // 旧图移到归档，恢复历史时仍能找回。
  if (!fs.existsSync(imagesDir)) return [];
  const refs = referencedNames(content), moved = [];
  for (const name of fs.readdirSync(imagesDir)) {
    if (refs.has(name) || /^(placeholder-|\.)/.test(name) || !/\.(webp|png|jpe?g|avif|gif)$/i.test(name)) continue;
    try {
      if (!moved.length) fs.mkdirSync(imageArchiveDir, { recursive:true });
      fs.renameSync(path.join(imagesDir,name), path.join(imageArchiveDir,name));
      moved.push(name);
    } catch (err) { logError('cleanup-file', err); }
  }
  return moved;
}

// 恢复历史或示例内容时，仅补齐本地缺失的图片，保留已有的同名用户图片。
function restoreImages(names, source = imageArchiveDir) {
  fs.mkdirSync(imagesDir, {recursive:true});
  const restored = [], missing = [];
  for (const name of names) {
    const dest = path.join(imagesDir, name);
    if (fs.existsSync(dest)) continue;
    try {
      fs.copyFileSync(path.join(source, name), dest, fs.constants.COPYFILE_EXCL);
      restored.push(name);
    } catch (err) {
      if (err.code !== 'ENOENT') logError('restore-image', err);
      if (err.code !== 'EEXIST') missing.push(name);
    }
  }
  return {restoredImages:restored, missingImages:missing};
}

// 本地备份、历史版本恢复
const BACKUP_NAME_RE = /^(content\.previous\.js|content-\d{8}\.js|manual-\d{8}-\d{6}-\d{3}\.js|content-before-(?:recover|reset|restore)-\d+\.js)$/;

const projectKey = theme => blogDesign.jobs.includes(theme) ? theme : 'classic';
const projectFile = key => path.join(workspaceDir, 'projects', key + '.js');
// 只允许从内置身份清单获取草稿路径。
const drafts = new Map(['classic', ...blogDesign.jobs].map(key => ['draft-' + key, projectFile(key)]));
const beforeActions = {recover:'恢复上一次保存前自动保留', reset:'重置前自动保留', restore:'恢复内容前自动保留'};
function backupInfo(name, savedAt, {works, notes, hero, site}) {
  const info = {name, savedAt, works:works.length, notes:notes.length, title:hero.titleCn || site.name || ''};
  if (drafts.has(name)) return {...info, kind:'draft', label:'切换前保存的草稿'};
  if (name === 'content.previous.js') return {...info, kind:'previous', label:'上一次保存前的内容'};
  if (name.startsWith('content-') && !name.startsWith('content-before-')) {
    const date = name.slice(8,16).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
    return {...info, kind:'daily', label:'每日备份 ' + date};
  }
  const action = beforeActions[name.split('-')[2]];
  const time = deploy.releaseLabel(deploy.stamp(new Date(savedAt)));
  return {...info, kind:action ? 'before' : 'manual', label:(action || '手动备份') + ' ' + time};
}

function listBackups(includeDrafts = false) {
  const files = includeDrafts ? new Map(drafts) : new Map();
  if (fs.existsSync(backupsDir)) {
    for (const name of fs.readdirSync(backupsDir)) if (BACKUP_NAME_RE.test(name)) files.set(name, path.join(backupsDir, name));
  }
  // 先按时间排序。普通历史记录只需解析最近 30 个有效文件。
  const records = [], list = [];
  for (const [name, file] of files) {
    try {
      const stat = fs.statSync(file);
      if (stat.isFile()) records.push({name, file, stat});
    } catch { /* 跳过已删除或不可读文件 */ }
  }
  for (const {name, file, stat} of records.sort((a,b) => b.stat.mtimeMs - a.stat.mtimeMs)) {
    try {
      const content = readContent(file), {design, site} = content;
      list.push({
        ...backupInfo(name, stat.mtimeMs, content), bytes:stat.size, siteName:site.name || '',
        role:design?.profile ? design.theme : '',
        entries:design?.profile?.blocks.reduce((n, block) => n + block.items.length, 0) || 0,
      });
      if (!includeDrafts && list.length === 30) break;
    } catch { /* 损坏的备份不能作为恢复选项 */ }
  }
  return list;
}

function createSnapshot() {
  const content = readContent(), now = new Date();
  const name = `manual-${deploy.stamp(now)}-${String(now.getMilliseconds()).padStart(3, '0')}.js`;
  atomicWrite(path.join(backupsDir, name), serializeContent(content));
  trimBackupPattern(/^manual-/, 20);
  return backupInfo(name, now.getTime(), content);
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
    let stamp = Date.now();
    const target = () => path.join(backupsDir, `content-before-${action}-${stamp}.js`);
    while (fs.existsSync(target())) stamp++;
    atomicWrite(target(), text);
    return text;
  }

  const text = preserve(contentPath);
  let current;
  try { if (text) current = parseContentText(text); }
  catch (err) { if (!err.isContentError) throw err; }
  // 缺失或损坏时下一次正常保存将轮换 previous，先额外保留原备份。
  if (!current) preserve(previousPath);
  const from = current && projectKey(current.design?.theme);
  if (from !== nextKey) {
    preserve(projectFile(nextKey));
    if (current) atomicWrite(projectFile(from), serializeContent(current));
  }
  trimBackupPattern(/^content-before-/, 12);
}

function restoreBackup(name, action = 'restore') {
  const draft = drafts.get(name);
  if (!draft && (typeof name !== 'string' || !BACKUP_NAME_RE.test(name))) {
    throw new Error('备份文件名称无效，无法恢复。');
  }
  const file = draft || path.join(backupsDir, name);
  if (!fs.existsSync(file)) throw new Error('找不到这个备份文件，可能已被移动或删除。');
  const restored = readContent(file);
  preserveBeforeRestore(restored, action, file);
  const images = restoreImages(referencedNames(restored));
  writeContent(restored, {backup:false});
  return {content:restored, ...images, name, message:'已恢复到所选的历史版本。'};
}

// 工作区初始化
// 导入时只在暂存区重建内置文件。正常启动则先处理上次中断的迁移。
function initWorkspace(root = workspaceDir) {
  if (root === workspaceDir) workspace.recover(root);
  if (fs.lstatSync(root, {throwIfNoEntry:false})?.isSymbolicLink()) throw new Error('工作区不能使用符号链接。');
  const src = templateSiteDir, dest = path.join(root, 'site');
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
  encryptionAvailable = await encryptionReady(safeStorage);
  return encryptionAvailable;
}

function publicConfig(stored = readSettings(configPath)) {
  const str = key => typeof stored[key] === 'string' ? stored[key] : '';
  return {
    host:str('host'), port:stored.port ?? 22, username:str('username'),
    authMethod:stored.authMethod === 'key' ? 'key' : 'password',
    privateKeyPath:str('privateKeyPath'), remoteDir:str('remoteDir') || '/var/www/yeyu-blog', siteUrl:str('siteUrl'),
  };
}

function configPublicSummary(stored = readSettings(configPath)) {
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
  const stored = readSettings(configPath), previous = publicConfig(stored);
  const next = {...previous}, pending = {};
  for (const [key, max] of Object.entries({host:260, username:64, privateKeyPath:500, remoteDir:300, siteUrl:300})) {
    const value = input[key];
    if (value === undefined) continue;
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
  atomicWrite(configPath, JSON.stringify(next, null, 2) + '\n');
  sessionSecrets = pending;
  return configPublicSummary(next);
}

async function verifyHost({host, port, fingerprint}) {
  const file = path.join(userDataDir, 'ssh-hosts.json');
  const id = `[${host.toLowerCase()}]:${port}`;
  const known = readSettings(file)[id];
  if (known === fingerprint) return true;
  const approved = await confirm('核对 SSH 服务器身份', known ? '服务器指纹已改变，请先联系管理员。' : '首次连接，请先核对服务器指纹。',
    [id, known && '原指纹  ' + known, '新指纹  ' + fingerprint,
      '请通过服务器控制台或管理员独立确认。无法核实时请取消连接。'].filter(Boolean).join('\n\n'),
    ['取消连接', known ? '已核实更换，更新指纹' : '已核实，信任并连接']);
  if (!approved) return false;
  const latest = readSettings(file);
  if (latest[id] !== known && latest[id] !== fingerprint) return false;
  latest[id] = fingerprint;
  atomicWrite(file, JSON.stringify(latest, null, 2) + '\n');
  return true;
}

async function configWithSecretsForUse(input) {
  const stored = readSettings(configPath), previous = publicConfig(stored);
  const cfg = input ? publicConfig(input) : previous;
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

// IPC 已复制二进制数据。主进程只建立 Buffer 视图，避免对整张照片再次复制。
function imageBuffer(input, heic = false) {
  const source = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  const label = heic ? ' HEIC 照片' : '图片';
  if (!ArrayBuffer.isView(source)) throw new Error('没有收到' + label + '数据。');
  if (source.byteLength < (heic ? 16 : 32)) throw new Error(label.trim() + '数据为空或损坏。');
  if (source.byteLength > (heic ? 80 : 30) * 1024 ** 2)
    throw new Error(heic ? '照片文件超过 80 MB，请先压缩或导出为 JPG 后再选择。' : '处理后的图片过大（超过 30 MB），请换一张照片。');
  return Buffer.from(source.buffer, source.byteOffset, source.byteLength);
}

function saveImage(payload) {
  const baseName = payload?.baseName;
  if (typeof baseName !== 'string' || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(baseName)) throw new Error('图片文件名标识无效。');
  const buf = imageBuffer(payload.buffer);
  if (buf.slice(0, 4).toString('ascii') !== 'RIFF' || buf.slice(8, 12).toString('ascii') !== 'WEBP') {
    throw new Error('图片格式不是 WebP，无法保存。');
  }
  const rand = crypto.randomBytes(2).toString('hex');
  const name = `${baseName}-${Date.now().toString(36)}${rand}.webp`;
  atomicWrite(path.join(imagesDir, name), buf);
  return { path: `assets/images/${name}`, name, bytes: buf.length };
}

/* HEIC/HEIF 照片在 Chromium 中不能直接解码；先转成 JPEG 再交给裁剪器。
   heic-convert 是纯 JS（libheif WASM），Windows / macOS 行为一致。 */
async function convertHeic(payload) {
  const input = imageBuffer(payload?.buffer, true);
  let convert, out;
  try {
    convert = require('heic-convert');
    out = await convert({buffer:input, format:'JPEG', quality:0.92});
  } catch (err) {
    logError(convert ? 'heic-convert' : 'heic-require', err);
    throw new Error(convert ? '无法读取这张 HEIC/HEIF 照片。请尝试在相册或手机中导出为 JPG 后再选择。'
      : '当前版本缺少 HEIC 转换组件，请先把照片导出为 JPG 再选择。');
  }
  if (!out || out.length < 1000 || out[0] !== 0xff || out[1] !== 0xd8)
    throw new Error('HEIC 照片转换失败，请尝试导出为 JPG 后再选择。');
  return {
    buffer: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength),
    bytes: out.length,
  };
}

function imageFile(relPath) {
  if (!validImage(relPath)) throw new Error('图片路径无效。');
  const file = path.join(siteDir, relPath);
  if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== path.join(fs.realpathSync(imagesDir), path.basename(file))) {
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
  const {ino, mtimeNs, size} = fs.statSync(contentPath, {bigint:true});
  const stamp = [ino,mtimeNs,size].join('-');
  if (visitor?.stamp !== stamp) {
    const data = publicContent(readContent());
    visitor = {stamp, data, images:new Set(imagePaths(data)), script:serializeContent(data)};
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
    const site = templateSiteDir;
    let body;
    if (editing && rel === '__designer.html') {
      body = fs.readFileSync(path.join(site, 'index.html'), 'utf8')
        .replace('<script src="content.js">', '<script src="__designer.js"></script><script src="content.js">');
    } else if (editing && rel === '__designer.js') {
      body = fs.readFileSync(path.join(__dirname, 'renderer', 'preview.js'));
    } else if (rel === 'content.js') {
      body = editing ? serializeContent(readContent()) : visitorSite().script;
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

function focusWindow(win) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// 两种窗口共用隔离策略，只有编辑器主窗口加载 IPC 桥。
function newWindow(options, allows, preload) {
  const win = new BrowserWindow({
    ...options, autoHideMenuBar:true,
    webPreferences:{contextIsolation:true, nodeIntegration:false, sandbox:true, webSecurity:true, spellcheck:false, preload},
  });
  win.on('page-title-updated', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate', (event, target) => { if (!allows(target)) event.preventDefault(); });
  return win;
}

async function openMobilePreview() {
  const base = await startPreviewServer(), url = `${base}?preview=mobile-${Date.now()}`;
  const reused = !!mobilePreviewWindow && !mobilePreviewWindow.isDestroyed();
  if (!reused) {
    mobilePreviewWindow = newWindow({
      width:390, height:844, useContentSize:true, minWidth:320, minHeight:480, parent:mainWindow,
      title:`手机宽度预览 · ${APP_TITLE}`, backgroundColor:'#0d0b0a',
    }, target => target.startsWith(base));
    mobilePreviewWindow.setMenuBarVisibility?.(false);
    mobilePreviewWindow.on('closed', () => { mobilePreviewWindow = null; });
  }
  await mobilePreviewWindow.loadURL(url);
  if (reused) focusWindow(mobilePreviewWindow);
  return {url, reused};
}

async function exportTarget(title, label, extension, filters) {
  const defaultPath = path.join(app.getPath('documents'), `${APP_TITLE}-${label}-${dateStamp()}.${extension}`);
  const {canceled, filePath} = await dialog.showSaveDialog(mainWindow, {title, defaultPath, buttonLabel:'导出', filters});
  if (canceled || !filePath) return;
  if (filePath.toLowerCase().endsWith('.' + extension)) return filePath;
  const target = filePath + '.' + extension;
  if (extension === 'yeyu' && fs.existsSync(target)) throw new Error('同名工程已存在，请另选文件名或明确选择要替换的 .yeyu 文件。');
  return target;
}

const withSnapshot = use => withPublicSite(siteDir, readContent(), serializeContent, use);
async function exportZip() {
  const filePath = await exportTarget('导出网站 ZIP', '网站', 'zip', [{name:'ZIP 压缩包', extensions:['zip']}]);
  if (!filePath) return {canceled:true};
  return withSnapshot(dir => {
    const files = deploy.listSiteFiles(dir);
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
async function confirm(title, message, detail, buttons) {
  const {response} = await dialog.showMessageBox(mainWindow, {
    type:'warning', title, message, detail, buttons, defaultId:0, cancelId:0, noLink:true,
  });
  return response === 1;
}

async function finishClose(reason, duringDeploy = false) {
  clearTimeout(closeTimer);
  closeTimer = null;
  if (!mainWindow) return;
  if (reason) {
    const question = duringDeploy
      ? confirm('正在发布', '正在向服务器发布网站，现在关闭会中断发布。', reason, ['继续发布','仍然退出'])
      : confirm('还有未保存的修改', '关闭后可能丢失最近的修改。', String(reason), ['返回编辑','放弃修改并关闭']);
    if (!await question.catch(() => false)) { closeRequested = false; return; }
  }
  allowClose = true;
  mainWindow?.close();
}

function createWindow() {
  const icon = path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  const {width, height} = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = newWindow({
    width:Math.max(1040, Math.min(width, 1390)), height:Math.max(700, Math.min(height, 860)),
    minWidth:1040, minHeight:700, title:`${APP_TITLE} · 博客工作室`, backgroundColor:'#f4f2ee',
    show:false, icon:fs.existsSync(icon) ? icon : undefined,
  }, target => target === editorUrl, path.join(__dirname, 'preload.js'));
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  // 等待最后一次输入保存完成，超时或保存失败时由用户决定是否放弃。
  mainWindow.on('close', event => {
    if (allowClose) return;
    event.preventDefault();
    if (closeRequested) return;
    closeRequested = true;
    if (deploying) return finishClose('通常只需要再等几秒钟。建议等发布完成后再关闭软件。', true);
    mainWindow.webContents.send('app:prepare-close');
    closeTimer = setTimeout(() => finishClose('保存时间较长，尚未确认最新内容是否写入。'), 10000);
  });
  mainWindow.on('closed', () => {
    aiRequest?.abort();
    if (mobilePreviewWindow && !mobilePreviewWindow.isDestroyed()) mobilePreviewWindow.destroy();
    mobilePreviewWindow = mainWindow = null;
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const menu = (label, ...groups) => ({
    label, submenu:groups.flatMap((group, i) => [
      ...(i ? [{type:'separator'}] : []), ...Object.entries(group).map(([role,label]) => ({role,label})),
    ]),
  });
  const windows = [{minimize:'最小化', zoom:'缩放'}];
  if (isMac) windows.push({front:'前置全部窗口'});
  if (!app.isPackaged) windows.push({reload:'重新载入', toggleDevTools:'开发者工具'});
  const template = [
    menu('编辑', {undo:'撤销', redo:'重做'}, {cut:'剪切', copy:'复制', paste:'粘贴', selectAll:'全选'}),
    menu('窗口', ...windows),
  ];
  if (isMac) template.unshift(menu(APP_TITLE, {about:'关于 ' + APP_TITLE},
    {hide:'隐藏', hideOthers:'隐藏其他', unhide:'全部显示'}, {quit:'退出 ' + APP_TITLE}));
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const editorUrl = pathToFileURL(path.join(__dirname, 'renderer', 'index.html')).href;
function fromEditor(event) {
  return event.sender === mainWindow?.webContents && event.senderFrame === event.sender.mainFrame &&
    event.senderFrame?.url === editorUrl;
}

function registerIpc() {
  let transferring = false;
  const handle = (channel, fn) => ipcMain.handle(channel, async (event, ...args) => {
    if (!fromEditor(event)) return {ok:false, error:'请在编辑器主窗口中操作。'};
    if (transferring && /^(project:|content:|image:save|ssh:deploy)/.test(channel))
      return {ok:false, error:'正在迁移工程，请稍后再试。'};
    try {
      const result = await fn(...args);
      return isPlainObject(result) ? result : {ok:true, result};
    } catch (err) {
      // AI 错误只允许显示固定的本地提示，不返回原始服务错误或系统细节。
      if (channel.startsWith('ai:')) return {ok:false, error:err?.userMessage || '暂时无法完成选款，请重试或手动选择。'};
      if (err?.isContentError) return {ok:false, error:err.message, contentError:true};
      return {ok:false, error:err?.message || String(err)};
    }
  });

  handle('app:info', () => ({
    appVersion:app.getVersion(), isPackaged:app.isPackaged, electron:process.versions.electron,
    platform:process.platform, arch:process.arch, workspace:siteDir, dataDir:userDataDir, configPath,
    secureStorage:encryptionAvailable,
  }));
  handle('app:preview', async () => {
    const url = await startPreviewServer();
    await shell.openExternal(url);
    return { url, opened: true };
  });

  const designer = async () => ({url:await startPreviewServer(true) + '__designer.html'});
  handle('app:designer', designer);
  handle('app:preview-mobile', openMobilePreview);
  handle('app:export-zip', exportZip);

  // 桥只开放选款。服务地址与模型不得由推荐请求覆盖。
  const ai = createAIClient({filename:path.join(userDataDir, 'ai-settings.json'), atomicWrite, safeStorage});
  let recommend;
  for (const action of ['config','save','clear']) handle('ai:' + action, async input => {
    if (action !== 'config') aiRequest?.abort();
    return {ok:true,config:await ai[action](input)};
  });
  handle('ai:cancel', () => { aiRequest?.abort(); return {ok:true}; });
  handle('ai:recommend', async input => {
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
    const widths = [390,1280].filter(w => Object.keys(data.design?.extras || {}).length ||
      Object.keys(data.design?.offsets[blogDesign.layoutKey(data.design, w === 390)] || {}).length);
    return widths.length ? {missing, widths, data, ...await designer()} : {missing};
  });

  const api = {backupName:BACKUP_NAME_RE, parseContentText, validateContent, serializeContent, projectKey, initWorkspace, atomicWrite};
  for (const action of ['export','import']) handle('project:' + action, async () => {
    if (deploying) throw new Error('请等待网站发布完成后再迁移工程。');
    transferring = true;
    const cancel = {ok:false, canceled:true};
    const filters = [{name:APP_TITLE + ' 工程', extensions:action === 'export' ? ['yeyu'] : ['yeyu','maozi']}];
    try {
      if (action === 'export') {
        const target = await exportTarget('导出完整工程', '工程', 'yeyu', filters);
        if (!target) return cancel;
        const stats = await workspace.pack(workspaceDir, target, api);
        return {ok:true, canceled:false, path:target, ...stats};
      }
      const file = await dialog.showOpenDialog(mainWindow, {title:'导入完整工程', properties:['openFile'], filters});
      if (file.canceled || !file.filePaths[0]) return cancel;
      const result = await workspace.unpack(workspaceDir, file.filePaths[0], api, ({siteName, drafts, images, backups, missing}) =>
        confirm('导入完整工程', '用导入的工程替换当前所有草稿？',
          [`站点「${siteName.replace(/[\r\n]/g, ' ')}」`, `${drafts} 份身份草稿 · ${images} 张图片（含归档） · ${backups} 份历史备份`,
            missing && `有 ${missing} 张引用图片未随工程保存。\n`,
            '当前工作区将完整保留在数据文件夹中。服务器设置和线上网站保持不变。'].filter(Boolean).join('\n'),
          ['取消', '保留旧工程并导入']));
      if (result.ok) resetPreview();
      return result;
    } finally { transferring = false; }
  });

  handle('app:open-data-folder', async () => {
    const errMsg = await shell.openPath(workspaceDir);
    if (errMsg) throw new Error('无法打开数据文件夹：' + errMsg);
    return { path: workspaceDir };
  });

  handle('app:open-external', async (url) => {
    if (typeof url !== 'string' || !/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('网址格式无效。');
    await shell.openExternal(url);
    return { url };
  });

  handle('dialog:choose-key', async () => {
    const home = app.getPath('home'), sshDir = path.join(home, '.ssh');
    const {canceled,filePaths} = await dialog.showOpenDialog(mainWindow, {
      title:'选择 SSH 私钥文件', defaultPath:fs.existsSync(sshDir) ? sshDir : home,
      properties:['openFile','showHiddenFiles'], buttonLabel:'选择',
    });
    return canceled || !filePaths.length ? {canceled:true, path:''} : {canceled:false, path:filePaths[0]};
  });

  handle('content:load', () => {
    try {
      const content = readContent(), welcome = firstLaunch;
      firstLaunch = false;
      return {content, welcome, workspace:siteDir};
    } catch (err) {
      const missing = err.code === 'ENOENT';
      if (!missing && !err.isContentError) throw err;
      let hasPreviousBackup = false;
      try { hasPreviousBackup = !!readContent(previousPath); } catch { /* 损坏的备份不可用于快捷恢复 */ }
      return {
        ok:false, contentError:true, hasPreviousBackup, code:missing ? 'CONTENT_MISSING' : 'CONTENT_INVALID',
        error:missing ? '找不到当前草稿。请从本机备份或其他草稿中选择一份继续编辑。' : err.message,
      };
    }
  });

  // 每个职业保留独立草稿，四款图文外观共用同一篇博客。草稿不会进入网站目录。
  handle('content:project', (theme, initial) => {
    if (!blogDesign.jobs.includes(theme) && !(typeof theme === 'string' && Object.hasOwn(blogDesign.themes,theme))) throw new Error('未识别的模板。');
    const current = readContent();
    const from = projectKey(current.design?.theme), to = projectKey(theme);
    if (from === to) throw new Error('已在当前项目中。');
    const target = projectFile(to);
    const next = fs.existsSync(target) ? readContent(target) : validateContent(initial);
    if (projectKey(next.design?.theme) !== to) throw new Error('草稿与所选模板不匹配。');
    next.design = blogDesign.create(next.design);
    if (next.design.theme !== theme) {
      next.design.accent = '';
      if (to === 'classic') next.design.look = 'auto';
    }
    next.design.theme = theme;
    atomicWrite(projectFile(from), serializeContent(current));
    const images = restoreImages(referencedNames(next));
    writeContent(next);
    return {content: next, missing: images.missingImages.length};
  });

  handle('content:save', content => ({cleaned:writeContent(content), savedAt:Date.now()}));
  handle('content:list-backups', includeDrafts => ({
    backups:listBackups(includeDrafts === true), archiveDir:imageArchiveDir,
    archiveCount:fs.existsSync(imageArchiveDir) ? fs.readdirSync(imageArchiveDir).length : 0,
  }));
  handle('content:snapshot', () => ({backup:createSnapshot()}));
  handle('content:restore-backup', name => restoreBackup(name));
  handle('content:recover', (kind) => {
    if (kind !== 'previous') throw new Error('不支持的恢复方式。');
    return { ...restoreBackup('content.previous.js', 'recover'), message: '已恢复上一次保存的内容。' };
  });

  handle('content:reset', () => {
    const template = readContent(path.join(templateSiteDir, 'content.js'));
    preserveBeforeRestore(template, 'reset');
    const source = path.join(templateSiteDir, 'assets', 'images');
    if (fs.existsSync(source)) restoreImages(fs.readdirSync(source).filter(name => fs.statSync(path.join(source, name)).isFile()), source);
    writeContent(template, {backup:false});
    return { content: template, message: '已恢复为初始示例内容。' };
  });

  handle('image:read', readImage);
  handle('image:save', saveImage);
  handle('image:convert-heic', convertHeic);
  handle('config:load', () => ({config:configPublicSummary()}));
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
      return await withSnapshot(dir => deploy.deploy(resolved, dir, {
        onProgress:payload => mainWindow?.webContents.send('deploy:progress', payload),
      }));
    } catch (err) {
      return {ok:false, error:err?.message || '发布失败。', stage:err?.stage, online:Boolean(err?.online)};
    } finally { deploying = false; }
  });
}

// 生命周期
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => focusWindow(mainWindow));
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

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => previewServer?.close());
}
