/* 毛子个人博客 · 桌面内容管理软件 — Electron 主进程 */
'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  safeStorage,
  Menu,
  nativeImage,
} = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const deploy = require('./deploy');
const blogDesign = require('./site/design');
const { withPublicSite } = require('./public-site');

const APP_TITLE = '毛子个人博客';
const IMAGE_PATH_RE = /^assets\/images\/[a-z0-9][a-z0-9-]*\.(webp|png|jpg|jpeg)$/;

/* ------------------------------------------------------------------ */
/* 路径与基础工具                                                      */
/* ------------------------------------------------------------------ */

app.setName(APP_TITLE);
if (process.env.MAOZI_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.MAOZI_USER_DATA));
} else {
  app.setPath('userData', path.join(app.getPath('appData'), app.isPackaged ? APP_TITLE : APP_TITLE + '-设计版'));
}

let mainWindow = null;
let previewServer = null;
let previewPort = 0;
let mobilePreviewWindow = null;
let allowClose = false;
let closeRequested = false;
let closeTimer = null;
let deploying = false;

function userDataDir() {
  return app.getPath('userData');
}
function workspaceDir() {
  return path.join(userDataDir(), 'workspace');
}
function workspaceSiteDir() {
  return path.join(workspaceDir(), 'site');
}
function contentPath() {
  return path.join(workspaceSiteDir(), 'content.js');
}
function backupsDir() {
  return path.join(workspaceDir(), 'backups');
}
function imageArchiveDir() {
  return path.join(workspaceDir(), 'image-archive');
}
function configPath() {
  return path.join(userDataDir(), 'config.json');
}
function templateSiteDir() {
  return app.isPackaged ? path.join(process.resourcesPath, 'site') : path.join(__dirname, 'site');
}

function logError(label, err) {
  console.error(`[${label}]`, err && err.stack ? err.stack : err);
}

function atomicWrite(filePath, data, mode) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w', mode || 0o644);
    fs.writeFileSync(fd, data);
    try { fs.fsyncSync(fd); } catch (_) { /* 某些文件系统不支持 fsync，忽略 */ }
    fs.closeSync(fd);
    fd = null;
    if (mode) {
      try { fs.chmodSync(tmp, mode); } catch (_) { /* Windows 上无意义 */ }
    }
    fs.renameSync(tmp, filePath);
  } catch (err) {
    if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* noop */ } }
    try { fs.unlinkSync(tmp); } catch (_) { /* noop */ }
    throw err;
  }
}

function pad(n) {
  return String(n).padStart(2, '0');
}
function dateStamp(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

/* ------------------------------------------------------------------ */
/* 内容校验与读写                                                      */
/* ------------------------------------------------------------------ */

const LIMITS = {
  site: { name: 30, brandEn: 60, tagline: 80, seoTitle: 120, seoDescription: 300, email: 120, wechat: 60, city: 60, booking: 120, copyright: 60 },
  hero: { kicker: 80, topRight: 120, role: 80, titleEn: 80, titleCn: 40, lede: 400 },
  work: { title: 40, titleEn: 60, category: 80, location: 40, year: 20, frames: 20, excerpt: 300, story: 5000, quote: 200, credit: 400 },
  frame: { caption: 60, location: 40, meta: 80 },
  about: { title: 300, lead: 400, body: 3000, signature: 40, signatureEn: 60 },
  note: { category: 40, title: 40, meta: 80, excerpt: 300, body: 5000, quote: 200 },
  contact: { lede: 600 },
};
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

function contentError(message) {
  const err = new Error(message);
  err.isContentError = true;
  return err;
}
function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function requireObject(v, label) {
  if (!isPlainObject(v)) throw contentError(`${label} 内容缺失或格式不正确。`);
  return v;
}
function requireString(obj, key, label, max, { min = 0 } = {}) {
  const v = obj[key];
  if (typeof v !== 'string') throw contentError(`${label} 必须是文本。`);
  if (min > 0 && v.trim().length < min) throw contentError(`${label} 不能为空。`);
  if (v.length > max) throw contentError(`${label} 太长（最多 ${max} 个字符）。`);
  return v;
}
function requireImage(obj, key, label) {
  const v = obj[key];
  if (typeof v !== 'string' || !IMAGE_PATH_RE.test(v)) {
    throw contentError(`${label} 的图片路径无效（应以 assets/images/ 开头并以 .webp/.jpg/.png 结尾）。`);
  }
  return v;
}

function validateContent(content) {
  if (!isPlainObject(content)) throw contentError('内容文件的最外层格式不正确。');
  const { site, hero, works, frames, about, notes, contact } = content;

  requireObject(site, '站点信息');
  for (const [key, max] of Object.entries(LIMITS.site)) {
    requireString(site, key, `站点信息「${key}」`, max, { min: key === 'name' ? 1 : 0 });
  }
  const email = site.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw contentError('联系邮箱格式不正确，请填写例如 name@example.com。');
  }

  const problem = blogDesign.problem(content.design);
  if (problem) throw contentError(problem);
  requireObject(hero, '首页首屏');
  requireImage(hero, 'image', '首页首屏背景图');
  for (const [key, max] of Object.entries(LIMITS.hero)) {
    requireString(hero, key, `首页首屏「${key}」`, max);
  }

  if (!Array.isArray(works) || works.length > 48) {
    throw contentError('作品集最多可放 48 个作品。');
  }
  const workIds = new Set();
  works.forEach((work, index) => {
    const label = `第 ${index + 1} 个作品`;
    requireObject(work, label);
    requireString(work, 'id', `${label}的编号`, 40, { min: 1 });
    if (!ID_RE.test(work.id)) throw contentError(`${label}的编号格式无效。`);
    if (workIds.has(work.id)) throw contentError('作品编号出现重复，请重新加载软件后再试。');
    workIds.add(work.id);
    for (const [key, max] of Object.entries(LIMITS.work)) {
      requireString(work, key, `${label}的「${key}」`, max, {
        min: key === 'title' ? 1 : 0,
      });
    }
    requireImage(work, 'cover', `${label}的封面图`);
    if (!Array.isArray(work.gallery) || work.gallery.length > 8) {
      throw contentError(`${label}最多可放 8 张内页图。`);
    }
    work.gallery.forEach((img, gi) => {
      if (typeof img !== 'string' || !IMAGE_PATH_RE.test(img)) {
        throw contentError(`${label}的第 ${gi + 1} 张内页图路径无效。`);
      }
    });
  });

  if (!Array.isArray(frames) || frames.length > 60) {
    throw contentError('印相墙最多可放 60 格。');
  }
  frames.forEach((frame, index) => {
    const label = `印相墙第 ${index + 1} 格`;
    requireObject(frame, label);
    requireImage(frame, 'image', label);
    for (const [key, max] of Object.entries(LIMITS.frame)) {
      requireString(frame, key, `${label}的「${key}」`, max);
    }
  });

  if (!hero.titleEn.trim() && !hero.titleCn.trim()) throw contentError('请至少保留一行首屏标题。');
  requireObject(about, '关于我');
  requireImage(about, 'portrait', '关于我肖像');
  for (const [key, max] of Object.entries(LIMITS.about)) {
    requireString(about, key, `关于我的「${key}」`, max, { min: key === 'title' ? 1 : 0 });
  }

  if (!Array.isArray(notes) || notes.length > 100) {
    throw contentError('手记最多可放 100 篇。');
  }
  const noteIds = new Set();
  notes.forEach((note, index) => {
    const label = `第 ${index + 1} 篇手记`;
    requireObject(note, label);
    requireString(note, 'id', `${label}的编号`, 40, { min: 1 });
    if (!ID_RE.test(note.id)) throw contentError(`${label}的编号格式无效。`);
    if (noteIds.has(note.id)) throw contentError('手记编号出现重复，请重新加载软件后再试。');
    noteIds.add(note.id);
    for (const [key, max] of Object.entries(LIMITS.note)) {
      requireString(note, key, `${label}的「${key}」`, max, { min: key === 'title' ? 1 : 0 });
    }
    requireImage(note, 'image', `${label}的配图`);
    if (note.hideImage !== undefined && typeof note.hideImage !== 'boolean') {
      throw contentError(`${label}的配图显示设置无效。`);
    }
  });

  requireObject(contact, '联系区');
  requireString(contact, 'lede', '联系区简介', LIMITS.contact.lede);
  return content;
}

const CONTENT_PREFIX = '/* 毛子个人博客内容文件 — 由桌面管理软件自动维护；也可以手动编辑本文件。 */\n';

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
  validateContent(content);
  const target = contentPath();
  if (backup && fs.existsSync(target)) {
    try {
      const previousText = fs.readFileSync(target, 'utf8');
      // 只有当前文件本身可解析时才进入备份，避免用坏文件覆盖好备份
      parseContentText(previousText);
      fs.mkdirSync(backupsDir(), { recursive: true });
      atomicWrite(path.join(backupsDir(), 'content.previous.js'), previousText);
      const daily = path.join(backupsDir(), `content-${dateStamp()}.js`);
      if (!fs.existsSync(daily)) atomicWrite(daily, previousText);
      trimBackups();
    } catch (_) {
      // 备份失败不影响本次保存
    }
  }
  atomicWrite(target, serializeContent(content));
  let cleaned = [];
  try {
    cleaned = cleanupUnusedImages(content);
  } catch (err) {
    logError('cleanup-images', err);
  }
  return cleaned;
}

function trimBackups() {
  try {
    const files = fs.readdirSync(backupsDir()).filter((f) => /^content-\d{8}\.js$/.test(f)).sort();
    const keep = 14;
    while (files.length > keep) {
      const old = files.shift();
      try { fs.unlinkSync(path.join(backupsDir(), old)); } catch (_) { /* noop */ }
    }
  } catch (_) { /* noop */ }
}

function trimBackupPattern(regex, keep) {
  try {
    const files = fs.readdirSync(backupsDir()).filter((f) => regex.test(f)).sort((a, b) => {
      // 自动留档的名称含有不同操作，按末尾的时间戳而非操作名排序。
      const stamp = name => Number(name.match(/-(\d{13})\.js$/)?.[1]) || 0;
      return stamp(a) - stamp(b) || a.localeCompare(b);
    });
    while (files.length > keep) {
      const old = files.shift();
      try { fs.unlinkSync(path.join(backupsDir(), old)); } catch (_) { /* noop */ }
    }
  } catch (_) { /* noop */ }
}

function collectImageRefs(value, refs) {
  if (typeof value === 'string') {
    if (value.startsWith('assets/images/')) refs.add(path.posix.basename(value));
  } else if (Array.isArray(value)) {
    for (const item of value) collectImageRefs(item, refs);
  } else if (isPlainObject(value)) {
    for (const item of Object.values(value)) collectImageRefs(item, refs);
  }
}

function cleanupUnusedImages(content) {
  // 不再直接删除不再被内容引用的图片，而是移到工作区 image-archive：
  //  - 站点目录保持干净（也不会被发布/预览）；
  //  - 客户恢复历史版本时，旧图片还能自动找回来。
  const siteImages = path.join(workspaceSiteDir(), 'assets', 'images');
  if (!fs.existsSync(siteImages)) return [];
  const refs = new Set();
  collectImageRefs(content, refs);
  const moved = [];
  for (const name of fs.readdirSync(siteImages)) {
    if (name.startsWith('placeholder-')) continue;
    if (name.startsWith('.')) continue;
    if (!/\.(webp|png|jpe?g|avif|gif)$/i.test(name)) continue;
    if (refs.has(name)) continue;
    try {
      fs.mkdirSync(imageArchiveDir(), { recursive: true });
      const src = path.join(siteImages, name);
      const dest = path.join(imageArchiveDir(), name);
      if (fs.existsSync(dest)) fs.rmSync(dest, { force: true });
      fs.renameSync(src, dest);
      moved.push(name);
    } catch (err) {
      logError('cleanup-file', err);
    }
  }
  return moved;
}

/* 恢复内容时，把被归档的旧图片拷回站点 assets/images（不覆盖已存在的文件） */
function restoreArchivedImages(content) {
  const refs = new Set();
  collectImageRefs(content, refs);
  const siteImages = path.join(workspaceSiteDir(), 'assets', 'images');
  fs.mkdirSync(siteImages, { recursive: true });
  const restored = [];
  const missing = [];
  for (const name of refs) {
    const dest = path.join(siteImages, name);
    if (fs.existsSync(dest)) continue;
    const src = path.join(imageArchiveDir(), name);
    if (fs.existsSync(src)) {
      try {
        fs.copyFileSync(src, dest);
        restored.push(name);
      } catch (err) {
        logError('restore-image', err);
        missing.push(name);
      }
    } else {
      missing.push(name);
    }
  }
  return { restored, missing };
}

/* ------------------------------------------------------------------ */
/* 本地备份、历史版本恢复                                              */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* 工作区初始化                                                        */
/* ------------------------------------------------------------------ */

function copyMissingTemplateFiles() {
  const src = templateSiteDir();
  const dest = workspaceSiteDir();
  if (!fs.existsSync(path.join(src, 'content.js'))) {
    throw new Error(`找不到软件自带的网站模板：${src}`);
  }
  // 只在新工作区写入示例稿。旧工作区丢失 content.js 时应进入恢复页。
  const hasWorkspace = fs.existsSync(workspaceDir()) && fs.readdirSync(workspaceDir()).length > 0;
  fs.cpSync(src, dest, {
    recursive: true, force: false, errorOnExist: false,
    filter: file => !hasWorkspace || file !== path.join(src, 'content.js'),
  });
}

/* 模板的页面/样式/脚本/字体由软件管理：升级到新版本时覆盖更新它们，
   但永远保留用户的 content.js 与用户上传的图片。这样老客户从 1.0 升级到
   1.1 时也能获得新的字体覆盖与排版修复。 */
function refreshManagedSiteFiles() {
  const src = templateSiteDir();
  const dest = workspaceSiteDir();
  for (const rel of ['index.html', 'styles.css', 'main.js', 'design.js', 'paper.css', 'studio.css', 'diary.css', 'custom.css', 'role-base.css', 'editions.css', 'roles.js', 'campus.js', 'engineer.js', 'agency.js', 'tutor.js', 'campus.css', 'engineer.css', 'agency.css', 'tutor.css', 'looks-nature.css', 'looks-form.css', 'looks-print.css', 'looks-scene.css', 'looks-classic.css', 'mobile-profile.css', 'mobile-classic.css', 'mobile.css', 'favicon.svg']) {
    const from = path.join(src, rel);
    const to = path.join(dest, rel);
    if (!fs.existsSync(from)) continue;
    try { fs.copyFileSync(from, to); } catch (err) { logError('refresh-site-file', err); }
  }
  // 内置版画属于模板文件，和用户上传的图片分开更新。
  fs.cpSync(path.join(src, 'art'), path.join(dest, 'art'), { recursive: true });
  const srcFonts = path.join(src, 'fonts');
  const destFonts = path.join(dest, 'fonts');
  if (fs.existsSync(srcFonts)) {
    try {
      fs.mkdirSync(destFonts, { recursive: true });
      const keep = new Set();
      for (const name of fs.readdirSync(srcFonts)) {
        keep.add(name);
        const from = path.join(srcFonts, name);
        if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(destFonts, name));
      }
      for (const name of fs.readdirSync(destFonts)) {
        if (keep.has(name)) continue;
        if (!name.endsWith('.woff2') && name !== 'fonts.css') continue;
        try { fs.unlinkSync(path.join(destFonts, name)); } catch (_) { /* noop */ }
      }
    } catch (err) {
      logError('refresh-site-fonts', err);
    }
  }
  for (const name of ['placeholder-cover.webp', 'placeholder-gallery.webp']) {
    const from = path.join(src, 'assets', 'images', name);
    const to = path.join(dest, 'assets', 'images', name);
    if (!fs.existsSync(from)) continue;
    try {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    } catch (err) {
      logError('refresh-placeholder', err);
    }
  }
}

function initWorkspace() {
  copyMissingTemplateFiles();
  refreshManagedSiteFiles();
  // 确保占位图一定存在（即使之前被手动删除）
  const imagesDir = path.join(workspaceSiteDir(), 'assets', 'images');
  fs.mkdirSync(imagesDir, { recursive: true });
  for (const name of ['placeholder-cover.webp', 'placeholder-gallery.webp']) {
    const dest = path.join(imagesDir, name);
    const src = path.join(templateSiteDir(), 'assets', 'images', name);
    if (!fs.existsSync(dest) && fs.existsSync(src)) {
      try { fs.copyFileSync(src, dest); } catch (err) { logError('placeholder-copy', err); }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 配置与密码（safeStorage 或仅本机可读的明文）                         */
/* ------------------------------------------------------------------ */

function readStoredConfig() {
  try {
    const raw = fs.readFileSync(configPath(), 'utf8');
    const data = JSON.parse(raw);
    return isPlainObject(data) ? data : {};
  } catch (err) {
    if (err && err.code === 'ENOENT') return {};
    return {};
  }
}

function secretState() {
  let available = false;
  try { available = safeStorage.isEncryptionAvailable(); } catch (_) { available = false; }
  return available;
}

function encryptSecret(plain) {
  if (secretState()) {
    return { scheme: 'safeStorage', data: safeStorage.encryptString(plain).toString('base64') };
  }
  return { scheme: 'plain', data: Buffer.from(plain, 'utf8').toString('base64') };
}

function decryptSecret(stored) {
  if (!stored || typeof stored !== 'object' || typeof stored.data !== 'string') return null;
  try {
    if (stored.scheme === 'safeStorage') {
      if (!secretState()) return null;
      return safeStorage.decryptString(Buffer.from(stored.data, 'base64'));
    }
    if (stored.scheme === 'plain') return Buffer.from(stored.data, 'base64').toString('utf8');
    return null;
  } catch (err) {
    logError('decrypt-secret', err);
    return null;
  }
}

function publicConfig() {
  const stored = readStoredConfig();
  return {
    host: typeof stored.host === 'string' ? stored.host : '',
    port: stored.port == null ? 22 : stored.port,
    username: typeof stored.username === 'string' ? stored.username : '',
    authMethod: stored.authMethod === 'key' ? 'key' : 'password',
    privateKeyPath: typeof stored.privateKeyPath === 'string' ? stored.privateKeyPath : '',
    remoteDir: typeof stored.remoteDir === 'string' && stored.remoteDir ? stored.remoteDir : '/var/www/maozi-blog',
    siteUrl: typeof stored.siteUrl === 'string' ? stored.siteUrl : '',
  };
}

function saveConfig(raw) {
  const input = isPlainObject(raw) ? raw : {};
  const stored = readStoredConfig();
  const next = { ...stored };

  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
  const host = str(input.host, 260);
  if (host !== undefined) {
    if (/[\s\u0000-\u001f\u007f]/.test(host)) throw new Error('服务器地址不能包含空格或换行。');
    next.host = host;
  }
  if (input.port !== undefined) {
    const port = Number(input.port === '' ? 22 : input.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口号应为 1–65535 的整数（默认 22）。');
    next.port = port;
  }
  const username = str(input.username, 64);
  if (username !== undefined) {
    if (/[\s\u0000-\u001f\u007f]/.test(username)) throw new Error('SSH 用户名不能包含空格或换行。');
    next.username = username;
  }
  if (input.authMethod !== undefined) {
    next.authMethod = input.authMethod === 'key' ? 'key' : 'password';
  }
  const privateKeyPath = str(input.privateKeyPath, 500);
  if (privateKeyPath !== undefined) next.privateKeyPath = privateKeyPath;
  const remoteDir = str(input.remoteDir, 300);
  if (remoteDir !== undefined) {
    if (/[\u0000-\u001f\u007f]/.test(remoteDir)) throw new Error('网站目录不能包含换行或控制字符。');
    next.remoteDir = remoteDir;
  }
  const siteUrl = str(input.siteUrl, 300);
  if (siteUrl !== undefined) {
    if (siteUrl && !/^https?:\/\/[^\s]+$/i.test(siteUrl)) {
      throw new Error('网站地址应以 http:// 或 https:// 开头；不需要可以留空。');
    }
    next.siteUrl = siteUrl;
  }

  if (input.clearPassword) {
    delete next.passwordStored;
  } else if (typeof input.password === 'string' && input.password !== '') {
    next.passwordStored = encryptSecret(input.password);
  }
  if (input.clearPassphrase) {
    delete next.passphraseStored;
  } else if (typeof input.passphrase === 'string' && input.passphrase !== '') {
    next.passphraseStored = encryptSecret(input.passphrase);
  }

  atomicWrite(configPath(), JSON.stringify(next, null, 2) + '\n', 0o600);
  return configPublicSummary();
}

function configPublicSummary() {
  const stored = readStoredConfig();
  const encrypted = secretState();
  const plainStored = ['passwordStored', 'passphraseStored'].some((k) => stored[k] && stored[k].scheme === 'plain');
  return {
    ...publicConfig(),
    hasPassword: Boolean(stored.passwordStored),
    hasPassphrase: Boolean(stored.passphraseStored),
    security: {
      encryptionAvailable: encrypted,
      storedInPlainText: plainStored,
      message: encrypted
        ? '密码使用系统钥匙串加密保存在本机，不会上传到任何地方。'
        : '当前系统无法使用钥匙串加密，密码只会写入仅本机可读的配置文件。',
    },
  };
}

function configWithSecretsForUse(raw) {
  const input = isPlainObject(raw) ? raw : {};
  const stored = readStoredConfig();
  const cfg = {
    host: input.host,
    port: input.port,
    username: input.username,
    authMethod: input.authMethod,
    privateKeyPath: input.privateKeyPath,
    remoteDir: input.remoteDir,
    siteUrl: input.siteUrl,
  };
  if (input.authMethod === 'key') {
    let pass = typeof input.passphrase === 'string' ? input.passphrase : '';
    if (!pass && stored.passphraseStored) {
      pass = decryptSecret(stored.passphraseStored);
      if (pass === null) {
        throw new Error('已保存的私钥口令无法读取（可能更换了系统账户或钥匙串）。请重新填写私钥口令并保存。');
      }
    }
    cfg.passphrase = pass || '';
    cfg.password = '';
  } else {
    let pass = typeof input.password === 'string' ? input.password : '';
    if (!pass && stored.passwordStored) {
      pass = decryptSecret(stored.passwordStored);
      if (pass === null) {
        throw new Error('已保存的服务器密码无法读取（可能更换了系统账户或钥匙串）。请重新填写密码并保存。');
      }
    }
    cfg.password = pass || '';
    cfg.passphrase = '';
  }
  return cfg;
}

/* ------------------------------------------------------------------ */
/* 图片读写与清理                                                      */
/* ------------------------------------------------------------------ */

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

async function readImage(relPath) {
  if (typeof relPath !== 'string' || !IMAGE_PATH_RE.test(relPath)) {
    throw new Error('图片路径无效。');
  }
  const abs = path.join(workspaceSiteDir(), relPath);
  const root = path.resolve(workspaceSiteDir()) + path.sep;
  if (!path.resolve(abs).startsWith(root)) throw new Error('图片路径无效。');
  const data = await fs.promises.readFile(abs);
  const ext = path.extname(relPath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/webp';
  return { dataUrl: `data:${mime};base64,${data.toString('base64')}`, bytes: data.length };
}

/* ------------------------------------------------------------------ */
/* 本地预览服务器                                                      */
/* ------------------------------------------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
};

function startPreviewServer() {
  if (previewServer && previewPort) return Promise.resolve(previewPort);
  return new Promise((resolve, reject) => {
    const root = path.resolve(workspaceSiteDir());
    const server = http.createServer((req, res) => {
      try {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Method Not Allowed');
          return;
        }
        let pathname;
        try {
          pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
        } catch (_) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Bad Request');
          return;
        }
        if (pathname.includes('\0') || pathname.includes('\\')) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Bad Request');
          return;
        }
        // 禁止访问隐藏文件（如 .DS_Store）
        if (pathname.split('/').some((seg) => seg.startsWith('.'))) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        // 点选脚本只提供给本机编辑界面，不写入网站目录，也不进入导出文件。
        if (pathname === '/__designer.html' || pathname === '/__designer.js') {
          const script = pathname.endsWith('.js');
          const body = script
            ? fs.readFileSync(path.join(__dirname, 'renderer', 'preview.js'))
            : fs.readFileSync(path.join(templateSiteDir(), 'index.html'), 'utf8')
                .replace('<script src="content.js">', '<script src="/__designer.js"></script><script src="content.js">');
          res.writeHead(200, {
            'Content-Type': MIME[script ? '.js' : '.html'], 'Cache-Control': 'no-store',
            'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'none'; frame-ancestors file:",
          });
          res.end(req.method === 'HEAD' ? undefined : body);
          return;
        }
        let filePath = path.resolve(root, '.' + pathname);
        if (filePath !== root && !filePath.startsWith(root + path.sep)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }
        let stat = null;
        try { stat = fs.statSync(filePath); } catch (_) { stat = null; }
        if (stat && stat.isDirectory()) {
          filePath = path.join(filePath, 'index.html');
          try { stat = fs.statSync(filePath); } catch (_) { stat = null; }
        }
        if (!stat || !stat.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const headers = {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Content-Length': stat.size,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        };
        res.writeHead(200, headers);
        if (req.method === 'HEAD') { res.end(); return; }
        const stream = fs.createReadStream(filePath);
        stream.on('error', () => { try { res.destroy(); } catch (_) { /* noop */ } });
        stream.pipe(res);
      } catch (err) {
        logError('preview-server', err);
        try { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Internal Server Error'); } catch (_) { /* noop */ }
      }
    });
    server.on('error', (err) => {
      logError('preview-listen', err);
      reject(new Error('无法启动本地预览服务：' + err.message));
    });
    server.listen(0, '127.0.0.1', () => {
      previewServer = server;
      previewPort = server.address().port;
      resolve(previewPort);
    });
  });
}

/* ------------------------------------------------------------------ */
/* 手机宽度预览窗口                                                    */
/* ------------------------------------------------------------------ */

async function openMobilePreview() {
  const port = await startPreviewServer();
  const url = `http://127.0.0.1:${port}/?preview=mobile-${Date.now()}`;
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
    title: '手机宽度预览 · 毛子个人博客',
    backgroundColor: '#0d0b0a',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  if (mobilePreviewWindow.setMenuBarVisibility) mobilePreviewWindow.setMenuBarVisibility(false);
  mobilePreviewWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mobilePreviewWindow.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(`http://127.0.0.1:${port}/`)) event.preventDefault();
  });
  mobilePreviewWindow.on('closed', () => { mobilePreviewWindow = null; });
  await mobilePreviewWindow.loadURL(url);
  return { url, reused: false };
}

/* ------------------------------------------------------------------ */
/* 导出 ZIP                                                           */
/* ------------------------------------------------------------------ */

async function exportZip() {
  const stamp = dateStamp();
  const defaultPath = path.join(app.getPath('documents'), `毛子个人博客-网站-${stamp}.zip`);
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
    zip.writeZip(filePath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
      throw new Error('导出失败：ZIP 文件没有成功写入，请检查磁盘空间和保存位置。');
    }
    return { canceled: false, path: filePath, files: files.length, bytes, zipBytes: fs.statSync(filePath).size };
  });
}

/* ------------------------------------------------------------------ */
/* 窗口与 IPC                                                          */
/* ------------------------------------------------------------------ */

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
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 1040,
    minHeight: 700,
    title: `${APP_TITLE} · 内容管理`,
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

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => { if (mainWindow) mainWindow.show(); });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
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

function registerIpc() {
  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (_event, ...args) => {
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
    secureStorage: secretState(),
  }));

  handle('app:preview', async () => {
    const port = await startPreviewServer();
    const url = `http://127.0.0.1:${port}/`;
    try { await shell.openExternal(url); } catch (err) { logError('open-preview', err); }
    return { url, opened: true };
  });

  handle('app:designer', async () => ({ url: `http://127.0.0.1:${await startPreviewServer()}/__designer.html` }));

  handle('app:preview-mobile', () => openMobilePreview());

  handle('app:export-zip', () => exportZip());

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
      return { content, workspace: workspaceSiteDir() };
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
    validateContent(next);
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

  handle('config:save', (cfg) => {
    // 必须先写入，再回读最新配置（否则返回的是保存前的旧快照，会把表单重置）
    const saved = saveConfig(cfg);
    return { config: configPublicSummary(), saved };
  });

  handle('config:clear-secrets', () => {
    const stored = readStoredConfig();
    delete stored.passwordStored;
    delete stored.passphraseStored;
    atomicWrite(configPath(), JSON.stringify(stored, null, 2) + '\n', 0o600);
    return { config: configPublicSummary() };
  });

  handle('ssh:test', async (cfg) => {
    const resolved = configWithSecretsForUse(cfg);
    const result = await deploy.testConnection(resolved);
    return result;
  });

  handle('deploy:list-releases', async () => {
    const resolved = configWithSecretsForUse(publicConfig());
    return deploy.listReleases(resolved);
  });

  handle('deploy:rollback', async (releaseName) => {
    const resolved = configWithSecretsForUse(publicConfig());
    return deploy.rollbackRelease(resolved, releaseName);
  });

  handle('ssh:deploy', async (cfg) => {
    if (deploying) return { ok: false, error: '上一次发布还没有结束，请稍等片刻。' };
    deploying = true;
    try {
      const resolved = configWithSecretsForUse(cfg);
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

/* ------------------------------------------------------------------ */
/* 生命周期                                                            */
/* ------------------------------------------------------------------ */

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
    try {
      initWorkspace();
    } catch (err) {
      logError('init-workspace', err);
      dialog.showErrorBox('无法初始化数据文件夹', `${(err && err.message) || err}\n\n请确认磁盘有写入权限后重新打开软件。`);
    }
    buildMenu();
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  ipcMain.on('app:close-ready', (event, reason) => {
    if (event.sender === mainWindow?.webContents && closeTimer) finishClose(reason);
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('will-quit', () => {
    try { if (previewServer) previewServer.close(); } catch (_) { /* noop */ }
  });
}
