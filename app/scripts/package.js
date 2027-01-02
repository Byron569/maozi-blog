#!/usr/bin/env node
/* 页屿 · 打包脚本
 *
 * 用法：
 *   node scripts/package.js darwin arm64
 *   node scripts/package.js win32 x64
 *
 * 说明：
 *  - 优先使用本地 Electron 运行时压缩包（/tmp/electron-v<version>-<platform>-<arch>.zip，
 *    可用环境变量 MAOZI_ELECTRON_ZIP_DIR 指向其他目录）；如果找不到，则让 packager 自行下载。
 *  - macOS 会做 ad-hoc 签名并打出 zip；Windows 打出包含 exe 的 zip（在 macOS 上交叉打包）。
 *  - 产物统一放在 ../dist/<版本号>/，保留以前版本。
 */
'use strict';

const fs = require('fs');
const { createHash } = require('node:crypto');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { packager } = require('@electron/packager');
const AdmZip = require('adm-zip');
const { fixZipUtf8Flags } = require('./fix-zip-utf8');

const APP_DIR = path.resolve(__dirname, '..');
const PROJECT_DIR = path.resolve(APP_DIR, '..');
const pkg = require(path.join(APP_DIR, 'package.json'));
const APP_NAME = pkg.productName;
const DIST_DIR = path.join(PROJECT_DIR, 'dist', pkg.version);
const ELECTRON_VERSION = pkg.devDependencies.electron;
const PLATFORM = process.argv[2] || (process.platform === 'darwin' ? 'darwin' : process.platform);
const ARCH = process.argv[3] || process.arch;
const ZIP_DIR = process.env.MAOZI_ELECTRON_ZIP_DIR || '/tmp';
const ELECTRON_ZIP = path.join(ZIP_DIR, `electron-v${ELECTRON_VERSION}-${PLATFORM}-${ARCH}.zip`);
const ICON = path.join(APP_DIR, 'assets', PLATFORM === 'darwin' ? 'icon.icns' : 'icon.ico');
const SITE_DIR = path.join(APP_DIR, 'site');

function log(msg) { console.log(`[package:${PLATFORM}-${ARCH}] ${msg}`); }

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  if (!['darwin', 'win32'].includes(PLATFORM)) {
    throw new Error('本脚本仅支持 darwin 与 win32（Linux 用户可自行调整图标配置）。');
  }
  if (!fs.existsSync(path.join(SITE_DIR, 'content.js'))) {
    throw new Error('未找到 app/site/content.js，打包已中止。');
  }
  if (!fs.existsSync(ICON)) {
    throw new Error(`未找到图标文件：${ICON}。请先运行 node scripts/brand-icons.cjs。`);
  }

  fs.mkdirSync(DIST_DIR, { recursive: true });
  const options = {
    dir: APP_DIR,
    out: DIST_DIR,
    name: APP_NAME,
    platform: PLATFORM,
    arch: ARCH,
    appVersion: pkg.version,
    appBundleId: 'cn.maozi.blog.manager',
    appCategoryType: 'public.app-category.productivity',
    appCopyright: '© ' + pkg.author,
    icon: ICON,
    extraResource: [SITE_DIR, path.join(PROJECT_DIR, 'THIRD_PARTY_NOTICES.txt')].filter(fs.existsSync),
    asar: true,
    overwrite: true,
    prune: true,
    junk: true,
    // 完整网站已在 extraResource，编辑器只需 ASAR 中的共享脚本。
    ignore: [
      /^\/scripts($|\/)/, /^\/\.DS_Store$/, /^\/previews($|\/)/,
      /^\/site\/(?:art|assets|fonts)(?:\/|$)/, /^\/site\/[^/]+\.(?:html|css|svg)$/,
      /^\/node_modules\/ssh2\/test(?:\/|$)/,
      // ssh2 可选的本机编译工具和处理器探测扩展不能跨平台复用。
      /^\/node_modules\/(?:cpu-features|nan|buildcheck)(?:\/|$)/,
      /^\/node_modules\/.*(?:\.map|\.d\.[cm]?ts)$/,
    ],
    win32metadata: {
      CompanyName: pkg.author,
      FileDescription: pkg.description,
      ProductName: APP_NAME,
      InternalName: APP_NAME,
      OriginalFilename: `${APP_NAME}.exe`,
      'requested-execution-level': 'asInvoker',
    },
  };
  if (fs.existsSync(ELECTRON_ZIP)) {
    const expected = require('electron/checksums.json')[path.basename(ELECTRON_ZIP)];
    if (!expected || await sha256(ELECTRON_ZIP) !== expected) {
      throw new Error('本地 Electron ZIP 的 SHA-256 未通过校验，请重新获取匹配版本的运行时。');
    }
    options.electronZipDir = ZIP_DIR;
    log(`使用本地 Electron 运行时：${ELECTRON_ZIP}`);
  } else {
    log(`未找到本地运行时 ${ELECTRON_ZIP}，将由 packager 下载（可能较慢）。`);
  }

  log(`开始打包 ${APP_NAME}（Electron ${ELECTRON_VERSION}，${PLATFORM} ${ARCH}）……`);
  const started = Date.now();
  // packager 会清理自己的临时目录。并行构建两端时隔离目录，避免互相删除文件。
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'yeyu-build-'));
  let appPaths;
  try {
    appPaths = await packager({ ...options, tmpdir });
  } finally {
    fs.rmSync(tmpdir, { recursive: true, force: true, maxRetries: 3 });
  }
  log(`打包完成（${((Date.now() - started) / 1000).toFixed(1)}s）：${appPaths.join(', ')}`);

  const outDir = appPaths[0];
  const platformName = PLATFORM === 'darwin' ? 'macOS' : 'Windows';
  const zipPath = path.join(DIST_DIR, `${APP_NAME}-${pkg.version}-${platformName}-${ARCH}.zip`);
  if (PLATFORM === 'darwin') {
    const appPath = path.join(outDir, `${APP_NAME}.app`);
    if (!fs.existsSync(appPath)) throw new Error('未找到打包后的 .app：' + appPath);
    // ad-hoc 签名：使产物在本机与 Apple Silicon 上可正常启动（正式分发请使用开发者证书并公证）
    try {
      execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'pipe' });
      execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'pipe' });
      log('已做 ad-hoc 签名并通过 codesign 校验。');
    } catch (err) {
      throw new Error('macOS 应用签名或校验失败，已停止打包。', { cause: err });
    }
    fs.rmSync(zipPath, { force: true });
    // --norsrc/--noextattr：不把扩展属性打成 __MACOSX 垃圾文件；ditto 会保留符号链接与权限
    execFileSync('ditto', ['-c', '-k', '--norsrc', '--noextattr', '--keepParent', appPath, zipPath]);
    const appSize = execFileSync('du', ['-sh', appPath]).toString().split('\t')[0];
    log(`macOS 产物：${appPath}（${appSize}）`);
  } else {
    const exePath = path.join(outDir, `${APP_NAME}.exe`);
    if (!fs.existsSync(exePath)) throw new Error('未找到打包后的 exe：' + exePath);
    fs.rmSync(zipPath, { force: true });
    const zip = new AdmZip();
    zip.addLocalFolder(outDir, path.basename(outDir));
    zip.writeZip(zipPath);
    log(`Windows 目录：${outDir}`);
    log('此包未签名，仍需在 Windows 上检查启动和编辑流程。');
  }
  const fix = fixZipUtf8Flags(zipPath);
  log(`已为 ZIP 中 ${fix.patched}/${fix.entries} 个条目补写 UTF-8 文件名标记。`);
  fs.writeFileSync(zipPath + '.sha256', `${await sha256(zipPath)}  ${path.basename(zipPath)}\n`);
  log(`ZIP 产物：${zipPath}（${(fs.statSync(zipPath).size / 1024 / 1024).toFixed(1)} MB）及同名 .sha256 校验文件。`);
}

main().catch((err) => {
  console.error(`[package:${PLATFORM}-${ARCH}] 失败：`, err && err.stack ? err.stack : err);
  process.exit(1);
});
