/* 不连接模型服务，不访问任何用户目录或系统钥匙串。 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {randomUUID} = require('node:crypto');
const {createAIClient} = require('../app/ai-client');

const apiKey = 'fake-' + randomUUID();
const messages = [{role:'system', content:'只返回 JSON。'}, {role:'user', content:'人文摄影'}];
const answer = '{"choices":[{"id":"dark","reason":"大图展示"}]}';
const openAI = content => Response.json({choices:[{message:{content}}]});
const saveInput = {provider:'deepseek', apiKey};
function setup(t, fetch = () => assert.fail('不应访问服务商')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yeyu-ai-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const filename = path.join(dir, 'ai.json'), vault = new Map();
  const safeStorage = {
    isAsyncEncryptionAvailable:async () => true,
    getSelectedStorageBackend:() => 'gnome_libsecret',
    encryptStringAsync:async text => {
      const id = randomUUID();
      vault.set(id, text);
      return Buffer.from(id);
    },
    decryptStringAsync:async blob => ({result:vault.get(blob.toString())}),
  };
  const calls = [];
  const launch = () => createAIClient({
    filename, safeStorage, atomicWrite:fs.writeFileSync,
    fetch:(url, options) => { calls.push({url, ...options}); return fetch(url, options); },
  });
  return {client:launch(), launch, filename, safeStorage, calls};
}
async function rejects(promise, expected) {
  await assert.rejects(promise, error => {
    assert.match(error.userMessage, expected);
    assert.equal(error.message, error.userMessage);
    assert.ok(!error.stack.includes(apiKey));
    return true;
  });
}

test('只需选择服务商并输入密钥，三种预设使用对应协议，发起推荐前不联网', async t => {
  const {client, calls} = setup(t, url => url.endsWith('/messages')
    ? Response.json({stop_reason:'end_turn', content:[{type:'thinking', thinking:'忽略'},
      {type:'text',text:answer.slice(0,12)}, {type:'text',text:answer.slice(12)}]}) : openAI(answer));
  const {providers, hasKey} = await client.config();
  assert.equal(hasKey, false);
  const cases = {
    deepseek:['https://api.deepseek.com/chat/completions', 'deepseek-flash'],
    openai:['https://api.openai.com/v1/chat/completions', 'gpt-5.4-nano'],
    anthropic:['https://api.anthropic.com/v1/messages', 'claude-haiku-5-5'],
  };
  for (const [provider,[url,model]] of Object.entries(cases)) {
    const config = await client.save({provider, apiKey});
    assert.equal(config.model, providers[provider].model);
    assert.equal(calls.length, 0);
    assert.equal(await client.complete(messages), answer);
    assert.equal(calls.length, 1);
    const call = calls.pop(), body = JSON.parse(call.body);
    assert.equal(call.method, 'POST');
    assert.equal(call.url, url);
    assert.equal(call.redirect, 'error');
    assert.equal(call.headers['content-type'], 'application/json');
    assert.ok(!call.body.includes(apiKey));
    assert.equal(body.model, model);
    if (provider === 'anthropic') {
      assert.equal(call.headers['x-api-key'], apiKey);
      assert.equal(call.headers['anthropic-version'], '2026-10-21');
      assert.equal(call.headers.Authorization, undefined);
      assert.equal(body.system, messages[0].content);
      assert.deepEqual(body.messages, messages.slice(1));
      assert.equal(body.max_tokens, 1024);
      assert.equal(body.output_config.effort, 'low');
      assert.equal(body.thinking.type, 'disabled');
    } else {
      assert.equal(call.headers.Authorization, 'Bearer ' + apiKey);
      assert.equal(call.headers['x-api-key'], undefined);
      assert.deepEqual(body.messages, messages);
      assert.equal(body.response_format.type, 'json_object');
      if (provider === 'deepseek') assert.equal(body.thinking.type, 'disabled');
      else {
        assert.equal(body.store, false);
        assert.equal(body.reasoning_effort, 'none');
        assert.equal(body.max_completion_tokens, 1024);
      }
    }
  }
});

test('兼容接口可自定义版本路径及模型，切换时必须提供密钥', async t => {
  const {client, calls} = setup(t, url => url.endsWith('/messages')
    ? Response.json({content:[{type:'text', text:answer}]}) : openAI(answer));
  for (const provider of ['openai', 'anthropic']) {
    const suffix = provider === 'openai' ? '/chat/completions' : '/messages';
    const baseURL = 'https://gateway.example.org/path/v1', model = 'vendor/model-1:free';
    const result = await client.save({provider, apiKey, baseURL:baseURL + suffix + '/', model});
    assert.equal(result.baseURL, baseURL);
    await rejects(client.save({provider, baseURL:'https://new.example.org/v1'}), /API Key/);
    assert.equal(await client.complete(messages), answer);
    const call = calls.pop(), body = JSON.parse(call.body);
    assert.equal(call.url, baseURL + suffix);
    assert.equal(body.model, model);
    assert.equal(body.response_format, undefined);
    assert.equal(body.output_config, undefined);
    assert.equal(body.thinking, undefined);
    assert.equal(body.reasoning_effort, undefined);
  }
});

test('截断、拒绝与协议不匹配的回复不能冒充有效推荐', async t => {
  let reply;
  const {client} = setup(t, () => Response.json(reply));
  await client.save({provider:'openai', apiKey});
  reply = {choices:[{message:{content:answer}, finish_reason:'length'}]};
  await rejects(client.complete(messages), /截断/);
  await client.save({provider:'anthropic', apiKey});
  await rejects(client.complete(messages), /可用/);
  reply = {content:[{type:'text', text:answer}], stop_reason:'max_tokens'};
  await rejects(client.complete(messages), /截断/);
  reply.stop_reason = 'refusal';
  await rejects(client.complete(messages), /可用/);
});

test('配置与日志不返回密钥，读取配置不触发解密，篡改目标不能转发原密钥', async t => {
  const {client, launch, filename, safeStorage, calls} = setup(t, () => openAI(answer));
  const initial = await client.save(saveInput);
  assert.equal(initial.storage, 'device');
  const encrypted = fs.readFileSync(filename, 'utf8');
  assert.ok(!encrypted.includes(apiKey));
  const next = launch();
  const decrypt = t.mock.method(safeStorage, 'decryptStringAsync');
  const publicInfo = await next.config();
  assert.equal(decrypt.mock.callCount(), 0);
  assert.ok(publicInfo.hasKey);
  assert.ok(!JSON.stringify(publicInfo).includes(apiKey));
  assert.equal(await next.complete(messages), answer);
  assert.equal(decrypt.mock.callCount(), 1);
  for (const replacement of [{baseURL:'https://new.example.org/v1'}, {model:'other'}, {provider:'openai'}]) {
    fs.writeFileSync(filename, JSON.stringify({...JSON.parse(encrypted), ...replacement}));
    await rejects(next.complete(messages), /重新填写/);
  }
  assert.equal(calls.length, 1);
  assert.equal((await next.clear()).storage, 'none');
  assert.ok(!fs.existsSync(filename));
  await rejects(next.complete(messages), /API Key/);
});

test('系统凭据加密不可用时只保存在会话内，清除或重启后不可用', async t => {
  const {client, launch, filename, safeStorage} = setup(t, () => openAI(answer));
  await client.save(saveInput);
  safeStorage.encryptStringAsync = async () => { throw new Error(apiKey); };
  for (const available of [true, false]) {
    safeStorage.isAsyncEncryptionAvailable = async () => available;
    const result = await client.save(saveInput);
    assert.equal(result.storage, 'session');
    assert.ok(!JSON.stringify(result).includes(apiKey));
    assert.ok(!fs.existsSync(filename));
    assert.equal(await client.complete(messages), answer);
    assert.equal((await launch().config()).hasKey, false);
    await client.clear();
    await rejects(client.complete(messages), /API Key/);
  }
});

test('拒绝含凭据、非 HTTPS、参数或控制字符的地址和无效设置', async t => {
  const {client, filename, calls} = setup(t);
  for (const baseURL of ['http://example.org', 'https://user:pass@example.org', 'https://a.example/?key=x',
    'https://a.example/v1#token', 'https://a.example/\nv1', 'https://a.example/' + apiKey, 'file:///tmp/a', 123]) {
    await rejects(client.save({...saveInput, baseURL}), /HTTPS|API Key/);
  }
  for (const input of [{provider:'__proto__'}, {model:apiKey}, {model:'a\nb'}, {apiKey:'a\nb'}, {apiKey:''}])
    await rejects(client.save({...saveInput,...input}), /服务商|API Key|模型名称/);
  for (const prefix of ['sk-ant-', 'sk-proj-', 'sk-svcacct-'])
    await rejects(client.save({...saveInput,apiKey:prefix + apiKey}), /服务商/);
  assert.ok(!fs.existsSync(filename));
  await client.save(saveInput);
  await rejects(client.complete([{role:'user', content:'不小心粘贴了 ' + apiKey}]), /移除密钥/);
  assert.equal(calls.length, 0);
});

test('网络错误、非成功状态、超大或异常响应均不回显敏感内容，且不自动重试', async t => {
  let reply;
  const {client, calls} = setup(t, () => reply());
  await client.save(saveInput);
  for (const [factory, expected] of [
    [() => { throw new Error(apiKey); }, /网络/],
    [() => new Response(apiKey, {status:401}), /授权/],
    [() => new Response(apiKey, {status:429}), /额度/],
    [() => new Response(apiKey, {status:404}), /模型/],
    [() => new Response(apiKey, {status:503}), /暂时/],
    [() => new Response(apiKey), /可用/],
    [() => openAI(apiKey), /可用/],
    [() => openAI('大'.repeat(23000)), /可用/],
    [() => openAI(''), /可用/],
  ]) {
    reply = factory;
    await rejects(client.complete(messages), expected);
    assert.equal(calls.length, 1);
    calls.pop();
  }
});

test('支持用户取消和超时，清除密钥后不会恢复先前的异步保存', async t => {
  let started;
  const {client, calls, safeStorage, filename} = setup(t, (_, {signal}) =>
    new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error(apiKey)), {once:true});
      started();
    }));
  await client.save(saveInput);
  await rejects(client.complete(messages, AbortSignal.abort()), /取消/);
  assert.equal(calls.length, 0);
  for (const timeout of [false, true]) {
    const ctl = new AbortController();
    if (timeout) t.mock.method(AbortSignal, 'timeout', () => ctl.signal);
    const ready = new Promise(resolve => { started = resolve; });
    const pending = client.complete(messages, timeout ? undefined : ctl.signal);
    await ready;
    ctl.abort();
    await rejects(pending, timeout ? /超时/ : /取消/);
  }
  let release;
  safeStorage.isAsyncEncryptionAvailable = () => new Promise(resolve => { release = resolve; });
  const saving = client.save(saveInput);
  await client.clear();
  release(true);
  await rejects(saving, /已更改/);
  assert.ok(!fs.existsSync(filename));
});
