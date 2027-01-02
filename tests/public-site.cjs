'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { create, problem, editions, themes, jobs } = require('../app/site/design');
const { withPublicSite } = require('../app/public-site');

const source = path.resolve(__dirname, '../app/site');
const read = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
const content = dir => JSON.parse(read(dir, 'content.js').split('window.MAOZI_CONTENT = ')[1].trim().slice(0, -1));
const serialize = data => 'window.MAOZI_CONTENT = ' + JSON.stringify(data, null, 2) + ';\n';
const images = dir => fs.readdirSync(path.join(dir, 'assets/images')).sort();
const sheets = html => [...html.matchAll(/href="([^"]+\.css)"/g)].map(match => match[1]);

test('每种外观只导出所需的模板样式，保持共享层叠顺序与离线文件一致', async () => {
  const all = sheets(read(source,'index.html'));
  const shared = ['fonts/fonts.css','styles.css','custom.css','mobile.css','mobile-classic.css','mobile-profile.css'];
  const templates = [...Object.keys(themes), ...jobs, ...Object.keys(editions),'folio','landscape','chronicle'];
  for (const name of templates) {
    const data = content(source);
    if (jobs.includes(name) || ['folio','landscape','chronicle'].includes(name)) {
      data.design = create({theme:jobs.includes(name) ? name : jobs[0],profile:{blocks:Array.from({length:3},() => ({items:[]}))},
        look:jobs.includes(name) ? 'auto' : name});
    } else data.design = create(Object.hasOwn(themes,name) ? {theme:name} : {look:name});
    await withPublicSite(source,data,serialize,dir => {
      const kept = sheets(read(dir,'index.html'));
      assert.deepEqual(kept,all.filter(file => kept.includes(file)),name);
      for (const file of shared) assert.ok(kept.includes(file),file);
      for (const file of all) assert.equal(fs.existsSync(path.join(dir,file)),kept.includes(file),name+' '+file);
      assert.ok(kept.length < all.length, name);
      if (name !== 'dark') {
        const css = kept.map(file => read(dir,file)).join('\n');
        assert.ok(css.includes(editionMarker(name)), name);
      }
    });
  }
  function editionMarker(name) {
    return Object.hasOwn(editions,name) ? 'art/' + name + '.svg' : 'html[data-theme="' + name + '"]';
  }
});

test('旧内容仍能离线显示，脚本、样式、字体和图片均可用', async () => {
  const old = content(source);
  delete old.design;
  await withPublicSite(source, old, serialize, dir => {
    assert.deepEqual(content(dir), old);
    for (const [, rel] of read(dir, 'index.html').matchAll(/(?:href|src)="([^"#]+)"/g)) {
      assert.ok(fs.existsSync(path.join(dir, rel)), rel);
    }
    assert.deepEqual(fs.readdirSync(path.join(dir, 'fonts')), fs.readdirSync(path.join(source, 'fonts')));
    assert.deepEqual(images(dir), images(source));
  });
});

test('隐藏的栏目、配图、联系方式及文案只留在本地，公开文件自动清理', async t => {
  const local = fs.mkdtempSync(path.join(os.tmpdir(), 'maozi-edit-test-'));
  t.after(() => fs.rmSync(local, { recursive: true, force: true }));
  fs.cpSync(source, local, { recursive: true });
  const data = content(local);
  data.design = create();
  data.design.hidden = data.design.order.slice();
  data.site.email = 'private-test@example.com';
  data.site.wechat = data.site.booking = data.site.city = data.contact.lede = 'private-test';
  data.about.body = data.works[0].story = data.notes[0].body = data.frames[0].caption = 'private-test';
  for (const key of ['nav-journal', 'sub-about', 'primary', 'secondary', 'scroll', 'headerButton', 'storiesKicker',
    'journalIntro', 'sheetHand', 'aboutKicker', 'contactTitle', 'messageHint']) data.design.copy[key] = 'private-test';
  data.design.links = [['private-test', 'https://example.com/private-test']];
  data.design.stats = data.design.details = [['private-test', 'private-test']];
  const original = serialize(data);
  const html = read(local, 'index.html');
  fs.writeFileSync(path.join(local, 'content.js'), original);
  fs.writeFileSync(path.join(local, 'content.previous.js'), original);
  fs.writeFileSync(path.join(local, 'assets/images/orphan.webp'), 'private-test');
  fs.writeFileSync(path.join(local, 'old-theme.css'), '/* private-test */');
  fs.writeFileSync(path.join(local, 'fonts/retired.css'), '/* private-test */');
  const photos = images(local);
  let temporary;
  await withPublicSite(local, data, serialize, async dir => {
    temporary = dir;
    await new Promise(resolve => setImmediate(resolve));
    assert.doesNotMatch(read(dir, 'content.js') + read(dir, 'index.html'), /private-test/);
    assert.equal(fs.existsSync(path.join(dir, 'content.previous.js')), false);
    assert.equal(fs.existsSync(path.join(dir, 'old-theme.css')), false);
    assert.equal(fs.existsSync(path.join(dir, 'fonts/retired.css')), false);
    assert.equal(fs.existsSync(path.join(dir,'looks-gallery.css')),false);
    for (const rel of sheets(read(dir,'index.html'))) {
      assert.equal(read(dir, rel), read(local, rel));
    }
    const draft = content(dir);
    assert.equal(problem(draft.design), '');
    for (const list of ['stats', 'services', 'history', 'clients', 'details', 'links']) assert.deepEqual(draft.design[list], []);
    for (const list of ['works', 'frames', 'notes']) assert.deepEqual(draft[list], []);
    assert.deepEqual(images(dir), ['hero.webp', 'placeholder-cover.webp', 'placeholder-gallery.webp']);
  });
  assert.equal(fs.existsSync(temporary), false);
  assert.equal(read(local, 'content.js'), original);
  assert.equal(read(local, 'index.html'), html);
  assert.deepEqual(images(local), photos);
  assert.equal(serialize(data), original);
});

test('换用通用版式后移除旧首屏文案，保留当前信息卡和仍然显示的栏目', async () => {
  const data = content(source);
  data.design = create({look:'bloom', copy:{
    coords:'private-test', prefix:'private-test', scroll:'private-test',
    roll:'周末散步', clientsNote:'公开说明', formPlace:'地址', placeHint:'城市', formType:'主题', types:'交流\n来信',
  }});
  data.hero.topRight = '近期安排';
  await withPublicSite(source, data, serialize, dir => {
    const draft = content(dir);
    assert.doesNotMatch(serialize(draft), /private-test/);
    assert.equal(draft.hero.topRight, data.hero.topRight);
    for (const key of ['roll', 'clientsNote', 'formPlace', 'placeHint', 'formType', 'types']) {
      assert.equal(draft.design.copy[key], data.design.copy[key]);
    }
    assert.deepEqual(fs.readdirSync(path.join(dir, 'art')), ['bloom.svg']);
  });
  assert.equal(data.design.copy.coords, 'private-test');
});

test('图文首屏保留原文，空列表和可选表单项的从属文案不公开', async () => {
  const data = content(source);
  data.design = create({
    theme:'paper', services:[], history:[], clients:[[' ', '']],
    copy:{
      prefix:'标题前缀', coords:'公开地点', scroll:'继续阅读',
      clientsNote:'private-test', clientsTitle:'private-test', historyTitle:'private-test', servicesTitle:'private-test',
      formPlace:' ', placeHint:'private-test', formType:'', types:'private-test',
    },
  });
  await withPublicSite(source, data, serialize, dir => {
    const draft = content(dir);
    assert.doesNotMatch(serialize(draft), /private-test/);
    for (const key of ['prefix', 'coords', 'scroll', 'formMessage']) {
      assert.equal(draft.design.copy[key], data.design.copy[key]);
    }
  });
});

test('职业主页只使用自己的信息卡，分类选项为空时连同标签一起移除', async () => {
  const data = content(source);
  data.design = create({ theme:'engineer', copy:{
    coords:'private-test', prefix:'private-test', scroll:'private-test', roll:'private-test',
    clientsNote:'private-test', formType:'private-test', types:'  ', formPlace:'', placeHint:'private-test',
  }, profile:{
    panelTitle:'本周', panel:'整理旧照片',
    blocks:['项目','技术栈','经历'].map(title => ({title, intro:'', items:[]})),
  }});
  data.hero.topRight = 'private-test';
  assert.equal(problem(data.design), '');
  await withPublicSite(source, data, serialize, dir => {
    const draft = content(dir);
    assert.doesNotMatch(serialize(draft), /private-test/);
    assert.deepEqual(draft.design.profile, data.design.profile);
    assert.equal(problem(draft.design), '');
  });
});

test('保留可见栏目、共享的图片和公开城市，正确转义网页与分享信息', async () => {
  const data = content(source);
  data.design = create({ theme: 'paper', hidden: ['contact', 'stories'], primaryTarget: 'journal' });
  data.design.order.reverse();
  data.notes[0].hideImage = true;
  data.notes[1].image = data.works[0].cover;
  data.site.seoTitle = '标题</title><a>$&';
  data.site.seoDescription = '测试 " & < >';
  await withPublicSite(source, data, serialize, dir => {
    const draft = content(dir);
    assert.deepEqual(draft.design.order, data.design.order);
    assert.equal(draft.design.copy.primary, data.design.copy.primary);
    assert.equal(draft.design.copy.secondary, '');
    assert.equal(draft.site.city, data.site.city);
    assert.equal(draft.site.email, '');
    assert.deepEqual(draft.about, data.about);
    assert.equal(draft.notes[0].image, '');
    assert.equal(fs.existsSync(path.join(dir, data.notes[0].image)), false);
    assert.ok(fs.existsSync(path.join(dir, data.notes[1].image)));
    const html = read(dir, 'index.html');
    assert.ok(html.includes('<title>标题&lt;/title&gt;&lt;a&gt;$&amp;</title>'));
    assert.ok(html.includes('property="og:description" content="测试 &quot; &amp; &lt; &gt;"'));
  });
});

test('隐藏表单和全部手记配图，发布失败也清理临时副本', async () => {
  const data = content(source);
  data.design = { textNotes: true, showForm: false, copy: { subject: 'private-test' } };
  let temporary;
  await assert.rejects(withPublicSite(source, data, serialize, async dir => {
    temporary = dir;
    const draft = content(dir);
    assert.equal(draft.site.email, data.site.email);
    assert.equal(draft.design.copy.subject, '');
    assert.ok(draft.notes.every(n => n.image === ''));
    assert.ok(data.notes.every(n => !fs.existsSync(path.join(dir, n.image))));
    throw new Error('模拟发布失败');
  }), /模拟发布失败/);
  assert.equal(fs.existsSync(temporary), false);
});

test('微调按当前版式分别输出手机和电脑坐标，隐藏作品或手记不暴露其编号', async () => {
  const data = content(source);
  const id = data.notes[0].id;
  data.design = create({look:'ink', hidden:['stories'], offsets:{
    'ink-desktop':{'top.hero.titleEn':[24,8], 'work.private-test.title':[12,18]},
    'ink-mobile':{['note.' + id + '.title']:[-4,3], 'note.private-test.image':[9,8]},
    'bloom-mobile':{cover:[56,9]},
  }});
  assert.equal(problem(data.design),'');
  await withPublicSite(source, data, serialize, dir => {
    const published = content(dir);
    assert.deepEqual(published.design.offsets, {
      'ink-desktop':{'top.hero.titleEn':[24,8]}, 'ink-mobile':{['note.' + id + '.title']:[-4,3]},
    });
    assert.ok(fs.existsSync(path.join(dir, 'placement.js')));
    assert.ok(fs.existsSync(path.join(dir, 'fonts/OFL.txt')));
    assert.doesNotMatch(read(dir, 'content.js'), /private-test/);
  });
  assert.equal(Object.keys(data.design.offsets).length, 3);
  for (const xy of [[1,2,3], [1.5,0], [3000,0], ['13',5], [null,5]]) {
    assert.match(problem({offsets:{'ink-desktop':{cover:xy}}}), /位置/);
  }
});

test('不公开无效链接，后续有效链接的微调位置仍对应原行号', async () => {
  const data = content(source);
  const link = ['工作室', 'https://example.com/studio'];
  data.design = create({
    links:[['private-test', ''], link],
    offsets:{'dark-desktop':{'contact.links.1':[17,52]}},
  });
  await withPublicSite(source, data, serialize, dir => {
    const {design} = content(dir);
    assert.equal(problem(design), '');
    assert.deepEqual(design.links, [['',''], link]);
    assert.deepEqual(design.offsets, data.design.offsets);
    assert.doesNotMatch(read(dir, 'content.js'), /private-test/);
  });
  assert.equal(data.design.links[0][0], 'private-test');
});

test('职业草稿不公开旧图文模板残留字段和照片', async () => {
  const data = content(source);
  data.design = create({theme:'campus',profile:{
    panelTitle:'校园', panel:'', blocks:Array.from({length:3}, () => ({title:'',intro:'',items:[]})),
  }});
  data.design.stats = [['秘密字段','仅限本机']];
  data.works[0].story = data.about.body = data.frames[0].caption = '秘密字段';
  await withPublicSite(source, data, serialize, dir => {
    assert.doesNotMatch(read(dir,'content.js'),/秘密字段/);
    assert.ok(!images(dir).includes('about.webp'));
  });
});

test('单篇草稿文字、编号、独占图片与位置不公开，共用照片和其他条目的顺序保留', async () => {
  const data = content(source);
  const work = data.works[1], note = data.notes[1];
  Object.assign(work, {draft:true, id:'private-work', story:'不公开的作品故事'});
  Object.assign(note, {draft:true, id:'private-note', body:'不公开的文章正文'});
  data.notes[0].draft = false;
  data.notes[0].image = work.gallery[0];
  data.design = create({offsets:{
    'dark-desktop':{'work.private-work.image':[100,70], 'note.private-note.title':[23,10], 'work.w1.title':[3,1]},
    'dark-mobile':{'note.private-note.image':[6,-9], 'note.n1.title':[-8,5]},
  }});
  const original = structuredClone(data);
  await withPublicSite(source, data, serialize, dir => {
    const out = content(dir);
    assert.doesNotMatch(read(dir, 'content.js'), /private-|不公开的|"draft"/);
    assert.deepEqual(out.works.map(w => w.id), ['w1','w3','w4']);
    assert.deepEqual(out.notes.map(n => n.id), ['n1','n3']);
    assert.deepEqual(out.design.offsets, {
      'dark-desktop':{'work.w1.title':[3,1]}, 'dark-mobile':{'note.n1.title':[-8,5]},
    });
    for (const file of [work.cover, work.gallery[1], note.image]) assert.ok(!fs.existsSync(path.join(dir, file)));
    assert.ok(fs.existsSync(path.join(dir, work.gallery[0])));
  });
  assert.deepEqual(data, original, '公开副本不能改变编辑器中的草稿和照片');
});

test('职业文章也可单独设为草稿，全部设为草稿时保留空栏目', async () => {
  const data = content(source);
  data.design = create({theme:'engineer', profile:{
    panelTitle:'', panel:'', blocks:Array.from({length:3}, () => ({title:'',intro:'',items:[]})),
  }});
  for (const note of data.notes) note.draft = true;
  await withPublicSite(source, data, serialize, dir => {
    const out = content(dir);
    assert.deepEqual(out.notes, []);
    assert.ok(!out.design.hidden.includes('journal'));
    for (const note of data.notes) assert.ok(!fs.existsSync(path.join(dir, note.image)));
  });
});

test('自由编辑只保留合法的样式，不改动旧坐标，恢复默认时回到短格式', () => {
  const { patchPosition, appearance, validPosition } = require('../app/site/design');
  const pos = [15,-4];
  const style = {scale:25,turn:-180,layer:20,color:'#0FF031',opacity:10,font:'serif',bold:true};
  const styled = patchPosition(pos,style);
  assert.ok(validPosition(styled));
  assert.deepEqual(styled,[15,-4,style]);
  assert.deepEqual(patchPosition(styled,appearance),pos);
  for (const invalid of [null,{},[],{opacity:9},{scale:301},{layer:1.5},{turn:-181},{font:'Arial'},
    {bold:1},{color:'url(unwanted)'},{style:'display:none'},{constructor:'x'},JSON.parse('{"__proto__":true}')]) {
    assert.equal(validPosition([10,0,invalid]),false);
  }
  for (const bad of [{section:'unknown',text:'hello'}, {section:'stories',text:'foo',image:'../private.webp'},
    {section:'top',text:'a'.repeat(301)}, {section:'footer',text:'',html:'<b>test</b>'}]) {
    assert.match(problem({extras:{dark:{'extra.a':bad}}}),/图/);
  }
});

test('自由图文只导出当前版式中可见的内容、图片和对应的样式', async () => {
  const {imagePaths} = require('../app/public-site');
  const data = content(source);
  const picture = 'assets/images/about.webp', secret = 'assets/images/note-1.webp';
  data.notes = [];
  data.design = create({hidden:['about'],extras:{
    dark:{'extra.a':{section:'top',text:'独立添加的图片',image:picture},
      'extra.b':{section:'about',text:'private-hidden',image:secret}, 'extra.empty':{section:'top',text:'  '}},
    paper:{'extra.c':{section:'journal',text:'private-alternate'}},
  },offsets:{
    'dark-mobile':{'extra.a':[0,0,{scale:70,turn:-7}],'extra.b':[0,9],'extra.empty':[8,0]},
    'paper-desktop':{'extra.c':[44,99]},
  }});
  assert.equal(problem(data.design),'');
  assert.ok(imagePaths(data).includes(secret));
  await withPublicSite(source,data,serialize,dir => {
    const out = content(dir);
    assert.deepEqual(out.design.extras,{dark:{'extra.a':data.design.extras.dark['extra.a']}});
    assert.deepEqual(out.design.offsets,{'dark-mobile':{'extra.a':[0,0,{scale:70,turn:-7}]}});
    assert.doesNotMatch(read(dir,'content.js'),/private-hidden|private-alternate|extra\.empty/);
    assert.ok(fs.existsSync(path.join(dir,picture)));
    assert.ok(!fs.existsSync(path.join(dir,secret)));
  });
  assert.equal(data.design.extras.dark['extra.b'].image,secret);
});
