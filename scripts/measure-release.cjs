// 用法：node scripts/measure-release.cjs 2.1.0-rc.7 2.1.0-rc.8
// 在打包后的目录统计。site 在 ASAR 目录中标为 unpacked，按索引只计算一次。
'use strict';
const fs = require('node:fs'), path = require('node:path');
const local = require('node:module').createRequire(path.resolve(__dirname, '../app/package.json'));
const {productName:name, version} = local('./package.json'), asar = local('@electron/asar');
const platforms = {
  'macOS-arm64': [name + '-darwin-arm64', name + '.app', 'Contents', 'Resources'],
  'Windows-x64': [name + '-win32-x64', 'resources'],
};
function measure(v, platform) {
  const dist = path.resolve(__dirname, '../dist', v);
  const archive = path.join(dist, ...platforms[platform], 'app.asar');
  const zip = path.join(dist, [name,v,platform].join('-') + '.zip');
  const totals = {'应用与站点':0, 'AI 含依赖':0, '其他生产依赖':0};
  for (const entry of asar.listPackage(archive)) {
    const file = entry.slice(1).split(path.sep).join('/');
    if (!/\.(?:[cm]?js|css|html)$/.test(file)) continue;
    const group = file === 'ai-graph.js' ? 'AI 含依赖' : file.startsWith('node_modules/') ? '其他生产依赖' : '应用与站点';
    totals[group] += asar.statFile(archive,file).size;
  }
  totals['代码合计'] = Object.values(totals).reduce((sum,n) => sum+n, 0);
  totals['app.asar 文件'] = fs.statSync(archive).size;
  totals['完整安装 ZIP'] = fs.statSync(zip).size;
  return totals;
}
const [baseline = '2.1.0-rc.7', target = version, only] = process.argv.slice(2);
for (const platform of only ? [only] : Object.keys(platforms)) {
  const before = measure(baseline, platform), after = measure(target, platform);
  console.log([platform + '（字节）',baseline,target,'变化'].join('\t'));
  for (const [group, n] of Object.entries(before)) {
    console.log([group,n,after[group],((after[group]/n-1)*100).toFixed(2)+'%'].join('\t'));
  }
}
