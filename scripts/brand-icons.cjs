// 在 macOS 上执行 node scripts/brand-icons.cjs，将同一矢量标志输出为三个平台的图标格式。
const fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('../tests/node_modules/playwright-core');
const dir = path.resolve(__dirname,'../app/assets');
const mark = fs.readFileSync(path.resolve(__dirname,'../app/renderer/mark.svg'),'utf8');
const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'yeyu-'));
const iconset = path.join(folder,'icon.iconset');
async function build() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  try {
    fs.mkdirSync(iconset);
    const p = await browser.newPage();
    const render = async (size, mac=false) => {
      await p.setViewportSize({width:size,height:size});
      await p.setContent(`<style>body {margin:0;display:grid;place-items:center;height:100vh}svg {width:${mac ? '82%' : '98%'};${mac ? 'filter:drop-shadow(0 2vh 2vh #1d255937)' : ''}}</style>${mark}`);
      return p.screenshot({omitBackground:true});
    };
    for (const n of [16,32,128,256,512]) for (const factor of [1,2]) {
      const data = await render(n*factor,true);
      fs.writeFileSync(path.join(iconset,`icon_${n}x${n}${factor===1 ? '' : '@2x'}.png`),data);
    }
    execFileSync('iconutil',['-c','icns',iconset,'-o',path.join(dir,'icon.icns')]);
    for (const size of [512,1024]) fs.writeFileSync(path.join(dir,size===512?'icon.png':'icon-1024.png'),await render(size));
    const sizes = [16,24,32,48,64,128,256], index = Buffer.alloc(6 + 16*sizes.length), parts = [index];
    index[2] = 1; index[4] = sizes.length;
    let offset=index.length;
    for (const [i,size] of sizes.entries()) {
      const bytes=await render(size), pos=6+i*16;
      index[pos]=index[pos+1]=size%256;
      index[pos+4]=1; index[pos+6]=32;
      index.writeUInt32LE(bytes.length,pos+8); index.writeUInt32LE(offset,pos+12);
      parts.push(bytes); offset+=bytes.length;
    }
    fs.writeFileSync(path.join(dir,'icon.ico'),Buffer.concat(parts));
  } finally { await browser.close(); fs.rmSync(folder,{recursive:true,force:true}); }
}
build().catch(e=>{console.error(e);process.exitCode=1});
