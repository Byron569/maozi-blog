#!/usr/bin/env node
/* 为 ZIP 内的文件名補上 UTF-8 标记（general purpose bit 11）。
 *
 * 背景：macOS 的 ditto 打包中文文件名时不设置该标记，部分 Windows / Linux
 * 解压工具会把「毛子个人博客.app」显示成乱码。这里直接修正本地文件头与
 * 中央目录中的 flags 字段，不改变压缩数据与 CRC，因此不影响代码签名。
 *
 * 用法：node scripts/fix-zip-utf8.js <zip 文件>
 */
'use strict';

const fs = require('fs');

function fixZipUtf8Flags(zipPath) {
  const buf = fs.readFileSync(zipPath);
  // 从文件尾部向前查找 EOCD（End of Central Directory）签名 PK\x05\x06
  let eocd = -1;
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP 文件（找不到中央目录结尾）');
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    return { entries: 0, patched: 0, skipped: 'ZIP64' };
  }
  let p = cdOffset;
  let patched = 0;
  for (let i = 0; i < total; i += 1) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) {
      throw new Error('ZIP 中央目录结构异常（第 ' + (i + 1) + ' 项）');
    }
    const flags = buf.readUInt16LE(p + 8);
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    if ((flags & 0x800) === 0) {
      buf.writeUInt16LE(flags | 0x800, p + 8);
      if (localOffset + 30 <= buf.length && buf.readUInt32LE(localOffset) === 0x04034b50) {
        const localFlags = buf.readUInt16LE(localOffset + 6);
        buf.writeUInt16LE(localFlags | 0x800, localOffset + 6);
      }
      patched += 1;
    }
    p += 46 + nlen + elen + clen;
  }
  fs.writeFileSync(zipPath, buf);
  return { entries: total, patched, skipped: null };
}

module.exports = { fixZipUtf8Flags };

if (require.main === module) {
  const target = process.argv[2];
  if (!target) {
    console.error('用法：node scripts/fix-zip-utf8.js <zip 文件>');
    process.exit(1);
  }
  try {
    const res = fixZipUtf8Flags(target);
    console.log(`[fix-zip-utf8] ${target}: 共 ${res.entries} 项，补写 UTF-8 标记 ${res.patched} 项${res.skipped ? '（跳过：' + res.skipped + '）' : ''}`);
  } catch (err) {
    console.error('[fix-zip-utf8] 失败：', err.message);
    process.exit(1);
  }
}
