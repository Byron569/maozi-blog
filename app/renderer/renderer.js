/* 页屿 · 桌面内容管理软件 — 渲染端逻辑
   无任何第三方依赖；通过 window.maozi（preload）与主进程通信。 */
(function () {
  'use strict';

  const {maozi:api, BlogDesign, BlogRoles, BlogProfiles, MAOZI_CONTENT:sample} = window;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const PLACEHOLDER_COVER = 'assets/images/placeholder-cover.webp';
  const PLACEHOLDER_GALLERY = 'assets/images/placeholder-gallery.webp';
  // 示例照片以随软件分发的初始内容为准。
  const SAMPLE_IMAGE_NAMES = new Set([
    sample.hero.image, sample.about.portrait, ...sample.works.flatMap(w => [w.cover,...w.gallery]),
    ...sample.frames.map(f => f.image), ...sample.notes.map(n => n.image),
  ].map(rel => rel.split('/').pop()));
  // 同一份字段定义用于生成表单、创建条目和搜索。
  const fields = {
    work: [
      ['title', '作品标题', { rows: 1, placeholder: '写一个作品标题' }],
      ['story', '作品故事', { rows: 9, placeholder: '讲讲作品背后的故事，空一行表示分段…' }],
      ['titleEn', '英文标题（可留空）'],
      ['category', '分类', { hint: '例如「插画」「校园活动」或「旅行记录」。' }],
      ['location', '地点（可留空）', { hint: '例如「福建 · 平潭」。' }],
      ['year', '年份', { hint: '例如 2026。', placeholder: '2026' }],
      ['frames', '作品数量（可留空）', { hint: '例如「3 幅」「12 帧」或「1 册」。', placeholder: '12 帧' }],
      ['excerpt', '首页摘要', { rows: 2, hint: '显示在首页作品列表里的简短介绍，建议 30–70 字。' }],
      ['quote', '引言（可留空）', { wide: true, hint: '单独高亮显示的一句话，不需要就留空。' }],
      ['credit', '制作信息（可留空）', { rows: 2, hint: '每行一条，例如「作者 / 小林」。' }],
    ],
    note: [
      ['title', '文章标题', { rows: 1, placeholder: '写一个文章标题' }],
      ['body', '正文', { rows: 8, placeholder: '写下第一句话，空一行表示分段…' }],
      ['category', '分类标签', { placeholder: '例如 读书笔记' }],
      ['meta', '作者 / 日期等信息', { placeholder: '例如 小林 · 2026.11 · 平潭' }],
      ['excerpt', '首页摘要', { rows: 2, hint: '显示在文章卡片上，建议 30–70 字。' }],
      ['quote', '引言（可留空）', { wide: true, placeholder: '写一句想在文章中高亮显示的话' }],
    ],
    frame: [
      ['caption', '图片说明', { wide: true }],
      ['location', '地点（放大时显示）'],
      ['meta', '补充信息（放大时显示）', { placeholder: '例如 春天 · 2026' }],
    ],
  };

  const TABS = {
    design:'外观与布局', hero:'首页首屏', works:'作品集', frames:'印相墙', about:'关于我',
    notes:'博客手记', site:'站点与联系', deploy:'发布部署', history:'备份与回滚',
  };
  const staticForms = {
    hero: [
      ['hero.kicker', '顶部眉标', '用一行小字标明主题、年份或学期。'],
      ['hero.role', '人物身份行', '例如「平面设计师，现居杭州」或「建筑学专业 · 大三」。'],
      ['hero.titleEn', '标题一', '中英文均可，两行标题至少保留一行。'],
      ['hero.titleCn', '标题二', '根据模板需要，一行或两行都可以。'],
      ['hero.lede', '简介文字', '用两三句话介绍自己，建议 40 到 110 字。', {rows:3}],
      ['hero.topRight', '右上角分类小字（可留空）', '', {wide:true,id:'hero-topright'}],
    ],
    about: [
      ['about.title', '标题', '每行一段。第一行写「镜头之外，」，第二行写「我是林川。」。', {rows:3}],
      ['about.lead', '导语', '标题下方的一小段加粗导语，建议 1–2 句。', {rows:2}],
      ['about.body', '正文', '空一行表示分段。建议 3–4 段，每段 2–4 句。', {rows:8}],
      ['about.signature', '中文签名', '显示为手写体签名，例如「林川」。'],
      ['about.signatureEn', '英文签名', '手写签名旁边的小字，例如「— Lin Chuan」。'],
    ],
    site: [
      ['site.name', '站点名称 / 中文名', '显示在页眉品牌、关于我和页脚等位置，例如「林川」。'],
      ['site.brandEn', '品牌小字（可留空）', '例如「LIN STUDIO」。部分版式只在页脚显示。'],
      ['site.tagline', '标语', '显示在页脚等位置，例如「在光与暗之间」。', {wide:true}],
      ['site.seoTitle', '浏览器标题 / 搜索标题（SEO 标题）', '显示在浏览器标签页和搜索结果里，例如「林川的开发笔记」。', {wide:true}],
      ['site.seoDescription', '搜索描述（SEO 描述）', '搜索引擎结果中标题下方的一段简介，建议 60–120 字。', {rows:3}],
      ['site.copyright', '版权署名', '显示在页脚的版权行，例如「林川摄影」。'],
      ['site.booking', '档期 / 接单状态', '显示在联系区域，例如「欢迎合作」或「正在寻找暑期实习」。'],
    ],
    contact: [
      ['site.email', '联系邮箱', '访客可复制地址或生成邮件草稿。留空会同时隐藏邮箱和表单。', {type:'email'}],
      ['site.wechat', '社交账号', '可在「外观与布局 → 文字 → 联系方式」里把微信改成其他平台，访客可复制账号。'],
      ['site.city', '所在城市', '例如「杭州 · 上海」，会显示在联系区域。'],
      ['contact.lede', '联系区简介', '用一两句话说明希望收到哪些来信。', {rows:4,id:'site-contact-lede'}],
    ],
  };
  /* 图片槽位规格：尺寸、比例、显示位置说明 */
  const slotSpec = (label, w, h, ratio, position) => ({label, w, h, ratio, position});
  const SLOT_SPECS = {
    'profile.image':slotSpec('条目配图（可选）',1600,1100,'16:11','显示在当前条目的上方。'),
    'hero.image':slotSpec('首页首屏背景图',2400,1500,'16:10',
      '首页封面。暗房电影的标题叠在左侧，其他模板会对照片做不同裁切。请在外观与布局里检查电脑和手机效果。'),
    'works.cover':slotSpec('作品封面图',1600,1100,'16:11','显示在作品列表中，也会作为作品详情的头图。'),
    'works.gallery':slotSpec('作品内页图',1000,1250,'4:5','显示在作品详情的正文下方。'),
    'frames.image':slotSpec('印相墙图片',700,880,'约 4:5','印相墙中的图片，访客点击即可放大查看。'),
    'about.portrait':slotSpec('关于我肖像',1000,1250,'4:5','首页「关于我」区域左侧的拱形肖像。'),
    'notes.image':slotSpec('手记配图',1000,1250,'4:5','显示在手记列表中，也会作为文章的头图。'),
  };
  const FALLBACK_SVG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800">' +
    '<rect width="640" height="800" fill="#e9e4da"/>' +
    '<text x="320" y="385" font-family="sans-serif" font-size="30" fill="#8b8377" text-anchor="middle">图片暂不可用</text>' +
    '<text x="320" y="430" font-family="sans-serif" font-size="21" fill="#a59d90" text-anchor="middle">请点击「更换图片…」重新选择</text>' +
    '</svg>'
  );

  /* ---------------- 运行状态 ---------------- */
  let state = null, currentTab = 'design', designer;
  const selected = { work: 0, note: 0 };
  let framePage = 0;
  const FRAMES_PER_PAGE = 10;
  const COLLECTION_MAX = { work: 48, gallery: 8, frame: 60, note: 100 };
  const COLLECTION_LABEL = { work: '作品', gallery: '内页图', frame: '印相', note: '文章' };

  let revision = 0, savedRevision = 0, saveTimer, savingPromise, lastSaveError = '', lastSavedAt;
  let fileRequest, crop, confirmResolver, convertingHeic = false;
  let config, testPassed = false, serverOperation = '', deployLogLines = [];
  const fieldErrors = new Map();

  /* ---------------- 小工具 ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
  const timeText = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  const getByPath = (root, path) => path.split('.').reduce((obj, key) => obj?.[key], root);
  function setByPath(root, path, value) {
    const last = path.lastIndexOf('.');
    const parent = getByPath(root, path.slice(0, last));
    const key = path.slice(last + 1);
    if (!parent || !Object.hasOwn(parent, key)) throw new Error('内容路径无效：' + path);
    parent[key] = value;
  }

  // IPC 业务错误和进程通信错误统一回到同一条用户提示路径。
  async function request(method, ...args) {
    try {
      return await api[method](...args) ?? { ok: false, error: '未收到响应' };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  }

  const inlineStatus = selector => (text, kind) => {
    const el = $(selector);
    el.textContent = text || '';
    el.className = 'inline-status' + (kind ? ' is-' + kind : '');
  };
  const setConfigStatus = inlineStatus('#config-status');
  const setTestResult = inlineStatus('#test-result');
  const setBackupStatus = inlineStatus('#backup-status');
  const setReleaseStatus = inlineStatus('#release-status');

  function showToast(message, type = 'info', duration = 3800) {
    const el = append($('#toasts'), 'div', type === 'info' ? 'toast' : 'toast is-' + type, message);
    requestAnimationFrame(() => el.classList.add('is-in'));
    setTimeout(() => {
      el.classList.remove('is-in');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  /* ---------------- 保存状态与保存队列 ---------------- */
  function setStatus(kind, detail) {
    $('#save-state').dataset.kind = kind;
    $('#btn-retry-save').hidden = kind !== 'error';
    const text = $('#save-text');
    if (kind === 'saved') text.textContent = lastSavedAt ? `已自动保存 ${timeText(lastSavedAt)}` : '已开启自动保存';
    else if (kind === 'error') text.textContent = '保存失败：' + (detail || lastSaveError || '未知错误');
    else text.textContent = detail || (kind === 'saving' ? '正在保存…' : '正在读取内容…');
  }
  function markDirty(delay = 500) {
    revision += 1;
    lastSaveError = '';
    setStatus('saving');
    clearTimeout(saveTimer);
    if (delay > 0) saveTimer = setTimeout(flushSave, delay);
    else flushSave();
  }

  /* 字段级错误提示：在输入框旁显示原因并把输入框标红，同时保留顶栏摘要 */
  const findFieldElement = path => $(`#panels [data-path="${CSS.escape(path)}"]`);
  function setFieldError(control, message) {
    control.classList.toggle('is-field-error', !!message);
    const previous = $('.field-error', control.closest('.field'));
    if (!message) {
      control.removeAttribute('aria-invalid');
      return previous?.remove();
    }
    control.setAttribute('aria-invalid', 'true');
    const error = previous || document.createElement('p');
    error.className = 'field-error';
    error.dataset.errorFor = control.dataset.path;
    error.setAttribute('role', 'alert');
    error.textContent = message;
    if (!previous) control.after(error);
  }
  function applyFieldErrors() {
    for (const [path,message] of fieldErrors) {
      const control = findFieldElement(path);
      if (control) setFieldError(control, message);
    }
  }
  function syncFieldErrors(issues = []) {
    if (!fieldErrors.size && !issues.length) return;
    for (const control of $$('#panels [data-path].is-field-error')) {
      if (fieldErrors.has(control.dataset.path)) setFieldError(control);
    }
    fieldErrors.clear();
    for (const {path,label,message} of issues) fieldErrors.set(path, message || `请填写${label}。`);
    applyFieldErrors();
  }

  // 必填或格式有误时，继续保留草稿，不发送注定会失败的请求。
  function preSaveProblem({site,hero,works,notes,about}) {
    const issues = [], required = (value,path,label) => {
      if (!value?.trim()) issues.push({path,label});
    };
    required(site.name, 'site.name', '站点名称');
    if (!hero.titleEn?.trim() && !hero.titleCn?.trim()) issues.push({path:'hero.titleEn', message:'首屏标题请至少保留一行。'});
    works.forEach(({title},i) => required(title, `works.${i}.title`, `第 ${i+1} 个作品的标题`));
    notes.forEach(({title},i) => required(title, `notes.${i}.title`, `第 ${i+1} 篇手记的标题`));
    required(about.title, 'about.title', '关于我的标题');
    if (site.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(site.email.trim())) {
      issues.push({path:'site.email',message:'联系邮箱格式不正确，请填写例如 name@example.com。'});
    }
    if (!issues.length) return null;
    const missing = issues.filter(item => item.label).map(item => item.label);
    const invalid = issues.find(item => item.message)?.message || '';
    const message = missing.length ? `还有必填内容未填写：${missing.slice(0,3).join('、')}${missing.length > 3 ? ' 等' : ''}。${invalid}填写后会自动保存。` : invalid;
    return {message, issues};
  }
  // 顶部提醒、导出检查与服务器发布按相同的可见范围核对内容。
  function publication() {
    const {design:d, works, notes} = state;
    const visible = id => !d.hidden.includes(id);
    const published = (id,items) => visible(id) ? items.filter(item => !item.draft) : [];
    return {visible, works:d.profile ? [] : published('stories',works), notes:published('journal',notes)};
  }
  const initial = BlogDesign.create();
  const demoLists = ['stats','services','clients','history'].map(key => [key,JSON.stringify(initial[key])]);
  function collectDemoRisks({visible,works,notes} = publication()) {
    const risks = [], {site, hero, design, frames, about} = state, template = BlogRoles[design.theme];
    const email = site.email.trim(), wechat = site.wechat.trim();
    if (template && (template.name === site.name || hero.lede === template.lede ||
        design.profile.blocks.some((b,i) => visible(BlogProfiles.ids[i]) && b.items.some(row => template.blocks[i].items.some(x => x[1] === row[1]))) ||
        notes.some(n => template.notes.some(m => n.title === m.title)))) {
      risks.push(template.title + '模板中仍有示例资料，请检查姓名、条目和文章');
    }
    if (visible('contact') && [sample.site.email, 'hello@example.com', 'hello@maozi.photo'].includes(email)) risks.push(`联系邮箱还是示例地址 ${email}`);
    if (visible('contact') && [sample.site.wechat, 'MAOZI_STUDIO'].includes(wechat)) risks.push(`微信号还是示例 ${wechat}`);
    const untitledWorks = works.filter(w => !w.title || w.title.trim() === '未命名作品').length;
    if (untitledWorks) risks.push(`${untitledWorks} 个作品标题还是「未命名作品」`);
    const untitledNotes = notes.filter(n => !n.title || /^未命名(手记|文章)$/.test(n.title.trim())).length;
    if (untitledNotes) risks.push(`${untitledNotes} 篇文章还没取标题`);
    const photo = BlogDesign.usesPhoto(design), sampleHero = photo && hero.image === sample.hero.image;
    const images = works.flatMap(item => [item.cover,...item.gallery]);
    if (photo) images.push(hero.image);
    if (visible('contact-sheet')) images.push(...frames.map(frame => frame.image));
    if (!design.textNotes) for (const note of notes) if (!note.hideImage) images.push(note.image);
    if (!template && visible('about')) {
      images.push(about.portrait);
      if (demoLists.some(([key,value]) => JSON.stringify(design[key]) === value)) risks.push('关于我仍含示例数字、服务、经历或合作方');
    }
    const names = images.map(fileNameOf);
    const placeholders = names.filter(name => name.startsWith('placeholder-')).length;
    const samples = names.filter(name => SAMPLE_IMAGE_NAMES.has(name)).length;
    if (placeholders) risks.push(`还有 ${placeholders} 处图片是占位图，发布后访客会看到“请更换…”提示`);
    if (samples) risks.push(`还有 ${samples} 处图片仍是软件自带的示例照片${sampleHero ? '（包括首页首屏背景）' : ''}`);
    return risks;
  }

  // 快速开始允许调整版式，但正文、职业资料或文案一旦改动就不再覆盖。
  const originals = new Map(), copyKeys = ['profile','copy',...Object.keys(BlogDesign.lists)];
  const sampleText = ({design=initial, ...blog}) => JSON.stringify([blog,...copyKeys.map(key => design[key])]);
  function isSample() {
    if (!state?.design) return false;
    const role = state.design.profile ? state.design.theme : null;
    if (!role && state.site.email !== sample.site.email) return false;
    if (!originals.has(role)) originals.set(role,sampleText(role ? BlogProfiles.create(role) : sample));
    return sampleText(state) === originals.get(role);
  }
  let startStyle;
  async function chooseStyle(library = false) {
    const first = isSample(), d = state.design;
    const {url, error} = await request('designer');
    if (!url) return showToast(error || '暂时无法打开样板，请重试。','error');
    const choice = await window.chooseBlog({first, library, current:d, content:state, previewUrl:url});
    if (choice === 'import') return transferProject('importProject');
    if (!choice || state.design !== d) return;
    if (first) return setupStartDialog(choice);
    if (choice.look === d.look && choice.theme === d.theme) return;
    Object.assign(d, {theme:choice.theme, look:choice.look, accent:''});
    designer.reset();
    markDirty();
    showToast('已换好风格。文字、图片和栏目顺序都保留了。','ok');
  }

  function setupStartDialog(style = state.design) {
    startStyle = {theme:style.theme, look:style.look};
    const {themes, looks} = BlogDesign;
    const label = style.look === 'auto' ? themes[style.theme]?.[0] || BlogRoles[style.theme].title : looks[style.look][0];
    $('#start-style').textContent = '已选「' + label + '」，只填昵称就能开始。';
    const role = BlogRoles[state.design.theme], form = $('#start-form');
    const project = role ? state.design.theme : 'blog';
    if (form.dataset.project !== project) {
      form.reset();
      form.dataset.project = project;
      const options = role
        ? [...role.blocks.map((b,i) => [BlogProfiles.ids[i], b.nav]), ['journal','文章']]
        : [['journal','写文章 · 记录日常'], ['stories','展示作品 · 介绍项目'], ['contact-sheet','分享照片 · 收藏瞬间']];
      $('#start-kind').replaceChildren(...options.map(([id, label]) => new Option(label, id)));
      $('#start-title').textContent = role ? '创建' + role.title + '博客' : '创建自己的博客';
    }
    $('#start-error').textContent = '';
    $('#first-note').hidden = $('#start-kind').value !== 'journal';
    $('#start-dialog').showModal();
  }

  async function startBlog(event) {
    event.preventDefault();
    const name = $('#start-name').value.trim();
    if (!name) {
      $('#start-error').textContent = '请填写名字或昵称。';
      $('#start-name').focus();
      return;
    }
    if (!isSample() || $('#start-submit').disabled) return;
    const kind = $('#start-kind').value, title = $('#start-title-text').value.trim() || name, bio = $('#start-bio').value.trim();
    const d = structuredClone(state.design);
    if (d.theme !== startStyle.theme || d.look !== startStyle.look) Object.assign(d,startStyle,{accent:''});
    const role = BlogRoles[d.theme], writing = kind === 'journal';
    const section = role ? (writing ? '文章管理' : d.copy['nav-' + kind]) : BlogDesign.sections[kind][0];
    const primary = writing ? '阅读文章' : role ? '查看' + section : kind === 'stories' ? '浏览作品' : '打开相册';
    d.hidden = d.order.filter(id => id !== kind);
    d.order = [kind, ...d.hidden];
    d.primaryTarget = kind;
    d.textNotes = false;
    d.showForm = false;
    for (const key of Object.keys(BlogDesign.lists)) d[key] = [];
    // 先移除示例作者的文案，保留以后开启其他栏目时所需的通用标签。
    Object.assign(d.copy, {primary, secondary:'联系我', headerButton:'联系我', contactTitle:'联系我', journalEmpty:'第一篇文章还在写作中。'});
    if (role) {
      d.profile = {panelTitle:'', panel:'', blocks:role.blocks.map(b => ({title:b.nav, intro:'', items:[]}))};
      d.secondaryTarget = 'contact';
    } else Object.assign(d.copy, {
      prefix:'', mark:'', roll:'', coords:'', scroll:'',
      'nav-journal':'文章', 'nav-contact-sheet':'相册', 'sub-contact-sheet':'Photos',
      storiesKicker:'', storiesTitle:'我的作品', storiesIntro:'', storiesQuote:'', storyRead:'查看详情',
      storyAuthor:'作者', storyFrames:'数量', storyCredits:'参与者', storyView:'OPEN', storyLabel:'WORK', storiesUnit:'WORKS',
      sheetKicker:'', sheetTitle:'相册', sheetIntro:'', sheetHand:'', sheetHint:'点击图片放大', frameLabel:'', sheetEmpty:'相册整理中。',
      aboutKicker:'', portraitMark:'', portraitCaption:'', servicesTitle:'擅长的事', historyTitle:'我的经历', clientsTitle:'合作方', clientsNote:'',
      journalKicker:'', journalTitle:'最近的文章', journalIntro:'', noteRead:'阅读全文', noteLabel:'文章',
      contactKicker:'', cityNote:'', formKicker:'', formTitle:'给我写信', formType:'来信主题',
      types:'读者交流\n合作邀请\n其他', formPlace:'', placeHint:'', formMessage:'留言', messageHint:'写下你想说的话',
      submit:'生成邮件', subject:'博客来信', mottoEnd:'', issue:'', disclaimer:'', clockLabel:'',
    });
    const next = {
      site: {name, brandEn:'', tagline:title, seoTitle:title === name ? name : title + ' · ' + name,
        seoDescription:bio, email:'', wechat:'', city:'', booking:'', copyright:name},
      hero: {image:state.hero.image, titleEn:role ? title : '', titleCn:role ? '' : title, kicker:'', topRight:'', role:title === name ? '' : name, lede:bio},
      works: [], frames: [], notes: [],
      about: {portrait:PLACEHOLDER_GALLERY, title:'关于我', lead:bio, body:'', signature:name, signatureEn:''},
      contact: {lede:''}, design:d,
    };
    const body = $('#first-body').value.trim(), headline = $('#first-title').value.trim();
    if (writing && (headline || body)) {
      const post = { ...newItem('note'), title:headline || '我的第一篇博客', body, meta:name,
        excerpt:Array.from(body.replace(/\s+/g, ' ')).slice(0, 70).join(''), hideImage:true };
      if ($('#first-public').checked) delete post.draft;
      next.notes.push(post);
    }
    const dialog = $('#start-dialog');
    for (const button of $$('button',dialog)) button.disabled = true;
    dialog.oncancel = e => e.preventDefault();
    try {
      if (!await flushSave()) throw new Error('请先完成当前内容的保存。');
      const snapshot = await api.snapshotContent();
      if (!snapshot?.backup) throw new Error(snapshot?.error || '自动备份失败。');
      const saved = await api.saveContent(next);
      if (!saved || saved.ok === false) throw new Error(saved?.error || '创建失败。');
      openContent(next,'design');
      $('#start-dialog').close();
      $('#start-form').reset();
      $('#first-note').open = false;
      designer.reset();
      showToast(next.notes.length ? (next.notes[0].draft ? '第一篇已存为草稿。点「编辑文章」可以设置公开。' : '第一篇已写好。用浏览器预览查看效果。') :
        `已创建并备份。点左侧「${section}」添加第一条内容。`, 'ok', 5600);
    } catch (err) {
      $('#start-error').textContent = err.message;
    } finally {
      dialog.oncancel = null;
      for (const button of $$('button',dialog)) button.disabled = false;
    }
  }

  function updateDemoBanner() {
    const banner = $('#demo-banner'), risks = collectDemoRisks(), first = isSample();
    $('#draft-name').textContent = BlogRoles[state.design.theme]?.title || '图文博客';
    $('#start-blog').hidden = !first;
    $('#blog-write span').textContent = first || !state.notes.length ? '写第一篇文章' : '编辑文章';
    banner.hidden = !risks.length;
    banner.replaceChildren();
    if (!risks.length) return;
    append(banner,'strong','','当前仍包含示例内容，建议全部替换后再发布。');
    append(banner,'span','demo-banner-detail',' ' + risks.slice(0,4).join('；') + (risks.length > 4 ? `；等共 ${risks.length} 项` : '') + '。');
  }
  // 自动保存、失焦、预览和关窗共用同一次写入。期间的新版本由同一个循环接着写。
  function flushSave() {
    clearTimeout(saveTimer);
    if (!state) return Promise.resolve(false);
    if (!savingPromise) savingPromise = saveChanges().finally(() => { savingPromise = null; });
    return savingPromise;
  }

  async function saveChanges() {
    while (revision !== savedRevision) {
      const target = revision;
      const problem = preSaveProblem(state);
      syncFieldErrors(problem?.issues);
      if (problem) {
        lastSaveError = problem.message;
        setStatus('pending', lastSaveError);
        return false;
      }
      setStatus('saving');
      // Electron 的 IPC 会在调用时复制内容，无需再进行 JSON 编码与解析。
      const result = await request('saveContent', state);
      if (result.ok === false) {
        if (revision !== target) continue;
        lastSaveError = result.error || '保存失败';
        setStatus('error', lastSaveError);
        return false;
      }
      savedRevision = target;
      lastSavedAt = new Date();
      lastSaveError = '';
      if (revision === target) updateDemoBanner();
    }
    setStatus('saved');
    return true;
  }

  /* ---------------- 确认弹窗 ---------------- */
  function askConfirm({title, message, okLabel='确定', cancelLabel='取消', danger=false}) {
    const dialog = $('#confirm-dialog'), ok = $('#confirm-ok'), cancel = $('#confirm-cancel');
    if (dialog.open) closeConfirm(false);
    $('#confirm-title').textContent = title;
    $('#confirm-message').textContent = message;
    ok.textContent = okLabel;
    ok.classList.toggle('btn-danger',danger);
    cancel.hidden = cancelLabel == null;
    cancel.textContent = cancelLabel || '取消';
    return new Promise(resolve => {
      confirmResolver = resolve;
      dialog.showModal();
      (danger ? cancel : ok).focus(); // 危险操作默认聚焦「取消」，避免误按回车
    });
  }
  function closeConfirm(result) {
    $('#confirm-dialog').close();
    confirmResolver?.(result);
    confirmResolver = null;
  }
  const showNotice = (title,message) => askConfirm({title,message,okLabel:'好的',cancelLabel:null});
  const confirmChange = (title,message,okLabel=title,cancelLabel) => askConfirm({title,message,okLabel,cancelLabel,danger:true});
  /* ---------------- 图片槽位 ---------------- */
  const fileNameOf = (rel) => (typeof rel === 'string' && rel ? rel.split('/').pop() : '（无）');

  function slotHTML({ pathStr, specKey, baseName, label = SLOT_SPECS[specKey].label, position, wide = false }) {
    const spec = SLOT_SPECS[specKey];
    const current = getByPath(state, pathStr) || '';
    const where = position || spec.position, empty = !current && specKey === 'profile.image';
    return `<div class="slot${wide ? ' slot--wide' : ''}" data-slot data-slot-path="${escapeHtml(pathStr)}" data-spec="${escapeHtml(specKey)}" data-base-name="${escapeHtml(baseName)}" data-label="${escapeHtml(label)}" data-position="${escapeHtml(where)}">
        <div class="slot-thumb"${empty ? ' hidden' : ''} style="aspect-ratio: ${spec.w} / ${spec.h}"><img alt="${escapeHtml(label)}当前图片" data-slot-img data-loaded="0" src="${FALLBACK_SVG}"></div>
        <div class="slot-body">
          <h4>${escapeHtml(label)}</h4>
          <p class="slot-where"><span class="tag">显示位置</span>${escapeHtml(where)}</p>
          <p class="slot-size"><span class="tag">目标尺寸</span>${spec.w} × ${spec.h} 像素（${escapeHtml(spec.ratio)}）· 自动裁剪并压缩为 WebP</p>
          <p class="slot-file" data-slot-file>${empty ? '未添加配图' : '当前图片：'+escapeHtml(fileNameOf(current))}</p>
          <button type="button" class="btn btn-small" data-change-image>${empty ? '添加配图…' : '更换图片…'}</button>
        </div>
      </div>`;
  }

  function wireSlots(root) {
    $$('[data-slot]:has([data-loaded="0"])', root).forEach(loadSlotImage);
  }

  async function loadSlotImage(slotEl) {
    if (!state || !slotEl || !slotEl.isConnected) return;
    const img = $('[data-slot-img]', slotEl);
    const path = slotEl.dataset.slotPath;
    const rel = getByPath(state, path);
    const file = $('[data-slot-file]', slotEl);
    file.textContent = '当前图片：' + fileNameOf(rel);
    img.dataset.loaded = 'loading';
    delete img.dataset.missing;
    img.src = FALLBACK_SVG;
    const result = rel && await request('readImage', rel);
    if (!slotEl.isConnected || getByPath(state, path) !== rel) return;
    img.dataset.loaded = '1';
    if (result?.dataUrl) img.src = result.dataUrl;
    else {
      img.dataset.missing = '1';
      if (rel) file.textContent += '（文件缺失，请点击更换图片）';
    }
  }

  /* ---------------- 表单字段生成 ---------------- */
  function fieldHTML(path, label, max, {rows=0, hint, wide=!!rows, placeholder='', type='text', id='f-'+path.replaceAll('.','-')} = {}) {
    const value = escapeHtml(getByPath(state, path));
    const attrs = `id="${id}" data-path="${path}" maxlength="${max}" autocomplete="off"${placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : ''}`;
    const input = rows ? `<textarea ${attrs} rows="${rows}">\n${value}</textarea>`
      : `<input type="${type}" ${attrs} value="${value}"${type === 'email' ? ' spellcheck="false"' : ''}>`;
    return `<div class="field${wide ? ' field--wide' : ''}"><label for="${id}">${escapeHtml(label)}</label>${input}${hint!=null ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}</div>`;
  }

  const fieldId = name => name.replaceAll('.','-').replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  function renderForms() {
    for (const grid of $$('[data-form]')) {
      grid.innerHTML = staticForms[grid.dataset.form].map(([path, label, hint, options]) =>
        fieldHTML(path, label, getByPath(BlogDesign.limits, path), {id:fieldId(path), hint, ...options})).join('');
      refreshCharCounters(grid);
    }
    for (const pathStr of ['hero.image', 'about.portrait']) {
      const baseName = pathStr.split('.')[0];
      const slot = $('#' + baseName + '-image-slot');
      slot.innerHTML = slotHTML({ pathStr, specKey: pathStr, baseName, wide:true });
    }
  }
  function updateCharCounter(el) {
    if (el.closest('.entry-prose')) return updateWritingStats(el);
    const label = $('label', el.closest('.field'));
    const length = el.value.length, max = el.maxLength;
    const counter = $('.char-count',label) || append(label,'span','char-count');
    counter.title = '已输入字数 / 最多可输入字数';
    counter.textContent = max && length >= max * .8 ? `${length} / ${max}` : '';
  }
  function refreshCharCounters(root) {
    $$('[data-path][maxlength]', root).forEach(updateCharCounter);
  }
  function collectionFields(kind, i, definitions = fields[kind]) {
    const limits = BlogDesign.limits[kind];
    return definitions.map(([key, label, options]) =>
      fieldHTML(`${kind}s.${i}.${key}`, label, limits[key], options)).join('');
  }

  // 缓存小写文本，每次编辑只失效变更条目；每个字段仍独立匹配。
  const searchCache = new WeakMap();
  function matchesQuery(kind, item, query) {
    if (!query) return true;
    if (!searchCache.has(item)) {
      const texts = fields[kind].filter(([key]) => key !== 'frames').map(([key]) => item[key].toLowerCase());
      searchCache.set(item, texts);
    }
    return searchCache.get(item).some(value => value.includes(query));
  }

  const visibilityOf = item => item.draft ? 'draft' : 'public';

  function filterList(kind) {
    const {list,search,filter,editor,hint,count} = entries[kind], items = collectionItems(kind);
    const query = search.value.trim().toLowerCase(), scope = filter.value;
    let matches = 0, first, active;
    for (const row of $$('.list-item',list)) {
      const index = Number(row.dataset.index), item = items[index], current = index === selected[kind];
      row.hidden = (scope && scope !== visibilityOf(item)) || !matchesQuery(kind,item,query);
      row.classList.toggle('is-active',current);
      row.setAttribute('aria-current',current);
      row.tabIndex = -1;
      if (row.hidden) continue;
      matches++;
      first ||= row;
      if (current) active = row;
    }
    $('.no-matches',list).hidden = !items.length || !!matches;
    count.textContent = query || scope ? `${matches} 条结果` : `${items.length} / ${COLLECTION_MAX[kind]}`;
    if (first) (active || first).tabIndex = 0;
    // 按「谁能看到」筛选时，不允许误编辑范围外的内容。
    const current = items[selected[kind]];
    editor.hidden = !!(scope && current && visibilityOf(current) !== scope);
    hint.hidden = !editor.hidden;
    if (active) {
      const top = active.offsetTop, bottom = top + active.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
  }
  function resetFilters(kind) {
    entries[kind].search.value = entries[kind].filter.value = '';
  }
  function syncVisibility(kind) {
    const entry = collectionItems(kind)[selected[kind]];
    if (!entry) return;
    const hidden = state.design.hidden.includes(kind === 'work' ? 'stories' : 'journal');
    const control = $('#' + kind + '-visibility');
    control.value = visibilityOf(entry);
    control.closest('.visibility').classList.toggle('draft', !!entry.draft);
    $('#' + kind + '-visibility-hint').textContent = entry.draft
      ? '草稿仅自己可见。选「随网站公开」后可导出或发布。撤下已上线内容需重新发布。'
      : hidden ? '这个栏目已隐藏。请在「外观与布局 → 栏目」里开启，再导出或发布。'
        : '访客预览和导出的网站会显示这项内容。更新线上网站需重新发布。';
  }

  const entrySummary = item => (item.excerpt || item.body || item.story || '还没有正文').slice(0, 80);

  function updateWritingStats(body) {
    const editor = body.closest('.editor-col');
    const length = [...body.value.replace(/\s/g, '')].length;
    const time = length ? ' · 约 ' + Math.ceil(length / 400) + ' 分钟读完' : '';
    $('.writing-stats', editor).textContent = length + ' 字' + time;
    const left = body.maxLength - body.value.length;
    $('.writing-limit', editor).textContent = left > body.maxLength * 0.2 ? '' : left > 0 ? `还可写 ${left} 字符` : '已达字数上限';
  }

  function bindWriting(editor) {
    const body = () => $('.entry-prose textarea', editor);
    function toggleFocus() {
      const active = editor.classList.toggle('is-focused');
      const button = $('.writing-focus', editor);
      button.setAttribute('aria-pressed', active);
      $('span', button).textContent = active ? '退出专注  Esc' : '专注写作';
      $(active ? '.editor-head' : '.writing-tools', editor).prepend($('.writing-stats', editor));
      body().focus();
    }
    editor.onclick = event => {
      if (event.target.closest('.writing-focus')) toggleFocus();
      if (event.target.closest('.entry-jump')) {
        const details = $('.entry-details', editor);
        details.scrollIntoView({block:'start'});
        $('input', details).focus({preventScroll:true});
      }
    };
    editor.onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === 'Enter' && event.target.closest('.entry-title')) {
        event.preventDefault();
        body().focus();
      }
      if (event.key === 'Escape' && editor.classList.contains('is-focused')) toggleFocus();
    };
  }

  function renderList(kind) {
    const items = collectionItems(kind);
    const label = COLLECTION_LABEL[kind];
    const {list,search,filter} = entries[kind];
    if (!items.length) resetFilters(kind);
    search.disabled = filter.disabled = !items.length;
    list.innerHTML = items.map((item, i) => {
      const title = escapeHtml(item.title || '未命名' + label);
      return `<button type="button" class="list-item" data-action="select-${kind}" data-index="${i}" title="${title}">
        <span class="list-item-title">${title}</span>
        <span class="entry-status ${visibilityOf(item)}">${item.draft ? '草稿' : '公开'}</span>
        <span class="entry-summary">${escapeHtml(entrySummary(item))}</span>
        <span class="entry-caption"><span>${pad(i + 1)}</span><span class="entry-category">${escapeHtml(item.category || '未分类')}</span></span>
      </button>`;
    }).join('') + '<p class="hint no-matches" hidden>没有匹配项，请切换筛选条件或清空搜索。</p>';
    filterList(kind);
    $('#btn-add-' + kind).disabled = items.length >= COLLECTION_MAX[kind];
  }

  const entryIcon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

  function collectionActions(kind, index, count) {
    const label = COLLECTION_LABEL[kind];
    const numbered = `${label} ${pad(index + 1)}`;
    const short = kind === 'frame' || kind === 'gallery';
    const moveTo = count > 8 ? `<select class="move-to" data-reposition="${kind}" data-index="${index}" title="选择新的位置" aria-label="调整${numbered}的位置">
      ${Array.from({ length: count }, (_, i) => `<option value="${i}"${i === index ? ' selected' : ''}>${i === index ? '排序' : '移到第 ' + (i + 1) + ' 位'}</option>`).join('')}
    </select>` : '';
    return `<div class="editor-actions">
      ${moveTo}
      <button type="button" class="btn btn-small" data-action="${kind}-up" data-index="${index}" aria-label="前移${numbered}" title="将${label}前移一位"${index === 0 ? ' disabled' : ''}>${short ? '← 前移' : entryIcon('M12 20V4m-7 7 7-7 7 7')}</button>
      <button type="button" class="btn btn-small" data-action="${kind}-down" data-index="${index}" aria-label="后移${numbered}" title="将${label}后移一位"${index === count - 1 ? ' disabled' : ''}>${short ? '后移 →' : entryIcon('M12 4v16m-7-7 7 7 7-7')}</button>
      <button type="button" class="btn btn-small remove-item" data-action="${kind}-delete" data-index="${index}" aria-label="删除${numbered}" title="删除${label}">${short ? '删除' : entryIcon('M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7')}</button>
    </div>`;
  }

  function emptyCollection(kind, copy) {
    const label = COLLECTION_LABEL[kind];
    return `<div class="collection-empty">
      <h3>还没有${label}</h3>
      <p>${copy}</p>
      <button type="button" class="btn btn-primary" data-action="add-${kind}">＋ 新增${label}</button>
    </div>`;
  }

  function renderGallery() {
    const wrap = $('#work-gallery');
    const work = state.works[selected.work];
    const count = work.gallery.length;
    wrap.innerHTML = `<div class="gallery-head">
      <h3>内页图 <span class="count">${count} / ${COLLECTION_MAX.gallery}　·　1000 × 1250 像素</span></h3>
      <button type="button" class="btn btn-small" id="btn-add-gallery" data-action="add-gallery"${count >= COLLECTION_MAX.gallery ? ' disabled' : ''}>＋ 添加内页图</button>
    </div>`;
    if (!count) {
      wrap.insertAdjacentHTML('beforeend', '<p class="hint">只用封面也可以。添加的图片会依次展示在作品正文下方。</p>');
      return;
    }
    const slots = work.gallery.map((_, i) => {
      const label = `内页图 ${pad(i + 1)}`;
      const slot = slotHTML({
        pathStr: `works.${selected.work}.gallery.${i}`, specKey: 'works.gallery',
        baseName: `work-${work.id}-pic${i + 1}`, label,
      });
      return `<div class="gallery-card">${slot}${collectionActions('gallery', i, count)}</div>`;
    }).join('');
    wrap.insertAdjacentHTML('beforeend', `<div class="gallery-grid">${slots}</div>`);
    wireSlots(wrap);
  }

  function renderEntry(kind, index = selected[kind], rebuild = true) {
    const items = collectionItems(kind);
    const i = selected[kind] = clamp(index, 0, Math.max(0, items.length - 1));
    const item = items[i];
    const {editor} = entries[kind];
    const work = kind === 'work';
    editor.classList.remove('is-focused');
    editor.scrollTop = 0;
    if (rebuild) renderList(kind);
    else filterList(kind);
    if (!item) {
      editor.innerHTML = emptyCollection(kind, work
        ? '写一段项目介绍，选一张封面，就可以展示你的第一件作品。'
        : '从一件今天想记住的小事开始，写下第一篇文章。');
      return;
    }
    const specKey = work ? 'works.cover' : 'notes.image';
    const image = slotHTML({
      pathStr: specKey.replace('.', '.' + i + '.'), specKey,
      baseName: work ? `work-${item.id}-cover` : `note-${item.id}`,
    });
    // 文章与作品的前两个字段都是标题、正文，其余放在资料区。
    const [title, prose, ...details] = fields[kind];
    editor.innerHTML = `
      <div class="editor-head">
        <label class="visibility">谁能看到
          <select id="${kind}-visibility" data-visibility="${kind}" aria-describedby="${kind}-visibility-hint">
            <option value="draft">仅自己可见（草稿）</option>
            <option value="public">随网站公开</option>
          </select>
        </label>
        <span class="writing-limit" title="输入上限计入空格和换行"></span>
        ${collectionActions(kind, i, items.length)}
        <button class="btn btn-small writing-focus" type="button" aria-pressed="false">
          ${entryIcon('M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5')}
          <span>专注写作</span>
        </button>
      </div>
      <div class="entry-page">
        <p id="${kind}-visibility-hint" class="hint visibility-help" role="status"></p>
        <div class="entry-title">${collectionFields(kind, i, [title])}</div>
        <div class="writing-tools">
          <span class="writing-stats" title="正文不含空白，按每分钟 400 字估算阅读时间"></span>
          <button type="button" class="entry-jump">
            ${entryIcon('M3 4h18v16H3zM3 16l5-5 6 6m-2-2 5-5 4 4M8 8h.1')}${work ? '作品资料与内页图' : '文章资料与配图'}
          </button>
        </div>
        ${work ? `<div class="slots entry-cover">${image}</div>` : ''}
        <div class="entry-prose">${collectionFields(kind, i, [prose])}</div>
        <div class="entry-details">
          <h3 class="section-title">${work ? '作品资料' : '文章资料'}</h3>
          <div class="form-grid">${collectionFields(kind, i, details)}</div>
          ${work ? '<div id="work-gallery"></div>' : `
          <div class="section-title note-image-head">
            <h3>配图</h3>
            <label id="note-image-option"><input type="checkbox" id="note-hide-image">只显示文字</label>
          </div>
          <p class="hint" id="note-image-global" hidden>已为所有文章隐藏配图。关闭「外观与布局」中的全局设置后，可以逐篇选择。</p>
          <p class="hint" id="note-image-hint" hidden></p>
          <div class="slots" id="note-image-slot">${image}</div>`}
        </div>
      </div>`;
    syncVisibility(kind);
    wireSlots(editor);
    if (work) renderGallery();
    else syncNoteImageVisibility();
    applyFieldErrors();
    refreshCharCounters(editor);
  }

  /* ---------------- 印相墙 ---------------- */
  function renderFrames() {
    if (!state) return;
    const wrap = $('#frames-admin');
    const count = state.frames.length;
    const pageCount = Math.ceil(count / FRAMES_PER_PAGE);
    framePage = clamp(framePage, 0, pageCount - 1);
    const start = framePage * FRAMES_PER_PAGE;
    $('#btn-add-frame').disabled = count >= COLLECTION_MAX.frame;
    $('#frames-count').textContent = `${count} / ${COLLECTION_MAX.frame}`;
    $('#frames-pager').hidden = pageCount <= 1;
    $('#frames-prev').disabled = framePage === 0;
    $('#frames-next').disabled = framePage >= pageCount - 1;
    $('#frames-page').textContent = pageCount ? `第 ${framePage + 1} / ${pageCount} 页` : '';
    if (!count) {
      wrap.innerHTML = emptyCollection('frame', '把喜欢的图片放在这里，放大后还可以查看地点和说明。');
      return;
    }
    wrap.innerHTML = state.frames.slice(start, start + FRAMES_PER_PAGE).map((_, offset) => {
      const i = start + offset;
      const n = pad(i + 1);
      return `<div class="frame-card">
          <div class="frame-head"><h3>印相 ${n}</h3>${collectionActions('frame', i, count)}</div>
          ${slotHTML({ pathStr: `frames.${i}.image`, specKey: 'frames.image', baseName: `frame-${n}`, label: `印相墙第 ${n} 格图片` })}
          <div class="form-grid form-grid--compact">
            ${collectionFields('frame', i)}
          </div>
        </div>`;
    }).join('');
    wireSlots(wrap);
    applyFieldErrors();
    refreshCharCounters(wrap);
  }

  /* ---------------- 博客手记 ---------------- */
  function syncNoteImageVisibility() {
    const note = state?.notes[selected.note];
    if (!note) return;
    const allText = !!state.design?.textNotes;
    $('#note-image-global').hidden = !allText;
    $('#note-image-option').hidden = allText;
    $('#note-hide-image').checked = !!note.hideImage;
    $('#note-image-slot').hidden = allText || !!note.hideImage;
    $('#note-image-hint').textContent = note.image === PLACEHOLDER_GALLERY
      ? '想给这篇文章加图？取消勾选，再点「更换图片…」选择照片。'
      : '配图已保留在本机，取消勾选即可恢复显示。';
    $('#note-image-hint').hidden = allText || !note.hideImage;
  }

  /* ---------------- 内容加载 / 恢复 ---------------- */
  function openContent(content, tab = currentTab) {
    state = content;
    state.design = BlogDesign.create(state.design);
    clearTimeout(saveTimer);
    revision = savedRevision = framePage = 0;
    lastSaveError = '';
    lastSavedAt = savingPromise = null;
    syncFieldErrors();
    for (const key of Object.keys(entries)) resetFilters(key);
    for (const pane of $$('#panel-role, #work-editor, #note-editor, #frames-admin, .item-list')) pane.replaceChildren();
    renderForms();
    updateProfileLabels();
    updateDemoBanner();
    setStatus('saved');
    setAppState('ready');
    selectTab(tab);
  }
  function setAppState(status) {
    const ready = status === 'ready';
    document.documentElement.dataset.appState = status;
    $('#loading').hidden = status !== 'loading';
    $('#fatal').hidden = status !== 'fatal';
    $('#panels').hidden = !ready;
    for (const button of $$('.tab, #btn-preview, #btn-preview-mobile, #btn-export')) button.disabled = !ready;
  }

  function showFatal(error) {
    state = null;
    setAppState('fatal');
    $('#start-blog').hidden = true;
    $('#fatal-message').textContent = (error && error.error) || '读取内容文件失败。';
    $('#save-state').dataset.kind = 'error';
    $('#save-text').textContent = '内容未加载';
    $('#btn-retry-save').hidden = true;
    $('#fatal-recover').disabled = !error.hasPreviousBackup;
    $('#fatal-history').setAttribute('aria-expanded', 'false');
    $('#fatal-backup-list').hidden = true;
    $('#fatal-backup-list').replaceChildren();
  }

  async function loadEverything() {
    setStatus('idle', '正在读取内容…');
    setAppState('loading');
    const [content, settings, info] = await Promise.all([
      request('loadContent'), request('loadConfig'), request('getAppInfo'),
    ]);
    if (info.ok !== false) $('#app-version').textContent = (info.isPackaged ? '版本 ' : '开发版 · ') + info.appVersion;
    applyConfig(settings.config);
    if (!settings.config) setConfigStatus('读取服务器设置失败：' + (settings.error || '未知错误'), 'error');
    if (!content.content || content.ok === false) return showFatal(content);
    openContent(content.content);
    if (content.welcome && isSample()) chooseStyle();
  }

  /* ---------------- 列表操作 ---------------- */
  function focusField(path) {
    const el = findFieldElement(path);
    if (!el) return;
    el.scrollIntoView({block:'nearest'});
    el.focus({preventScroll:true});
    el.select();
  }
  function newItem(kind) {
    if (kind === 'gallery') return PLACEHOLDER_GALLERY;
    const blank = Object.fromEntries(fields[kind].map(([key]) => [key, '']));
    if (kind === 'frame') return { ...blank, image: PLACEHOLDER_GALLERY };
    const entry = { ...blank, id:kind[0] + '-' + crypto.randomUUID().slice(0,23), title: '未命名' + COLLECTION_LABEL[kind], draft: true };
    return kind === 'work'
      ? { ...entry, cover: PLACEHOLDER_COVER, gallery: [], year: String(new Date().getFullYear()) }
      : { ...entry, image: PLACEHOLDER_GALLERY, hideImage: true };
  }

  function addItem(kind) {
    const items = collectionItems(kind);
    if (items.length >= COLLECTION_MAX[kind]) return;
    const index = items.length;
    items.push(newItem(kind));
    if (Object.hasOwn(selected, kind)) {
      resetFilters(kind);
      showToast('新建内容默认是草稿。准备好后，在「谁能看到」里选「随网站公开」。', 'info', 4800);
    }
    showCollectionItem(kind, index);
    markDirty(0);
    if (kind === 'gallery') {
      $('#work-gallery .gallery-card:last-child [data-change-image]').focus({ preventScroll: true });
    } else focusField(`${kind}s.${index}.${kind === 'frame' ? 'caption' : 'title'}`);
  }

  const collectionItems = kind => kind === 'gallery' ? state.works[selected.work].gallery : state[kind + 's'];

  function showCollectionItem(kind,index) {
    if (entries[kind]) return renderEntry(kind,index);
    if (kind === 'frame') {
      framePage = Math.floor(index / FRAMES_PER_PAGE);
      renderFrames();
    } else renderGallery();
    const button = $(`[data-action="${kind}-delete"][data-index="${index}"]`);
    const card = button?.closest('.frame-card, .gallery-card') || $(kind === 'frame' ? '#frames-admin' : '#work-gallery');
    card.scrollIntoView({block:'nearest'});
  }
  function moveItem(kind, index, target) {
    const items = collectionItems(kind);
    if (target === index || index < 0 || index >= items.length || target < 0 || target >= items.length) return;
    const [current] = items.splice(index, 1);
    items.splice(target, 0, current);
    showCollectionItem(kind, target);
    markDirty(0);
  }

  async function deleteItem(kind, index) {
    const items = collectionItems(kind);
    const item = items[index];
    if (!item) return;
    const label = COLLECTION_LABEL[kind];
    const title = item.title || item.caption || `${label} ${pad(index + 1)}`;
    if (!await confirmChange('删除' + label, `确定要删除「${title}」吗？\n\n删除后会自动保存，不再使用的图片将移入本机归档。`)) return;
    items.splice(index, 1);
    showCollectionItem(kind, clamp(index, 0, items.length - 1));
    markDirty(0);
    showToast(label + '已删除', 'ok');
  }

  /* ---------------- 内容输入事件 ---------------- */
  function handleContentInput(el) {
    if (!state) return;
    const pathStr = el.dataset.path;
    // 标题可随窗口宽度自动折行，粘贴多行时仍按单行文字保存。
    if (el.closest('.entry-title') && el.value.includes('\n')) el.value = el.value.replace(/\n+/g, ' ');
    const value = el.value;
    setByPath(state, pathStr, value);
    if (pathStr.startsWith('design.copy.nav-')) {
      const tab = profileTabs[blockIndex];
      const label = value || BlogRoles[state.design.theme].blocks[blockIndex].nav;
      const tabLabel = $('#tab-' + tab + ' .tab-label');
      tabLabel.textContent = tabLabel.title = label;
      $('#tab-title').textContent = $('#panel-role h2').textContent = label;
    }
    if (pathStr.startsWith('design.profile.blocks.') && pathStr.includes('.items.') && pathStr.endsWith('.1')) {
      $('summary span', el.closest('details')).textContent = value || '新条目';
    }
    const entry = pathStr.match(/^(work|note)s\.(\d+)\.(\w+)$/);
    if (entry) {
      const [, kind, index, property] = entry;
      const item = collectionItems(kind)[index];
      searchCache.delete(item);
      const row = entries[kind].list.children[index];
      if (property === 'title') row.title = $('.list-item-title',row).textContent = value || '未命名' + COLLECTION_LABEL[kind];
      if (property === 'category') $('.entry-category', row).textContent = value || '未分类';
      if (['body','story','excerpt'].includes(property)) $('.entry-summary', row).textContent = entrySummary(item);
      if (entries[kind].search.value) filterList(kind);
    }
    if (fieldErrors.delete(pathStr)) setFieldError(el);
    updateCharCounter(el);
    markDirty();
  }

  /* ---------------- 标签页 ---------------- */
  const profileTabs = ['works', 'frames', 'about'];
  let blockIndex = 0;

  // 项目切换和导入导出期间暂停对原项目的编辑，失败时保持原界面。
  async function withProjectLock(task) {
    const shell = $('.app');
    if (shell.inert) return;
    shell.inert = true;
    try {
      if (state && !await flushSave()) return showToast(lastSaveError || '请先保存当前内容。','error');
      await task();
    } catch (e) {
      showToast(e.message, 'error');
    } finally { shell.inert = false; }
  }
  function switchProject(theme) {
    if (!state || serverOperation === 'deploy' || convertingHeic || crop) return;
    return withProjectLock(async () => {
      const content = BlogDesign.jobs.includes(theme) ? BlogProfiles.create(theme) : sample;
      const res = await request('switchProject',theme,content);
      if (!res.content) throw new Error(res.error || '打开模板失败。');
      openContent(res.content,'design');
      designer.reset();
      if (res.missing) showToast('部分配图在本机找不到，请重新选择。', 'error');
    });
  }
  function updateProfileLabels() {
    const d = state.design, role = BlogRoles[d.theme];
    profileTabs.forEach((tab,i) => {
      const label = role ? (d.copy['nav-' + BlogProfiles.ids[i]] || role.blocks[i].nav) : TABS[tab];
      const el = $('#tab-' + tab + ' .tab-label');
      el.textContent = el.title = label;
    });
    $('#tab-notes .tab-label').textContent = role ? '文章管理' : TABS.notes;
    for (const button of $$('.tab')) button.title = button.textContent.trim();
    $('#panel-hero .panel-intro p').textContent = role
      ? '修改标题、身份、简介和信息卡。要改按钮或导航，请在「外观与布局」里点选对应文字。'
      : '这里可以更换封面和标题。按钮、装饰小字和跳转位置可以在「外观与布局」中修改。';
    syncCoverMode();
    $('#hero-topright').closest('.field').hidden = Boolean(role);
    $('#profile-extra').hidden = !role;
    $('#profile-extra').innerHTML = role ? `<h3 class="section-title">首屏信息卡</h3>
      <div class="form-grid">${fieldHTML('design.profile.panelTitle','标题',80,{wide:true})}
      ${fieldHTML('design.profile.panel','内容（每行一项）',1200,{rows:7})}</div>` : '';
  }

  function syncCoverMode() {
    const d = state.design, canChoose = BlogDesign.supportsArt(d), slot = $('#hero-image-slot');
    slot.closest('.card').hidden = d.look === 'folio';
    $('#cover-mode-field').hidden = !canChoose;
    const extra = !d.profile && canChoose;
    $('label[for="hero-topright"]').textContent = extra ? '信息卡标题（可留空）' : '右上角分类小字（可留空）';
    $('.hint', $('#hero-topright').closest('.field')).textContent = extra
      ? '在「外观与布局 → 文字 → 首页首屏」中可以修改信息卡的其他内容。'
      : '只在电脑大屏上显示的小字，例如「EDITORIAL · DOCUMENTARY · PORTRAIT」。';
    $('#cover-mode').value = d.coverMode;
    slot.hidden = Boolean(canChoose && d.coverMode !== 'photo');
  }

  function checkEntryLink(input) {
    const invalid = Boolean(input.value && !BlogDesign.validLink(input.value));
    input.setAttribute('aria-invalid', String(invalid));
    input.classList.toggle('is-field-error', invalid);
    const card = input.closest('details');
    $('.hint',card).classList.toggle('link-warning', !!$('input[aria-invalid=true]',card));
  }

  function renderProfileBlock(openIndex) {
    const d = state.design, spec = BlogRoles[d.theme].blocks[blockIndex], block = d.profile.blocks[blockIndex];
    const prefix = 'design.profile.blocks.' + blockIndex, id = BlogProfiles.ids[blockIndex], root = $('#panel-role');
    const labels = [...spec.labels, '链接一名称', '链接一网址', '链接二名称', '链接二网址'];
    const placeholder = d.theme === 'engineer' ? ['源码', 'https://github.com/…', '在线演示', 'https://…'] : ['了解更多', 'https://…', '查看详情', 'https://…'];
    root.setAttribute('aria-labelledby', 'tab-' + profileTabs[blockIndex]);
    root.innerHTML = `<div class="panel-intro"><h2>${escapeHtml(d.copy['nav-' + id] || spec.nav)}</h2>
      <p>${d.hidden.includes(id) ? '此栏目已隐藏。请在「外观与布局 → 栏目」中开启。' : '每一项都可添加图片、标签和两个链接，不需要的字段可以留空。'}</p></div>
      <div class="card"><div class="form-grid">
        ${fieldHTML('design.copy.nav-' + id,'导航名称',16)}
        ${fieldHTML('design.copy.sub-' + id,'栏目小字',24)}
        ${fieldHTML(prefix+'.title','栏目标题',120,{wide:true})}
        ${fieldHTML(prefix+'.intro','栏目介绍',500,{rows:2})}
      </div></div>
      <div class="role-count"><h3>内容列表 <small>${block.items.length} / 36</small></h3>
        <button type="button" class="btn btn-small" data-block-action="add" ${block.items.length >= 36?'disabled':''}>＋ 新增条目</button></div>
      ${block.items.map((row,i) => `<details class="card role-card" data-index="${i}" ${i===openIndex ? 'open' : ''}>
        <summary>${pad(i+1)}　<span>${escapeHtml(row[1] || '新条目')}</span></summary>
      </details>`).join('')}`;
    // 每条职业资料含多个输入框和一张图，折叠状态仅显示标题。
    for (const card of $$('.role-card',root)) {
      const i = Number(card.dataset.index), row = block.items[i], path = prefix + '.items.' + i;
      card.ontoggle = () => {
        if (!card.isConnected || !card.open || card.childElementCount > 1) return;
        card.insertAdjacentHTML('beforeend',`
          <div class="editor-actions">
            <button type="button" class="btn btn-small" data-block-action="up" ${i?'':'disabled'}>上移</button>
            <button type="button" class="btn btn-small" data-block-action="down" ${i+1 === block.items.length?'disabled':''}>下移</button>
            <button type="button" class="btn btn-small remove-item" data-block-action="delete">删除</button>
          </div>
          <div class="form-grid">${labels.map((name,j) => fieldHTML(path+'.'+j, name, 1000, {
            wide:j===2 || j===3, rows:j===2 ? 3 : 0, placeholder:placeholder[j-4] || '',
          })).join('')}</div>
          <p class="hint">网址请填写完整的 https:// 或 http:// 链接。无效或留空的链接不会显示。</p>
          <div class="slots">${slotHTML({pathStr:path+'.8',specKey:'profile.image',baseName:'profile-'+d.theme+'-'+blockIndex+'-'+i})}</div>
          <button type="button" class="btn-link" data-block-action="clear" ${row[8]?'':'hidden'}>移除配图</button>
        `);
        for (const link of $$('input[data-path$=".5"], input[data-path$=".7"]',card)) {
          link.oninput = () => checkEntryLink(link);
          checkEntryLink(link);
        }
        if (row[8]) wireSlots(card);
        refreshCharCounters(card);
      };
      if (card.open) card.ontoggle();
    }
    $('.role-card[open]',root)?.scrollIntoView({block:'start'});
  }
  async function editBlock(btn) {
    const list = state.design.profile.blocks[blockIndex].items;
    const action = btn.dataset.blockAction;
    let i = Number(btn.closest('details')?.dataset.index);
    if (action === 'add') {
      if (list.length >= 36) return;
      i = list.length;
      list.push(Array(9).fill(''));
    } else if (!list[i]) return;
    else if (action === 'delete' || action === 'clear') {
      const title = action === 'delete' ? '删除这条内容？' : '移除这张图片？';
      if (!await confirmChange(title, list[i][1] || '当前条目', '确定')) return;
      if (action === 'delete') { list.splice(i,1); i=undefined; }
      else list[i][8] = '';
    } else {
      const j = action === 'up' ? i-1 : i+1;
      if (!list[j]) return;
      [list[i],list[j]] = [list[j],list[i]];
      i = j;
    }
    renderProfileBlock(i);
    markDirty(0);
  }

  function selectTab(tab,index) {
    if (!TABS[tab]) return;
    if (tab !== currentTab) flushSave();
    currentTab = tab;
    const custom = state.design.profile && profileTabs.includes(tab);
    const active = custom ? 'role' : tab, panel = $('#panel-' + active);
    for (const b of $$('.tab')) b.setAttribute('aria-selected', b.dataset.tab === tab);
    for (const item of $$('#panels .panel')) item.hidden = item !== panel;
    $('#tab-title').textContent = $('#tab-' + tab + ' .tab-label').textContent;
    $('#content').classList.toggle('design-open', tab === 'design');
    $('#content').scrollTop = 0;
    if (tab === 'design') return designer.open();
    designer.leaveCanvas();
    if (custom) {
      blockIndex = profileTabs.indexOf(tab);
      renderProfileBlock(index);
    } else if (tab === 'works' || tab === 'notes') {
      const kind = tab.slice(0,-1), loaded = !!entries[kind].editor.childElementCount;
      if (state[tab][index]) resetFilters(kind);
      if (!loaded || state[tab][index]) renderEntry(kind,index,!loaded);
      else {
        filterList(kind);
        syncVisibility(kind);
        if (kind === 'note') syncNoteImageVisibility();
      }
      return;
    } else if (tab === 'frames') {
      if (state.frames[index]) {
        showCollectionItem('frame',index);
        focusField(`frames.${index}.caption`);
      } else if (!$('#frames-admin').childElementCount) renderFrames();
      return;
    } else if (tab === 'hero' || tab === 'about') {
      if (tab === 'hero') {
        syncCoverMode();
        for (const el of $$('#profile-extra [data-path]')) el.value = getByPath(state,el.dataset.path);
      }
      wireSlots(panel);
    } else if (tab === 'deploy') refreshDeployButtons();
    else if (tab === 'history') loadBackupsList();
    refreshCharCounters(panel);
  }
  /* ---------------- 图片选择与裁剪 ---------------- */
  const fileInput = $('#file-input');
  const cropCanvas = $('#crop-canvas');

  function imageRequest(slotEl) {
    const {spec:specKey, slotPath:pathStr, baseName, label, position} = slotEl.dataset;
    return {slotEl, pathStr, baseName, specKey, label, position};
  }
  async function processPickedFile(file, req) {
    if (!file || !req) return;
    const heic = /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type);
    if (!heic && !/^image\//i.test(file.type) && !/\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name)) {
      return showToast('请选择图片文件（JPG、PNG、WebP、AVIF、GIF 或 HEIC）。', 'error');
    }
    if (file.size > 80 * 1024 * 1024) return showToast('这张图片超过 80MB，请先压缩或换一张。', 'error');
    let source = file;
    if (heic) {
      if (convertingHeic) return showToast('上一张 HEIC 照片还在转换，请稍候。');
      convertingHeic = true;
      showToast('正在把 HEIC 照片转换为可裁剪的图片，请稍候……', 'info', 3000);
      try {
        const result = await request('convertHeic', {buffer:await file.arrayBuffer()});
        if (!result.buffer || result.ok === false) throw new Error(result.error || 'HEIC 转换失败');
        source = new Blob([result.buffer], {type:'image/jpeg'});
      } catch (err) {
        return showToast('无法读取这张 HEIC 照片：' + err.message + ' 请尝试先导出为 JPG 再选择。', 'error', 8000);
      } finally {
        convertingHeic = false;
      }
    }
    const img = new Image(), url = URL.createObjectURL(source);
    try {
      img.src = url;
      await img.decode();
      // 解码时可能已排序、删除或切换条目，不能覆盖其他图片。
      if (!req.slotEl.isConnected || crop) return showToast('图片位置已变更或正在裁剪其他图片，请重新选择。');
      if (!img.naturalWidth || !img.naturalHeight) return showToast('这张图片没有有效的画面内容，请换一张。', 'error');
      openCropDialog(req, img, url, file);
    } catch {
      showToast('无法读取这张图片。请换成 JPG、PNG 或 WebP 格式；HEIC 照片可先导出为 JPG 再试。', 'error', 7000);
    } finally {
      if (crop?.url !== url) URL.revokeObjectURL(url);
    }
  }
  // 中心坐标使用旋转后的原图像素。预览和导出采用同一组裁剪边界，
  // 只改变最终绘制尺寸，旋转时不再创建全分辨率中间图片。
  function cropScale() {
    return Math.max(crop.spec.w / crop.width, crop.spec.h / crop.height) * crop.zoom;
  }

  function drawCrop(canvas = cropCanvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建画布。');
    const { width, height, spec, turns, img } = crop;
    const scale = 2 * cropScale(), halfW = spec.w / scale, halfH = spec.h / scale;
    crop.cx = clamp(crop.cx, halfW, width - halfW);
    crop.cy = clamp(crop.cy, halfH, height - halfH);
    const { width: cw, height: ch } = canvas;
    if (crop.req.applyExtra) ctx.clearRect(0, 0, cw, ch);
    else { ctx.fillStyle = '#16130f'; ctx.fillRect(0, 0, cw, ch); }
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(cw / 2, ch / 2);
    ctx.scale(cw / (2 * halfW), ch / (2 * halfH));
    ctx.translate(width / 2 - crop.cx, height / 2 - crop.cy);
    ctx.rotate(turns * Math.PI / 2);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
    // 首屏文字安全区仅作预览，不进入导出画布。
    if (canvas === cropCanvas && crop.showGuide) {
      ctx.save();
      const guide = ctx.createLinearGradient(0, 0, cw * 0.54, 0);
      guide.addColorStop(0, 'rgba(13, 11, 10, 0.66)');
      guide.addColorStop(0.62, 'rgba(13, 11, 10, 0.4)');
      guide.addColorStop(1, 'rgba(13, 11, 10, 0)');
      ctx.fillStyle = guide;
      ctx.fillRect(0, 0, cw * 0.54, ch);
      ctx.fillStyle = 'rgba(255, 244, 228, 0.94)';
      ctx.font = '600 26px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('电脑端标题与简介的大致位置', 30, 52);
      ctx.fillStyle = 'rgba(255, 244, 228, 0.82)';
      ctx.font = '400 21px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('把人物/主体放在右侧，尽量避开这里；此提示不会出现在导出的图片里', 30, 86);
      ctx.restore();
    }
  }

  function zoomCrop(percent) {
    crop.zoom = clamp(percent / 100, 1, 3);
    $('#crop-zoom').value = percent;
    $('#crop-zoom-value').textContent = percent + '%';
    drawCrop();
  }

  function resetCrop() {
    Object.assign(crop, {drag:null, cx:crop.width / 2, cy:crop.height / 2});
    zoomCrop(100);
  }
  function updateCropSource() {
    const {width, height, spec, turns, fileName, fileSizeMB} = crop;
    const dims = `${width} × ${height} 像素`;
    $('#crop-source').textContent = turns
      ? `已选择：${fileName}（${fileSizeMB} MB；当前画面 ${dims}，已手动旋转）`
      : `已选择：${fileName}（${dims}，${fileSizeMB} MB）`;
    const warning = $('#crop-warning');
    warning.hidden = width >= spec.w && height >= spec.h;
    warning.textContent = warning.hidden ? '' :
      `原图（${width} × ${height}）小于目标尺寸（${spec.w} × ${spec.h}），放大后清晰度可能下降，但仍可继续使用。`;
  }

  function setCropSaving(saving, error = '') {
    crop.saving = saving;
    crop.drag = null;
    for (const el of $$('#crop-dialog input, #crop-dialog button')) el.disabled = saving;
    $('#crop-confirm').textContent = saving ? '正在处理…' : '裁剪并保存';
    $('#crop-error').hidden = !error;
    $('#crop-error').textContent = error;
  }

  function openCropDialog(req, img, url, file) {
    let spec = SLOT_SPECS[req.specKey];
    if (req.applyExtra) {
      const ratio = clamp(img.naturalWidth / img.naturalHeight, 0.5, 3);
      const w = Math.round(1440 * Math.min(1,ratio));
      spec = {w, h:Math.round(w/ratio), ratio:'自由图片'};
    }
    crop = {
      req, spec, img, url, turns: 0, width: img.naturalWidth, height: img.naturalHeight,
      showGuide: req.specKey === 'hero.image' && state.design.theme === 'dark' && state.design.look === 'auto',
      fileName: file.name,
      fileSizeMB: (file.size / 1024 / 1024).toFixed(1),
    };
    cropCanvas.width = 1200;
    cropCanvas.height = Math.round(1200 * spec.h / spec.w);
    $('#crop-title').textContent = `为「${req.label}」裁剪图片`;
    $('#crop-where').textContent = '显示位置：' + req.position;
    $('#crop-size').textContent = `目标尺寸：${spec.w} × ${spec.h} 像素（${spec.ratio}）· 保存时自动压缩为 WebP`;
    $('#crop-guide-toggle').hidden = !crop.showGuide;
    $('#crop-show-guide').checked = true;
    updateCropSource();
    setCropSaving(false);
    resetCrop();
    $('#crop-dialog').showModal();
    cropCanvas.focus({preventScroll: true});
  }

  function closeCrop() {
    if (!crop || crop.saving) return;
    $('#crop-dialog').close();
    URL.revokeObjectURL(crop.url);
    crop = null;
  }

  function rotateCrop() {
    if (!crop || crop.saving) return;
    crop.turns = (crop.turns + 1) % 4;
    [crop.width, crop.height] = [crop.height, crop.width];
    setCropSaving(false);
    updateCropSource();
    resetCrop();
    showToast('已顺时针旋转 90°，可继续拖动或缩放', 'info', 2500);
  }

  async function confirmCrop() {
    if (!crop || crop.saving) return;
    const {spec, req} = crop, {pathStr, baseName} = req;
    setCropSaving(true);
    try {
      const problem = preSaveProblem(state);
      if (problem) throw new Error(problem.message + '请取消裁剪，修正后再换图。');
      if (!await flushSave()) throw new Error('请先取消裁剪并保存修改。' + lastSaveError);
      const out = document.createElement('canvas');
      out.width = spec.w;
      out.height = spec.h;
      drawCrop(out);
      const blob = await new Promise(resolve => out.toBlob(resolve, 'image/webp', 0.9));
      if (!blob) throw new Error('没能生成 WebP 图片，请换一张图片或重试。');
      if (blob.type && blob.type !== 'image/webp') throw new Error('当前环境不支持 WebP 压缩，无法保存。');
      const saved = await request('saveImage', {baseName, buffer:await blob.arrayBuffer()});
      if (saved.ok === false || !saved.path) throw new Error(saved.error || '保存图片失败。');
      if (req.applyExtra) {
        req.applyExtra(saved.path);
        crop.saving = false;
        closeCrop();
        return;
      }
      const oldPath = getByPath(state, pathStr);
      setByPath(state, pathStr, saved.path);
      revision += 1;
      setStatus('saving');
      const ok = await flushSave();
      if (!ok) {
        // 内容文件写入失败：恢复内存中的旧路径，避免界面与磁盘不一致
        setByPath(state, pathStr, oldPath);
        revision += 1;
        setStatus('error', lastSaveError || '保存内容失败');
        throw new Error('图片已裁剪，但写入内容文件失败：' + (lastSaveError || '未知错误') + '。请取消裁剪，检查后重试保存。');
      }
      crop.saving = false;
      closeCrop();
      if (pathStr.startsWith('design.profile.')) renderProfileBlock(Number(pathStr.split('.')[5]));
      else loadSlotImage(req.slotEl);
      showToast('图片已更新并保存', 'ok');
    } catch (err) {
      setCropSaving(false, err.message || String(err));
    }
  }

  function bindCropEvents() {
    const dialog = $('#crop-dialog');
    // 指针和键盘都通过当前缩放比例换算成原图坐标。
    const pan = (x, y, dx, dy, {width,height}) => {
      if (!width || !height) return;
      const scale = cropScale();
      crop.cx = x + dx * crop.spec.w / width / scale;
      crop.cy = y + dy * crop.spec.h / height / scale;
      drawCrop();
    };
    cropCanvas.onpointerdown = e => {
      if (!crop || crop.saving) return;
      e.preventDefault();
      crop.drag = {id:e.pointerId, x:e.clientX, y:e.clientY, cx:crop.cx, cy:crop.cy};
      if (cropCanvas.hasPointerCapture(e.pointerId) || !e.isTrusted) return;
      cropCanvas.setPointerCapture(e.pointerId);
    };
    cropCanvas.onpointermove = e => {
      const drag = crop?.drag;
      if (drag?.id === e.pointerId) pan(drag.cx,drag.cy,drag.x - e.clientX,drag.y - e.clientY,cropCanvas.getBoundingClientRect());
    };
    cropCanvas.onpointerup = cropCanvas.onpointercancel = cropCanvas.onlostpointercapture = e => {
      if (crop?.drag?.id === e.pointerId) crop.drag = null;
    };
    cropCanvas.onkeydown = e => {
      const step = {ArrowLeft:[-28,0], ArrowRight:[28,0], ArrowUp:[0,-28], ArrowDown:[0,28]}[e.key];
      if (!crop || crop.saving || !step) return;
      e.preventDefault();
      pan(crop.cx, crop.cy, ...step, cropCanvas);
    };
    $('#crop-zoom').oninput = e => zoomCrop(e.target.valueAsNumber);
    $('#crop-show-guide').onchange = e => { crop.showGuide = e.target.checked; drawCrop(); };
    $('#crop-reset').onclick = resetCrop;
    $('#crop-rotate').onclick = rotateCrop;
    $('#crop-confirm').onclick = confirmCrop;
    $('#crop-cancel').onclick = closeCrop;
    dialog.oncancel = e => { e.preventDefault(); closeCrop(); };
    dialog.onclose = () => { if (!dialog.open && crop) closeCrop(); };
  }
  /* ---------------- 配置与部署 ---------------- */
  // 只有固定字段说明会进入模板，保存的连接信息统一由 applyConfig 写入控件。
  const configGrid = $('.cfg-grid');
  function configField(name, label, limit, example, hint) {
    const id = 'cfg-' + fieldId(name);
    const required = ['host','username','remoteDir'].includes(name);
    return `<div class="field${['remoteDir','siteUrl'].includes(name) ? ' field--wide' : ''}">
      <label for="${id}">${label}${required ? ' <span class="req">*</span>' : ''}</label>
      <input id="${id}" type="text" data-cfg="${name}" maxlength="${limit}" autocomplete="off"
        ${name === 'port' ? 'inputmode="numeric"' : 'spellcheck="false"'} placeholder="${example}"><p class="hint">${hint}</p></div>`;
  }
  configGrid.insertAdjacentHTML('afterbegin', [
    configField('host','服务器地址',260,'例如 203.0.113.10 或 blog.example.com','服务器的 IP 地址或域名。'),
    configField('port','SSH 端口',5,'22','默认为 22，除非服务商特别告知其他端口。'),
    configField('username','SSH 用户名',64,'例如 root 或 deploy','用于登录服务器的账号，不是网站后台账号。'),
  ].join(''));
  configGrid.insertAdjacentHTML('beforeend', [
    configField('remoteDir','服务器上的网站目录',300,'/var/www/yeyu-blog','服务器上用来存放网站的文件夹。默认是 <code>/var/www/yeyu-blog</code>。这个目录里会自动生成 <code>releases</code> 和 <code>current</code>，请不要提前把 <code>current</code> 建成普通文件夹。'),
    configField('siteUrl','网站访问地址（可留空）',300,'https://blog.example.com','填好后，发布成功时软件会显示「打开网站」按钮。请以 http:// 或 https:// 开头。'),
  ].join(''));
  const configFields = $$('[data-cfg]',configGrid);
  const serverFields = ['host', 'port', 'username'];
  function sameServer(cfg) {
    return cfg.host === config.host && +cfg.port === +config.port && cfg.username === config.username;
  }

  function readConfigForm() {
    const cfg = {};
    for (const el of configFields) cfg[el.dataset.cfg] = el.type === 'password' ? el.value : el.value.trim();
    cfg.port ||= 22;
    return cfg;
  }

  function applyConfig(cfg) {
    config = { port: 22, authMethod: 'password', remoteDir: '/var/www/yeyu-blog', ...cfg };
    if (config.host || config.username) $('#server-settings').open = true;
    for (const el of configFields) el.value = el.type === 'password' ? '' : config[el.dataset.cfg] ?? '';
    updateSecretHints();
    refreshDeployButtons();
  }

  function updateSecretHints() {
    const cfg = readConfigForm();
    const isKey = cfg.authMethod === 'key';
    const canReuse = sameServer(cfg);
    const password = canReuse && config.hasPassword;
    const passphrase = canReuse && cfg.privateKeyPath === config.privateKeyPath && config.hasPassphrase;
    const saved = config.security?.encryptionAvailable === false ? '本次会话可用' : '已保存';
    $('#auth-password-block').hidden = isKey;
    $('#auth-key-block').hidden = !isKey;
    $('#cfg-password').placeholder = password ? saved + '，留空则保持不变' : '请输入服务器 SSH 密码';
    $('#cfg-passphrase').placeholder = passphrase ? saved + '，留空则保持不变' : '没有设置口令就留空';
    $('#cfg-password-hint').textContent = password
      ? '留空会继续使用此服务器和账号的密码，输入新密码会覆盖它。'
      : '请填写当前服务器的登录密码。更换服务器、端口或账号后需重新输入。';
    $('#cfg-passphrase-hint').textContent = passphrase
      ? '留空会继续使用此私钥的口令，输入新口令会覆盖它。'
      : '如果生成密钥时设置了口令，请填写在这里。没有设置就留空。';
    $('#btn-clear-secrets').hidden = !(config.hasPassword || config.hasPassphrase);
    const legacy = config.security?.storedInPlainText ? '旧版配置中仍有未加密的凭据，请重新保存设置或清除密码。' : '';
    $('#security-note').textContent = legacy + (config.security?.message || '密码只保存在本机。');
  }

  function validateConfigForm(cfg) {
    if (!cfg.host) return '请填写服务器地址。';
    if (/[\s\u0000-\u001f]/.test(cfg.host)) return '服务器地址不能包含空格或换行。';
    const port = Number(cfg.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return 'SSH 端口应为 1–65535 的整数（默认 22）。';
    if (!cfg.username) return '请填写 SSH 用户名。';
    if (cfg.authMethod === 'password' && !cfg.password && !(sameServer(cfg) && config.hasPassword)) return '请填写 SSH 密码。';
    if (cfg.authMethod !== 'password' && !cfg.privateKeyPath) return '请选择 SSH 私钥文件。';
    if (!cfg.remoteDir) return '请填写服务器上的网站目录，例如 /var/www/yeyu-blog。';
    if (!cfg.remoteDir.startsWith('/')) return '「服务器上的网站目录」需要以 / 开头，例如 /var/www/yeyu-blog。';
    if (cfg.siteUrl && !/^https?:\/\/[^\s]+$/i.test(cfg.siteUrl)) return '网站访问地址需要以 http:// 或 https:// 开头；不需要可以留空。';
    return '';
  }

  async function saveConfigFromForm({silent=true} = {}) {
    const payload = readConfigForm(), invalid = validateConfigForm(payload);
    const res = !invalid && await request('saveConfig', payload);
    if (invalid || res.ok === false || !res.config) {
      setConfigStatus(invalid || '保存失败：' + (res.error || '未知错误'), 'error');
      if (!silent) showToast(invalid || '保存服务器设置失败','error');
      return false;
    }
    applyConfig(res.config);
    setConfigStatus('设置已保存 ' + timeText(new Date()), 'ok');
    return true;
  }
  async function runServerOperation(action, task) {
    if (serverOperation) return;
    serverOperation = action;
    refreshDeployButtons();
    try {
      await task();
    } finally {
      serverOperation = '';
      refreshDeployButtons();
    }
  }

  function refreshDeployButtons() {
    const busy = !!serverOperation, deploying = serverOperation === 'deploy', testing = serverOperation === 'test';
    for (const el of [...configFields, ...$$('#btn-choose-key, #btn-save-config, #btn-test, #btn-load-releases')]) el.disabled = busy;
    $('#release-list').inert = busy;
    $('#btn-clear-secrets').disabled = busy || !(config && (config.hasPassword || config.hasPassphrase));
    $('#btn-deploy').disabled = busy || !testPassed;
    $('#btn-deploy').textContent = deploying ? '正在发布…' : '一键发布到服务器';
    $('#btn-test').textContent = testing ? '正在测试…' : '测试连接';
    $('#btn-save-config').textContent = serverOperation === 'save' ? '正在保存…' : '保存服务器设置';
    const gate = $('#deploy-gate');
    if (deploying) gate.textContent = '正在发布，请勿关闭软件或断开网络……';
    else if (testing) gate.textContent = '正在连接服务器，请稍候……';
    else if (testPassed) gate.textContent = '连接已测试成功，可以发布。发布前会自动保存当前修改。';
    else gate.textContent = '请先保存服务器设置并测试连接。';
  }

  function handleConfigEdited(name) {
    if (serverFields.includes(name)) $('#cfg-password').value = '';
    if (serverFields.includes(name) || name === 'privateKeyPath') $('#cfg-passphrase').value = '';
    updateSecretHints();
    if (name !== 'siteUrl') {
      testPassed = false;
      setTestResult('连接信息有修改，请重新测试连接。', 'pending');
      renderChecks($('#test-checks'), []);
      $('#release-list').replaceChildren();
      setReleaseStatus('连接信息已修改，请保存后重新读取服务器版本。', 'pending');
    }
    setConfigStatus('有修改尚未保存（点击「测试连接」或「一键发布」时会自动保存）', 'pending');
    refreshDeployButtons();
  }

  async function testConnectionFlow() {
    const payload = readConfigForm(), bad = validateConfigForm(payload);
    testPassed = false;
    renderChecks($('#test-checks'), []);
    if (bad) {
      setConfigStatus(bad, 'error');
      setTestResult('连接信息还需修正，请查看上方的提示。', 'error');
      return;
    }
    setTestResult('正在检查 SSH 登录、网站目录与线上版本状态，请稍候……', 'pending');
    const res = await request('testConnection', payload);
    renderChecks($('#test-checks'), res.checks);
    if (res.ok === false) {
      // 测试失败时不能覆盖之前能用的密码。
      $('#cfg-password').value = $('#cfg-passphrase').value = '';
      updateSecretHints();
      setConfigStatus('连接检查未通过：本次修改尚未保存。', 'pending');
      setTestResult('连接检查未通过：' + (res.message || '') + ' ' + (res.error || '未知错误') +
        ' 本次输入的密码或口令没有保存。', 'error');
      return;
    }
    testPassed = await saveConfigFromForm();
    if (!testPassed) setTestResult('检查已通过，但设置保存失败，请修正上方提示后重试。', 'error');
    else setTestResult(`✓ ${res.message || '检查通过'} 现在可以点击下方「一键发布到服务器」。`, 'ok');
  }

  function addDeployLog(message) {
    if (!message) return;
    const log = $('#deploy-log'), line = `[${timeText(new Date())}] ${message}`;
    if (deployLogLines.at(-1) === line) return;
    deployLogLines.push(line);
    if (deployLogLines.length > 500) deployLogLines.shift();
    log.textContent = deployLogLines.join('\n');
    log.scrollTop = log.scrollHeight;
  }

  function progress(percent, message) {
    $('#deploy-bar').style.width = percent + '%';
    $('#deploy-progress').setAttribute('aria-valuenow', Math.round(percent));
    if (message) $('#deploy-stage').textContent = message;
  }

  function handleDeployProgress(payload) {
    if (!payload) return;
    const {stage,file,uploaded,total,percent,message} = payload;
    progress(clamp(Number(percent) || 0,0,100),message);
    // 上传时每十项记一条，最终错误由发布结果统一显示。
    if (stage === 'upload' && file && uploaded !== total && (uploaded - 1) % 10 !== 0) return;
    if (stage !== 'error') addDeployLog(message);
  }
  // 来自服务器的内容始终以文本插入。
  function append(parent, tag, className, text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    parent.append(element);
    return element;
  }

  function renderChecks(list, checks = []) {
    list.replaceChildren();
    list.hidden = !checks?.length;
    for (const check of checks || []) {
      const status = check.ok === true ? 'ok' : check.ok === false ? 'bad' : 'neutral';
      const li = append(list, 'li', 'is-' + status);
      append(li, 'span', 'check-icon', {ok:'✓', bad:'✗', neutral:'•'}[status]);
      append(li, 'span', 'check-label', check.label || '');
      if (check.detail) append(li, 'span', 'check-detail', check.detail);
    }
  }

  function showDeployResult(kind, data) {
    const box = $('#deploy-result');
    box.replaceChildren();
    box.hidden = kind === 'clear';
    if (box.hidden) return;
    box.className = 'deploy-result is-' + kind;
    const line = text => append(box, 'div', '', text);
    append(box, 'strong', '', {ok:'✓ 发布成功', error:'✗ 发布失败', pending:'正在发布…'}[kind]);
    if (kind === 'pending') return line(data);
    if (kind === 'error') {
      line(data.error || '未知错误');
      if (data.online === false) line('线上旧版本没有被改动，访客仍然可以正常访问网站。可修正后重试。');
      else if (data.online === true) line('请根据上面的说明检查网站；如有需要请联系服务器管理员。');
    } else {
      line(`新版本 ${data.release} 已上线${data.url ? '：' + data.url : '。'}`);
      line(`本次共上传 ${data.files} 个文件，服务器保留最近 ${data.keptReleases || 5} 个版本。`);
      if (data.checks?.length) renderChecks(append(box, 'ul', 'check-list'), data.checks);
      if (data.warnings?.length) line('提示：' + data.warnings.join(' '));
      if (data.url) {
        const button = append(append(box, 'div', 'result-actions'), 'button', 'btn', '在浏览器打开网站 ↗');
        button.type = 'button';
        button.addEventListener('click', async () => {
          const res = await request('openExternal', data.url);
          if (res.ok === false) showToast('无法打开网站：' + res.error, 'error');
        });
      }
    }
    box.scrollIntoView({block:'nearest', behavior:'smooth'});
  }

  async function deployNow() {
    if (!state) return;
    if (!testPassed) return showToast('请先点击「测试连接」并确认连接成功。','error');
    $('#deploy-progress-wrap').hidden = true;
    showDeployResult('clear');
    deployLogLines = [];
    $('#deploy-log').textContent = '';
    setConfigStatus('正在做发布前检查……', 'pending');
    try {
      if (!await flushSave()) throw new Error('本机内容还没有保存成功，无法发布：' + (lastSaveError || '未知错误'));
      if (!await saveConfigFromForm()) throw new Error('服务器设置未能保存，请检查「第一步」中的红色提示。');
      const report = await checkPublication();
      const risks = report.problems.map(item => item.message);
      if (report.skipped) risks.push(report.skipped + ' 项草稿或隐藏内容不会发布。上次已发布的这些内容也会从新网站移除。');
      if (risks.length && !await confirmChange('发布前请确认',
        `请核对本次更新\n\n• ${risks.join('\n• ')}\n\n发布将替换这个目录中的线上网站。确定继续吗？`,'仍然发布','返回修改')) {
        const canceled = '已取消发布，尚未上传任何内容。';
        $('#deploy-log').textContent = '已取消发布，没有向服务器上传任何文件。';
        setConfigStatus(canceled,'pending');
        return showToast(canceled);
      }
      const wrap = $('#deploy-progress-wrap');
      wrap.hidden = false;
      progress(0,'正在连接服务器……');
      showDeployResult('pending', '正在连接服务器并发布，请稍候……');
      wrap.scrollIntoView({block:'nearest',behavior:'smooth'});
      setConfigStatus('正在准备发布……', 'pending');
      addDeployLog('开始发布……');
      if (risks.length) addDeployLog('已确认发布前的提醒，继续发布。');
      const res = await request('deploy', readConfigForm());
      if (!res.ok) return deployFailed(res);
      setConfigStatus('发布成功 ' + timeText(new Date()), 'ok');
      progress(100,'发布成功！新版本已上线。');
      addDeployLog(`发布成功，版本 ${res.release}`);
      showDeployResult('ok', res);
      showToast('发布成功，网站已更新。', 'ok');
    } catch (err) {
      deployFailed({error: err.message || String(err)});
    }
  }

  function deployFailed(result) {
    const message = '发布失败：' + (result.error || '未知错误');
    addDeployLog(message);
    $('#deploy-stage').textContent = '发布失败';
    setConfigStatus('发布失败', 'error');
    showDeployResult('error', result);
    showToast(message, 'error', 6000);
  }

  /* ---------------- 顶部按钮 ---------------- */
  async function openDataFolder() {
    const res = await request('openDataFolder');
    if (res.ok === false) showToast('无法打开数据文件夹：' + res.error, 'error');
  }

  function inspectWidth({url, data}, width) {
    return new Promise(resolve => {
      const frame = document.createElement('iframe');
      frame.style.cssText = `position:fixed;left:-3000px;top:0;width:${width}px;height:844px;border:none;pointer-events:none;opacity:0`;
      frame.inert = true;
      frame.setAttribute('sandbox','allow-scripts allow-same-origin');
      const origin = new URL(url).origin;
      function finish(issues) {
        clearTimeout(timer);
        window.removeEventListener('message', receive);
        frame.remove();
        resolve(issues);
      }
      function receive(e) {
        if (e.origin !== origin || e.source !== frame.contentWindow) return;
        if (e.data?.type === 'ready') frame.contentWindow.postMessage({content:data, inspect:true}, origin);
        if (e.data?.type === 'layoutReport') finish(e.data.issues);
      }
      const timer = setTimeout(() => finish([{text:'未能完成排版检查，请手动预览。'}]), 5000);
      window.addEventListener('message',receive);
      frame.src = url;
      document.body.append(frame);
    });
  }

  async function checkPublication() {
    const info = await request('checkSite');
    if (!info.missing) throw new Error(info.error || '未能读取网站。');
    const scope = publication(), {visible} = scope, {design:d, notes, works} = state;
    const problems = collectDemoRisks(scope).map(message => ({message}));
    const add = (message, act) => problems.push({message, act});
    const published = scope.notes.length, publicWorks = scope.works.length;
    const skipped = works.length + notes.length - published - publicWorks;
    const design = (...args) => { selectTab('design'); designer.inspect(...args); };
    if (visible('journal') && !published) add('文章栏目暂时没有公开文章。写完后可在「谁能看到」里设为公开。', () => selectTab('notes'));
    if (!visible('journal') && notes.length) add('文章栏目被隐藏，里面的文章不会公开。', () => design('layout'));
    if (visible('journal')) notes.forEach((note,i) => {
      if (!note.draft && !note.body.trim()) add('《' + note.title + '》还没有正文。', () => editEntry('notes',i));
    });
    if (visible('contact')) d.links.forEach(([name,url],i) => {
      if ((name || url) && !BlogDesign.validLink(url)) add('第 ' + (i+1) + ' 条友情链接的网址不完整，将不会显示。', () => design('text','links.' + i));
    });
    for (const rel of info.missing) add('缺少图片「' + fileNameOf(rel) + '」，请换图或从备份恢复。', () => selectTab('history'));
    const reports = await Promise.all((info.widths || []).map(w => inspectWidth(info,w)));
    reports.forEach((issues,i) => {
      const phone = info.widths[i] === 390;
      for (const {key,text} of issues) add((phone ? '手机' : '电脑') + ' · ' + text, key && (() => design('position',key,phone)));
    });
    return {problems, skipped, summary:[state.site.name, published + ' 篇公开文章', !d.profile && publicWorks + ' 个公开作品',
      skipped && skipped + ' 项草稿或隐藏内容不导出'].filter(Boolean).join(' · ')};
  }

  async function checkBeforeExport() {
    const dialog = $('#site-check');
    if (dialog.open || !state) return;
    const items = $('#check-items'), next = $('#check-next');
    items.replaceChildren();
    $('#check-stats').textContent = '正在检查将要公开的内容…';
    next.disabled = true;
    dialog.showModal();
    const run = dialog.run = Symbol();
    const valid = () => dialog.open && dialog.run === run;
    $('#check-back').onclick = () => dialog.close();
    next.onclick = () => { dialog.close(); useSavedContent('exportZip', '导出'); };
    try {
      if (!await flushSave()) throw new Error(lastSaveError || '请先修正未能保存的内容。');
      const {problems,summary} = await checkPublication();
      if (!valid()) return;
      $('#check-stats').textContent = summary;
      for (const {message,act} of problems) {
        const row = append(items,act ? 'button' : 'p','',message + (act ? '　去修改 →' : ''));
        if (act) row.onclick = () => { dialog.close(); act(); };
      }
      if (!problems.length) append(items,'p','','未发现缺图、遗留示例或空白文章。建议再用手机预览核对换行和按钮。');
    } catch (e) {
      if (valid()) $('#check-stats').textContent = e.message;
      return;
    }
    next.disabled = false;
  }

  function transferProject(method) {
    if (serverOperation) return showToast('请等服务器操作完成。');
    return withProjectLock(async () => {
      const result = await request(method);
      if (result.canceled) return;
      if (result.ok === false) return await showNotice('未完成，原项目已保留', result.error);
      const summary = `${result.drafts} 份身份草稿 · ${result.images} 张图片 · ${result.backups} 个历史版本` +
        (result.missing ? '\n有 ' + result.missing + ' 张引用图片未能找到。' : '');
      if (method === 'exportProject') {
        await showNotice('项目备份已保存', summary + '\n' + result.path +
          (result.skipped ? '\n有 ' + result.skipped + ' 份损坏的历史记录未能备份。' : '') + '\n\n备份包含私人内容，请勿上传到公开网站。');
      } else {
        await showNotice('已导入项目', summary + '\n导入前的项目已保存在\n' + result.backupPath + '\n\n确认后将重新打开编辑器。');
        location.reload();
      }
    });
  }

  async function useSavedContent(method, label) {
    if (!state) return;
    if (!await flushSave()) return showToast(`还有内容没有保存成功，暂时无法${label}：${lastSaveError || '未知错误'}`, 'error');
    const res = await request(method);
    if (res.ok === false) return showToast(label + '失败：' + (res.error || '未知错误'), 'error', 6000);
    if (res.canceled) return;
    if (method === 'exportZip') {
      return showNotice('网站 ZIP 已保存到电脑', `${res.path}\n\n共 ${res.files} 个文件。解压后打开 index.html 即可阅读。想生成网址，点「发布部署」查看上传步骤。\n\n换电脑请用「备份与回滚 → 备份整个项目」。`);
    }
    if (method === 'preview') return showToast('已在浏览器中打开电脑版预览（只有这台电脑能看到）', 'ok');
    showToast(res.reused
      ? '手机宽度预览已刷新（约 390px 宽）'
      : '已打开手机宽度预览窗口（约 390px 宽）；修改内容后再次点击「手机预览」可刷新', 'ok', 5200);
  }

  /* ---------------- 备份、历史版本与线上回滚 ---------------- */
  function formatSavedTime(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${timeText(d)}`;
  }

  function renderHistory(wrap, entries, empty, describe, buttonText, action) {
    wrap.replaceChildren();
    if (!entries.length) return append(wrap, 'p', 'history-empty', empty);
    for (const entry of entries) {
      const item = append(wrap, 'div', 'history-item' + (entry.current ? ' is-current' : ''));
      const main = append(item, 'div', 'history-item-main');
      const title = append(main, 'div', 'history-item-title', entry.label);
      append(main, 'div', 'history-item-meta', describe(entry));
      if (entry.current) append(title, 'span', 'history-badge', '当前线上版本');
      else {
        const button = append(append(item, 'div', 'history-item-actions'), 'button', 'btn btn-small', buttonText);
        button.type = 'button';
        button.disabled = !action;
        if (action) button.addEventListener('click', () => action(entry));
      }
    }
  }

  function describeBackup(backup) {
    const summary = backup.role ? `${BlogRoles[backup.role].title} · ${backup.entries} 个条目`
      : `图文博客 · ${backup.works} 个作品`;
    const name = [...new Set([backup.siteName, backup.title].filter(Boolean))].join(' · ');
    return `${formatSavedTime(backup.savedAt)} · ${summary} / ${backup.notes} 篇文章 · ${name || '（空）'}`;
  }

  async function loadBackupsList(fatal = false) {
    const wrap = $(fatal ? '#fatal-backup-list' : '#backup-list');
    const res = await request('listBackups', fatal);
    if (res.ok === false) {
      if (fatal) wrap.textContent = '读取备份失败。' + res.error;
      else setBackupStatus('读取备份列表失败：' + res.error, 'error');
      return;
    }
    const empty = fatal ? '没有找到可读取的本机备份或草稿。'
      : '还没有可用的备份。保存前会自动保留上一份内容，也可以点上方「立即备份当前内容」。';
    renderHistory(wrap, res.backups || [], empty, describeBackup, '恢复此版本', restoreBackupFlow);
  }

  async function createSnapshotFlow() {
    if (!state) return;
    if (!await flushSave()) return setBackupStatus('当前还有内容未保存成功，无法创建备份：' + lastSaveError, 'error');
    const res = await request('snapshotContent');
    if (!res.backup) return setBackupStatus('备份失败：' + (res.error || '未知错误'), 'error');
    setBackupStatus('已备份当前内容：' + res.backup.label, 'ok');
    showToast('已备份当前内容', 'ok');
    await loadBackupsList();
  }

  function historyError(set, action, result) {
    const message = action + '失败：' + (result.error || '未知错误');
    set(message,'error');
    showToast(message,'error',6000);
  }

  async function restoreBackupFlow(backup) {
    if (!await confirmChange('恢复历史版本',
      `确定要把内容恢复到「${backup.label}」吗？\n\n当前内容会先自动保存一份备份。恢复后，之前的图片如果在本机归档里，会自动找回来；找不到的图片位置会给出提示。`,
      '恢复此版本')) return;
    if (state && !await flushSave()) return setBackupStatus('有修改未保存，请先修正后再恢复。' + lastSaveError,'error');
    const res = await request('restoreBackup',backup.name);
    if (!res.content || res.ok === false) return historyError(setBackupStatus,'恢复',res);
    openContent(res.content, 'history');
    const {missingImages:missing=[], restoredImages:restored=[]} = res;
    const note = missing.length
      ? `已恢复，但有 ${missing.length} 张图片找不到（相关位置会显示占位图）：${missing.slice(0, 4).join('、')}${missing.length > 4 ? ' 等' : ''}`
      : `已恢复到「${backup.label}」${restored.length ? `，并找回 ${restored.length} 张旧图片` : ''}。`;
    setBackupStatus(note, missing.length ? 'pending' : 'ok');
    showToast(note, missing.length ? 'info' : 'ok', 6000);
  }

  async function loadReleasesList() {
    if (!state) return;
    setReleaseStatus('正在连接服务器并读取版本列表……', 'pending');
    const res = await request('listReleases');
    const releases = res.releases || [];
    const blocked = res.currentState === 'notlink';
    const empty = blocked ? '服务器上的 current 不是软件管理的版本链接，请让服务器管理员检查后再试。'
      : '还没有读取到可回滚的发布版本。请确认服务器设置已保存，然后点击上方「读取服务器版本」。';
    renderHistory($('#release-list'), releases, empty, release =>
      `版本号 ${release.name}${release.current ? ' · 访客现在看到的就是这个版本' : ' · 切换后访客会立即看到该版本'}`,
      '回滚到此版本', blocked ? null : rollbackReleaseFlow);
    if (res.ok === false) setReleaseStatus('读取失败：' + res.error, 'error');
    else if (blocked) setReleaseStatus('服务器上的 current 不是软件管理的版本链接，暂时不能回滚。', 'error');
    else if (!releases.length) setReleaseStatus('服务器上还没有可回滚的发布版本。', 'pending');
    else setReleaseStatus(`已读取到 ${releases.length} 个保留版本（当前线上：${res.current || '无'}）。`, 'ok');
  }

  async function rollbackReleaseFlow(release) {
    if (!await confirmChange('回滚线上版本',
      `确定要把线上网站切换到「${release.label}」吗？\n\n访客打开网站时会立即看到这个版本。回滚不会修改这台电脑上的内容，也不会删除其他保留版本。`,
      '确认回滚')) return;
    await runServerOperation('rollback', async () => {
      setReleaseStatus('正在把线上网站切换回所选版本……','pending');
      const res = await request('rollbackRelease', release.name);
      await loadReleasesList();
      if (res.ok === false) return historyError(setReleaseStatus,'回滚',res);
      setReleaseStatus('✓ ' + (res.message || '已回滚到所选版本。') + ' 服务器上的其他版本仍保留。', 'ok');
      showToast('已回滚到 ' + release.label, 'ok', 5000);
    });
  }

  async function recoverContent(reset) {
    if (reset && !await confirmChange('恢复为初始示例内容',
      '软件会先备份当前内容文件，再用自带示例覆盖当前所有作品、文字和图片设置。\n\n确定要继续吗？','恢复示例内容')) return;
    const res = reset ? await request('resetContent') : await request('recoverContent', 'previous');
    if (!res.content || res.ok === false) return showToast('恢复失败：' + (res.error || '未知错误'), 'error', 6000);
    openContent(res.content);
    showToast(reset ? '已恢复为初始示例内容' : '已恢复上一次保存的内容', 'ok');
  }

  /* ---------------- 事件绑定 ---------------- */
  const editEntry = (tab,index) => {
    if (['works','notes','frames','hero','about','site'].includes(tab)) selectTab(tab,index);
  };
  const entries = {};
  function buildNavigation() {
    const groups = {design:'网站设计', works:'内容管理', site:'站点管理'};
    $('.tabs').innerHTML = Object.entries(TABS).map(([id,label]) =>
      (groups[id] ? `<span class="tab-group" aria-hidden="true">${groups[id]}</span>` : '') +
      `<button class="tab" type="button" role="tab" data-tab="${id}" aria-selected="${id===currentTab}" aria-controls="panel-${id}" id="tab-${id}" disabled>
        <span class="tab-label">${label}</span></button>`).join('');
    for (const kind of Object.keys(selected)) {
      const label = COLLECTION_LABEL[kind], tab = kind+'s', work = kind === 'work';
      const action = work ? '新建作品' : '写文章';
      const icon = work ? 'M12 5v14M5 12h14' : 'M16 4l4 4M4 20l4.5-1L21 6.5 17.5 3 5 15.5 4 20ZM13 20h7';
      $('#panel-'+tab).innerHTML = `<div class="split">
        <aside class="list-col" aria-label="${label}列表">
          <div class="list-head">
            <h2>${label} <span id="${tab}-count" class="count" aria-live="polite"></span></h2>
            <button class="btn btn-small btn-primary" type="button" id="btn-add-${kind}" data-action="add-${kind}">${entryIcon(icon)}${action}</button>
          </div>
          <div class="collection-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg>
            <input type="search" id="${tab}-search" placeholder="搜索${label}" aria-label="搜索${label}标题、分类或内容" autocomplete="off">
            <select id="${tab}-filter" aria-label="按可见范围筛选${label}">
              <option value="">全部</option><option value="draft">草稿</option><option value="public">公开</option>
            </select>
          </div>
          <div id="${tab}-list-admin" class="item-list"></div>
        </aside>
        <section id="${kind}-editor" class="editor-col" aria-label="编辑当前${label}"></section>
        <p id="${kind}-filter-hint" class="editor-col hint" hidden>请从列表选择${label}，或点「${action}」开始写草稿。</p>
      </div>`;
      const list = $('#'+tab+'-list-admin'), filter = $('#'+tab+'-filter'), search = $('#'+tab+'-search');
      const editor = $('#'+kind+'-editor');
      entries[kind] = {list, filter, search, editor, hint:$('#'+kind+'-filter-hint'), count:$('#'+tab+'-count')};
      bindWriting(editor);
      search.oninput = () => filterList(kind);
      filter.onchange = () => {
        filterList(kind);
        const first = $('.list-item:not([hidden])',list);
        if (first && $('.is-active',list)?.hidden) renderEntry(kind, Number(first.dataset.index), false);
      };
      list.onkeydown = e => {
        if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
        const rows = $$('.list-item:not([hidden])',list), i = rows.indexOf(e.target);
        if (i < 0) return;
        e.preventDefault();
        rows[{Home:0, End:rows.length-1, ArrowDown:i+1, ArrowUp:i-1}[e.key]]?.click();
      };
    }
  }

  function bindContentEvents() {
    const panels = $('#panels');
    panels.oninput = e => {
      if (e.target.dataset.cfg) handleConfigEdited(e.target.dataset.cfg);
      else if (e.target.dataset.path) handleContentInput(e.target);
    };
    panels.addEventListener('focusout', e => { if (state && e.target.dataset.path) flushSave(); });
    panels.onclick = e => {
      const button = e.target.closest('button');
      if (!state || !button) return;
      if (button.hasAttribute('data-change-image')) {
        fileRequest = imageRequest(button.closest('[data-slot]'));
        fileInput.value = '';
        return fileInput.click();
      }
      if (button.dataset.blockAction) return editBlock(button);
      if (!button.dataset.action) return;
      const [kind,action] = button.dataset.action.split('-'), i = Number(button.dataset.index);
      if (kind === 'select') {
        // 点选条目时保留整个列表与焦点，只切换右侧编辑器。
        renderEntry(action,i,false);
        entries[action].list.children[i].focus({preventScroll:true});
      } else if (kind === 'add') addItem(action);
      else if (action === 'delete') deleteItem(kind,i);
      else moveItem(kind,i,i + (action === 'up' ? -1 : 1));
    };
    panels.onchange = ({target}) => {
      if (!state) return;
      const {visibility:kind,reposition,index} = target.dataset;
      if (reposition) return moveItem(reposition, Number(index), Number(target.value));
      if (target.id === 'note-hide-image') {
        state.notes[selected.note].hideImage = target.checked;
        syncNoteImageVisibility();
      } else if (kind) {
        const entry = collectionItems(kind)[selected[kind]];
        if (target.value === 'draft') entry.draft = true;
        else delete entry.draft;
        entries[kind].filter.value = '';
        renderList(kind);
        syncVisibility(kind);
      } else return;
      markDirty(0);
    };
    $('#frames-prev').onclick = () => showCollectionItem('frame', (framePage-1) * FRAMES_PER_PAGE);
    $('#frames-next').onclick = () => showCollectionItem('frame', (framePage+1) * FRAMES_PER_PAGE);

    // 文件选择和拖放走相同解码流程。阻止在窗口空白区域误打开文件。
    fileInput.onchange = () => {
      processPickedFile(fileInput.files[0],fileRequest);
      fileRequest = null;
      fileInput.value = '';
    };
    let hover;
    const highlight = slot => {
      if (slot === hover) return;
      hover?.classList.remove('is-dragover');
      hover = slot;
      hover?.classList.add('is-dragover');
    };
    window.addEventListener('dragover', e => {
      e.preventDefault();
      highlight(state && e.target.closest?.('[data-slot]'));
      if (hover) e.dataTransfer.dropEffect = 'copy';
    });
    panels.ondragleave = e => { if (!hover?.contains(e.relatedTarget)) highlight(null); };
    window.addEventListener('drop', e => {
      e.preventDefault();
      highlight(null);
      const slot = e.target.closest?.('[data-slot]');
      if (state && slot) processPickedFile(e.dataTransfer?.files[0],imageRequest(slot));
    });
  }

  function bindStaticEvents() {
    $('#btn-choose-blog').onclick = () => chooseStyle(true);
    $('#start-repick').onclick = () => { $('#start-dialog').close(); chooseStyle(); };
    $('#start-kind').onchange = e => { $('#first-note').hidden = e.target.value !== 'journal'; };
    $('#blog-write').onclick = async () => {
      if (isSample()) {
        setupStartDialog();
        $('#start-kind').value = 'journal';
        $('#first-note').hidden = false;
        $('#first-note').open = true;
        return;
      }
      if (state.design.hidden.includes('journal') && await askConfirm({title:'在首页显示文章栏目？',
        message:'只有标为公开的文章才会随网站发布。', okLabel:'显示文章', cancelLabel:'先写草稿'})) {
        state.design.hidden = state.design.hidden.filter(id => id !== 'journal');
        markDirty();
      }
      selectTab('notes');
      if (!state.notes.length) addItem('note');
    };
    $('#start-blog').onclick = () => {
      if (isSample()) setupStartDialog();
      else $('#start-blog').hidden = true;
    };
    $('#start-cancel').onclick = () => $('#start-dialog').close();
    $('#start-form').onsubmit = startBlog;
    $('#cover-mode').onchange = e => {
      state.design.coverMode = e.target.value;
      syncCoverMode();
      markDirty();
    };
    designer = window.createDesigner({
      switchProject, updateProfileLabels,
      api, read: () => state, escape: escapeHtml, markDirty, askConfirm, editEntry,
      chooseImage(slotEl, applyExtra) {
        fileRequest = {slotEl, applyExtra, baseName:'extra', label:'自由图片', position:'当前模板的电脑和手机页面'};
        fileInput.value = '';
        fileInput.click();
      },
      changeField(path, value) {
        const control = findFieldElement(path);
        if (!control) return;
        control.value = value;
        handleContentInput(control);
      },
    });
    for (const tab of $$('.tab')) tab.onclick = () => selectTab(tab.dataset.tab);
    $('#btn-data-folder-side').onclick = $('#fatal-folder').onclick = openDataFolder;
    $('#btn-preview').onclick = () => useSavedContent('preview', '打开预览');
    $('#btn-preview-mobile').onclick = () => useSavedContent('previewMobile', '打开手机预览');
    for (const btn of $$('[data-project]')) btn.onclick = () => transferProject(btn.dataset.project);
    for (const btn of $$('#btn-export, #check-export, #blog-check')) btn.onclick = checkBeforeExport;
    $('#hosting-open').onclick = () => request('openExternal', 'https://dash.cloudflare.com/');
    $('#hosting-help').onclick = () => request('openExternal', 'https://developers.cloudflare.com/pages/get-started/direct-upload/#drag-and-drop');
    $('#btn-snapshot').onclick = createSnapshotFlow;
    $('#btn-retry-save').onclick = async () => { if (await flushSave()) showToast('保存成功','ok'); };
    $('#confirm-ok').onclick = () => closeConfirm(true);
    $('#confirm-cancel').onclick = () => closeConfirm(false);
    $('#confirm-dialog').oncancel = e => { e.preventDefault(); closeConfirm(false); };
    // 关闭窗口前保存
    api.onPrepareClose(async () => {
      try {
        const ok = !state || await flushSave();
        api.closeReady(ok ? '' : lastSaveError || '保存失败，请检查必填项。');
      } catch (err) {
        api.closeReady(err.message || '保存失败，请返回编辑器重试。');
      }
    });

    api.onDeployProgress(handleDeployProgress);
    const bindOperation = (id, action, task) => {
      $(id).onclick = () => runServerOperation(action,task);
    };
    bindOperation('#btn-load-releases', 'list', loadReleasesList);
    bindOperation('#btn-test', 'test', testConnectionFlow);
    bindOperation('#btn-deploy', 'deploy', deployNow);
    bindOperation('#btn-save-config', 'save', async () => {
      if (await saveConfigFromForm({ silent: false })) showToast('服务器设置已保存', 'ok');
    });
    bindOperation('#btn-choose-key', 'choose', async () => {
      const res = await request('chooseKeyFile');
      if (res.ok === false) return showToast('选择私钥文件失败：' + res.error, 'error');
      if (res.path) {
        $('#cfg-key-path').value = res.path;
        handleConfigEdited('privateKeyPath');
      }
    });
    bindOperation('#btn-clear-secrets', 'clear', async () => {
      if (!await confirmChange('清除已保存的密码',
        '确定要清除保存在这台电脑上的服务器密码和私钥口令吗？\n清除后，再次测试或发布时需要重新输入密码。','清除')) return;
      const res = await request('clearSecrets');
      if (res.ok === false || !res.config) return showToast('清除失败：' + (res.error || '未知错误'),'error');
      config = res.config;
      $('#cfg-password').value = $('#cfg-passphrase').value = '';
      testPassed = false;
      setTestResult('已清除保存的密码，请重新测试连接。', 'pending');
      updateSecretHints();
      setConfigStatus('已清除保存的密码和口令。', 'ok');
      refreshDeployButtons();
      showToast('已清除保存的密码', 'ok');
    });

    $('#fatal-retry').onclick = loadEverything;
    $('#fatal-history').onclick = async () => {
      const list = $('#fatal-backup-list');
      list.hidden = !list.hidden;
      $('#fatal-history').setAttribute('aria-expanded', !list.hidden);
      if (list.hidden) return;
      list.textContent = '正在查找备份和草稿…';
      await loadBackupsList(true);
    };
    $('#fatal-recover').onclick = () => recoverContent(false);
    $('#fatal-reset').onclick = () => recoverContent(true);
  }

  // 本脚本以 defer 在所有依赖之后执行。
  buildNavigation();
  bindStaticEvents();
  bindContentEvents();
  bindCropEvents();
  loadEverything();
})();
