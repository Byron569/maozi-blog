/* 只在主进程使用。配置和密钥独立于工作区，读取配置时不访问钥匙串。 */
'use strict';
const fs = require('node:fs');

const providers = {
  deepseek: {baseURL:'https://api.deepseek.com', model:'deepseek-flash'},
  openai: {baseURL:'https://api.openai.com/v1', model:'gpt-5.4-nano'},
  anthropic: {baseURL:'https://api.anthropic.com/v1', model:'claude-haiku-5-5'},
};
const invalidReply = '服务商没有返回可用的推荐，请重试或检查模型设置。';
class ClientError extends Error {
  constructor(message) { super(message); this.userMessage = message; }
}
function settings({provider, baseURL = '', model = ''}) {
  if (typeof provider !== 'string' || !Object.hasOwn(providers, provider)) throw new ClientError('请选择 AI 服务商。');
  const preset = providers[provider];
  if (typeof model !== 'string' || (model.trim() && !/^[a-z0-9][a-z0-9_.+@:/-]{0,199}$/i.test(model.trim())))
    throw new ClientError('请检查模型名称，留空即可使用默认模型。');
  const address = typeof baseURL === 'string' ? (baseURL.trim() || preset.baseURL) : '';
  if (address.length > 512 || !/^https:\/\/[^/?#\\\s@]+(?:\/[^?#\\\s]*)?$/i.test(address) || !URL.canParse(address))
    throw new ClientError('请使用 HTTPS 接口地址，去掉账号、密码、查询参数和片段。');
  const url = new URL(address);
  const suffix = provider === 'anthropic' ? /\/messages$/ : /\/chat\/completions$/;
  const base = url.href.replace(/\/+$/, '').replace(suffix, '');
  return {provider, baseURL:base + '/v1' === preset.baseURL ? preset.baseURL : base, model:model.trim() || preset.model};
}

function request({provider, baseURL, model}, key, messages) {
  const headers = {'content-type':'application/json'};
  const official = baseURL === providers[provider].baseURL;
  // 仅向官方地址传厂商选项。第三方兼容服务可能只支持常规参数。
  const anthropic = provider === 'anthropic', openai = official && provider === 'openai';
  const preset = official && model === providers[provider].model;
  const body = openai ? {model, messages, max_completion_tokens:1024, store:false} : {model, messages, max_tokens:1024};
  if (anthropic) {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = official ? '2026-10-21' : '2023-06-01';
    body.system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    body.messages = messages.filter(m => m.role !== 'system');
    if (preset) body.output_config = {effort:'low'};
  } else {
    headers.Authorization = 'Bearer ' + key;
    if (official) body.response_format = {type:'json_object'};
    if (openai && preset) body.reasoning_effort = 'none';
  }
  if (official && (provider === 'deepseek' || (anthropic && preset))) body.thinking = {type:'disabled'};
  return {url:baseURL + (anthropic ? '/messages' : '/chat/completions'), headers, body};
}

async function reply(response, provider) {
  if (!response.ok) {
    response.body?.cancel().catch(() => {});
    const status = response.status;
    if ([401,403].includes(status)) throw new ClientError('授权失败，请核对服务商、API Key 和模型权限。');
    if ([402,429].includes(status)) throw new ClientError('调用额度不足或请求太频繁，请检查余额或稍后再试。');
    if ([400,404,422].includes(status)) throw new ClientError('服务商无法处理请求，请检查接口地址和模型名称。');
    throw new ClientError('AI 服务暂时不可用，请稍后再试。');
  }
  let size = 0;
  const chunks = [];
  if (!response.body) throw new ClientError(invalidReply);
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 64 * 1024) throw new ClientError(invalidReply);
    chunks.push(chunk);
  }
  let json;
  try { json = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new ClientError(invalidReply); }
  const anthropic = provider === 'anthropic', choice = json?.choices?.[0];
  const stop = anthropic ? json?.stop_reason : choice?.finish_reason;
  if (stop === 'length' || stop === 'max_tokens') throw new ClientError('推荐结果被截断，请精简描述或更换模型。');
  if (stop && !['end_turn','stop_sequence','stop'].includes(stop)) throw new ClientError(invalidReply);
  const content = anthropic
    ? Array.isArray(json?.content) && json.content.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join('')
    : choice?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new ClientError(invalidReply);
  return content;
}

// SSH 和 AI 共用系统凭据能力检测，完全分离会话、文件和解密路径。
async function encryptionReady(store) {
  try {
    return await store.isAsyncEncryptionAvailable() &&
      (process.platform !== 'linux' || !['basic_text','unknown'].includes(store.getSelectedStorageBackend()));
  } catch { return false; }
}

function createAIClient({filename, atomicWrite, safeStorage, fetch = (...args) => globalThis.fetch(...args)}) {
  let session = null, revision = 0;
  function stored() {
    if (session) return session;
    try {
      const record = JSON.parse(fs.readFileSync(filename, 'utf8'));
      if (typeof record.encrypted === 'string' && record.encrypted)
        return {...settings(record), encrypted:record.encrypted};
    } catch { /* 损坏的配置仍可从界面重新设置或移除。 */ }
    return {provider:'deepseek', ...providers.deepseek};
  }
  async function config() {
    const {provider, baseURL, model, encrypted} = stored();
    const storage = session ? 'session' : encrypted ? 'device' : 'none';
    return {provider, baseURL, model, hasKey:storage !== 'none', storage, providers:structuredClone(providers)};
  }
  async function clear() {
    ++revision;
    try { fs.rmSync(filename, {force:true}); }
    catch { throw new ClientError('无法移除密钥，请检查本机存储权限。'); }
    session = null;
    return config();
  }
  async function save(input) {
    const options = settings(input || {});
    const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    if (!/^[\x21-\x7e]{4,2048}$/.test(apiKey) || options.baseURL.includes(apiKey) || options.model.includes(apiKey))
      throw new ClientError('请重新填写 API Key，密钥只能填在密钥框中。');
    if (options.baseURL === providers[options.provider].baseURL &&
        ((apiKey.startsWith('sk-ant-') && options.provider !== 'anthropic') ||
         (/^sk-(proj|svcacct)-/.test(apiKey) && options.provider !== 'openai')))
      throw new ClientError('密钥与当前服务商不符，请重新选择服务商后再填写。');
    const id = ++revision;
    let encrypted;
    try {
      // 将目标和密钥一起加密，避免有人改写配置中的接口地址后带走原密钥。
      if (await encryptionReady(safeStorage)) encrypted = (await safeStorage.encryptStringAsync(JSON.stringify({...options, apiKey}))).toString('base64');
    } catch { /* 无法安全存储时只在本次运行中使用。 */ }
    if (id !== revision) throw new ClientError('AI 设置已更改。');
    try {
      if (encrypted) atomicWrite(filename, JSON.stringify({...options, encrypted}));
      else fs.rmSync(filename, {force:true});
    } catch { throw new ClientError('无法保存 AI 设置，请检查本机存储权限。'); }
    session = encrypted ? null : {...options, apiKey};
    return config();
  }
  async function readKey(record) {
    if (record === session) return record.apiKey;
    if (!record.encrypted) throw new ClientError('请先为选模板设置 API Key。');
    try {
      if (await encryptionReady(safeStorage)) {
        const {result} = await safeStorage.decryptStringAsync(Buffer.from(record.encrypted, 'base64'));
        const saved = JSON.parse(result);
        if (saved.provider === record.provider && saved.baseURL === record.baseURL && saved.model === record.model && saved.apiKey)
          return saved.apiKey;
      }
    } catch { /* 不向界面或日志返回系统密钥错误详情。 */ }
    throw new ClientError('无法读取本机密钥，请解锁系统钥匙串或重新填写 API Key。');
  }
  async function complete(messages, signal) {
    const id = revision, record = stored();
    const key = await readKey(record);
    const timeout = AbortSignal.timeout(30000);
    const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      if (id !== revision || stop.aborted) throw new ClientError('已取消推荐。');
      const {url, headers, body} = request(record, key, messages);
      const payload = JSON.stringify(body);
      if (key.length >= 8 && payload.includes(key)) throw new ClientError('描述中包含 API Key，请移除密钥后再试。');
      const response = await fetch(url, {method:'POST', headers, body:payload, redirect:'error', signal:stop});
      const content = await reply(response, record.provider);
      if (content.includes(key)) throw new ClientError(invalidReply);
      if (!stop.aborted && id === revision) return content;
    } catch (error) {
      if (error instanceof ClientError) throw error;
      if (!stop.aborted) throw new ClientError('无法连接 AI 服务，请检查网络和接口地址。');
    }
    throw new ClientError(timeout.aborted ? '等待推荐超时，请稍后重试。' : '已取消推荐。');
  }
  return {config, save, clear, complete};
}

module.exports = {createAIClient, encryptionReady};
