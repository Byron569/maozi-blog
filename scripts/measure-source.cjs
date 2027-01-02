// 用法：node scripts/measure-source.cjs <基线> [待测版本]。可以传 Git 版本或项目根目录；省略待测版本时计入本地新增文件。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const base = process.argv[2] || 'baf6794554627b10bdb370fbaf107e5aba0f4c12';
const git = (...args) => execFileSync('git', args, { cwd:root, encoding:'utf8' });
function walk(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).filter(e => e.name !== 'node_modules').flatMap(e => {
    const file = path.join(dir, e.name);
    return e.isDirectory() ? walk(file) : [file];
  });
}

function total(files, read) {
  const stats = {JS:[0,0], CSS:[0,0], HTML:[0,0], '全部':[0,0], '扣除 fonts.css':[0,0]};
  for (const file of files.filter(f => /\.(js|css|html)$/.test(f))) {
    const source = read(file);
    const lines = source.split('\n').length - 1, bytes = Buffer.byteLength(source);
    const keys = [path.extname(file).slice(1).toUpperCase(), '全部'];
    if (path.basename(file) !== 'fonts.css') keys.push('扣除 fonts.css');
    for (const key of keys) {
      stats[key][0] += lines;
      stats[key][1] += bytes;
    }
  }
  return stats;
}
const disk = dir => total(walk(path.join(dir, 'app')), file => fs.readFileSync(file,'utf8'));
const measure = ref => fs.existsSync(path.join(ref, 'app')) ? disk(ref)
  : total(git('ls-tree','-r','--name-only',ref,'--','app').split('\n'), f => git('show',ref + ':' + f));
const before = measure(base);
const after = measure(process.argv[3] || root);
const delta = (a,b) => ((b/a-1)*100).toFixed(2) + '%';
console.log('类别\t原行数\t现行数\t行数变化\t原字节\t现字节\t字节变化');
for (const [key, [lines,bytes]] of Object.entries(before)) {
  const [l,b] = after[key];
  console.log([key,lines,l,delta(lines,l),bytes,b,delta(bytes,b)].join('\t'));
}
