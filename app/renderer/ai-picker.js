/* AI 只提供模板候选，点击原有确认按钮才会更换样式。 */
'use strict';
window.createAIPicker = ({ dialog, keys, theme, profile, icon, title, show }) => {
  const $ = s => dialog.querySelector(s);
  const entry = $('#choose-ai'), catalog = $('.choose-catalog'), api = window.maozi;
  const providers = {deepseek:'DeepSeek',openai:'OpenAI',anthropic:'Anthropic'};
  const examples = ['记录海边旅行，以照片为主，喜欢清爽的蓝色。','常写读书笔记，希望像一本安静的纸质杂志。','展示设计作品，偏爱有冲击力的大标题和排版。'];
  catalog.insertAdjacentHTML('beforeend', `
    <section id="ai-panel" aria-label="AI 帮我挑" hidden>
      <div class="ai-bar">
        <button id="ai-back">${icon('prev')}全部模板</button>
        <button id="ai-settings" hidden><span></span> · 密钥设置</button>
        <button id="ai-done" hidden>取消更改</button>
      </div>
      <div class="ai-body">
        <div class="ai-heading">${icon('sparkle')}<h3>AI 帮我挑</h3></div>
        <p id="ai-notice" role="status"></p>
        <form id="ai-config" autocomplete="off" hidden>
          <p id="ai-guide"></p>
          <fieldset>
            <label>服务商<select id="ai-provider"><option value="" disabled>请选择密钥所属的服务商</option>${Object.entries(providers).map(([id,name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
            <label>API Key（密钥）<input id="ai-key" type="password" autocomplete="off" spellcheck="false"></label>
            <details id="ai-advanced">
              <summary>高级设置 · 兼容接口</summary>
              <label>接口地址（Base URL）<input id="ai-base-url" type="text" spellcheck="false"></label>
              <label>模型名称<input id="ai-model" type="text" spellcheck="false"></label>
              <p>留空使用默认值。请只填写可信的服务地址，密钥会发送给该地址。</p>
            </details>
            <button id="ai-save" class="ai-primary">保存并继续${icon('arrow')}</button>
            <button id="ai-clear" type="button" hidden>删除密钥</button>
          </fieldset>
        </form>
        <div id="ai-match" hidden>
          <label for="ai-brief">你想做一个怎样的博客？</label>
          <textarea id="ai-brief" rows="4" maxlength="500" aria-label="博客内容和风格偏好" aria-describedby="ai-privacy" placeholder="想写些什么？喜欢什么颜色、风格或排版？"></textarea>
          <div class="ai-actions">
            <button id="ai-submit" class="ai-primary" aria-live="polite">推荐模板</button>
            <button id="ai-cancel" hidden>取消</button>
          </div>
          <p id="ai-privacy"></p>
          <div class="ai-examples">
            <p>试试这些描述</p>
            ${examples.map((text,i) => `<button data-example="${i}">${text}${icon('next')}</button>`).join('')}
          </div>
          <div id="ai-results" hidden>
            <p aria-live="polite"></p>
            <div id="ai-picks"></div>
          </div>
        </div>
      </div>
    </section>`);
  const panel = $('#ai-panel'), form = $('#ai-config'), settings = $('#ai-settings'), done = $('#ai-done');
  const provider = $('#ai-provider'), key = $('#ai-key'), baseURL = $('#ai-base-url'), model = $('#ai-model');
  const brief = $('#ai-brief'), submit = $('#ai-submit'), cancel = $('#ai-cancel'), clear = $('#ai-clear');
  const picks = $('#ai-picks'), results = $('#ai-results'), notice = $('#ai-notice');
  let config, matchedBrief, inferProvider, pending = false, generation = 0, confirming = false;
  function message(text = '') {
    notice.textContent = text;
    if (text) notice.scrollIntoView({block:'nearest'});
    clear.textContent = '删除密钥';
    confirming = false;
  }
  function loading(busy) {
    pending = busy;
    cancel.hidden = !busy;
    brief.disabled = submit.disabled = settings.disabled = busy;
    for (const btn of panel.querySelectorAll('[data-example]')) btn.disabled = busy;
    submit.textContent = busy ? '正在挑选…' : results.hidden ? '推荐模板' : '重新推荐';
  }
  // 离开、取消、重新打开都会使旧请求失效，即使服务商稍后才返回结果。
  function dispose() {
    key.value = '';
    generation++;
    if (pending) {
      loading(false);
      api.aiCancel().catch(() => {});
    }
  }
  async function request(call) {
    const id = ++generation;
    message();
    let response;
    try { response = await call(); } catch { /* 不显示含服务商或凭据的内部异常 */ }
    if (id !== generation || !dialog.open) return;
    loading(false);
    $('fieldset').disabled = done.disabled = false;
    if (response?.ok) return response;
    message(response?.error || '暂时无法连接，请稍后再试。');
  }
  function defaults(resetKey = true) {
    const selected = provider.value, preset = config.providers[selected];
    if (resetKey) key.value = '';
    key.placeholder = preset ? '粘贴 ' + providers[selected] + ' 的 API Key' : '在这里粘贴 API Key';
    baseURL.placeholder = preset?.baseURL || '按所选服务商自动填写';
    model.placeholder = preset?.model || '按所选服务商自动填写';
    baseURL.value = selected === config.provider && config.baseURL !== preset.baseURL ? config.baseURL : '';
    model.value = selected === config.provider && config.model !== preset.model ? config.model : '';
    $('#ai-advanced').open = !!(baseURL.value || model.value);
  }
  function edit(editing) {
    message();
    key.value = '';
    form.hidden = done.hidden = !editing;
    $('#ai-match').hidden = settings.hidden = editing;
    $('.ai-body').scrollTop = 0;
    if (editing) {
      done.hidden = clear.hidden = !config.hasKey;
      provider.value = config.hasKey ? config.provider : '';
      inferProvider = !config.hasKey;
      defaults();
      const saved = config.storage === 'session' ? '密钥仅在本次运行中有效。' : '密钥已加密保存在本机。';
      $('#ai-guide').textContent = config.hasKey ? saved + '更改设置时需重新填写 API Key。' :
        '粘贴 API Key 后请核对服务商，无法识别时请手动选择。密钥不会写入博客或备份。';
      key.focus();
    } else {
      const name = providers[config.provider];
      const custom = config.baseURL !== config.providers[config.provider].baseURL;
      const host = custom ? new URL(config.baseURL).host : name;
      $('#ai-settings span').textContent = custom ? name + ' 兼容' : name;
      $('#ai-privacy').textContent = (config.storage === 'session' ? '本次退出后需重新填写密钥。' : '') +
        `仅将描述和模板清单发送给 ${host}，不上传博客。服务商可能按用量收费。`;
      brief.focus();
    }
  }
  async function configure(call) {
    $('fieldset').disabled = done.disabled = true;
    const response = await request(call);
    if (!response) return;
    config = response.config;
    picks.replaceChildren();
    results.hidden = true;
    submit.textContent = '推荐模板';
    show();
    edit(!config.hasKey);
  }
  entry.onclick = () => {
    catalog.classList.add('matching');
    entry.setAttribute('aria-expanded','true');
    panel.hidden = false;
    form.hidden = $('#ai-match').hidden = done.hidden = settings.hidden = true;
    $('#ai-back').focus();
    configure(() => api.aiConfig());
  };
  $('#ai-back').onclick = () => {
    dispose();
    panel.hidden = true;
    catalog.classList.remove('matching');
    entry.setAttribute('aria-expanded','false');
    show();
    entry.focus();
  };
  settings.onclick = () => edit(true);
  done.onclick = () => edit(false);
  provider.onchange = () => { defaults(!inferProvider); inferProvider = false; };
  // 初次粘贴只在本机预选有辨识度的前缀。手选或自定义的服务地址始终由用户决定。
  key.oninput = () => {
    if (!inferProvider || $('#ai-advanced').open || baseURL.value || model.value) return;
    const value = key.value.trim();
    const id = value.startsWith('sk-ant-') ? 'anthropic' : /^sk-(proj|svcacct)-/.test(value) ? 'openai' : '';
    if (provider.value !== id) { provider.value = id; defaults(false); }
  };
  form.oninput = () => message();
  form.onsubmit = e => {
    e.preventDefault();
    if (!key.value.trim()) { key.focus(); return message('请先粘贴 API Key。'); }
    if (!provider.value) { provider.focus(); return message('请先选择提供这把密钥的服务商。'); }
    configure(() => api.aiSave({provider:provider.value,apiKey:key.value.trim(),baseURL:baseURL.value.trim(),model:model.value.trim()}));
    key.value = '';
  };
  clear.onclick = () => {
    if (confirming) return configure(() => api.aiClear());
    message('删除后，再次使用 AI 推荐需要重新填写密钥。');
    confirming = true;
    clear.textContent = '确认删除密钥';
  };
  for (const btn of panel.querySelectorAll('[data-example]')) btn.onclick = () => {
    brief.value = examples[btn.dataset.example];
    brief.focus();
    message();
  };
  cancel.onclick = () => { dispose(); brief.focus(); };
  brief.oninput = () => {
    if (!results.hidden) $('#ai-results p').textContent = matchedBrief === brief.value.trim() ?
      '为你推荐 3 款，点击即可预览' : '以下是上次推荐，点击「重新推荐」更新';
  };
  submit.onclick = async () => {
    if (!brief.value.trim()) { brief.focus(); return message('请写下你的偏好，或点选一条示例。'); }
    loading(true);
    const reply = await request(() => api.aiRecommend({brief:brief.value.trim(),theme,profile}));
    if (!reply) return;
    const ids = reply.choices.map(item => item.id);
    if (ids.length !== 3 || new Set(ids).size !== 3 || ids.some(id => !keys.includes(id))) return message('推荐结果不适用于当前博客，请重新推荐。');
    picks.replaceChildren(...reply.choices.map(({id,reason},i) => {
      const button = document.createElement('button');
      button.dataset.aiChoice = id;
      button.innerHTML = `<img alt=""><span><strong></strong><small></small></span>`;
      button.querySelector('img').src = `themes/${id}.jpg`;
      button.querySelector('strong').textContent = title(id) + (i ? '' : ' · 首选');
      button.querySelector('small').textContent = reason;
      return button;
    }));
    results.hidden = false;
    matchedBrief = brief.value.trim();
    brief.oninput();
    submit.textContent = '重新推荐';
    $('.ai-body').scrollTop = 0;
    show(ids);
    picks.firstElementChild.focus({preventScroll:true});
  };
  return dispose;
};
