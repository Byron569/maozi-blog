// .yeyu v1 = 格式标记 + 未压缩的数据块 + UTF-8 清单 + 清单 SHA-256 + 清单长度（4 字节小端）。
// 每次只处理一个文件。包内的稿件一律为 JSON，导入时重新生成内容文件，程序和模板只取本机版本。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { jobs } = require('./site/design');
const { imagePaths } = require('./public-site');

const MAGIC = Buffer.from('YEYU/1\n'), LEGACY_MAGIC = Buffer.from('MAOZI/1\n');
const MiB = 1024 ** 2, LIMIT = 4096 * MiB, COUNT = 20000, INDEX = 8 * MiB;
const hash = data => createHash('sha256').update(data).digest();
const decode = data => new TextDecoder('utf-8', {fatal:true}).decode(data);
const active = 'site/content.json', images = 'site/assets/images';
const drafts = new Set(['classic', ...jobs].map(key => 'projects/' + key + '.json'));
const picture = /^[a-z0-9][a-z0-9-]{0,159}\.(?:webp|png|jpe?g|gif|avif)$/;
const invalid = '工程包格式或校验不正确，请重新导出原工程。';
const fileLimit = group => (group === 'images' ? 30 : 16) * MiB;

// 旧版原地升级，避免复制凭据或让两个版本同时写入同一工作区。空缓存目录不算已有数据。
function profile(appData, packaged, override) {
  const oldName = '毛子个人博客', name = require('./package.json').productName;
  if (override) return {dir:path.resolve(override), storageName:oldName};
  const suffix = packaged ? '' : '-设计版';
  const current = path.join(appData, name + suffix), old = path.join(appData, oldName + suffix);
  const used = dir => ['workspace', 'workspace.importing', 'config.json', 'ssh-hosts.json']
    .some(file => fs.existsSync(path.join(dir, file)));
  if (!used(current) && used(old)) return {dir:old, storageName:oldName};
  return {dir:current, storageName:name};
}

function check(condition, message = invalid) {
  if (!condition) throw new Error(message);
}

function readJSON(data) {
  try { return JSON.parse(decode(data)); }
  catch { throw new Error(invalid); }
}

function kind(name, {backupName}) {
  if (name === active || drafts.has(name)) return 'drafts';
  const base = path.posix.basename(name), dir = path.posix.dirname(name);
  check(name === dir + '/' + base);
  if (dir === 'backups' && base.endsWith('.json') && backupName.test(base.replace(/\.json$/, '.js'))) return 'backups';
  check((dir === images || dir === 'image-archive') && picture.test(base) && !/^(con|prn|aux|nul|com\d|lpt\d)\./.test(base));
  return 'images';
}

function checkImage(name, data) {
  const text = (i,j) => data.toString('latin1', i, j);
  const type = name.split('.').pop();
  const valid = {
    webp: text(0,4) === 'RIFF' && text(8,12) === 'WEBP' && data.readUInt32LE(4) + 8 === data.length && /^VP8[ XL]$/.test(text(12,16)),
    png: data.subarray(0,8).toString('hex') === '89504e470d0a1a0a' && text(12,16) === 'IHDR' && text(data.length-8,data.length-4) === 'IEND',
    jpg: data[0] === 255 && data[1] === 216 && data[2] === 255 && data.at(-2) === 255 && data.at(-1) === 217,
    gif: /^GIF8[79]a$/.test(text(0,6)), avif: /^ftypavi[fs]$/.test(text(4,12)),
  };
  check(data.length >= 24 && valid[type === 'jpeg' ? 'jpg' : type], '图片格式不匹配：' + name);
}

function summary() {
  const keys = new Set(), refs = new Set(), photos = new Set();
  const stats = {images:0, backups:0, skipped:0};
  return {
    stats,
    count(name, group, content, api) {
      if (group === 'images') {
        photos.add(path.posix.basename(name));
        stats.images++;
        return;
      }
      const key = api.projectKey(content.design?.theme);
      if (group === 'backups') stats.backups++;
      else {
        check(name === active || name === 'projects/' + key + '.json', '身份与草稿不匹配。');
        if (name === active) stats.siteName = content.site.name;
        keys.add(key);
      }
      for (const rel of imagePaths(content)) refs.add(path.posix.basename(rel));
    },
    result(bytes) {
      check(stats.siteName);
      return {...stats, bytes, drafts:keys.size, missing:[...refs].filter(name => !photos.has(name)).length};
    },
  };
}

function entries(root, api) {
  const files = [active];
  for (const [dir, accept] of [
    ['projects', name => name.endsWith('.js') && drafts.has('projects/' + name.replace(/\.js$/, '.json'))],
    ['backups', name => api.backupName.test(name)],
    [images, name => picture.test(name)], ['image-archive', name => picture.test(name)],
  ]) {
    const folder = path.join(root, dir);
    if (!fs.existsSync(folder)) continue;
    check(fs.realpathSync(folder) === folder, '请移除工作区中的目录链接后再导出。');
    for (const name of fs.readdirSync(folder)) {
      if (!accept(name)) continue;
      files.push(dir + '/' + name.replace(/\.js$/, '.json'));
      check(files.length <= COUNT, '工程超过 20,000 个文件，请退出软件后复制工作区。');
    }
  }
  return files;
}

async function pack(root, target, api) {
  root = fs.realpathSync(root);
  const folder = fs.realpathSync(path.dirname(target));
  check(folder !== root && !folder.startsWith(root + path.sep), '请把工程包保存到工作区以外的文件夹。');
  const report = summary(), files = [], tmp = path.join(folder, '.' + randomUUID() + '.tmp');
  let output, bytes = MAGIC.length;
  try {
    output = await fs.promises.open(tmp, 'wx', 0o600);
    await output.writeFile(MAGIC);
    for (const name of entries(root, api)) {
      const group = kind(name, api), source = path.join(root, name.replace(/\.json$/, '.js'));
      const stat = fs.lstatSync(source);
      check(stat.isFile() && fs.realpathSync(source) === source, '工程中存在非常规文件：' + name);
      check(stat.size <= fileLimit(group), '单个文件超过迁移上限：' + name);
      let data = await fs.promises.readFile(source), content;
      if (group === 'images') checkImage(name, data);
      else {
        try { content = api.parseContentText(decode(data)); }
        catch (err) {
          if (group !== 'backups') throw err;
          report.stats.skipped++;
          continue;
        }
        data = Buffer.from(JSON.stringify(content));
      }
      report.count(name, group, content, api);
      files.push({name, size:data.length, mtime:Math.max(0, Math.floor(stat.mtimeMs)), sha256:hash(data).toString('hex')});
      bytes += data.length;
      check(bytes <= LIMIT, '工程包超过 4 GiB，请退出软件后复制工作区。');
      await output.writeFile(data);
    }
    const index = Buffer.from(JSON.stringify({version:1, files}));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(index.length);
    check(index.length <= INDEX && bytes + index.length + 36 <= LIMIT, '工程过大，无法生成迁移包。');
    await output.writeFile(Buffer.concat([index, hash(index), length]));
    await output.sync();
    await output.close();
    output = null;
    fs.renameSync(tmp, target);
    return report.result(bytes + index.length + 36);
  } finally {
    await output?.close();
    fs.rmSync(tmp, {force:true});
  }
}

async function restore(file, stage, api) {
  const {size:bytes} = await file.stat();
  check(bytes > MAGIC.length + 36 && bytes <= LIMIT, '工程包为空、已损坏或超过 4 GiB。');
  async function read(size, position) {
    const buf = Buffer.alloc(size);
    for (let n = 0; n < size;) {
      const {bytesRead} = await file.read(buf, n, size - n, position + n);
      check(bytesRead > 0);
      n += bytesRead;
    }
    return buf;
  }
  const header = await read(LEGACY_MAGIC.length, 0);
  const magic = [MAGIC, LEGACY_MAGIC].find(tag => header.subarray(0, tag.length).equals(tag));
  check(magic);
  const footer = await read(36, bytes - 36), length = footer.readUInt32LE(32);
  const end = bytes - length - 36;
  check(length <= INDEX && end > magic.length);
  const index = await read(length, end);
  check(hash(index).equals(footer.subarray(0,32)));
  const {version, files} = readJSON(index) || {};
  check(version === 1 && Array.isArray(files) && files.length <= COUNT && index.equals(Buffer.from(JSON.stringify({version,files}))));
  const seen = new Set(), report = summary();
  let offset = magic.length;
  for (const {name, size, mtime, sha256} of files) {
    check(typeof name === 'string' && name.length <= 200 && !seen.has(name));
    seen.add(name);
    const group = kind(name, api);
    check(Number.isSafeInteger(size) && size > 0 && size <= fileLimit(group) && offset + size <= end);
    check(Number.isSafeInteger(mtime) && mtime >= 0 && mtime < 8640000000000000);
    let data = await read(size, offset), content;
    offset += size;
    check(hash(data).toString('hex') === sha256);
    if (group === 'images') checkImage(name,data);
    else {
      content = api.validateContent(readJSON(data));
      check(!data.includes('"__proto__":') && data.equals(Buffer.from(JSON.stringify(content))));
      data = api.serializeContent(content);
    }
    report.count(name, group, content, api);
    const target = path.join(stage, name.replace(/\.json$/, '.js'));
    fs.mkdirSync(path.dirname(target), {recursive:true});
    await fs.promises.writeFile(target, data, {flag:'wx', mode:0o600, flush:true});
    fs.utimesSync(target, mtime / 1000, mtime / 1000);
  }
  check(offset === end && seen.has(active));
  return report.result(bytes);
}

// 进程在两次 rename 之间中断时，启动先找回原工作区，不能创建一份新的示例稿。
function recover(root) {
  const marker = root + '.importing';
  if (!fs.existsSync(marker)) return;
  const id = fs.readFileSync(marker, 'utf8');
  check(/^[0-9a-f-]{36}$/.test(id), '迁移记录损坏，请先检查数据文件夹。');
  if (!fs.existsSync(root)) fs.renameSync(root + '-before-import-' + id, root);
  fs.rmSync(root + '.stage-' + id, {recursive:true, force:true, maxRetries:3});
  fs.unlinkSync(marker);
}

async function unpack(root, source, api, confirm) {
  check(/\.(yeyu|maozi)$/i.test(source) && fs.lstatSync(source).isFile(), '请选择 .yeyu 工程包或旧版 .maozi 工程包。');
  const id = randomUUID(), stage = root + '.stage-' + id, backupPath = root + '-before-import-' + id;
  recover(root);
  api.atomicWrite(root + '.importing', id);
  try {
    fs.mkdirSync(stage, {mode:0o700});
    const file = await fs.promises.open(source, 'r');
    let stats;
    try { stats = await restore(file, stage, api); }
    finally { await file.close(); }
    api.initWorkspace(stage);
    if (!await confirm(stats)) return {ok:false, canceled:true};
    fs.renameSync(root, backupPath);
    fs.renameSync(stage, root);
    return {...stats, ok:true, canceled:false, backupPath};
  } finally { recover(root); }
}

module.exports = {profile, pack, unpack, recover};
