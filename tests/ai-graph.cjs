'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
// 模拟从开发终端启动时继承的追踪开关。任何连接外部服务的尝试都属于失败。
process.env.LANGSMITH_TRACING = process.env.LANGCHAIN_TRACING = 'true';
const traffic = [];
globalThis.fetch = async () => { traffic.push(1); throw Error('禁止外部请求'); };
const {createRecommender} = require('../app/ai-graph');
const {jobs,editions,themes} = require('../app/site/design');
const catalog = require('../app/renderer/template-catalog');
const blog = {theme:'paper', profile:false, brief:'  以山水为主的旅行照片  '};
const choices = ['ink','coast','dark'].map(id => ({id,reason:'适合山水与旅行照片'}));
const response = list => JSON.stringify({choices:list});

test('图文及各职业模板都能由同一份完整清单选到', () => {
  const common = Object.keys(editions);
  for (const theme of [...Object.keys(themes),...jobs]) {
    const profile = jobs.includes(theme);
    const ids = catalog.keys(theme,profile);
    const expected = [...common,...(profile ? [theme,'folio','landscape','chronicle'] : Object.keys(themes))];
    assert.deepEqual([...ids].sort(),expected.sort());
    for (const entry of ids.map(catalog.describe)) {
      assert.ok(Object.values(entry).every(s => typeof s === 'string' && s.length > 0),entry.id);
      assert.match(catalog.swatches[entry.id],/^[0-9a-f]{6} [0-9a-f]{6}$/i);
    }
  }
});

test('仅发送描述和内置清单，模型不能指定名称、脚本、模型或服务器', async () => {
  let count = 0;
  const recommend = createRecommender({complete:async (messages,signal) => {
    assert.equal(signal.aborted,false);
    assert.deepEqual(messages.map(m => m.role),['system','user']);
    assert.ok(messages[0].content.includes('JSON'));
    assert.deepEqual(JSON.parse(messages[1].content),{
      brief:blog.brief.trim(),candidates:catalog.keys('paper',false).map(catalog.describe),
    });
    assert.ok(!JSON.stringify(messages).includes('私密'));
    count++;
    return '```json\n' + response(choices.map(c => ({...c, name:'假冒', code:'未知脚本'}))) + '\n```';
  }});
  assert.deepEqual(await recommend({...blog,content:'私密',messages:['私密'],apiKey:'私密',baseURL:'私密'},new AbortController().signal),{ok:true,choices});
  assert.equal(count,1);
  assert.equal(process.env.LANGSMITH_TRACING,undefined);
  assert.deepEqual(traffic,[]);
});

test('无效需求与身份不发起调用，职业版只接受本身份与通用模板',async () => {
  let count = 0;
  const recommend = createRecommender({complete:async ([,message]) => {
    count++;
    const ids = JSON.parse(message.content).candidates.map(c => c.id);
    assert.ok(ids.includes('tutor') && ids.includes('folio') && !ids.includes('paper') && !ids.includes('campus'));
    return response(choices);
  }});
  for (const input of [null, {}, {...blog,brief:' '}, {...blog,brief:'a'.repeat(501)}, {...blog,theme:'__proto__'}, {...blog,profile:true}])
    assert.equal((await recommend(input)).ok,false);
  assert.equal(count,0);
  assert.equal((await recommend({...blog,theme:'tutor',profile:true})).ok,false);
  assert.equal(count,1);
});

test('拒绝伪造、重复、数量错误、HTML 和超长结果，不重试，不回显原文', async () => {
  let raw, calls = 0;
  const recommend = createRecommender({complete:async () => { calls++; return raw; }});
  const samples = ['私密非法内容', '{}', response(choices.slice(0,2)), ...[
    {id:'私密'}, {id:'__proto__'}, {id:'engineer'}, {id:'coast'}, {reason:'\n '}, {reason:'私密'.repeat(51)}, {reason:'<script>私密</script>'},
  ].map(patch => response([{...choices[0], ...patch}, ...choices.slice(1)]))];
  for (raw of samples) {
    const result = await recommend(blog);
    assert.equal(result.ok,false);
    assert.doesNotMatch(JSON.stringify(result),/私密/);
  }
  assert.equal(calls,samples.length);
});

test('取消会中断模型节点，下次推荐使用新的图状态',async () => {
  const controller = new AbortController();
  let aborted = false;
  const recommend = createRecommender({complete:(_,signal) => {
    if (aborted) return response(choices);
    return new Promise((_,reject) => {
      signal.addEventListener('abort', () => { aborted = true; reject(Error('cancelled')); },{once:true});
      controller.abort();
    });
  }});
  await assert.rejects(recommend(blog,controller.signal));
  assert.ok(aborted);
  assert.deepEqual(await recommend(blog),{ok:true,choices});
  assert.deepEqual(traffic,[]);
});
