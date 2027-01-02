/* node tests/package.cjs · 检查发布 ZIP，不启动应用或修改 dist。
 * 依赖来自 app 的 npm ci。只将两个 ZIP 的 app.asar 临时写到系统临时目录。
 * macOS 签名验证和 Windows 真机启动需另外执行。
 */
'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { crc32 } = require('node:zlib');
const { execFileSync } = require('node:child_process');

const app = path.resolve(__dirname, '../app');
const local = createRequire(path.join(app, 'package.json'));
const pkg = local('./package.json');
const {compile} = local('./scripts/release');
const { productName: name, version } = pkg;
const lock = local('./package-lock.json');
assert.equal(name, '页屿');
assert.equal(pkg.name, 'yeyu-blog');
for (const root of [lock, lock.packages['']]) {
  assert.equal(root.name, pkg.name);
  assert.equal(root.version, version);
}
const dist = path.resolve(app, '../dist', version);
const noticeFile = 'THIRD_PARTY_NOTICES.txt';
const notices = fs.readFileSync(path.join(app, '..', noticeFile));
assert.ok(notices.length, '第三方声明为空');
const AdmZip = local('adm-zip');
const asar = local('@electron/asar');
const { NtExecutable, NtExecutableResource, Resource } = local('resedit');

function filesIn(dir) {
  return fs.readdirSync(path.join(app, dir), { withFileTypes: true })
    .filter(entry => entry.name !== '.DS_Store')
    .flatMap(entry => {
      const file = dir + '/' + entry.name;
      assert.ok(!entry.isSymbolicLink(), '源码目录含符号链接 ' + file);
      return entry.isDirectory() ? filesIn(file) : [file];
    });
}

const site = filesIn('site');
const sources = new Set(['main.js', 'ai-client.js', 'ai-graph.js', 'deploy.js', 'public-site.js', 'preload.js', 'workspace.js',
  ...filesIn('renderer'), ...filesIn('assets'), ...site]);
const { editions } = local('./site/design.js');
for (const key of Object.keys(editions)) {
  for (const rel of ['site/art/' + key + '.svg', 'renderer/themes/' + key + '.jpg']) {
    assert.ok(site.includes(rel) || sources.has(rel), '源码缺少版式资源 ' + rel);
  }
}

function checkPath(rel) {
  assert.ok(rel && !rel.startsWith('/') && !rel.includes('\\') &&
    !/(^|\/)\.\.?($|\/)|[\0:\uFFFD]/.test(rel), '无效的包内路径 ' + rel);
  // 工作区、登录配置、自动备份、图片归档和开发机常见本地文件。
  assert.doesNotMatch(rel, /(^|\/)(?:workspace|projects|backups|image-archive|userData|\.ssh|\.git|Local Storage|Session Storage|IndexedDB|Cookies|Login Data|Local State|Preferences|config\.json|ai-settings\.json|\.env(?:\..*)?|content\.previous\.js|content-(?:before-.+|\d{8})\.js|manual-\d+-.+\.js)(?:\/|$)/i);
  if (!rel.startsWith('node_modules/')) {
    assert.doesNotMatch(rel, /(?:\.(?:pem|pfx|p12|ppk|key|sqlite|log|yeyu|maozi)|\/id_(?:rsa|ed25519|ecdsa)|-[a-z0-9]{12,}\.webp)$/i);
  }
}

function compare(rel, buf) {
  const source = path.join(app, rel);
  assert.ok(fs.existsSync(source) && buf.equals(compile(rel)), '与源码不一致 ' + rel);
}

function checkAsar(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yeyu-package-'));
  const archive = path.join(dir, 'app.asar');
  try {
    fs.writeFileSync(archive, buf);
    const manifest = JSON.parse(asar.extractFile(archive, 'package.json'));
    for (const key of ['version', 'name', 'productName', 'author', 'description', 'main', 'dependencies']) {
      assert.deepEqual(manifest[key], pkg[key], 'ASAR 清单不匹配 ' + key);
    }
    const entries = new Set(asar.listPackage(archive).map(p => p.replaceAll('\\', '/').replace(/^\//, '')));
    for (const file of sources) assert.ok(entries.has(file), 'ASAR 缺少 ' + file);
    for (const dep of Object.keys(pkg.dependencies)) {
      assert.ok(entries.has('node_modules/' + dep + '/package.json'), '缺少生产依赖 ' + dep);
    }
    const heif = 'node_modules/libheif-js/';
    for (const file of ['wasm-bundle.js','libheif-wasm/libheif-bundle.js','LICENSE','libheif/LICENSE','libheif-wasm/LICENSE']) {
      assert.ok(entries.has(heif + file), '缺少 HEIC 解码器或许可 ' + file);
    }
    for (const file of ['libheif/libheif.js','libheif-wasm/libheif-bundle.mjs','libheif-wasm/libheif.wasm']) {
      assert.ok(!entries.has(heif + file), '重复打包解码器 ' + file);
    }
    assert.ok(!entries.has('node_modules/pngjs/browser.js'));
    for (const file of entries) {
      checkPath(file);
      const info = asar.statFile(archive, file, false);
      if ('files' in info || file === 'package.json') continue;
      assert.ok(!info.link, 'ASAR 中不能有链接 ' + file);
      if (file.startsWith('site/')) {
        assert.ok(info.unpacked && sources.has(file), '网站文件缺失或存储了两份 ' + file);
        continue; // ZIP 里的实际文件在 checkZip 单独比对。
      }
      assert.ok(!info.unpacked, '意外的 ASAR 外部文件 ' + file);
      assert.doesNotMatch(file,/^node_modules\/(?:@langchain|langsmith|zod|esbuild|js-tiktoken)\//);
      // ssh2 可能自带测试密钥，因此依赖文件也逐字节比对本机安装的同一版本。
      assert.ok(sources.has(file) || file.startsWith('node_modules/'), 'ASAR 多出文件 ' + file);
      compare(file, asar.extractFile(archive, file, false));
    }
  } finally {
    asar.uncache(archive);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function checkMac(exe, info) {
  assert.equal(exe.readUInt32LE(0), 0xfeedfacf, '主程序不是 64 位 Mach-O');
  assert.equal(exe.readUInt32LE(4), 0x0100000c, 'Mac 架构应为 arm64');
  assert.equal(exe.readUInt32LE(12), 2, 'Mac 主程序不是可执行文件');
  const plist = process.platform === 'darwin'
    ? JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], { input: info }))
    : local('plist').parse(info.toString('utf8'));
  assert.equal(plist.CFBundleShortVersionString, version);
  assert.equal(plist.CFBundleIdentifier, 'cn.maozi.blog.manager');
  assert.equal(plist.CFBundleName, name);
  assert.equal(plist.CFBundleDisplayName, name);
  assert.equal(plist.NSHumanReadableCopyright, '© ' + pkg.author);
  assert.equal(plist.CFBundleExecutable, name);
}

function checkWindows(exe) {
  const pe = NtExecutable.from(exe, { ignoreCert: true });
  assert.equal(pe.newHeader.fileHeader.machine, 0x8664, 'Windows 架构应为 x64');
  assert.ok(pe.is32bit() === false, '预期 PE32+ 可执行文件');
  const resources = NtExecutableResource.from(pe);
  const [info] = Resource.VersionInfo.fromEntries(resources.entries);
  const strings = info.getStringValues(info.getAllLanguagesForStringValues()[0]);
  assert.equal(strings.ProductVersion, version);
  assert.equal(strings.ProductName, name);
  assert.equal(strings.InternalName, name);
  assert.equal(strings.CompanyName, pkg.author);
  assert.equal(strings.FileDescription, pkg.description);
  assert.equal(strings.LegalCopyright, '© ' + pkg.author);
  assert.equal(strings.OriginalFilename, name + '.exe');
}

function checkZip(platform) {
  const mac = platform === 'macOS-arm64';
  const file = name + '-' + version + '-' + platform + '.zip';
  const raw = fs.readFileSync(path.join(dist, file));
  const digest = createHash('sha256').update(raw).digest('hex');
  assert.equal(fs.readFileSync(path.join(dist, file + '.sha256'), 'utf8'),
    digest + '  ' + file + '\n', file + ' 的校验文件与 ZIP 摘要或文件名不匹配');
  const entries = new AdmZip(raw).getEntries();
  const suffix = mac ? name + '.app/Contents/MacOS/' + name : name + '.exe';
  const matches = entries.filter(e => e.entryName === suffix || e.entryName.endsWith('/' + suffix));
  assert.equal(matches.length, 1, file + ' 中未找到唯一的中文主程序 ' + suffix);
  const exe = matches[0];
  const base = exe.entryName.slice(0, -suffix.length);
  const prefix = mac ? base + name + '.app/Contents/' : base;
  const resources = prefix + (mac ? 'Resources/' : 'resources/');
  const seen = new Set();
  const webFiles = new Set(site);
  let plist, binary, archive;
  for (const entry of entries) {
    const { entryName: rel, header: h } = entry;
    checkPath(rel);
    assert.ok(!seen.has(rel), 'ZIP 中路径重复 ' + rel);
    seen.add(rel);
    assert.ok(!h.encrypted, '文件被加密 ' + rel);
    // 中央目录与本地文件头必须都能被中文解压工具识别。
    const pos = h.offset;
    assert.equal(raw.readUInt32LE(pos), 0x04034b50, '本地文件头无效 ' + rel);
    const localName = raw.subarray(pos + 30, pos + 30 + raw.readUInt16LE(pos + 26));
    assert.ok(entry.rawEntryName.equals(Buffer.from(rel)) && localName.equals(entry.rawEntryName), '文件名不一致 ' + rel);
    if (/[^\x00-\x7f]/.test(rel)) {
      assert.ok((h.flags & 0x800) && (raw.readUInt16LE(pos + 6) & 0x800), '中文路径缺少 UTF-8 标记 ' + rel);
    }
    if (entry.isDirectory) continue;
    const data = entry.getData();
    assert.equal(data.length, h.size, '解压长度不符 ' + rel);
    assert.equal(crc32(data), h.crc, 'CRC 校验失败 ' + rel);
    if (entry === exe) binary = data;
    if (rel === prefix + 'Info.plist') plist = data;
    if (rel === resources + 'app.asar') archive = data;
    if (rel === resources + noticeFile) assert.ok(data.equals(notices), '第三方声明与源码不一致 ' + rel);
    assert.ok(!rel.startsWith(resources + 'site/'), '旧版网站副本不应重复打包');
    const unpacked = resources + 'app.asar.unpacked/';
    if (rel.startsWith(unpacked)) {
      const sitePath = rel.slice(unpacked.length);
      assert.ok(webFiles.delete(sitePath), '站点多出文件 ' + sitePath);
      compare(sitePath, data);
    }
  }
  assert.equal(webFiles.size, 0, '站点缺少 ' + [...webFiles].join(', '));
  assert.ok(seen.has(resources + noticeFile), '缺少随包第三方声明 ' + noticeFile);
  assert.ok(archive?.length, '未找到 resources/app.asar');
  checkAsar(archive);
  if (mac) {
    assert.ok((exe.header.attr >>> 16) & 0o111, 'Mac 主程序缺少可执行权限');
    assert.ok(plist?.length, '缺少 Info.plist');
    assert.ok(seen.has(prefix + 'Frameworks/Electron Framework.framework/Versions/A/Electron Framework'), '缺少 Electron Framework');
    checkMac(binary, plist);
  } else {
    for (const file of ['locales/zh-CN.pak', 'resources.pak', 'icudtl.dat', 'ffmpeg.dll']) {
      assert.ok(seen.has(prefix + file), 'Windows 缺少运行时文件 ' + file);
    }
    checkWindows(binary);
  }
  console.log('✓', file, entries.length, '项，SHA-256、第三方声明、版本、架构、中文路径、CRC、源码和工作区排除检查通过');
}

for (const platform of ['macOS-arm64', 'Windows-x64']) {
  try { checkZip(platform); }
  catch (err) { console.error('✗', platform, err.message); process.exitCode = 1; }
}
