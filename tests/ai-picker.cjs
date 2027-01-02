/* 真 Electron、真 LangGraph 和打包后的预览。模拟钥匙串与服务商，禁止访问外部网络。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {randomUUID} = require('node:crypto');
const {_electron} = require('playwright-core');
const AdmZip = require('../app/node_modules/adm-zip');
const root = path.resolve(__dirname,'../app'), exe = process.env.MAOZI_TEST_EXECUTABLE;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'yeyu-picker-'));
const secret = 'test-' + randomUUID();
const brief = '想记录登山和露营的见闻，喜欢森林绿和温暖的阳光。';
const choices = [
  {id:'alpine',reason:'常青树和帐篷呼应露营，暖黄色让林间多了阳光。'},
  {id:'canopy',reason:'大叶绿植与飞鸟适合记录自然观察。'},
  {id:'coast',reason:'轻快的风景版画适合收集沿途的照片。'},
];

async function run() {
  const env = {...process.env, MAOZI_USER_DATA:path.join(tmp,'user')};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath:exe || require(path.join(root,'node_modules/electron')),
    cwd:exe ? path.dirname(exe) : root, env, args:exe ? ['--disable-gpu'] : ['--disable-gpu',root],
  });
  try {
    await app.evaluate(({dialog,safeStorage}, {tmp,choices,secret}) => {
      dialog.showSaveDialog = async (_,opts) => ({filePath:tmp+'/site.'+opts.filters[0].extensions[0]});
      const vault = new Map();
      safeStorage.isAsyncEncryptionAvailable = async () => true;
      safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
      safeStorage.encryptStringAsync = async value => {
        const id = 'test-vault-'+vault.size;
        vault.set(id,value);
        return Buffer.from(id);
      };
      safeStorage.decryptStringAsync = async data => ({result:vault.get(data.toString())});
      globalThis.calls = [];
      globalThis.fetch = async (url,{headers,body,signal}) => {
        const claude = url === 'https://api.anthropic.com/v1/messages';
        globalThis.calls.push({url,body,auth:claude ? headers['x-api-key'] === secret : headers.Authorization === 'Bearer '+secret});
        if (globalThis.mode === 'deny') return new Response(secret,{status:401});
        if (globalThis.mode === 'wait') return new Promise((_,reject) => signal.addEventListener('abort',() => {
          globalThis.aborted = true;
          reject(new Error(secret));
        },{once:true}));
        const text = JSON.stringify({choices});
        return Response.json(claude ? {content:[{type:'text',text}]} : {choices:[{message:{content:text}}]});
      };
    },{tmp,choices,secret});
    const p = await app.firstWindow(), errors = [];
    p.on('pageerror',e => errors.push(e.message));
    p.setDefaultTimeout(10000);
    const click = s => p.locator(s).click();
    const call = method => p.evaluate(k => window.maozi[k](),method);
    const calls = () => app.evaluate(() => globalThis.calls);
    const mode = value => app.evaluate((_,v) => {globalThis.mode = v;},value);
    const selected = id => p.frameLocator('#blog-chooser iframe').locator('html[data-theme='+id+']').waitFor();
    const shot = async name => {
      if (!env.YEYU_SHOTS) return;
      await p.mouse.move(5,5);
      await p.waitForTimeout(400);
      await p.screenshot({path:path.join(env.YEYU_SHOTS,name+'.jpg'),quality:92});
    };
    const configure = async provider => {
      await p.selectOption('#ai-provider',provider);
      assert.equal(await p.inputValue('#ai-key'),'');
      assert.equal(await p.getAttribute('#ai-key','type'),'password');
      assert.equal(await p.locator('#ai-advanced').evaluate(el => el.open),false);
      await p.fill('#ai-key',secret);
      await click('#ai-save');
      await p.locator('#ai-brief').waitFor();
      assert.equal(await p.inputValue('#ai-key'),'');
      const info = await call('aiConfig');
      assert.equal(info.config.provider,provider);
      assert.equal(info.config.storage,'device');
      assert.ok(!JSON.stringify(info).includes(secret));
    };
    await p.bringToFront();
    await selected('paper');
    const before = await call('loadContent');
    assert.equal((await call('getAppInfo')).dataDir,env.MAOZI_USER_DATA);
    await click('#choose-ai');
    await p.locator('#ai-key').waitFor();
    await shot('ai-key');
    for (const [prefix,provider] of [['sk-ant-','anthropic'],['sk-proj-','openai']]) {
      await p.fill('#ai-key',prefix+secret);
      assert.equal(await p.inputValue('#ai-provider'),provider);
      await p.fill('#ai-key','');
    }
    await p.fill('#ai-key','sk-'+secret);
    assert.equal(await p.inputValue('#ai-provider'),'');
    await click('#ai-save');
    await p.locator('#ai-notice').filter({hasText:'服务商'}).waitFor();
    assert.equal((await call('aiConfig')).config.hasKey,false);
    await p.selectOption('#ai-provider','deepseek');
    assert.ok((await p.inputValue('#ai-key')) === 'sk-'+secret);
    await configure('openai');
    assert.equal((await calls()).length,0);
    await p.fill('#ai-brief',brief);
    await mode('deny');
    await click('#ai-submit');
    await p.locator('#ai-notice').filter({hasText:'授权失败'}).waitFor();
    assert.ok(!(await p.innerText('#ai-panel')).includes(secret));
    assert.equal((await calls())[0].url,'https://api.openai.com/v1/chat/completions');
    await mode('wait');
    await click('#ai-submit');
    for (let n=0;n<50 && (await calls()).length<2;n++) await p.waitForTimeout(50);
    await click('#ai-cancel');
    await click('#ai-settings');
    assert.equal(await app.evaluate(() => globalThis.aborted),true);
    await configure('anthropic');
    await mode('ok');
    await p.fill('#ai-brief',brief);
    await click('#ai-submit');
    await p.locator('[data-ai-choice=alpine][aria-pressed=true]').waitFor();
    await selected('alpine');
    assert.equal(await p.locator('[data-ai-choice]').count(),3);
    await p.locator('[data-ai-choice] img').evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
    await shot('ai-result');
    await p.keyboard.press('ArrowDown');
    await selected('canopy');
    await click('[data-ai-choice=coast]');
    await selected('coast');
    await click('#blog-chooser [data-device=mobile]');
    await click('[data-ai-choice=alpine]');
    await selected('alpine');
    await shot('ai-mobile');
    assert.deepEqual(await call('loadContent'),before);
    await click('#choose-confirm');
    await p.locator('#start-dialog[open]').waitFor();
    assert.match(await p.innerText('#start-style'),/林间营地/);
    await p.fill('#start-name','仅限本机的昵称');
    await click('#start-submit');
    await p.waitForSelector('#save-state[data-kind=saved]');
    const data = (await call('loadContent')).content;
    assert.equal(data.design.look,'alpine');
    await click('#btn-choose-blog');
    await click('#choose-ai');
    await p.fill('#ai-brief',brief);
    await click('#ai-submit');
    await p.locator('[data-ai-choice=alpine]').waitFor();
    await click('[data-ai-choice=canopy]');
    await click('#ai-back');
    await selected('canopy');
    await click('#choose-cancel');
    assert.deepEqual((await call('loadContent')).content,data);
    const log = await calls();
    assert.equal(log.length,4);
    assert.equal(log.at(-1).url,'https://api.anthropic.com/v1/messages');
    for (const {auth,body} of log) {
      assert.ok(auth && !body.includes(secret) && !body.includes(data.site.name));
      const sent = JSON.parse(JSON.parse(body).messages.at(-1).content);
      assert.equal(sent.brief,brief);
      assert.equal(sent.candidates.length,50);
      assert.equal(new Set(sent.candidates.map(c => c.id)).size,50);
      assert.ok(sent.candidates.some(c => c.id === 'canopy' && c.name === '雨林来客'));
    }
    const absent = ['ai-settings.json',secret,brief,'test-vault-','api.anthropic.com'];
    const inspect = buf => { for (const value of absent) assert.ok(!buf.includes(value)); };
    const file = path.join(env.MAOZI_USER_DATA,'ai-settings.json');
    assert.ok(!fs.readFileSync(file).includes(secret));
    const backup = await call('exportProject');
    assert.ok(backup.ok);
    inspect(fs.readFileSync(backup.path));
    const zip = new AdmZip((await call('exportZip')).path);
    assert.ok(zip.getEntry('art/alpine.svg'));
    for (const entry of zip.getEntries()) {
      inspect(entry.entryName);
      inspect(entry.getData());
    }
    await click('#btn-choose-blog');
    await click('#choose-ai');
    await click('#ai-settings');
    await click('#ai-clear');
    await click('#ai-clear');
    await p.locator('#ai-clear').waitFor({state:'hidden'});
    assert.equal((await call('aiConfig')).config.hasKey,false);
    assert.ok(!fs.existsSync(file));
    assert.deepEqual(errors,[]);
    console.log('✓ AI 选款 · 模拟鉴权、取消、切服务商、键盘/手机实景、确认与撤回、备份和公开 ZIP 隔离、移除密钥');
  } finally {
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(()=>{});
    await app.close();
  }
}
run().catch(e => {console.error(e);process.exitCode=1;}).finally(() => fs.rmSync(tmp,{recursive:true,force:true}));
