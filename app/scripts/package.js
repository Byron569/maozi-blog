#!/usr/bin/env node
/* node scripts/package.js darwin arm64 或 win32 x64。保留以前的版本。 */
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { packager } = require('@electron/packager');
const AdmZip = require('adm-zip');
const { fixZipUtf8Flags } = require('./fix-zip-utf8');
const { productName:name, author, description, version, devDependencies:{electron} } = require('../package.json');
const [platform = process.platform, arch = process.arch] = process.argv.slice(2);
const mac = platform === 'darwin';
const dir = path.resolve(__dirname,'..'), project = path.dirname(dir), out = path.join(project,'dist',version);
const icon = path.join(dir, 'assets', mac ? 'icon.icns' : 'icon.ico');
const log = msg => console.log(`[package:${platform}-${arch}] ${msg}`);

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// 仅使用与当前 Electron 版本及架构校验值相符的本地运行时，否则由打包器下载缺失文件。
async function runtime() {
  const folder = process.env.MAOZI_ELECTRON_ZIP_DIR || '/tmp';
  const filename = `electron-v${electron}-${platform}-${arch}.zip`, file = path.join(folder,filename);
  if (!fs.existsSync(file)) return {};
  if (await sha256(file) !== require('electron/checksums.json')[filename]) throw Error('本地 Electron ZIP 的 SHA-256 校验失败：' + file);
  log('使用已校验的本地运行时 ' + file);
  return {electronZipDir:folder};
}

async function build() {
  if (!mac && platform !== 'win32') throw Error('仅支持 darwin 与 win32。');
  if (!fs.existsSync(path.join(dir,'site','content.js'))) throw Error('未找到 app/site/content.js，打包已中止。');
  if (!fs.existsSync(icon)) throw Error('缺少图标，请先运行 node scripts/brand-icons.cjs。');
  fs.mkdirSync(out,{recursive:true});
  // 并行构建时各自清理自己的临时目录。
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(),'yeyu-build-'));
  try {
    const [app] = await packager({
      dir, out, name, platform, arch, icon, tmpdir, ...await runtime(),
      appVersion:version, appBundleId:'cn.maozi.blog.manager', appCategoryType:'public.app-category.productivity',
      appCopyright:'© ' + author, extraResource:[path.join(project,'THIRD_PARTY_NOTICES.txt')],
      // 复制工作区走真实文件路径，编辑器与主进程通过 ASAR 复用同一份站点。
      asar:{unpackDir:'site'}, afterPrune:[require('./release').prepare], overwrite:true, prune:true, junk:true,
      ignore:[
        /^\/(?:scripts|\.DS_Store|previews)(?:\/|$)/, /^\/node_modules\/ssh2\/test(?:\/|$)/,
        // HEIC 只在主进程解码。heic-decode 引用 wasm-bundle.js，内含 WASM，保留全部许可文件。
        /^\/node_modules\/libheif-js\/(?:(?:index|wasm)\.js|libheif\/libheif\.js|libheif-wasm\/(?:libheif\.(?:js|wasm)|libheif-bundle\.mjs))$/,
        /^\/node_modules\/(?:pngjs\/browser|heic-convert\/(?:formats-)?browser)\.js$/,
        // ssh2 可选的本机编译工具和 CPU 探测扩展不能跨平台复用。
        /^\/node_modules\/(?:cpu-features|nan|buildcheck)(?:\/|$)/, /^\/node_modules\/.*(?:\.map|\.d\.[cm]?ts)$/,
      ],
      win32metadata:{CompanyName:author, FileDescription:description, ProductName:name, InternalName:name,
        OriginalFilename:name+'.exe', 'requested-execution-level':'asInvoker'},
    });
    return app;
  } finally { fs.rmSync(tmpdir,{recursive:true,force:true,maxRetries:3}); }
}

async function main() {
  const folder = await build(), file = path.join(folder,name + (mac ? '.app' : '.exe'));
  if (!fs.existsSync(file)) throw Error('未找到打包后的应用 ' + file);
  const archive = path.join(out,`${name}-${version}-${mac ? 'macOS' : 'Windows'}-${arch}.zip`);
  if (mac) {
    execFileSync('codesign',['--force','--deep','--sign','-',file]);
    execFileSync('codesign',['--verify','--deep','--strict',file]);
    log('已做 ad-hoc 签名并通过 codesign 校验。');
    fs.rmSync(archive,{force:true});
    execFileSync('ditto',['-c','-k','--norsrc','--noextattr','--keepParent',file,archive]);
  } else {
    const zip = new AdmZip();
    zip.addLocalFolder(folder,path.basename(folder));
    zip.writeZip(archive);
    log('Windows 包未签名，仍需在 Windows 上检查启动和编辑流程。');
  }
  const {patched,entries} = fixZipUtf8Flags(archive);
  fs.writeFileSync(archive+'.sha256',`${await sha256(archive)}  ${path.basename(archive)}\n`);
  log(`${archive}（${(fs.statSync(archive).size/1048576).toFixed(1)} MiB），补写 UTF-8 标记 ${patched}/${entries} 项。`);
}
main().catch(err => { console.error('打包失败',err); process.exitCode = 1; });
