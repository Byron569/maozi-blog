/* 仅构建时执行。模板数据保持可解析，AI 依赖打入独立模块，仍在首次推荐时加载。 */
'use strict';
const fs = require('node:fs'), path = require('node:path'), esbuild = require('esbuild');
const root = path.resolve(__dirname,'..');
const options = {charset:'utf8', minify:true, legalComments:'eof', target:'esnext'};
function compile(file) {
  if (file === 'ai-graph.js') return Buffer.from(esbuild.buildSync({
    ...options, absWorkingDir:root, entryPoints:[file], platform:'node', bundle:true,
    external:['./renderer/template-catalog'], write:false,
  }).outputFiles[0].contents);
  const data = fs.readFileSync(path.join(root,file));
  if (file === 'site/content.js' || !/\.(css|js)$/.test(file) || file.startsWith('node_modules/')) return data;
  const loader = path.extname(file).slice(1);
  // 保留渐变端点和动画声明，样式仅压缩空白。
  return Buffer.from(esbuild.transformSync(data,{...options,loader,minify:loader==='js',minifyWhitespace:true}).code);
}
function prepare({buildPath}) {
  // 只处理打包器确实保留的应用文件，不重写生产依赖或源码。
  for (const file of fs.readdirSync(buildPath,{recursive:true})) {
    const rel = file.replaceAll('\\','/');
    if (/^(?:(?:site|renderer)\/)?[\w-]+\.(js|css)$/.test(rel) || rel === 'site/fonts/fonts.css') {
      fs.writeFileSync(path.join(buildPath,file),compile(rel));
    }
  }
}
module.exports = {compile,prepare};
