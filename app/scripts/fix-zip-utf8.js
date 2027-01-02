#!/usr/bin/env node
/* ditto 的中文文件名未设置 UTF-8 标记。只读目录与本地文件头，保留压缩数据、CRC 和签名。 */
'use strict';
const fs = require('node:fs');

function fixZipUtf8Flags(zipPath) {
  const fd = fs.openSync(zipPath,'r+');
  function read(position,length) {
    const chunk = Buffer.alloc(length);
    if (fs.readSync(fd,chunk,0,length,position) !== length) throw Error('ZIP 文件不完整');
    return chunk;
  }
  try {
    const size = fs.fstatSync(fd).size;
    const tail = read(Math.max(0,size-65557), Math.min(size,65557)); // 22 字节目录结尾 + 最长注释
    let end = tail.length-22;
    while (end >= 0 && (tail.readUInt32LE(end) !== 0x06054b50 || end+22+tail.readUInt16LE(end+20) !== tail.length)) end--;
    if (end < 0) throw Error('不是有效的 ZIP 文件（找不到中央目录结尾）');
    const entries = tail.readUInt16LE(end+10), length = tail.readUInt32LE(end+12), offset = tail.readUInt32LE(end+16);
    if (entries === 0xffff || offset === 0xffffffff || length === 0xffffffff) return {entries:0,patched:0,skipped:'ZIP64'};
    if (offset+length > size-tail.length+end) throw Error('ZIP 中央目录越界');
    const directory = read(offset,length), flags = [];
    for (let i=0, p=0; i<entries; i++) {
      if (p+46 > length || directory.readUInt32LE(p) !== 0x02014b50) throw Error('ZIP 中央目录结构异常');
      const local = directory.readUInt32LE(p+42);
      if (local+30 > offset || read(local,4).readUInt32LE() !== 0x04034b50) throw Error('ZIP 本地文件头异常');
      if (!(directory[p+9] & 8)) flags.push([p+9,local+7]);
      p += 46 + directory.readUInt16LE(p+28) + directory.readUInt16LE(p+30) + directory.readUInt16LE(p+32);
    }
    for (const [index,local] of flags) {
      directory[index] |= 8;
      fs.writeSync(fd,Buffer.of(read(local,1)[0] | 8),0,1,local);
    }
    if (flags.length) fs.writeSync(fd,directory,0,length,offset);
    return {entries,patched:flags.length,skipped:null};
  } finally { fs.closeSync(fd); }
}

module.exports = {fixZipUtf8Flags};
if (require.main === module) {
  if (!process.argv[2]) throw Error('用法：node scripts/fix-zip-utf8.js <zip 文件>');
  console.log(fixZipUtf8Flags(process.argv[2]));
}
