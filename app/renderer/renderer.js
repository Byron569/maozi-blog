/* 毛子个人博客 · 桌面内容管理软件 — 渲染端逻辑
   无任何第三方依赖；通过 window.maozi（preload）与主进程通信。 */
(function () {
  'use strict';

  const api = window.maozi;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const PLACEHOLDER_COVER = 'assets/images/placeholder-cover.webp';
  const PLACEHOLDER_GALLERY = 'assets/images/placeholder-gallery.webp';
  const SAMPLE_EMAIL = 'hello@maozi.photo';
  const SAMPLE_WECHAT = 'MAOZI_STUDIO';
  /* 首次交付时软件自带示例照片的文件名；只要还在引用，就提醒客户尽快替换 */
  const SAMPLE_IMAGE_NAMES = new Set([
    'hero.webp', 'story-1.webp', 'story-2.webp', 'story-3.webp', 'story-4.webp',
    's1-a.webp', 's1-c.webp', 's2-a.webp', 's2-b.webp', 's3-a.webp', 's3-c.webp', 's4-a.webp', 's4-b.webp',
    'about.webp', 'note-1.webp', 'note-2.webp', 'note-3.webp',
    'roll-01.webp', 'roll-02.webp', 'roll-03.webp', 'roll-04.webp', 'roll-05.webp',
    'roll-06.webp', 'roll-07.webp', 'roll-08.webp', 'roll-09.webp', 'roll-10.webp',
  ]);

  /* 与主进程保持一致的长度限制 */
  const LIMITS = {
    site: { name: 30, brandEn: 60, tagline: 80, seoTitle: 120, seoDescription: 300, email: 120, wechat: 60, city: 60, booking: 120, copyright: 60 },
    hero: { kicker: 80, topRight: 120, role: 80, titleEn: 80, titleCn: 40, lede: 400 },
    work: { title: 40, titleEn: 60, category: 80, location: 40, year: 20, frames: 20, excerpt: 300, story: 5000, quote: 200, credit: 400 },
    frame: { caption: 60, location: 40, meta: 80 },
    about: { title: 300, lead: 400, body: 3000, signature: 40, signatureEn: 60 },
    note: { category: 40, title: 40, meta: 80, excerpt: 300, body: 5000, quote: 200 },
    contact: { lede: 600 },
  };

  const TABS = {
    design: '外观与布局',
    hero: '首页首屏',
    works: '作品集',
    frames: '印相墙',
    about: '关于我',
    notes: '博客手记',
    site: '站点与联系',
    deploy: '发布部署',
    history: '备份与回滚',
  };

  /* 图片槽位规格：尺寸、比例、显示位置说明 */
  const SLOT_SPECS = {
    'profile.image': {
      label:'条目配图（可选）', w:1600, h:1100, ratio:'16:11', position:'显示在当前条目的上方。',
    },
    'hero.image': {
      label: '首页首屏背景图',
      w: 2400, h: 1500, ratio: '16:10',
      position: '首页封面。暗房电影的标题叠在左侧，其他模板会对照片做不同裁切。请在外观与布局里检查电脑和手机效果。',
    },
    'works.cover': {
      label: '作品封面图',
      w: 1600, h: 1100, ratio: '16:11',
      position: '显示在作品列表中，也会作为作品详情的头图。',
    },
    'works.gallery': {
      label: '作品内页图',
      w: 1000, h: 1250, ratio: '4:5',
      position: '显示在作品详情的正文下方。',
    },
    'frames.image': {
      label: '印相墙图片',
      w: 700, h: 880, ratio: '约 4:5',
      position: '印相墙中的图片，访客点击即可放大查看。',
    },
    'about.portrait': {
      label: '关于我肖像',
      w: 1000, h: 1250, ratio: '4:5',
      position: '首页「关于我」区域左侧的拱形肖像。',
    },
    'notes.image': {
      label: '手记配图',
      w: 1000, h: 1250, ratio: '4:5',
      position: '显示在手记列表中，也会作为文章的头图。',
    },
  };

  const FALLBACK_SVG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800">' +
    '<rect width="640" height="800" fill="#e9e4da"/>' +
    '<text x="320" y="385" font-family="sans-serif" font-size="30" fill="#8b8377" text-anchor="middle">图片暂不可用</text>' +
    '<text x="320" y="430" font-family="sans-serif" font-size="21" fill="#a59d90" text-anchor="middle">请点击「更换图片…」重新选择</text>' +
    '</svg>'
  );

  /* ---------------- 运行状态 ---------------- */
  let state = null;
  let info = null;
  let currentTab = 'design';
  let designer;
  let selectedWork = 0;
  let selectedNote = 0;
  let framePage = 0;
  const FRAMES_PER_PAGE = 10;
  const COLLECTION_MAX = { work: 48, gallery: 8, frame: 60, note: 100 };
  const COLLECTION_LABEL = { work: '作品', gallery: '内页图', frame: '印相', note: '手记' };

  let revision = 0;
  let savedRevision = 0;
  let saveTimer = null;
  let savingPromise = null;
  let lastSaveError = '';
  let lastSavedAt = null;

  let fileRequest = null;
  let crop = null;
  let confirmResolver = null;

  let config = null;
  let testPassed = false;
  let testing = false;
  let savingConfig = false;
  let deploying = false;
  let convertingHeic = false;

  let deployLogLines = [];
  const fieldErrors = new Map();
  let backupList = [];
  let releaseList = [];
  let releaseCurrent = '';
  let releaseCurrentState = 'absent';

  /* ---------------- 小工具 ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
  const timeText = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function pathKeys(pathStr) {
    return String(pathStr).split('.').map((seg, index) => (index > 0 && /^\d+$/.test(seg) ? Number(seg) : seg));
  }
  function getByPath(root, pathStr) {
    let cur = root;
    for (const key of pathKeys(pathStr)) {
      if (cur == null) return undefined;
      cur = cur[key];
    }
    return cur;
  }
  function setByPath(root, pathStr, value) {
    const keys = pathKeys(pathStr);
    let cur = root;
    for (let i = 0; i < keys.length - 1; i += 1) {
      cur = cur[keys[i]];
      if (cur == null) throw new Error('内容路径无效：' + pathStr);
    }
    cur[keys[keys.length - 1]] = value;
  }

  function showToast(message, type = 'info', duration = 3800) {
    const wrap = $('#toasts');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' is-error' : type === 'ok' ? ' is-ok' : '');
    el.textContent = message;
    wrap.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-in'));
    setTimeout(() => {
      el.classList.remove('is-in');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  /* ---------------- 保存状态与保存队列 ---------------- */
  function setStatus(kind, detail) {
    const wrap = $('#save-state');
    const text = $('#save-text');
    const retry = $('#btn-retry-save');
    if (!wrap || !text) return;
    wrap.dataset.kind = kind;
    retry.hidden = kind !== 'error';
    if (kind === 'saved') {
      text.textContent = lastSavedAt ? `已自动保存 ${timeText(lastSavedAt)}` : '内容已加载，修改会自动保存';
    } else if (kind === 'saving') {
      text.textContent = detail || '正在保存…';
    } else if (kind === 'error') {
      text.textContent = '保存失败：' + (detail || lastSaveError || '未知错误');
    } else {
      text.textContent = detail || '正在读取内容…';
    }
  }

  function clearSaveTimer() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function markDirty(delay = 500) {
    revision += 1;
    lastSaveError = '';
    setStatus('saving');
    clearSaveTimer();
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushSave();
    }, delay);
  }

  /* 字段级错误提示：在输入框旁显示原因并把输入框标红，同时保留顶栏摘要 */
  function findFieldElement(pathStr) {
    return $$('#panels [data-path]').find((el) => el.dataset.path === pathStr) || null;
  }
  function setFieldError(pathStr, message) {
    const control = findFieldElement(pathStr);
    if (!control) return;
    control.classList.add('is-field-error');
    control.setAttribute('aria-invalid', 'true');
    let err = Array.from(control.parentElement.querySelectorAll('.field-error')).find((el) => el.dataset.errorFor === pathStr);
    if (!err) {
      err = document.createElement('p');
      err.className = 'field-error';
      err.dataset.errorFor = pathStr;
      err.setAttribute('role', 'alert');
      control.insertAdjacentElement('afterend', err);
    }
    err.textContent = message;
  }
  function clearFieldError(pathStr) {
    fieldErrors.delete(pathStr);
    for (const control of $$('#panels [data-path]')) {
      if (control.dataset.path !== pathStr) continue;
      control.classList.remove('is-field-error');
      control.removeAttribute('aria-invalid');
      const parent = control.parentElement;
      if (parent) {
        for (const err of Array.from(parent.querySelectorAll('.field-error'))) {
          if (err.dataset.errorFor === pathStr) err.remove();
        }
      }
    }
    for (const err of $$('#panels .field-error')) {
      if (err.dataset.errorFor === pathStr) err.remove();
    }
  }
  function applyFieldErrors() {
    for (const [pathStr, message] of fieldErrors) setFieldError(pathStr, message);
  }
  function syncFieldErrors(issues) {
    const next = new Map(issues.map((issue) => [issue.path, issue.message || `请填写${issue.label}。`]));
    for (const pathStr of [...fieldErrors.keys()]) {
      if (!next.has(pathStr)) clearFieldError(pathStr);
    }
    for (const [pathStr, message] of next) {
      fieldErrors.set(pathStr, message);
      setFieldError(pathStr, message);
    }
  }
  function clearAllFieldErrors() {
    for (const pathStr of [...fieldErrors.keys()]) clearFieldError(pathStr);
    fieldErrors.clear();
    for (const err of $$('#panels .field-error')) err.remove();
    for (const control of $$('#panels .is-field-error')) {
      control.classList.remove('is-field-error');
      control.removeAttribute('aria-invalid');
    }
  }

  /* 必填项 / 格式暂时不合格时，不向主进程发送注定失败的内容，而是给出温和提示 */
  function preSaveProblem(content) {
    const empty = (v) => typeof v !== 'string' || v.trim() === '';
    const issues = [];
    const missing = (path, label) => { if (getByPath(content, path) === undefined || empty(getByPath(content, path))) issues.push({ path, label, message: '' }); };
    missing('site.name', '站点名称');
    if (empty(content.hero.titleEn) && empty(content.hero.titleCn)) {
      issues.push({path: 'hero.titleEn', message: '首屏标题请至少保留一行。'});
    }
    content.works.forEach((w, i) => { if (empty(w.title)) issues.push({ path: `works.${i}.title`, label: `第 ${i + 1} 个作品的标题`, message: '' }); });
    content.notes.forEach((n, i) => { if (empty(n.title)) issues.push({ path: `notes.${i}.title`, label: `第 ${i + 1} 篇手记的标题`, message: '' }); });
    missing('about.title', '关于我的标题');
    const email = String(content.site.email || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      issues.push({ path: 'site.email', label: '联系邮箱', message: '联系邮箱格式不正确，请填写例如 name@example.com。' });
    }
    if (!issues.length) return null;
    const missingIssues = issues.filter((i) => !i.message);
    const invalidIssues = issues.filter((i) => i.message);
    let message = '';
    if (missingIssues.length) {
      message += `还有必填内容未填写：${missingIssues.slice(0, 3).map((i) => i.label).join('、')}${missingIssues.length > 3 ? ' 等' : ''}。`;
    }
    if (invalidIssues.length) message += invalidIssues[0].message;
    if (missingIssues.length) message += '填写后会自动保存。';
    return { message: message.trim(), issues };
  }

  /* 示例内容 / 占位图检测：用于顶部提醒和发布前二次确认 */
  function collectDemoRisks(content = state) {
    if (!content) return [];
    const risks = [];
    const email = String(content.site.email || '').trim();
    const wechat = String(content.site.wechat || '').trim();
    const visible = id => !content.design?.hidden.includes(id);
    const template = window.BlogRoles[content.design?.theme];
    if (template && (template.name === content.site.name || content.hero.lede === template.lede ||
        content.design.profile.blocks.some((b,i) => visible(window.BlogProfiles.ids[i]) && b.items.some(row => template.blocks[i].items.some(x => x[1] === row[1]))) ||
        (visible('journal') && content.notes.some(n => template.notes.some(m => n.title === m.title))))) {
      risks.push(template.title + '模板中仍有示例资料，请检查姓名、条目和文章');
    }
    if (visible('contact') && (email === SAMPLE_EMAIL || email === 'hello@example.com')) risks.push(`联系邮箱还是示例地址 ${email}`);
    if (visible('contact') && wechat === SAMPLE_WECHAT) risks.push(`微信号还是示例 ${SAMPLE_WECHAT}`);
    const untitledWorks = content.works.filter((w) => !w.title || w.title.trim() === '未命名作品').length;
    if (visible('stories') && untitledWorks) risks.push(`${untitledWorks} 个作品标题还是「未命名作品」`);
    const untitledNotes = content.notes.filter((n) => !n.title || n.title.trim() === '未命名手记').length;
    if (visible('journal') && untitledNotes) risks.push(`${untitledNotes} 篇手记标题还是「未命名手记」`);
    let placeholders = 0;
    let samples = 0;
    let sampleHero = 0;
    const checkImage = (rel) => {
      if (typeof rel !== 'string') return;
      const base = rel.split('/').pop();
      if (base.startsWith('placeholder-')) placeholders += 1;
      else if (SAMPLE_IMAGE_NAMES.has(base)) samples += 1;
    };
    if (String(content.hero.image || '').split('/').pop() === 'hero.webp') sampleHero = 1;
    if (window.BlogDesign.usesPhoto(content.design)) checkImage(content.hero.image);
    if (visible('stories')) content.works.forEach((w) => { checkImage(w.cover); (w.gallery || []).forEach(checkImage); });
    if (visible('contact-sheet')) content.frames.forEach((f) => checkImage(f.image));
    if (!template && visible('about')) {
      checkImage(content.about.portrait);
      const initial = window.BlogDesign.create();
      if (['stats', 'services', 'clients', 'history'].some(key => JSON.stringify(content.design?.[key]) === JSON.stringify(initial[key]))) {
        risks.push('关于我仍含示例数字、服务、经历或合作方');
      }
    }
    if (visible('journal')) content.notes.forEach((n) => {
      if (!n.hideImage && !content.design?.textNotes) checkImage(n.image);
    });
    if (placeholders) risks.push(`还有 ${placeholders} 处图片是占位图，发布后访客会看到“请更换…”提示`);
    if (samples) risks.push(`还有 ${samples} 处图片仍是软件自带的示例照片${sampleHero ? '（包括首页首屏背景）' : ''}`);
    return risks;
  }

  // 只在原始示例中提供快速开始。已写入的个人内容不受该入口影响。
  function isSample() {
    if (!state?.design) return false;
    const {design, ...blog} = state;
    const role = window.BlogRoles[design.theme];
    if (!role && state.site.email !== SAMPLE_EMAIL) return false;
    const {design: defaults = window.BlogDesign.create(), ...original} = role
      ? window.BlogProfiles.create(design.theme) : window.MAOZI_CONTENT;
    return JSON.stringify(blog) === JSON.stringify(original) &&
      ['profile', 'copy', ...Object.keys(window.BlogDesign.lists)].every(key =>
        JSON.stringify(design[key]) === JSON.stringify(defaults[key]));
  }

  function setupStartDialog() {
    const role = window.BlogRoles[state.design.theme];
    const project = role ? state.design.theme : 'blog';
    const form = $('#start-form');
    if (form.dataset.project !== project) {
      form.reset();
      form.dataset.project = project;
      const options = role
        ? [...role.blocks.map((b,i) => [window.BlogProfiles.ids[i], b.nav]), ['journal','文章']]
        : [['journal','写文章 · 记录日常'], ['stories','展示作品 · 介绍项目'], ['contact-sheet','分享照片 · 收藏瞬间']];
      $('#start-kind').replaceChildren(...options.map(([id, label]) => new Option(label, id)));
      $('#start-title').textContent = role ? '创建' + role.title + '博客' : '创建自己的博客';
    }
    $('#start-error').textContent = '';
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
    const kind = $('#start-kind').value;
    const title = $('#start-title-text').value.trim() || name;
    const bio = $('#start-bio').value.trim();
    const d = structuredClone(state.design);
    const role = window.BlogRoles[d.theme];
    const writing = kind === 'journal';
    const section = role ? (writing ? '文章管理' : d.copy['nav-' + kind]) : window.BlogDesign.sections[kind][0];
    const action = {journal:'阅读文章', stories:'浏览作品', 'contact-sheet':'打开相册'}[kind];
    d.hidden = d.order.filter(id => id !== kind);
    d.order = [kind, ...d.hidden];
    d.primaryTarget = kind;
    d.textNotes = writing;
    d.showForm = false;
    for (const key of Object.keys(window.BlogDesign.lists)) d[key] = [];
    // 先移除示例作者的文案，保留以后开启其他栏目时所需的通用标签。
    if (role) {
      d.profile = {panelTitle:'', panel:'', blocks:role.blocks.map(b => ({title:b.nav, intro:'', items:[]}))};
      d.secondaryTarget = 'contact';
      Object.assign(d.copy, {
        primary:writing ? '阅读文章' : '查看' + section, secondary:'联系我', headerButton:'联系我',
        contactTitle:'联系我', journalEmpty:'第一篇文章还在写作中。',
      });
    } else Object.assign(d.copy, {
      prefix:'', primary:action, secondary:'联系我', headerButton:'联系我', mark:'', roll:'', coords:'', scroll:'',
      'nav-journal':'文章', 'nav-contact-sheet':'相册', 'sub-contact-sheet':'Photos',
      storiesKicker:'', storiesTitle:'我的作品', storiesIntro:'', storiesQuote:'', storyRead:'查看详情',
      storyAuthor:'作者', storyFrames:'数量', storyCredits:'参与者', storyView:'OPEN', storyLabel:'WORK', storiesUnit:'WORKS',
      sheetKicker:'', sheetTitle:'相册', sheetIntro:'', sheetHand:'', sheetHint:'点击图片放大', frameLabel:'', sheetEmpty:'相册整理中。',
      aboutKicker:'', portraitMark:'', portraitCaption:'', servicesTitle:'擅长的事', historyTitle:'我的经历', clientsTitle:'合作方', clientsNote:'',
      journalKicker:'', journalTitle:'最近的文章', journalIntro:'', journalEmpty:'第一篇文章还在写作中。', noteRead:'阅读全文', noteLabel:'文章',
      contactKicker:'', contactTitle:'联系我', cityNote:'', formKicker:'', formTitle:'给我写信', formType:'来信主题',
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
    const submit = $('#start-submit');
    submit.disabled = true;
    $('#start-cancel').disabled = true;
    const preventCancel = event => event.preventDefault();
    $('#start-dialog').addEventListener('cancel', preventCancel);
    try {
      if (!await flushSave()) throw new Error('请先完成当前内容的保存。');
      const snapshot = await api.snapshotContent();
      if (!snapshot?.backup) throw new Error(snapshot?.error || '自动备份失败。');
      const saved = await api.saveContent(next);
      if (!saved || saved.ok === false) throw new Error(saved?.error || '创建失败。');
      state = next;
      hydrateContent();
      $('#start-dialog').close();
      selectTab('design');
      designer.reset();
      showToast(`已创建并备份。点左侧「${section}」添加第一条内容。`, 'ok', 5600);
    } catch (err) {
      $('#start-error').textContent = err.message;
    } finally {
      $('#start-dialog').removeEventListener('cancel', preventCancel);
      submit.disabled = false;
      $('#start-cancel').disabled = false;
    }
  }

  function updateDemoBanner() {
    const banner = $('#demo-banner');
    if (!banner) return;
    if (!state) {
      banner.hidden = true;
      return;
    }
    const risks = collectDemoRisks();
    $('#start-blog').hidden = !isSample();
    if (!risks.length) {
      banner.hidden = true;
      banner.textContent = '';
      return;
    }
    banner.hidden = false;
    banner.textContent = '';
    const strong = document.createElement('strong');
    strong.textContent = '当前仍包含示例内容，建议全部替换后再发布。';
    const detail = document.createElement('span');
    detail.className = 'demo-banner-detail';
    detail.textContent = ' ' + risks.slice(0, 4).join('；') + (risks.length > 4 ? `；等共 ${risks.length} 项` : '') + '。';
    banner.appendChild(strong);
    banner.appendChild(detail);
  }

  /* 保存当前 state 到主进程；并发调用会排队，保存期间的新修改会在下一轮继续保存。 */
  async function flushSave() {
    clearSaveTimer();
    if (!state) return false;
    // 等待正在进行的保存（同时避免重复进行）
    while (true) {
      if (savingPromise) {
        await savingPromise.catch(() => {});
      }
      if (revision === savedRevision) {
        if (!lastSaveError) setStatus('saved');
        return true;
      }
      const targetRev = revision;
      let snapshot;
      try {
        snapshot = JSON.parse(JSON.stringify(state));
      } catch (err) {
        lastSaveError = '内容无法序列化';
        setStatus('error', lastSaveError);
        return false;
      }
      const problem = preSaveProblem(snapshot);
      if (problem) {
        lastSaveError = problem.message;
        syncFieldErrors(problem.issues);
        setStatus('pending', problem.message);
        return false;
      }
      syncFieldErrors([]);
      setStatus('saving');
      const promise = (async () => {
        try {
          return await api.saveContent(snapshot);
        } catch (err) {
          return { ok: false, error: (err && err.message) || String(err) };
        }
      })();
      savingPromise = promise;
      const res = await promise;
      savingPromise = null;
      if (!res || res.ok === false) {
        lastSaveError = (res && res.error) || '保存失败';
        setStatus('error', lastSaveError);
        return false;
      }
      savedRevision = Math.max(savedRevision, targetRev);
      lastSavedAt = new Date();
      lastSaveError = '';
      updateDemoBanner();
      if (revision === savedRevision) {
        setStatus('saved');
        return true;
      }
      // 保存期间又有新修改，继续下一轮
    }
  }

  /* ---------------- 确认弹窗 ---------------- */
  function askConfirm({ title, message, okLabel = '确定', cancelLabel = '取消', danger = false }) {
    const dialog = $('#confirm-dialog');
    if (dialog.open) closeConfirm(false);
    $('#confirm-title').textContent = title;
    $('#confirm-message').textContent = message;
    const okBtn = $('#confirm-ok');
    const cancelBtn = $('#confirm-cancel');
    okBtn.textContent = okLabel;
    okBtn.classList.toggle('btn-danger', Boolean(danger));
    okBtn.disabled = false;
    cancelBtn.hidden = cancelLabel == null;
    cancelBtn.textContent = cancelLabel || '取消';
    return new Promise((resolve) => {
      confirmResolver = resolve;
      dialog.showModal();
      // 危险操作默认聚焦「取消」，避免误按回车
      (danger ? cancelBtn : okBtn).focus();
    });
  }
  function closeConfirm(result) {
    const dialog = $('#confirm-dialog');
    const resolver = confirmResolver;
    confirmResolver = null;
    if (dialog.open) dialog.close();
    if (resolver) resolver(result);
  }
  function showNotice(title, message) {
    return askConfirm({ title, message, okLabel: '好的', cancelLabel: null });
  }

  /* ---------------- 图片槽位 ---------------- */
  const fileNameOf = (rel) => (typeof rel === 'string' && rel ? rel.split('/').pop() : '（无）');

  function slotHTML({ pathStr, specKey, baseName, label, position, wide = false }) {
    const spec = SLOT_SPECS[specKey];
    const current = getByPath(state, pathStr) || '';
    const where = position || spec.position;
    return `<div class="slot${wide ? ' slot--wide' : ''}" data-slot data-slot-path="${escapeHtml(pathStr)}" data-spec="${escapeHtml(specKey)}" data-base-name="${escapeHtml(baseName)}" data-label="${escapeHtml(label)}" data-position="${escapeHtml(where)}">
        <div class="slot-thumb" style="aspect-ratio: ${spec.w} / ${spec.h}"><img alt="${escapeHtml(label)}当前图片" data-slot-img data-loaded="0" src="${FALLBACK_SVG}"></div>
        <div class="slot-body">
          <h4>${escapeHtml(label)}</h4>
          <p class="slot-where"><span class="tag">显示位置</span>${escapeHtml(where)}</p>
          <p class="slot-size"><span class="tag">目标尺寸</span>${spec.w} × ${spec.h} 像素（${escapeHtml(spec.ratio)}）· 自动裁剪并压缩为 WebP</p>
          <p class="slot-file" data-slot-file>当前图片：${escapeHtml(fileNameOf(current))}</p>
          <button type="button" class="btn btn-small" data-change-image>更换图片…</button>
        </div>
      </div>`;
  }

  function wireSlots(root) {
    $$('[data-slot]', root).forEach(loadSlotImage);
  }

  async function loadSlotImage(slotEl) {
    if (!state || !slotEl || !slotEl.isConnected) return;
    const img = $('[data-slot-img]', slotEl);
    if (!img) return;
    const rel = getByPath(state, slotEl.dataset.slotPath);
    const fileEl = $('[data-slot-file]', slotEl);
    if (fileEl) fileEl.textContent = '当前图片：' + fileNameOf(rel);
    img.dataset.loaded = '0';
    img.removeAttribute('data-missing');
    img.src = FALLBACK_SVG;
    if (typeof rel !== 'string' || !rel) {
      img.dataset.loaded = '1';
      img.dataset.missing = '1';
      return;
    }
    let res = null;
    try { res = await api.readImage(rel); } catch (_) { res = null; }
    if (!slotEl.isConnected) return;
    if (res && res.ok !== false && res.dataUrl) {
      img.src = res.dataUrl;
      img.dataset.loaded = '1';
    } else {
      img.src = FALLBACK_SVG;
      img.dataset.loaded = '1';
      img.dataset.missing = '1';
      if (fileEl) fileEl.textContent = '当前图片：' + fileNameOf(rel) + '（文件缺失，请点击更换图片）';
    }
  }

  function updateSlotThumb(pathStr, newPath) {
    $$('[data-slot]').forEach((slotEl) => {
      if (slotEl.dataset.slotPath !== pathStr) return;
      const fileEl = $('[data-slot-file]', slotEl);
      if (fileEl) fileEl.textContent = '当前图片：' + fileNameOf(newPath);
      loadSlotImage(slotEl);
    });
  }

  /* ---------------- 表单字段生成 ---------------- */
  function fieldHTML(pathStr, label, max, { multiline = false, rows = 3, hint = '', wide = false, placeholder = '' } = {}) {
    const id = 'f-' + pathStr.replace(/\./g, '-');
    const value = getByPath(state, pathStr);
    const val = value == null ? '' : String(value);
    const common = `id="${id}" data-path="${escapeHtml(pathStr)}" maxlength="${max}" autocomplete="off"${placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : ''}`;
    const control = multiline
      ? `<textarea ${common} rows="${rows}">${escapeHtml(val)}</textarea>`
      : `<input type="text" ${common} value="${escapeHtml(val)}">`;
    return `<div class="field${wide ? ' field--wide' : ''}"><label for="${id}">${escapeHtml(label)}</label>${control}${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}</div>`;
  }

  function fillStaticInputs() {
    if (!state) return;
    for (const el of $$('#panels [data-path]')) {
      if (el.closest('#work-editor') || el.closest('#note-editor') || el.closest('#frames-admin')) continue;
      const value = getByPath(state, el.dataset.path);
      el.value = value == null ? '' : String(value);
    }
  }

  function updateCharCounter(el) {
    if (!el || !el.getAttribute) return;
    const max = Number(el.getAttribute('maxlength'));
    if (!max) return;
    const field = el.closest('.field');
    const label = field && field.querySelector('label');
    if (!label) return;
    let counter = label.querySelector('.char-count');
    if (!counter) {
      counter = document.createElement('span');
      counter.className = 'char-count';
      counter.title = '已输入字数 / 最多可输入字数';
      label.appendChild(counter);
    }
    const len = String(el.value || '').length;
    counter.textContent = len >= max * 0.8 ? `${len} / ${max}` : '';
  }
  function refreshCharCounters(root = document) {
    $$('[data-path][maxlength]', root).forEach(updateCharCounter);
  }

  /* ---------------- 首页首屏 / 关于我 静态槽位 ---------------- */
  function renderStaticSlots() {
    const heroSpec = SLOT_SPECS['hero.image'];
    $('#hero-image-slot').innerHTML = slotHTML({
      pathStr: 'hero.image', specKey: 'hero.image', baseName: 'hero', label: heroSpec.label, wide: true,
    });
    const aboutSpec = SLOT_SPECS['about.portrait'];
    $('#about-image-slot').innerHTML = slotHTML({
      pathStr: 'about.portrait', specKey: 'about.portrait', baseName: 'about', label: aboutSpec.label, wide: true,
    });
    wireSlots($('#hero-image-slot'));
    wireSlots($('#about-image-slot'));
  }

  /* 左栏搜索只筛选列表，不会关闭正在编辑的内容。 */
  function filterList(kind) {
    const items = state[kind + 's'];
    const list = $('#' + kind + 's-list-admin');
    const query = $('#' + kind + 's-search').value.trim().toLowerCase();
    let matches = 0;
    for (const row of $$('.list-item', list)) {
      const item = items[Number(row.dataset.index)];
      row.hidden = !!query && !['title', 'titleEn', 'category', 'excerpt', 'meta', 'location', 'year', 'story', 'body', 'quote', 'credit']
        .some((key) => typeof item[key] === 'string' && item[key].toLowerCase().includes(query));
      if (!row.hidden) matches += 1;
    }
    $('.no-matches', list).hidden = !items.length || !!matches;
    $('#' + kind + 's-count').textContent = query ? `${matches} 条结果` : `${items.length} / ${COLLECTION_MAX[kind]}`;
    const active = $('.is-active', list);
    if (active && !active.hidden) {
      const top = active.offsetTop;
      const bottom = top + active.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
  }

  function renderList(kind, selected) {
    const items = state[kind + 's'];
    const label = COLLECTION_LABEL[kind];
    const list = $('#' + kind + 's-list-admin');
    const search = $('#' + kind + 's-search');
    if (!items.length) search.value = '';
    search.disabled = !items.length;
    list.innerHTML = items.map((item, i) => {
      const title = escapeHtml(item.title || '未命名' + label);
      return `<button type="button" class="list-item${i === selected ? ' is-active' : ''}" data-action="select-${kind}" data-index="${i}" aria-current="${i === selected}" title="${title}">
        <span class="list-item-no">${pad(i + 1)}</span><span class="list-item-title">${title}</span>
      </button>`;
    }).join('') + '<p class="hint no-matches" hidden>没有找到，试试其他关键词。</p>';
    filterList(kind);
    $('#btn-add-' + kind).disabled = items.length >= COLLECTION_MAX[kind];
  }

  function collectionActions(kind, index, count) {
    const label = COLLECTION_LABEL[kind];
    const numbered = `${label} ${pad(index + 1)}`;
    const short = kind === 'frame' || kind === 'gallery';
    const moveTo = count > 8 ? `<select class="move-to" data-reposition="${kind}" data-index="${index}" title="选择新的位置" aria-label="调整${numbered}的位置">
      ${Array.from({ length: count }, (_, i) => `<option value="${i}"${i === index ? ' selected' : ''}>${i === index ? '排序' : '移到第 ' + (i + 1) + ' 位'}</option>`).join('')}
    </select>` : '';
    return `<div class="editor-actions">
      ${moveTo}
      <button type="button" class="btn btn-small" data-action="${kind}-up" data-index="${index}" aria-label="前移${numbered}"${index === 0 ? ' disabled' : ''}>${short ? '← 前移' : '↑ 上移'}</button>
      <button type="button" class="btn btn-small" data-action="${kind}-down" data-index="${index}" aria-label="后移${numbered}"${index === count - 1 ? ' disabled' : ''}>${short ? '后移 →' : '↓ 下移'}</button>
      <button type="button" class="btn btn-small remove-item" data-action="${kind}-delete" data-index="${index}" aria-label="删除${numbered}">删除${short ? '' : label}</button>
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
    const work = state.works[selectedWork];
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
        pathStr: `works.${selectedWork}.gallery.${i}`, specKey: 'works.gallery',
        baseName: `work-${work.id}-pic${i + 1}`, label,
      });
      return `<div class="gallery-card">${slot}${collectionActions('gallery', i, count)}</div>`;
    }).join('');
    wrap.insertAdjacentHTML('beforeend', `<div class="gallery-grid">${slots}</div>`);
    wireSlots(wrap);
  }

  /* ---------------- 作品集 ---------------- */
  function renderWorks() {
    if (!state) return;
    const works = state.works;
    selectedWork = clamp(selectedWork, 0, works.length - 1);
    renderList('work', selectedWork);
    const editor = $('#work-editor');
    const i = selectedWork;
    const w = works[i];
    if (!w) {
      editor.innerHTML = emptyCollection('work', '写一段项目介绍，选一张封面，就可以展示你的第一件作品。');
      return;
    }
    const title = w.title || '未命名作品';
    editor.innerHTML = `
      <div class="editor-head">
        <div>
          <p class="eyebrow">作品 ${pad(i + 1)} / ${pad(works.length)}</p>
          <h2 id="work-editor-title">${escapeHtml(title)}</h2>
        </div>
        ${collectionActions('work', i, works.length)}
      </div>
      <h3 class="section-title">封面</h3>
      <div class="slots">
        ${slotHTML({ pathStr: `works.${i}.cover`, specKey: 'works.cover', baseName: `work-${w.id}-cover`, label: '作品封面图' })}
      </div>
      <div id="work-gallery"></div>
      <h3 class="section-title">文字</h3>
      <div class="form-grid">
        ${fieldHTML(`works.${i}.title`, '作品标题', LIMITS.work.title)}
        ${fieldHTML(`works.${i}.titleEn`, '英文标题（可留空）', LIMITS.work.titleEn)}
        ${fieldHTML(`works.${i}.category`, '分类', LIMITS.work.category, { hint: '例如「插画」「校园活动」或「旅行记录」。' })}
        ${fieldHTML(`works.${i}.location`, '地点（可留空）', LIMITS.work.location, { hint: '例如「福建 · 平潭」。' })}
        ${fieldHTML(`works.${i}.year`, '年份', LIMITS.work.year, { hint: '例如 2026。', placeholder: '2026' })}
        ${fieldHTML(`works.${i}.frames`, '作品数量（可留空）', LIMITS.work.frames, { hint: '例如「3 幅」「12 帧」或「1 册」。', placeholder: '12 帧' })}
        ${fieldHTML(`works.${i}.excerpt`, '首页摘要', LIMITS.work.excerpt, { multiline: true, rows: 2, wide: true, hint: '显示在首页作品列表里的简短介绍，建议 30–70 字。' })}
        ${fieldHTML(`works.${i}.story`, '作品故事（正文）', LIMITS.work.story, { multiline: true, rows: 9, wide: true, hint: '访客点开作品后阅读的完整故事，空一行表示分段。' })}
        ${fieldHTML(`works.${i}.quote`, '引言（可留空）', LIMITS.work.quote, { wide: true, hint: '单独高亮显示的一句话，不需要就留空。' })}
        ${fieldHTML(`works.${i}.credit`, '制作信息（可留空）', LIMITS.work.credit, { multiline: true, rows: 2, wide: true, hint: '每行一条，例如「作者 / 小林」。' })}
      </div>`;
    wireSlots(editor);
    renderGallery();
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
            ${fieldHTML(`frames.${i}.caption`, '图片说明', LIMITS.frame.caption, { wide: true })}
            ${fieldHTML(`frames.${i}.location`, '地点（放大时显示）', LIMITS.frame.location)}
            ${fieldHTML(`frames.${i}.meta`, '补充信息（放大时显示）', LIMITS.frame.meta, { placeholder: '例如 春天 · 2026' })}
          </div>
        </div>`;
    }).join('');
    wireSlots(wrap);
    applyFieldErrors();
    refreshCharCounters(wrap);
  }

  /* ---------------- 博客手记 ---------------- */
  function syncNoteImageVisibility() {
    const note = state?.notes[selectedNote];
    if (!note) return;
    const allText = !!state.design?.textNotes;
    $('#note-image-global').hidden = !allText;
    $('#note-image-option').hidden = allText;
    $('#note-hide-image').checked = !!note.hideImage;
    $('#note-image-slot').hidden = allText || !!note.hideImage;
    $('#note-image-hint').hidden = allText || !note.hideImage;
  }

  function renderNotes() {
    if (!state) return;
    const notes = state.notes;
    selectedNote = clamp(selectedNote, 0, notes.length - 1);
    renderList('note', selectedNote);
    const editor = $('#note-editor');
    const i = selectedNote;
    const n = notes[i];
    if (!n) {
      editor.innerHTML = emptyCollection('note', '从一件今天想记住的小事开始，写下第一篇手记。');
      return;
    }
    const title = n.title || '未命名手记';
    editor.innerHTML = `
      <div class="editor-head">
        <div>
          <p class="eyebrow">手记 ${pad(i + 1)} / ${pad(notes.length)}</p>
          <h2 id="note-editor-title">${escapeHtml(title)}</h2>
        </div>
        ${collectionActions('note', i, notes.length)}
      </div>
      <div class="section-title note-image-head">
        <h3>配图</h3>
        <label id="note-image-option"><input type="checkbox" id="note-hide-image">这篇手记只显示文字</label>
      </div>
      <p class="hint" id="note-image-global" hidden>已为所有手记隐藏配图。关闭「外观与布局」中的全局设置后，可以逐篇选择。</p>
      <p class="hint" id="note-image-hint" hidden>配图会保留在本地项目中，取消勾选即可恢复显示。</p>
      <div class="slots" id="note-image-slot">
        ${slotHTML({ pathStr: `notes.${i}.image`, specKey: 'notes.image', baseName: `note-${n.id}`, label: '手记配图' })}
      </div>
      <h3 class="section-title">文字</h3>
      <div class="form-grid">
        ${fieldHTML(`notes.${i}.category`, '分类标签', LIMITS.note.category, { hint: '显示在卡片和文章顶部的小字，例如「读书笔记」。' })}
        ${fieldHTML(`notes.${i}.title`, '标题', LIMITS.note.title)}
        ${fieldHTML(`notes.${i}.meta`, '作者 / 日期等信息', LIMITS.note.meta, { wide: true, hint: '标签之间用「·」分隔，例如「小林 · 2026.11 · 平潭」。' })}
        ${fieldHTML(`notes.${i}.excerpt`, '首页摘要', LIMITS.note.excerpt, { multiline: true, rows: 2, wide: true, hint: '显示在手记卡片上，建议 30–70 字。' })}
        ${fieldHTML(`notes.${i}.body`, '正文', LIMITS.note.body, { multiline: true, rows: 8, wide: true, hint: '空一行表示分段。' })}
        ${fieldHTML(`notes.${i}.quote`, '引言（可留空）', LIMITS.note.quote, { wide: true, hint: '文章中间会单独高亮显示的一句话，不需要就留空。' })}
      </div>`;
    syncNoteImageVisibility();
    wireSlots(editor);
    applyFieldErrors();
    refreshCharCounters(editor);
  }

  /* ---------------- 内容加载 / 恢复 ---------------- */
  function hydrateContent() {
    if (!state) return;
    state.design = window.BlogDesign.create(state.design);
    clearAllFieldErrors();
    framePage = 0;
    $('#works-search').value = '';
    $('#notes-search').value = '';
    selectedWork = clamp(selectedWork, 0, state.works.length - 1);
    selectedNote = clamp(selectedNote, 0, state.notes.length - 1);
    clearSaveTimer();
    revision = 0;
    savedRevision = 0;
    lastSaveError = '';
    lastSavedAt = null;
    savingPromise = null;
    $('#panel-role').replaceChildren();
    updateProfileLabels();
    renderStaticSlots();
    fillStaticInputs();
    refreshCharCounters();
    renderWorks();
    renderFrames();
    renderNotes();
    applyFieldErrors();
    updateDemoBanner();
    setStatus('saved');
  }

  function showApp() {
    $('#loading').hidden = true;
    $('#fatal').hidden = true;
    $('#panels').hidden = false;
    $$('.tab').forEach((btn) => { btn.disabled = false; });
    $('#btn-preview').disabled = false;
    $('#btn-preview-mobile').disabled = false;
    $('#btn-export').disabled = false;
    document.documentElement.dataset.appState = 'ready';
  }

  function showFatal(error, hasPreviousBackup) {
    state = null;
    $('#loading').hidden = true;
    $('#start-blog').hidden = true;
    $('#panels').hidden = true;
    $('#fatal').hidden = false;
    $('#fatal-message').textContent = (error && error.error) || '读取内容文件失败。';
    $$('.tab').forEach((btn) => { btn.disabled = true; });
    $('#btn-preview').disabled = true;
    $('#btn-preview-mobile').disabled = true;
    $('#btn-export').disabled = true;
    $('#save-state').dataset.kind = 'error';
    $('#save-text').textContent = '内容未加载';
    $('#btn-retry-save').hidden = true;
    $('#fatal-recover').disabled = !hasPreviousBackup;
    $('#fatal-history').setAttribute('aria-expanded', 'false');
    $('#fatal-backup-list').hidden = true;
    $('#fatal-backup-list').replaceChildren();
    document.documentElement.dataset.appState = 'fatal';
  }

  async function loadEverything() {
    setStatus('idle', '正在读取内容…');
    document.documentElement.dataset.appState = 'loading';
    $$('.tab').forEach((btn) => { btn.disabled = true; });
    $('#btn-preview').disabled = true;
    $('#btn-preview-mobile').disabled = true;
    $('#btn-export').disabled = true;
    $('#loading').hidden = false;
    $('#fatal').hidden = true;
    $('#panels').hidden = true;

    const [contentRes, configRes, infoRes] = await Promise.all([
      api.loadContent().catch((err) => ({ ok: false, error: (err && err.message) || String(err) })),
      api.loadConfig().catch((err) => ({ ok: false, error: (err && err.message) || String(err) })),
      api.getAppInfo().catch(() => null),
    ]);
    info = infoRes && infoRes.ok !== false ? infoRes : null;
    if (info) {
      $('#app-version').textContent = (info.isPackaged ? '版本 ' : '开发版 · ') + info.appVersion;
    }
    if (configRes && configRes.config) {
      applyConfig(configRes.config);
    } else {
      applyConfig(defaultConfig());
      setConfigStatus('读取服务器设置失败：' + ((configRes && configRes.error) || '未知错误'), 'error');
    }

    if (!contentRes || contentRes.ok === false || !contentRes.content) {
      showFatal(contentRes || { error: '读取内容文件失败。' }, Boolean(contentRes && contentRes.hasPreviousBackup));
      return;
    }
    state = contentRes.content;
    showApp();
    hydrateContent();
    selectTab(currentTab);
  }

  /* ---------------- 列表操作 ---------------- */
  function uniqueId(prefix) {
    let id = '';
    do {
      id = prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
    } while (state.works.some((w) => w.id === id) || state.notes.some((n) => n.id === id));
    return id;
  }

  function afterStructureChange() {
    markDirty(500);
    flushSave();
  }

  function focusField(pathStr) {
    const el = document.getElementById('f-' + pathStr.replace(/\./g, '-'));
    if (!el) return;
    try {
      el.scrollIntoView({ block: 'nearest' });
      el.focus({ preventScroll: true });
      if (typeof el.select === 'function' && el.tagName === 'INPUT') el.select();
    } catch (_) { /* noop */ }
  }

  function addWork() {
    if (state.works.length >= COLLECTION_MAX.work) return;
    state.works.push({
      id: uniqueId('w'),
      title: '未命名作品',
      titleEn: '',
      category: '',
      location: '',
      year: String(new Date().getFullYear()),
      frames: '',
      excerpt: '',
      story: '',
      quote: '',
      credit: '',
      cover: PLACEHOLDER_COVER,
      gallery: [],
    });
    $('#works-search').value = '';
    showCollectionItem('work', state.works.length - 1);
    afterStructureChange();
    focusField(`works.${selectedWork}.title`);
  }

  function addNote() {
    if (state.notes.length >= COLLECTION_MAX.note) return;
    state.notes.push({
      id: uniqueId('n'),
      category: '',
      title: '未命名手记',
      meta: '',
      excerpt: '',
      body: '',
      quote: '',
      image: PLACEHOLDER_GALLERY,
    });
    $('#notes-search').value = '';
    showCollectionItem('note', state.notes.length - 1);
    afterStructureChange();
    focusField(`notes.${selectedNote}.title`);
  }

  function addFrame() {
    if (state.frames.length >= COLLECTION_MAX.frame) return;
    state.frames.push({ image: PLACEHOLDER_GALLERY, caption: '', location: '', meta: '' });
    const index = state.frames.length - 1;
    showCollectionItem('frame', index);
    afterStructureChange();
    focusField(`frames.${index}.caption`);
  }

  function addGallery() {
    const gallery = state.works[selectedWork].gallery;
    if (gallery.length >= COLLECTION_MAX.gallery) return;
    gallery.push(PLACEHOLDER_GALLERY);
    showCollectionItem('gallery', gallery.length - 1);
    afterStructureChange();
    $('#work-gallery .gallery-card:last-child [data-change-image]').focus({ preventScroll: true });
  }

  const addItem = { work: addWork, note: addNote, frame: addFrame, gallery: addGallery };

  function collectionItems(kind) {
    return kind === 'gallery' ? state.works[selectedWork].gallery : state[kind + 's'];
  }

  function showCollectionItem(kind, index) {
    if (kind === 'work') {
      selectedWork = index;
      renderWorks();
    } else if (kind === 'note') {
      selectedNote = index;
      renderNotes();
    } else if (kind === 'frame') {
      framePage = Math.floor(index / FRAMES_PER_PAGE);
      renderFrames();
    } else {
      renderGallery();
    }
    if (kind === 'frame' || kind === 'gallery') {
      const selected = $(`[data-action="${kind}-delete"][data-index="${index}"]`);
      const card = selected?.closest('.frame-card, .gallery-card') || (kind === 'frame' ? $('#frames-admin') : $('#work-gallery'));
      card.scrollIntoView({ block: 'nearest' });
    } else {
      $('#' + kind + '-editor').scrollIntoView({ block: 'start' });
    }
  }

  function moveItem(kind, index, target) {
    const items = collectionItems(kind);
    if (target === index || index < 0 || index >= items.length || target < 0 || target >= items.length) return;
    const [current] = items.splice(index, 1);
    items.splice(target, 0, current);
    showCollectionItem(kind, target);
    afterStructureChange();
  }

  async function deleteItem(kind, index) {
    const items = collectionItems(kind);
    const item = items[index];
    if (!item) return;
    const label = COLLECTION_LABEL[kind];
    const title = item.title || item.caption || `${label} ${pad(index + 1)}`;
    const ok = await askConfirm({
      title: '删除' + label,
      message: `确定要删除「${title}」吗？\n\n删除后会自动保存，不再使用的图片将移入本机归档。`,
      okLabel: '删除' + label,
      danger: true,
    });
    if (!ok) return;
    items.splice(index, 1);
    showCollectionItem(kind, clamp(index, 0, items.length - 1));
    afterStructureChange();
    showToast(label + '已删除', 'ok');
  }

  /* ---------------- 内容输入事件 ---------------- */
  function handleContentInput(event) {
    if (!state) return;
    const el = event.target && event.target.closest ? event.target.closest('[data-path]') : null;
    if (!el) return;
    const pathStr = el.dataset.path;
    const value = el.value;
    try {
      setByPath(state, pathStr, value);
    } catch (err) {
      console.error(err);
      return;
    }
    if (pathStr.startsWith('design.copy.nav-')) {
      const tab = profileTabs[blockIndex];
      const label = value || window.BlogRoles[state.design.theme].blocks[blockIndex].nav;
      const tabLabel = $('#tab-' + tab + ' .tab-label');
      tabLabel.textContent = tabLabel.title = label;
      $('#tab-title').textContent = $('#panel-role h2').textContent = label;
    }
    if (pathStr.startsWith('design.profile.blocks.') && pathStr.includes('.items.') && pathStr.endsWith('.1')) {
      $('summary span', el.closest('details')).textContent = value || '新条目';
    }
    const workMatch = pathStr.match(/^works\.(\d+)\.title$/);
    if (workMatch) {
      const idx = Number(workMatch[1]);
      const listTitle = $(`#works-list-admin [data-index="${idx}"] .list-item-title`);
      if (listTitle) {
        listTitle.textContent = value || '未命名作品';
        listTitle.closest('button').title = listTitle.textContent;
      }
      if (idx === selectedWork) {
        const headTitle = $('#work-editor-title');
        if (headTitle) headTitle.textContent = value || '未命名作品';
      }
    }
    const noteMatch = pathStr.match(/^notes\.(\d+)\.title$/);
    if (noteMatch) {
      const idx = Number(noteMatch[1]);
      const listTitle = $(`#notes-list-admin [data-index="${idx}"] .list-item-title`);
      if (listTitle) {
        listTitle.textContent = value || '未命名手记';
        listTitle.closest('button').title = listTitle.textContent;
      }
      if (idx === selectedNote) {
        const headTitle = $('#note-editor-title');
        if (headTitle) headTitle.textContent = value || '未命名手记';
      }
    }
    if (pathStr.startsWith('works.') && $('#works-search').value) filterList('work');
    if (pathStr.startsWith('notes.') && $('#notes-search').value) filterList('note');
    if (fieldErrors.has(pathStr)) clearFieldError(pathStr);
    updateCharCounter(el);
    markDirty(500);
  }

  /* ---------------- 标签页 ---------------- */
  const profileTabs = ['works', 'frames', 'about'];
  let blockIndex = 0;

  async function switchProject(theme) {
    if (!state || deploying || convertingHeic || crop) return;
    const app = $('.app');
    if (app.inert) return;
    app.inert = true;
    try {
      if (!await flushSave()) throw new Error('当前修改还未保存，请先检查顶栏的提示。');
      const initial = window.BlogDesign.jobs.includes(theme)
        ? window.BlogProfiles.create(theme) : structuredClone(window.MAOZI_CONTENT);
      const res = await api.switchProject(theme, initial);
      if (!res?.content) throw new Error(res?.error || '打开模板失败。');
      state = res.content;
      hydrateContent();
      selectTab('design');
      designer.reset();
      if (res.missing) showToast('部分配图在本机找不到，请重新选择。', 'error');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      app.inert = false;
    }
  }

  function updateProfileLabels() {
    const d = state.design;
    const role = window.BlogRoles[d.theme];
    profileTabs.forEach((tab,i) => {
      const label = role ? (d.copy['nav-' + window.BlogProfiles.ids[i]] || role.blocks[i].nav) : TABS[tab];
      const el = $('#tab-' + tab + ' .tab-label');
      el.textContent = label;
      el.title = label;
    });
    $('#tab-notes .tab-label').textContent = role ? '文章管理' : TABS.notes;
    $('#panel-hero .panel-intro p').textContent = role
      ? '修改标题、身份、简介和信息卡。要改按钮或导航，请在「外观与布局」里点选对应文字。'
      : '这里可以更换封面和标题。按钮、装饰小字和跳转位置可以在「外观与布局」中修改。';
    syncCoverMode();
    $('#hero-topright').closest('.field').hidden = Boolean(role);
    $('#profile-extra').hidden = !role;
    $('#profile-extra').innerHTML = role ? `<h3 class="section-title">首屏信息卡</h3>
      <div class="form-grid">${fieldHTML('design.profile.panelTitle','标题',80,{wide:true})}
      ${fieldHTML('design.profile.panel','内容（每行一项）',1200,{multiline:true,rows:7,wide:true})}</div>` : '';
  }

  function syncCoverMode() {
    const d = state.design;
    const canChoose = window.BlogDesign.supportsArt(d);
    const slot = $('#hero-image-slot');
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
    const invalid = Boolean(input.value && !window.BlogDesign.validLink(input.value));
    input.setAttribute('aria-invalid', String(invalid));
    input.classList.toggle('is-field-error', invalid);
    const warning = input.closest('details').querySelector('.hint');
    warning.classList.toggle('link-warning', Boolean(input.closest('details').querySelector('input[aria-invalid=true]')));
  }

  function renderProfileBlock(openIndex) {
    const d = state.design;
    const spec = window.BlogRoles[d.theme].blocks[blockIndex];
    const block = d.profile.blocks[blockIndex];
    const prefix = 'design.profile.blocks.' + blockIndex;
    const id = window.BlogProfiles.ids[blockIndex];
    const root = $('#panel-role');
    const labels = [...spec.labels, '链接一名称', '链接一网址', '链接二名称', '链接二网址'];
    const placeholder = d.theme === 'engineer' ? ['源码', 'https://github.com/…', '在线演示', 'https://…'] : ['了解更多', 'https://…', '查看详情', 'https://…'];
    root.setAttribute('aria-labelledby', 'tab-' + profileTabs[blockIndex]);
    root.innerHTML = `<div class="panel-intro"><h2>${escapeHtml(d.copy['nav-' + id] || spec.nav)}</h2>
      <p>${d.hidden.includes(id) ? '此栏目已隐藏。请在「外观与布局 → 栏目」中开启。' : '每一项都可添加图片、标签和两个链接，不需要的字段可以留空。'}</p></div>
      <div class="card"><div class="form-grid">
        ${fieldHTML('design.copy.nav-' + id,'导航名称',16)}
        ${fieldHTML('design.copy.sub-' + id,'栏目小字',24)}
        ${fieldHTML(prefix+'.title','栏目标题',120,{wide:true})}
        ${fieldHTML(prefix+'.intro','栏目介绍',500,{multiline:true,rows:2,wide:true})}
      </div></div>
      <div class="role-count"><h3>内容列表 <small>${block.items.length} / 36</small></h3>
        <button type="button" class="btn btn-small" data-block-action="add" ${block.items.length >= 36?'disabled':''}>＋ 新增条目</button></div>
      ${block.items.map((row, i) => {
        const path = prefix + '.items.' + i;
        return `<details class="card role-card" data-index="${i}" ${i === openIndex ? 'open' : ''}>
          <summary>${pad(i+1)}　<span>${escapeHtml(row[1] || '新条目')}</span></summary>
          <div class="editor-actions">
            <button type="button" class="btn btn-small" data-block-action="up" ${i?'':'disabled'}>上移</button>
            <button type="button" class="btn btn-small" data-block-action="down" ${i+1 === block.items.length?'disabled':''}>下移</button>
            <button type="button" class="btn btn-small remove-item" data-block-action="delete">删除</button>
          </div>
          <div class="form-grid">${labels.map((name,j) => fieldHTML(path+'.'+j, name, 1000, {
            wide:j===2 || j===3, multiline:j===2, rows:3, placeholder:placeholder[j-4] || '',
          })).join('')}</div>
          <p class="hint">网址请填写完整的 https:// 或 http:// 链接。无效或留空的链接不会显示。</p>
          <div class="slots">${slotHTML({pathStr:path+'.8',specKey:'profile.image',baseName:'profile-'+d.theme+'-'+blockIndex+'-'+i})}</div>
          <button type="button" class="btn-link" data-block-action="clear" ${row[8]?'':'hidden'}>移除配图</button>
        </details>`;
      }).join('')}`;
    for (const link of $$('.role-card input[data-path$=".5"], .role-card input[data-path$=".7"]',root)) {
      link.addEventListener('input', () => checkEntryLink(link));
      checkEntryLink(link);
    }
    for (const el of $$('.role-card', root)) {
      const sync = () => {
        if (!el.open || el.dataset.loaded) return;
        el.dataset.loaded = 'yes';
        const image = $('.slot', el);
        if (getByPath(state, image.dataset.slotPath)) loadSlotImage(image);
        else {
          $('.slot-thumb',image).hidden = true;
          $('[data-slot-file]',image).textContent = '未添加配图';
          $('[data-change-image]',image).textContent = '添加配图…';
        }
      };
      el.addEventListener('toggle',sync);
      sync();
    }
    refreshCharCounters(root);
    if (openIndex !== undefined) $(`.role-card[data-index="${openIndex}"]`, root)?.scrollIntoView({block:'start'});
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
      if (!await askConfirm({title, message:list[i][1] || '当前条目', okLabel:'确定',danger:true})) return;
      if (action === 'delete') { list.splice(i,1); i=undefined; }
      else list[i][8] = '';
    } else {
      const j = action === 'up' ? i-1 : i+1;
      if (!list[j]) return;
      [list[i],list[j]] = [list[j],list[i]];
      i = j;
    }
    renderProfileBlock(i);
    afterStructureChange();
  }

  function selectTab(tab, entryIndex) {
    if (!TABS[tab]) return;
    if (tab !== currentTab) flushSave();
    currentTab = tab;
    $$('.tab').forEach((btn) => btn.setAttribute('aria-selected', btn.dataset.tab === tab ? 'true' : 'false'));
    const custom = state.design.profile && profileTabs.includes(tab);
    const active = custom ? 'role' : tab;
    $$('#panels .panel').forEach((panel) => { panel.hidden = panel.dataset.panel !== active; });
    $('#tab-title').textContent = $('#tab-' + tab + ' .tab-label').textContent;
    $('#content').classList.toggle('design-open', tab === 'design');
    $('#content').scrollTop = 0;
    if (custom) {
      blockIndex = profileTabs.indexOf(tab);
      renderProfileBlock(entryIndex);
    }
    if (tab === 'design') designer.open();
    if (tab === 'works' || tab === 'notes') filterList(tab === 'works' ? 'work' : 'note');
    if (tab === 'hero') syncCoverMode();
    if (tab === 'hero' && state.design.profile) {
      $('#profile-extra [data-path="design.profile.panelTitle"]').value = state.design.profile.panelTitle;
      $('#profile-extra [data-path="design.profile.panel"]').value = state.design.profile.panel;
    }
    if (tab === 'notes') syncNoteImageVisibility();
    if (tab === 'deploy') refreshDeployButtons();
    if (tab === 'history') loadBackupsList();
    applyFieldErrors();
    refreshCharCounters();
  }

  /* ---------------- 图片选择与裁剪 ---------------- */
  const fileInput = $('#file-input');
  const cropCanvas = $('#crop-canvas');

  function requestImageChange(slotEl) {
    if (!state) return;
    const specKey = slotEl.dataset.spec;
    if (!SLOT_SPECS[specKey]) { showToast('未知的图片位置。', 'error'); return; }
    fileRequest = {
      slotEl,
      pathStr: slotEl.dataset.slotPath,
      baseName: slotEl.dataset.baseName,
      specKey,
      label: slotEl.dataset.label || SLOT_SPECS[specKey].label,
      position: slotEl.dataset.position || SLOT_SPECS[specKey].position,
    };
    fileInput.value = '';
    fileInput.click();
  }

  function isHeicFile(file) {
    if (!file) return false;
    return /\.(heic|heif)$/i.test(file.name || '') || /^image\/hei[cf]/i.test(file.type || '');
  }

  function isImageFile(file) {
    if (!file) return false;
    if (isHeicFile(file)) return true;
    if (file.type && /^image\//i.test(file.type)) return true;
    return /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name || '');
  }

  function startCropWithUrl(req, url, file) {
    const img = new Image();
    img.onload = () => {
      // HEIC 转换或解码期间可能已经排序、删除或切换了正在编辑的条目。
      if (!req.slotEl.isConnected || crop) {
        URL.revokeObjectURL(url);
        showToast('图片位置已变更或正在裁剪其他图片，请重新选择。');
        return;
      }
      if (!img.naturalWidth || !img.naturalHeight) {
        URL.revokeObjectURL(url);
        showToast('这张图片没有有效的画面内容，请换一张。', 'error');
        return;
      }
      openCropDialog(req, img, url, file);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast('无法读取这张图片。请换成 JPG、PNG 或 WebP 格式；HEIC 照片可先导出为 JPG 再试。', 'error', 7000);
    };
    img.src = url;
  }

  async function processPickedFile(file, req) {
    if (!file || !req) return;
    if (!isImageFile(file)) {
      showToast('请选择图片文件（JPG、PNG、WebP、AVIF、GIF 或 HEIC）。', 'error');
      return;
    }
    if (file.size > 80 * 1024 * 1024) {
      showToast('这张图片超过 80MB，请先压缩或换一张。', 'error');
      return;
    }
    if (isHeicFile(file)) {
      if (convertingHeic) {
        showToast('上一张 HEIC 照片还在转换，请稍候。', 'info');
        return;
      }
      convertingHeic = true;
      showToast('正在把 HEIC 照片转换为可裁剪的图片，请稍候……', 'info', 3000);
      try {
        const buf = await file.arrayBuffer();
        const res = await api.convertHeic({ buffer: buf });
        if (!res || res.ok === false || !res.buffer) throw new Error((res && res.error) || 'HEIC 转换失败');
        const url = URL.createObjectURL(new Blob([res.buffer], { type: 'image/jpeg' }));
        startCropWithUrl(req, url, file);
      } catch (err) {
        showToast('无法读取这张 HEIC 照片：' + ((err && err.message) || '转换失败') + ' 请尝试先导出为 JPG 再选择。', 'error', 8000);
      } finally {
        convertingHeic = false;
      }
      return;
    }
    startCropWithUrl(req, URL.createObjectURL(file), file);
  }

  async function handleFilePicked() {
    const file = fileInput.files && fileInput.files[0];
    const req = fileRequest;
    fileRequest = null;
    fileInput.value = '';
    await processPickedFile(file, req);
  }

  function cropMinScale() {
    if (!crop) return 1;
    return Math.max(cropCanvas.width / crop.img.naturalWidth, cropCanvas.height / crop.img.naturalHeight);
  }
  function cropScale() {
    return cropMinScale() * crop.zoom;
  }
  function clampCrop() {
    if (!crop) return;
    const s = cropScale();
    const halfW = cropCanvas.width / (2 * s);
    const halfH = cropCanvas.height / (2 * s);
    const iw = crop.img.naturalWidth;
    const ih = crop.img.naturalHeight;
    if (!Number.isFinite(crop.cx)) crop.cx = iw / 2;
    if (!Number.isFinite(crop.cy)) crop.cy = ih / 2;
    crop.cx = Math.min(Math.max(crop.cx, halfW), iw - halfW);
    crop.cy = Math.min(Math.max(crop.cy, halfH), ih - halfH);
  }
  function drawCrop() {
    if (!crop) return;
    const ctx = cropCanvas.getContext('2d');
    if (!ctx) return;
    clampCrop();
    const s = cropScale();
    const cw = cropCanvas.width;
    const ch = cropCanvas.height;
    ctx.fillStyle = '#16130f';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const dw = crop.img.naturalWidth * s;
    const dh = crop.img.naturalHeight * s;
    const dx = cw / 2 - crop.cx * s;
    const dy = ch / 2 - crop.cy * s;
    ctx.drawImage(crop.img, dx, dy, dw, dh);
    // 首屏背景图的文字安全区参考（仅预览，导出画布不会绘制）
    if (crop.req.specKey === 'hero.image' && crop.showGuide) {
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

  function openCropDialog(req, img, url, file) {
    const spec = SLOT_SPECS[req.specKey];
    crop = {
      req, spec, img, url,
      zoom: 1,
      cx: img.naturalWidth / 2,
      cy: img.naturalHeight / 2,
      dragging: false,
      pointerId: null,
      startX: 0, startY: 0, startCx: 0, startCy: 0,
      saving: false,
      showGuide: req.specKey === 'hero.image' && state.design.theme === 'dark' && state.design.look === 'auto',
      fileName: file.name,
      fileSizeMB: (file.size / 1024 / 1024).toFixed(1),
      rotated: false,
      rotating: false,
    };
    cropCanvas.width = 1200;
    cropCanvas.height = Math.max(1, Math.round((1200 * spec.h) / spec.w));
    $('#crop-title').textContent = `为「${req.label}」裁剪图片`;
    $('#crop-where').textContent = '显示位置：' + req.position;
    $('#crop-size').textContent = `目标尺寸：${spec.w} × ${spec.h} 像素（${spec.ratio}）· 保存时自动压缩为 WebP`;
    updateCropSource();
    const small = img.naturalWidth < spec.w || img.naturalHeight < spec.h;
    const warn = $('#crop-warning');
    warn.hidden = !small;
    warn.textContent = small ? `原图（${img.naturalWidth} × ${img.naturalHeight}）小于目标尺寸（${spec.w} × ${spec.h}），放大后清晰度可能下降，但仍可继续使用。` : '';
    const guideToggle = $('#crop-guide-toggle');
    const guideCheckbox = $('#crop-show-guide');
    const isHero = req.specKey === 'hero.image' && state.design.theme === 'dark' && state.design.look === 'auto';
    guideToggle.hidden = !isHero;
    guideCheckbox.checked = true;
    guideCheckbox.disabled = false;
    $('#crop-zoom').value = '100';
    $('#crop-zoom').disabled = false;
    $('#crop-zoom-value').textContent = '100%';
    $('#crop-reset').disabled = false;
    $('#crop-rotate').disabled = false;
    $('#crop-confirm').disabled = false;
    $('#crop-confirm').textContent = '裁剪并保存';
    $('#crop-cancel').disabled = false;
    const errEl = $('#crop-error');
    errEl.hidden = true;
    errEl.textContent = '';
    drawCrop();
    $('#crop-dialog').showModal();
    setTimeout(() => {
      if (crop && cropCanvas.isConnected) {
        try { cropCanvas.focus({ preventScroll: true }); } catch (_) { /* noop */ }
      }
    }, 30);
  }

  function closeCrop() {
    if (crop && crop.saving) return;
    const dialog = $('#crop-dialog');
    if (dialog.open) dialog.close();
    if (crop && crop.url) {
      try { URL.revokeObjectURL(crop.url); } catch (_) { /* noop */ }
    }
    crop = null;
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((blob) => resolve(blob), type, quality);
      } catch (err) {
        reject(err);
      }
    });
  }
  function canvasToWebpBlob(canvas) {
    return canvasToBlob(canvas, 'image/webp', 0.9);
  }

  function updateCropSource() {
    if (!crop) return;
    const dims = `${crop.img.naturalWidth} × ${crop.img.naturalHeight} 像素`;
    $('#crop-source').textContent = crop.rotated
      ? `已选择：${crop.fileName}（${crop.fileSizeMB} MB；当前画面 ${dims}，已手动旋转）`
      : `已选择：${crop.fileName}（${dims}，${crop.fileSizeMB} MB）`;
  }

  async function rotateCrop() {
    if (!crop || crop.saving || crop.rotating) return;
    const c = crop;
    c.rotating = true;
    c.dragging = false;
    const rotateBtn = $('#crop-rotate');
    const errEl = $('#crop-error');
    rotateBtn.disabled = true;
    errEl.hidden = true;
    errEl.textContent = '';
    try {
      const oldImg = c.img;
      const rotated = document.createElement('canvas');
      rotated.width = oldImg.naturalHeight;
      rotated.height = oldImg.naturalWidth;
      const rctx = rotated.getContext('2d');
      if (!rctx) throw new Error('无法创建画布。');
      rctx.translate(rotated.width, 0);
      rctx.rotate(Math.PI / 2);
      rctx.drawImage(oldImg, 0, 0);
      const blob = await canvasToBlob(rotated, 'image/png', undefined);
      if (!blob) throw new Error('图片旋转失败，请重试。');
      const newUrl = URL.createObjectURL(blob);
      const newImg = new Image();
      await new Promise((resolve, reject) => {
        newImg.onload = resolve;
        newImg.onerror = () => reject(new Error('旋转后的图片无法读取，请重试。'));
        newImg.src = newUrl;
      });
      if (crop !== c) {
        URL.revokeObjectURL(newUrl);
        return;
      }
      const oldUrl = c.url;
      c.img = newImg;
      c.url = newUrl;
      c.rotated = true;
      c.zoom = 1;
      c.cx = newImg.naturalWidth / 2;
      c.cy = newImg.naturalHeight / 2;
      try { URL.revokeObjectURL(oldUrl); } catch (_) { /* noop */ }
      c.rotating = false;
      rotateBtn.disabled = false;
      $('#crop-zoom').value = '100';
      $('#crop-zoom-value').textContent = '100%';
      updateCropSource();
      drawCrop();
      showToast('已顺时针旋转 90°，可继续拖动或缩放', 'info', 2500);
    } catch (err) {
      if (crop === c) {
        c.rotating = false;
        rotateBtn.disabled = false;
        errEl.textContent = (err && err.message) || '旋转失败，请重试。';
        errEl.hidden = false;
      }
    }
  }

  async function confirmCrop() {
    if (!crop || crop.saving || crop.rotating) return;
    const c = crop;
    const spec = c.spec;
    c.saving = true;
    c.dragging = false;
    const confirmBtn = $('#crop-confirm');
    const cancelBtn = $('#crop-cancel');
    const resetBtn = $('#crop-reset');
    const zoomInput = $('#crop-zoom');
    const guideCheckbox = $('#crop-show-guide');
    const rotateBtn = $('#crop-rotate');
    const errEl = $('#crop-error');
    confirmBtn.disabled = true;
    confirmBtn.textContent = '正在处理…';
    cancelBtn.disabled = true;
    resetBtn.disabled = true;
    zoomInput.disabled = true;
    guideCheckbox.disabled = true;
    rotateBtn.disabled = true;
    errEl.hidden = true;
    errEl.textContent = '';
    try {
      const problem = preSaveProblem(state);
      if (problem) throw new Error(problem.message + '请取消裁剪，修正后再换图。');
      if (!await flushSave()) throw new Error('请先取消裁剪并保存修改。' + lastSaveError);
      const out = document.createElement('canvas');
      out.width = spec.w;
      out.height = spec.h;
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('无法创建画布。');
      const sOut = Math.max(spec.w / c.img.naturalWidth, spec.h / c.img.naturalHeight) * c.zoom;
      const dw = c.img.naturalWidth * sOut;
      const dh = c.img.naturalHeight * sOut;
      const dx = spec.w / 2 - c.cx * sOut;
      const dy = spec.h / 2 - c.cy * sOut;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#16130f';
      ctx.fillRect(0, 0, spec.w, spec.h);
      ctx.drawImage(c.img, dx, dy, dw, dh);
      const blob = await canvasToWebpBlob(out);
      if (!blob) throw new Error('没能生成 WebP 图片，请换一张图片或重试。');
      if (blob.type && blob.type !== 'image/webp') throw new Error('当前环境不支持 WebP 压缩，无法保存。');
      const buffer = await blob.arrayBuffer();
      const saved = await api.saveImage({ baseName: c.req.baseName, buffer });
      if (!saved || saved.ok === false || !saved.path) {
        throw new Error((saved && saved.error) || '保存图片失败。');
      }
      const oldPath = getByPath(state, c.req.pathStr);
      setByPath(state, c.req.pathStr, saved.path);
      revision += 1;
      setStatus('saving');
      const ok = await flushSave();
      if (!ok) {
        // 内容文件写入失败：恢复内存中的旧路径，避免界面与磁盘不一致
        setByPath(state, c.req.pathStr, oldPath);
        revision += 1;
        setStatus('error', lastSaveError || '保存内容失败');
        throw new Error('图片已裁剪，但写入内容文件失败：' + (lastSaveError || '未知错误') + '。请取消裁剪，检查后重试保存。');
      }
      const pathStr = c.req.pathStr;
      const newPath = saved.path;
      c.saving = false;
      closeCrop();
      if (pathStr.startsWith('design.profile.')) renderProfileBlock(Number(pathStr.split('.')[5]));
      else updateSlotThumb(pathStr, newPath);
      showToast('图片已更新并保存', 'ok');
    } catch (err) {
      if (crop === c) {
        c.saving = false;
        errEl.textContent = (err && err.message) || String(err);
        errEl.hidden = false;
        confirmBtn.disabled = false;
        confirmBtn.textContent = '裁剪并保存';
        cancelBtn.disabled = false;
        resetBtn.disabled = false;
        zoomInput.disabled = false;
        guideCheckbox.disabled = false;
        rotateBtn.disabled = false;
      }
    }
  }

  function bindCropEvents() {
    cropCanvas.addEventListener('pointerdown', (event) => {
      if (!crop || crop.saving || crop.rotating) return;
      event.preventDefault();
      crop.dragging = true;
      crop.pointerId = event.pointerId;
      crop.startX = event.clientX;
      crop.startY = event.clientY;
      crop.startCx = crop.cx;
      crop.startCy = crop.cy;
      try { cropCanvas.setPointerCapture(event.pointerId); } catch (_) { /* noop */ }
    });
    cropCanvas.addEventListener('pointermove', (event) => {
      if (!crop || !crop.dragging || event.pointerId !== crop.pointerId) return;
      const rect = cropCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const s = cropScale();
      const pxScale = cropCanvas.width / rect.width;
      crop.cx = crop.startCx - ((event.clientX - crop.startX) * pxScale) / s;
      crop.cy = crop.startCy - ((event.clientY - crop.startY) * pxScale) / s;
      drawCrop();
    });
    const endDrag = (event) => {
      if (!crop) return;
      if (event && crop.pointerId != null && event.pointerId !== crop.pointerId) return;
      crop.dragging = false;
      crop.pointerId = null;
    };
    cropCanvas.addEventListener('pointerup', endDrag);
    cropCanvas.addEventListener('pointercancel', endDrag);
    cropCanvas.addEventListener('lostpointercapture', () => {
      if (crop) { crop.dragging = false; crop.pointerId = null; }
    });
    cropCanvas.addEventListener('keydown', (event) => {
      if (!crop || crop.saving || crop.rotating) return;
      const step = 28;
      const s = cropScale();
      let handled = true;
      switch (event.key) {
        case 'ArrowLeft': crop.cx -= step / s; break;
        case 'ArrowRight': crop.cx += step / s; break;
        case 'ArrowUp': crop.cy -= step / s; break;
        case 'ArrowDown': crop.cy += step / s; break;
        default: handled = false;
      }
      if (handled) {
        event.preventDefault();
        drawCrop();
      }
    });
    $('#crop-zoom').addEventListener('input', () => {
      if (!crop || crop.saving || crop.rotating) return;
      const value = Number($('#crop-zoom').value);
      crop.zoom = clamp(value / 100, 1, 3);
      $('#crop-zoom-value').textContent = Math.round(crop.zoom * 100) + '%';
      drawCrop();
    });
    $('#crop-show-guide').addEventListener('change', () => {
      if (!crop || crop.saving || crop.rotating) return;
      crop.showGuide = $('#crop-show-guide').checked;
      drawCrop();
    });
    $('#crop-reset').addEventListener('click', () => {
      if (!crop || crop.saving || crop.rotating) return;
      crop.zoom = 1;
      crop.cx = crop.img.naturalWidth / 2;
      crop.cy = crop.img.naturalHeight / 2;
      $('#crop-zoom').value = '100';
      $('#crop-zoom-value').textContent = '100%';
      drawCrop();
    });
    $('#crop-rotate').addEventListener('click', rotateCrop);
    $('#crop-confirm').addEventListener('click', confirmCrop);
    $('#crop-cancel').addEventListener('click', closeCrop);
    const cropDialog = $('#crop-dialog');
    cropDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (!crop || crop.saving || crop.rotating) return;
      closeCrop();
    });
    cropDialog.addEventListener('close', () => {
      // 防御：确保任何关闭路径都释放 blob URL
      if (crop) {
        try { URL.revokeObjectURL(crop.url); } catch (_) { /* noop */ }
        crop = null;
      }
    });
  }

  /* ---------------- 配置与部署 ---------------- */
  function defaultConfig() {
    return {
      host: '', port: 22, username: '', authMethod: 'password', privateKeyPath: '',
      remoteDir: '/var/www/maozi-blog', siteUrl: '',
      hasPassword: false, hasPassphrase: false,
      security: { encryptionAvailable: false, storedInPlainText: false, message: '密码只保存在本机。' },
    };
  }

  function applyConfig(cfg) {
    config = { ...defaultConfig(), ...(cfg || {}) };
    $('#cfg-host').value = config.host || '';
    $('#cfg-port').value = config.port == null ? '22' : String(config.port);
    $('#cfg-username').value = config.username || '';
    $('#cfg-auth').value = config.authMethod === 'key' ? 'key' : 'password';
    $('#cfg-key-path').value = config.privateKeyPath || '';
    $('#cfg-remote-dir').value = config.remoteDir || '/var/www/maozi-blog';
    $('#cfg-site-url').value = config.siteUrl || '';
    $('#cfg-password').value = '';
    $('#cfg-passphrase').value = '';
    updateAuthBlocks();
    updateSecretHints();
    updateSecurityNote();
    refreshDeployButtons();
  }

  function updateAuthBlocks() {
    const isKey = $('#cfg-auth').value === 'key';
    $('#auth-password-block').hidden = isKey;
    $('#auth-key-block').hidden = !isKey;
  }

  function updateSecretHints() {
    const pw = $('#cfg-password');
    const pp = $('#cfg-passphrase');
    pw.placeholder = config.hasPassword ? '已保存，留空则保持不变' : '请输入服务器 SSH 密码';
    pp.placeholder = config.hasPassphrase ? '已保存，留空则保持不变' : '没有设置口令就留空';
    $('#cfg-password-hint').textContent = config.hasPassword
      ? '已保存过密码：留空表示继续使用已保存的密码；输入新密码会覆盖它。'
      : '填写服务器登录密码。保存后会在本机加密保存，下次打开软件不需要重新输入。';
    $('#cfg-passphrase-hint').textContent = config.hasPassphrase
      ? '已保存过私钥口令：留空表示继续使用；输入新口令会覆盖它。'
      : '如果生成密钥时设置了口令，请填写在这里；没有设置就留空。';
    $('#btn-clear-secrets').hidden = !(config.hasPassword || config.hasPassphrase);
  }

  function updateSecurityNote() {
    const security = config.security || {};
    let text = security.message || '密码只保存在本机。';
    if (security.storedInPlainText) {
      text = '提示：当前保存的密码以明文形式存放在仅本机可读的配置文件中（系统未提供可用的钥匙串加密）。请确保这台电脑只有您本人使用。';
    }
    $('#security-note').textContent = text;
  }

  function setConfigStatus(text, kind) {
    const el = $('#config-status');
    el.textContent = text;
    el.className = 'inline-status' + (kind ? ' is-' + kind : '');
  }
  function setTestResult(text, kind) {
    const el = $('#test-result');
    el.textContent = text;
    el.className = 'inline-status' + (kind ? ' is-' + kind : '');
  }

  function readConfigForm() {
    return {
      host: $('#cfg-host').value.trim(),
      port: $('#cfg-port').value.trim() === '' ? 22 : $('#cfg-port').value.trim(),
      username: $('#cfg-username').value.trim(),
      authMethod: $('#cfg-auth').value === 'key' ? 'key' : 'password',
      password: $('#cfg-password').value,
      passphrase: $('#cfg-passphrase').value,
      privateKeyPath: $('#cfg-key-path').value.trim(),
      remoteDir: $('#cfg-remote-dir').value.trim(),
      siteUrl: $('#cfg-site-url').value.trim(),
    };
  }

  function validateConfigForm(cfg) {
    if (!cfg.host) return '请填写服务器地址。';
    if (/[\s\u0000-\u001f]/.test(cfg.host)) return '服务器地址不能包含空格或换行。';
    const port = Number(cfg.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return 'SSH 端口应为 1–65535 的整数（默认 22）。';
    if (!cfg.username) return '请填写 SSH 用户名。';
    if (cfg.authMethod === 'password') {
      if (!cfg.password && !(config && config.hasPassword)) return '请填写 SSH 密码。';
    } else if (!cfg.privateKeyPath) {
      return '请选择 SSH 私钥文件。';
    }
    if (!cfg.remoteDir) return '请填写服务器上的网站目录，例如 /var/www/maozi-blog。';
    if (!cfg.remoteDir.startsWith('/')) return '「服务器上的网站目录」需要以 / 开头，例如 /var/www/maozi-blog。';
    if (cfg.siteUrl && !/^https?:\/\/[^\s]+$/i.test(cfg.siteUrl)) return '网站访问地址需要以 http:// 或 https:// 开头；不需要可以留空。';
    return '';
  }

  async function saveConfigFromForm({ silent = true } = {}) {
    const payload = readConfigForm();
    const bad = validateConfigForm(payload);
    if (bad) {
      setConfigStatus(bad, 'error');
      if (!silent) showToast(bad, 'error');
      return false;
    }
    let res;
    try {
      res = await api.saveConfig(payload);
    } catch (err) {
      res = { ok: false, error: (err && err.message) || String(err) };
    }
    if (!res || res.ok === false || !res.config) {
      setConfigStatus('保存失败：' + ((res && res.error) || '未知错误'), 'error');
      if (!silent) showToast('保存服务器设置失败', 'error');
      return false;
    }
    config = { ...defaultConfig(), ...res.config };
    applyConfigFieldsOnly(res.config);
    setConfigStatus('设置已保存 ' + timeText(new Date()), 'ok');
    return true;
  }

  /* 保存成功后把规范化后的字段写回表单（不递归刷新按钮，不改变测试状态） */
  function applyConfigFieldsOnly(cfg) {
    $('#cfg-host').value = cfg.host || '';
    $('#cfg-port').value = cfg.port == null ? '22' : String(cfg.port);
    $('#cfg-username').value = cfg.username || '';
    const auth = cfg.authMethod === 'key' ? 'key' : 'password';
    if ($('#cfg-auth').value !== auth) {
      $('#cfg-auth').value = auth;
    }
    $('#cfg-key-path').value = cfg.privateKeyPath || '';
    $('#cfg-remote-dir').value = cfg.remoteDir || '/var/www/maozi-blog';
    $('#cfg-site-url').value = cfg.siteUrl || '';
    $('#cfg-password').value = '';
    $('#cfg-passphrase').value = '';
    updateAuthBlocks();
    updateSecretHints();
    updateSecurityNote();
    updateClearSecretsVisibility();
  }

  function updateClearSecretsVisibility() {
    $('#btn-clear-secrets').hidden = !(config.hasPassword || config.hasPassphrase);
  }

  function refreshDeployButtons() {
    const busy = testing || savingConfig || deploying;
    $$('#panel-deploy [data-cfg]').forEach((el) => { el.disabled = busy; });
    $('#btn-choose-key').disabled = busy;
    $('#btn-save-config').disabled = busy;
    $('#btn-test').disabled = busy;
    $('#btn-clear-secrets').disabled = busy || !(config && (config.hasPassword || config.hasPassphrase));
    $('#btn-deploy').disabled = busy || !testPassed;
    $('#btn-deploy').textContent = deploying ? '正在发布…' : '一键发布到服务器';
    $('#btn-test').textContent = testing ? '正在测试…' : '测试连接';
    $('#btn-save-config').textContent = savingConfig ? '正在保存…' : '保存服务器设置';
    const gate = $('#deploy-gate');
    if (deploying) gate.textContent = '正在发布，请勿关闭软件或断开网络……';
    else if (testing) gate.textContent = '正在连接服务器，请稍候……';
    else if (testPassed) gate.textContent = '连接已测试成功，可以发布。发布前会自动保存当前修改。';
    else gate.textContent = '请先保存服务器设置并测试连接。';
  }

  function isConnectionField(name) {
    return ['host', 'port', 'username', 'authMethod', 'password', 'passphrase', 'privateKeyPath', 'remoteDir'].includes(name);
  }

  function handleConfigEdited(name) {
    if (isConnectionField(name)) {
      testPassed = false;
      setTestResult('连接信息有修改，请重新测试连接。', 'pending');
      renderChecks($('#test-checks'), []);
    }
    setConfigStatus('有修改尚未保存（点击「测试连接」或「一键发布」时会自动保存）', 'pending');
    refreshDeployButtons();
  }

  async function testConnectionFlow() {
    if (testing || savingConfig || deploying) return;
    const payload = readConfigForm();
    const bad = validateConfigForm(payload);
    if (bad) {
      setConfigStatus(bad, 'error');
      setTestResult('连接信息还需修正，请查看上方的提示。', 'error');
      renderChecks($('#test-checks'), []);
      return;
    }
    testing = true;
    testPassed = false;
    setTestResult('正在检查 SSH 登录、网站目录与线上版本状态，请稍候……', 'pending');
    renderChecks($('#test-checks'), []);
    refreshDeployButtons();
    try {
      let res;
      try {
        res = await api.testConnection(payload);
      } catch (err) {
        res = { ok: false, error: (err && err.message) || String(err) };
      }
      if (!res || res.ok === false) {
        testPassed = false;
        renderChecks($('#test-checks'), res && res.checks);
        // 失败时不把本次输入的密码/口令写入配置，避免覆盖之前能用的已保存密码
        $('#cfg-password').value = '';
        $('#cfg-passphrase').value = '';
        updateSecretHints();
        setConfigStatus('连接检查未通过：本次修改尚未保存。', 'pending');
        const detail = res && res.error ? res.error : '未知错误';
        const prefix = res && res.message ? res.message + ' ' : '';
        setTestResult('连接检查未通过：' + prefix + detail + ' 本次输入的密码/口令没有保存；如之前已有保存，留空即可继续使用之前保存的密码。', 'error');
        return;
      }
      // 检查通过后才保存设置（含新输入的密码/口令）
      const saved = await saveConfigFromForm({ silent: true });
      if (!saved) {
        testPassed = false;
        renderChecks($('#test-checks'), res.checks);
        setTestResult('检查已通过，但设置保存失败，请修正上方提示后重试。', 'error');
        return;
      }
      testPassed = true;
      renderChecks($('#test-checks'), res.checks);
      setTestResult(`✓ ${res.message || '检查通过'} 现在可以点击下方「一键发布到服务器」。`, 'ok');
    } catch (err) {
      testPassed = false;
      renderChecks($('#test-checks'), []);
      $('#cfg-password').value = '';
      $('#cfg-passphrase').value = '';
      updateSecretHints();
      setConfigStatus('连接检查未通过：本次修改尚未保存。', 'pending');
      setTestResult('连接检查未通过：' + ((err && err.message) || String(err)), 'error');
    } finally {
      testing = false;
      refreshDeployButtons();
    }
  }

  function addDeployLog(message) {
    if (!message) return;
    const now = new Date();
    const line = `[${timeText(now)}] ${message}`;
    if (deployLogLines[deployLogLines.length - 1] === line) return;
    deployLogLines.push(line);
    if (deployLogLines.length > 500) deployLogLines.shift();
    const log = $('#deploy-log');
    log.textContent = deployLogLines.join('\n');
    log.scrollTop = log.scrollHeight;
  }

  function handleDeployProgress(payload) {
    if (!payload) return;
    const percent = clamp(Number(payload.percent) || 0, 0, 100);
    $('#deploy-bar').style.width = percent + '%';
    $('#deploy-progress').setAttribute('aria-valuenow', String(Math.round(percent)));
    if (payload.message) $('#deploy-stage').textContent = payload.message;

    if (payload.stage === 'upload' && payload.file) {
      // 上传阶段文件较多，每 10 个文件记录一次，避免日志刷屏
      const shouldLog = payload.uploaded === payload.total || (payload.uploaded - 1) % 10 === 0 || payload.uploaded === 1;
      if (shouldLog) addDeployLog(payload.message);
      return;
    }
    if (payload.stage === 'error') return; // 最终错误由发布结果统一显示
    addDeployLog(payload.message);
  }

  function revealDeployResult() {
    try { $('#deploy-result').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) { /* noop */ }
  }

  function renderChecks(listEl, checks) {
    if (!listEl) return;
    listEl.textContent = '';
    if (!checks || !checks.length) {
      listEl.hidden = true;
      return;
    }
    listEl.hidden = false;
    for (const check of checks) {
      const status = check.ok === true ? 'ok' : check.ok === false ? 'bad' : 'neutral';
      const li = document.createElement('li');
      li.className = 'is-' + status;
      const icon = document.createElement('span');
      icon.className = 'check-icon';
      icon.textContent = status === 'ok' ? '✓' : status === 'bad' ? '✗' : '•';
      const label = document.createElement('span');
      label.className = 'check-label';
      label.textContent = check.label || '';
      li.appendChild(icon);
      li.appendChild(label);
      if (check.detail) {
        const detail = document.createElement('span');
        detail.className = 'check-detail';
        detail.textContent = check.detail;
        li.appendChild(detail);
      }
      listEl.appendChild(li);
    }
  }

  function showDeployResult(kind, data) {
    const box = $('#deploy-result');
    if (kind === 'clear') {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.hidden = false;
    box.className = 'deploy-result ' + (kind === 'ok' ? 'is-ok' : kind === 'error' ? 'is-error' : 'is-pending');
    box.textContent = '';
    const strong = document.createElement('strong');
    const addLine = (text) => {
      const div = document.createElement('div');
      div.textContent = text;
      box.appendChild(div);
    };
    if (kind === 'ok') {
      strong.textContent = '✓ 发布成功';
      box.appendChild(strong);
      addLine(`新版本 ${data.release} 已上线${data.url ? '：' + data.url : '。'}`);
      addLine(`本次共上传 ${data.files} 个文件，服务器保留最近 ${data.keptReleases || 5} 个版本。`);
      if (data.checks && data.checks.length) {
        const ul = document.createElement('ul');
        ul.className = 'check-list';
        renderChecks(ul, data.checks);
        box.appendChild(ul);
      }
      if (data.warnings && data.warnings.length) addLine('提示：' + data.warnings.join(' '));
      if (data.url) {
        const actions = document.createElement('div');
        actions.className = 'result-actions';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn';
        btn.textContent = '在浏览器打开网站 ↗';
        btn.addEventListener('click', async () => {
          const res = await api.openExternal(data.url);
          if (res && res.ok === false) showToast('无法打开网站：' + (res.error || ''), 'error');
        });
        actions.appendChild(btn);
        box.appendChild(actions);
      }
    } else if (kind === 'error') {
      strong.textContent = '✗ 发布失败';
      box.appendChild(strong);
      addLine((data && data.error) || '未知错误');
      if (data && data.online === false) addLine('线上旧版本没有被改动，访客仍然可以正常访问网站。可修正后重试。');
      else if (data && data.online === true) addLine('请根据上面的说明检查网站；如有需要请联系服务器管理员。');
    } else {
      strong.textContent = '正在发布…';
      box.appendChild(strong);
      addLine(typeof data === 'string' ? data : '请稍候，不要关闭软件或断开网络。');
    }
  }

  async function deployNow() {
    if (!state || deploying || testing || savingConfig) return;
    if (!testPassed) {
      showToast('请先点击「测试连接」并确认连接成功。', 'error');
      return;
    }
    deploying = true;
    refreshDeployButtons();
    $('#deploy-progress-wrap').hidden = true;
    showDeployResult('clear');
    deployLogLines = [];
    $('#deploy-log').textContent = '';
    setConfigStatus('正在做发布前检查……', 'pending');
    try {
      // 1. 强制保存内容
      const savedContent = await flushSave();
      if (!savedContent) {
        throw new Error('本机内容还没有保存成功，无法发布：' + (lastSaveError || '未知错误'));
      }
      // 2. 保存配置（密码留空时使用已保存的密码）
      const savedConfig = await saveConfigFromForm({ silent: true });
      if (!savedConfig) {
        throw new Error('服务器设置未能保存，请检查「第一步」中的红色提示。');
      }
      // 3. 发布前内容体检：示例内容、占位图、未命名作品等提醒并二次确认
      updateDemoBanner();
      const risks = collectDemoRisks();
      if (risks.length) {
        const proceed = await askConfirm({
          title: '发布前请确认',
          message: `检测到以下内容可能还没有替换：\n\n• ${risks.join('\n• ')}\n\n这些内容会直接显示在访客看到的网站上。确认现在仍然发布吗？`,
          okLabel: '仍然发布',
          cancelLabel: '返回修改',
          danger: true,
        });
        if (!proceed) {
          $('#deploy-log').textContent = '已取消发布：内容仍含示例或占位内容，没有向服务器上传任何文件。';
          setConfigStatus('已取消发布，尚未上传任何内容。', 'pending');
          showToast('已取消发布，尚未上传任何内容。', 'info');
          return;
        }
      }

      // 4. 显示进度并开始发布
      $('#deploy-progress-wrap').hidden = false;
      $('#deploy-bar').style.width = '0%';
      $('#deploy-progress').setAttribute('aria-valuenow', '0');
      $('#deploy-stage').textContent = '正在连接服务器……';
      showDeployResult('pending', '正在连接服务器并发布，请稍候……');
      try { $('#deploy-progress-wrap').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) { /* noop */ }
      setConfigStatus('正在准备发布……', 'pending');
      addDeployLog('开始发布……');
      if (risks.length) addDeployLog('已在发布前确认示例内容提醒，继续发布。');
      let res;
      try {
        res = await api.deploy(readConfigForm());
      } catch (err) {
        res = { ok: false, error: (err && err.message) || String(err) };
      }
      if (res && res.ok) {
        if (typeof res.url === 'string' && res.url) setConfigStatus('发布成功 ' + timeText(new Date()), 'ok');
        else setConfigStatus('发布成功 ' + timeText(new Date()), 'ok');
        $("#deploy-bar").style.width = '100%';
        $('#deploy-progress').setAttribute('aria-valuenow', '100');
        $('#deploy-stage').textContent = '发布成功！新版本已上线。';
        addDeployLog(`发布成功，版本 ${res.release}`);
        showDeployResult('ok', res);
        revealDeployResult();
        showToast('发布成功，网站已更新。', 'ok');
      } else {
        const fail = res || { ok: false, error: '未知错误' };
        addDeployLog('发布失败：' + (fail.error || '未知错误'));
        $('#deploy-stage').textContent = '发布失败';
        setConfigStatus('发布失败', 'error');
        showDeployResult('error', fail);
        revealDeployResult();
        showToast('发布失败：' + (fail.error || '未知错误'), 'error', 6000);
      }
    } catch (err) {
      const message = (err && err.message) || String(err);
      addDeployLog('发布失败：' + message);
      if (!$('#deploy-progress-wrap').hidden) $('#deploy-stage').textContent = '发布失败';
      setConfigStatus('发布失败', 'error');
      showDeployResult('error', { ok: false, error: message, online: false });
      revealDeployResult();
      showToast('发布失败：' + message, 'error', 6000);
    } finally {
      deploying = false;
      refreshDeployButtons();
    }
  }

  /* ---------------- 顶部按钮 ---------------- */
  async function openDataFolder() {
    try {
      const res = await api.openDataFolder();
      if (res && res.ok === false) showToast('无法打开数据文件夹：' + (res.error || ''), 'error');
    } catch (err) {
      showToast('无法打开数据文件夹：' + ((err && err.message) || err), 'error');
    }
  }

  async function onPreview() {
    if (!state) return;
    const ok = await flushSave();
    if (!ok) {
      showToast('还有内容没有保存成功，暂时无法打开预览：' + (lastSaveError || '未知错误'), 'error');
      return;
    }
    const res = await api.preview();
    if (res && res.ok === false) showToast('打开预览失败：' + (res.error || '未知错误'), 'error');
    else showToast('已在浏览器中打开电脑版预览（只有这台电脑能看到）', 'ok');
  }

  async function onPreviewMobile() {
    if (!state) return;
    const ok = await flushSave();
    if (!ok) {
      showToast('还有内容没有保存成功，暂时无法打开手机预览：' + (lastSaveError || '未知错误'), 'error');
      return;
    }
    let res;
    try {
      res = await api.previewMobile();
    } catch (err) {
      res = { ok: false, error: (err && err.message) || String(err) };
    }
    if (!res || res.ok === false) {
      showToast('打开手机预览失败：' + ((res && res.error) || '未知错误'), 'error');
      return;
    }
    showToast(res.reused
      ? '手机宽度预览已刷新（约 390px 宽）'
      : '已打开手机宽度预览窗口（约 390px 宽）；修改内容后再次点击「手机预览」可刷新', 'ok', 5200);
  }

  async function onExport() {
    if (!state) return;
    const ok = await flushSave();
    if (!ok) {
      showToast('还有内容没有保存成功，暂时无法导出：' + (lastSaveError || '未知错误'), 'error');
      return;
    }
    let res;
    try {
      res = await api.exportZip();
    } catch (err) {
      res = { ok: false, error: (err && err.message) || String(err) };
    }
    if (!res || res.ok === false) {
      showToast('导出失败：' + ((res && res.error) || '未知错误'), 'error', 6000);
      return;
    }
    if (res.canceled) return;
    await showNotice('导出成功', `网站已导出为 ZIP 文件：\n${res.path}\n\n共 ${res.files} 个文件。\n可以把 ZIP 交给服务器管理员，或留作备份。`);
  }

  /* ---------------- 备份、历史版本与线上回滚 ---------------- */
  function formatSavedTime(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function setBackupStatus(text, kind) {
    const el = $('#backup-status');
    el.textContent = text || '';
    el.className = 'inline-status' + (kind ? ' is-' + kind : '');
  }
  function setReleaseStatus(text, kind) {
    const el = $('#release-status');
    el.textContent = text || '';
    el.className = 'inline-status' + (kind ? ' is-' + kind : '');
  }

  function renderBackupList(wrap = $('#backup-list'), entries = backupList) {
    if (!wrap) return;
    wrap.textContent = '';
    if (!entries.length) {
      const p = document.createElement('p');
      p.className = 'history-empty';
      p.textContent = state ? '还没有可用的备份。保存前会自动保留上一份内容，也可以点上方「立即备份当前内容」。' : '没有找到可读取的本机备份或草稿。';
      wrap.appendChild(p);
      return;
    }
    for (const backup of entries) {
      const item = document.createElement('div');
      item.className = 'history-item';
      const main = document.createElement('div');
      main.className = 'history-item-main';
      const title = document.createElement('div');
      title.className = 'history-item-title';
      title.textContent = backup.label;
      const meta = document.createElement('div');
      meta.className = 'history-item-meta';
      const summary = backup.role ? `${window.BlogRoles[backup.role].title} · ${backup.entries} 个条目`
        : `图文博客 · ${backup.works} 个作品`;
      meta.textContent = `${formatSavedTime(backup.savedAt)} · ${summary} / ${backup.notes} 篇文章 · ${[...new Set([backup.siteName, backup.title].filter(Boolean))].join(' · ') || '（空）'}`;
      main.appendChild(title);
      main.appendChild(meta);
      const actions = document.createElement('div');
      actions.className = 'history-item-actions';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-small';
      btn.textContent = '恢复此版本';
      btn.addEventListener('click', () => restoreBackupFlow(backup));
      actions.appendChild(btn);
      item.appendChild(main);
      item.appendChild(actions);
      wrap.appendChild(item);
    }
  }

  async function loadBackupsList() {
    if (!state) return;
    try {
      const res = await api.listBackups();
      if (!res || res.ok === false) {
        setBackupStatus('读取备份列表失败：' + ((res && res.error) || '未知错误'), 'error');
        return;
      }
      backupList = Array.isArray(res.backups) ? res.backups : [];
      renderBackupList();
    } catch (err) {
      setBackupStatus('读取备份列表失败：' + ((err && err.message) || String(err)), 'error');
    }
  }

  async function createSnapshotFlow() {
    if (!state) return;
    const saved = await flushSave();
    if (!saved) {
      setBackupStatus('当前还有内容未保存成功，无法创建备份：' + (lastSaveError || '请先修正提示。'), 'error');
      return;
    }
    let res;
    try {
      res = await api.snapshotContent();
    } catch (err) {
      res = { ok: false, error: (err && err.message) || String(err) };
    }
    if (!res || res.ok === false || !res.backup) {
      setBackupStatus('备份失败：' + ((res && res.error) || '未知错误'), 'error');
      return;
    }
    setBackupStatus('已备份当前内容：' + res.backup.label, 'ok');
    showToast('已备份当前内容', 'ok');
    await loadBackupsList();
  }

  async function restoreBackupFlow(backup) {
    const ok = await askConfirm({
      title: '恢复历史版本',
      message: `确定要把内容恢复到「${backup.label}」吗？\n\n当前内容会先自动保存一份备份。恢复后，之前的图片如果在本机归档里，会自动找回来；找不到的图片位置会给出提示。`,
      okLabel: '恢复此版本',
      cancelLabel: '取消',
      danger: true,
    });
    if (!ok) return;
    if (state && !await flushSave()) {
      setBackupStatus('有修改未保存，请先修正后再恢复。' + lastSaveError, 'error');
      return;
    }
    let res;
    try {
      res = await api.restoreBackup(backup.name);
    } catch (err) {
      res = { ok: false, error: (err && err.message) || String(err) };
    }
    if (!res || res.ok === false || !res.content) {
      setBackupStatus('恢复失败：' + ((res && res.error) || '未知错误'), 'error');
      showToast('恢复失败：' + ((res && res.error) || '未知错误'), 'error', 6000);
      return;
    }
    state = res.content;
    showApp();
    hydrateContent();
    selectTab('history');
    await loadBackupsList();
    const missing = res.missingImages || [];
    const restored = res.restoredImages || [];
    const note = missing.length
      ? `已恢复，但有 ${missing.length} 张图片找不到（相关位置会显示占位图）：${missing.slice(0, 4).join('、')}${missing.length > 4 ? ' 等' : ''}`
      : `已恢复到「${backup.label}」${restored.length ? `，并找回 ${restored.length} 张旧图片` : ''}。`;
    setBackupStatus(note, missing.length ? 'pending' : 'ok');
    showToast(note, missing.length ? 'info' : 'ok', 6000);
  }

  function renderReleaseList() {
    const wrap = $('#release-list');
    if (!wrap) return;
    wrap.textContent = '';
    if (!releaseList.length) {
      const p = document.createElement('p');
      p.className = 'history-empty';
      p.textContent = releaseCurrentState === 'notlink'
        ? '服务器上的 current 不是软件管理的版本链接，请让服务器管理员检查后再试。'
        : '还没有读取到可回滚的发布版本。请确认服务器设置已保存，然后点击上方「读取服务器版本」。';
      wrap.appendChild(p);
      return;
    }
    for (const release of releaseList) {
      const item = document.createElement('div');
      item.className = 'history-item' + (release.current ? ' is-current' : '');
      const main = document.createElement('div');
      main.className = 'history-item-main';
      const title = document.createElement('div');
      title.className = 'history-item-title';
      title.textContent = release.label;
      if (release.current) {
        const badge = document.createElement('span');
        badge.className = 'history-badge';
        badge.textContent = '当前线上版本';
        title.appendChild(badge);
      }
      const meta = document.createElement('div');
      meta.className = 'history-item-meta';
      meta.textContent = `版本号 ${release.name}${release.current ? ' · 访客现在看到的就是这个版本' : ' · 切换后访客会立即看到该版本'}`;
      main.appendChild(title);
      main.appendChild(meta);
      item.appendChild(main);
      if (!release.current) {
        const actions = document.createElement('div');
        actions.className = 'history-item-actions';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-small';
        btn.textContent = '回滚到此版本';
        btn.disabled = releaseCurrentState === 'notlink';
        btn.addEventListener('click', () => rollbackReleaseFlow(release, btn));
        actions.appendChild(btn);
        item.appendChild(actions);
      }
      wrap.appendChild(item);
    }
  }

  async function loadReleasesList() {
    if (!state) return;
    const btn = $('#btn-load-releases');
    btn.disabled = true;
    setReleaseStatus('正在连接服务器并读取版本列表……', 'pending');
    let res;
    try {
      res = await api.listReleases();
    } catch (err) {
      res = { ok: false, error: (err && err.message) || String(err) };
    } finally {
      btn.disabled = false;
    }
    if (!res || res.ok === false) {
      releaseList = [];
      releaseCurrent = '';
      releaseCurrentState = 'absent';
      renderReleaseList();
      setReleaseStatus('读取失败：' + ((res && res.error) || '未知错误'), 'error');
      return;
    }
    releaseList = Array.isArray(res.releases) ? res.releases : [];
    releaseCurrent = res.current || '';
    releaseCurrentState = res.currentState || 'absent';
    renderReleaseList();
    if (releaseCurrentState === 'notlink') {
      setReleaseStatus('服务器上的 current 不是软件管理的版本链接，暂时不能回滚。', 'error');
    } else if (!releaseList.length) {
      setReleaseStatus('服务器上还没有可回滚的发布版本。', 'pending');
    } else {
      setReleaseStatus(`已读取到 ${releaseList.length} 个保留版本（当前线上：${releaseCurrent || '无'}）。`, 'ok');
    }
  }

  async function rollbackReleaseFlow(release, button) {
    const ok = await askConfirm({
      title: '回滚线上版本',
      message: `确定要把线上网站切换到「${release.label}」吗？\n\n访客打开网站时会立即看到这个版本。回滚不会修改这台电脑上的内容，也不会删除其他保留版本。`,
      okLabel: '确认回滚',
      cancelLabel: '取消',
      danger: true,
    });
    if (!ok) return;
    if (button) button.disabled = true;
    setReleaseStatus('正在把线上网站切换回所选版本……', 'pending');
    let res;
    try {
      res = await api.rollbackRelease(release.name);
    } catch (err) {
      res = { ok: false, error: (err && err.message) || String(err) };
    }
    if (!res || res.ok === false) {
      setReleaseStatus('回滚失败：' + ((res && res.error) || '未知错误'), 'error');
      showToast('回滚失败：' + ((res && res.error) || '未知错误'), 'error', 6000);
      await loadReleasesList();
      return;
    }
    await loadReleasesList();
    setReleaseStatus('✓ ' + (res.message || '已回滚到所选版本。') + ' 服务器上的其他版本仍保留。', 'ok');
    showToast('已回滚到 ' + release.label, 'ok', 5000);
  }

  /* ---------------- 事件绑定 ---------------- */
  function editEntry(tab, index) {
    if (!['works', 'notes', 'frames', 'hero', 'about', 'site'].includes(tab)) return;
    if (state.design.profile && profileTabs.includes(tab)) return selectTab(tab, index);
    if (tab === 'works' && state.works[index]) {
      $('#works-search').value = '';
      selectedWork = index;
      renderWorks();
    } else if (tab === 'notes' && state.notes[index]) {
      $('#notes-search').value = '';
      selectedNote = index;
      renderNotes();
    } else if (tab === 'frames' && state.frames[index]) {
      framePage = Math.floor(index / FRAMES_PER_PAGE);
      renderFrames();
    }
    selectTab(tab);
    if (tab === 'frames' && state.frames[index]) focusField(`frames.${index}.caption`);
  }

  function bindStaticEvents() {
    $('#start-blog').addEventListener('click', () => {
      if (isSample()) setupStartDialog();
      else $('#start-blog').hidden = true;
    });
    $('#start-cancel').addEventListener('click', () => $('#start-dialog').close());
    $('#start-form').addEventListener('submit', startBlog);
    $('#cover-mode').addEventListener('change',event => {
      state.design.coverMode = event.target.value;
      syncCoverMode();
      markDirty();
    });
    $('#panel-role').addEventListener('click',event => {
      const button = event.target.closest('[data-block-action]');
      if (button) editBlock(button);
    });
    designer = window.createDesigner({
      switchProject, updateProfileLabels,
      api, read: () => state, escape: escapeHtml, markDirty, askConfirm, editEntry,
      changeField(path, value) {
        const control = findFieldElement(path);
        if (!control) return;
        control.value = value;
        handleContentInput({target: control});
      },
    });
    $$('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        selectTab(btn.dataset.tab);
      });
    });

    $('#btn-data-folder-side').addEventListener('click', openDataFolder);
    $('#fatal-folder').addEventListener('click', openDataFolder);
    $('#btn-preview').addEventListener('click', onPreview);
    $('#btn-preview-mobile').addEventListener('click', onPreviewMobile);
    $('#btn-export').addEventListener('click', onExport);
    $('#btn-snapshot').addEventListener('click', createSnapshotFlow);
    $('#btn-load-releases').addEventListener('click', loadReleasesList);
    $('#btn-retry-save').addEventListener('click', async () => {
      const ok = await flushSave();
      if (ok) showToast('保存成功', 'ok');
    });

    $('#panels').addEventListener('input', handleContentInput);
    $('#panels').addEventListener('focusout', (event) => {
      const el = event.target && event.target.closest ? event.target.closest('[data-path]') : null;
      if (el && state) flushSave();
    });
    $('#panels').addEventListener('click', (event) => {
      if (!state) return;
      const imageBtn = event.target.closest('[data-change-image]');
      if (imageBtn) {
        const slotEl = imageBtn.closest('[data-slot]');
        if (slotEl) requestImageChange(slotEl);
        return;
      }
      const actionEl = event.target.closest('[data-action]');
      if (!actionEl) return;
      const [kind, action] = actionEl.dataset.action.split('-');
      const index = Number(actionEl.dataset.index);
      if (kind === 'select' && (action === 'work' || action === 'note')) {
        showCollectionItem(action, index);
      } else if (kind === 'add' && Object.hasOwn(addItem, action)) {
        addItem[action]();
      } else if (Object.hasOwn(addItem, kind)) {
        if (action === 'up') moveItem(kind, index, index - 1);
        if (action === 'down') moveItem(kind, index, index + 1);
        if (action === 'delete') deleteItem(kind, index);
      }
    });
    $('#panels').addEventListener('change', (event) => {
      if (state && event.target.id === 'note-hide-image') {
        state.notes[selectedNote].hideImage = event.target.checked;
        syncNoteImageVisibility();
        afterStructureChange();
        return;
      }
      const select = event.target.closest('[data-reposition]');
      if (!state || !select) return;
      moveItem(select.dataset.reposition, Number(select.dataset.index), Number(select.value));
    });
    $('#btn-add-work').addEventListener('click', addWork);
    $('#btn-add-note').addEventListener('click', addNote);
    $('#btn-add-frame').addEventListener('click', addFrame);
    $('#works-search').addEventListener('input', () => filterList('work'));
    $('#notes-search').addEventListener('input', () => filterList('note'));
    $('#frames-prev').addEventListener('click', () => showCollectionItem('frame', (framePage - 1) * FRAMES_PER_PAGE));
    $('#frames-next').addEventListener('click', () => showCollectionItem('frame', (framePage + 1) * FRAMES_PER_PAGE));

    // 弹窗按钮
    $('#confirm-ok').addEventListener('click', () => closeConfirm(true));
    $('#confirm-cancel').addEventListener('click', () => closeConfirm(false));
    $('#confirm-dialog').addEventListener('cancel', (event) => {
      event.preventDefault();
      closeConfirm(false);
    });

    // 文件选择
    fileInput.addEventListener('change', handleFilePicked);

    // 也可以把图片直接拖到某个图片槽位上
    const clearDragHint = () => { $$('#panels .slot.is-dragover').forEach((el) => el.classList.remove('is-dragover')); };
    $('#panels').addEventListener('dragover', (event) => {
      const slot = event.target && event.target.closest ? event.target.closest('[data-slot]') : null;
      if (!slot || !state) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      $$('#panels .slot.is-dragover').forEach((el) => { if (el !== slot) el.classList.remove('is-dragover'); });
      slot.classList.add('is-dragover');
    });
    $('#panels').addEventListener('dragleave', (event) => {
      const slot = event.target && event.target.closest ? event.target.closest('[data-slot]') : null;
      if (slot && (!event.relatedTarget || !slot.contains(event.relatedTarget))) slot.classList.remove('is-dragover');
    });
    $('#panels').addEventListener('drop', (event) => {
      const slot = event.target && event.target.closest ? event.target.closest('[data-slot]') : null;
      if (!slot || !state) return;
      event.preventDefault();
      clearDragHint();
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (!file) return;
      const specKey = slot.dataset.spec;
      if (!SLOT_SPECS[specKey]) { showToast('未知的图片位置。', 'error'); return; }
      processPickedFile(file, {
        slotEl: slot,
        pathStr: slot.dataset.slotPath,
        baseName: slot.dataset.baseName,
        specKey,
        label: slot.dataset.label || SLOT_SPECS[specKey].label,
        position: slot.dataset.position || SLOT_SPECS[specKey].position,
      });
    });
    window.addEventListener('dragover', (event) => event.preventDefault());
    window.addEventListener('drop', (event) => { event.preventDefault(); clearDragHint(); });

    // 关闭窗口前保存
    api.onPrepareClose(async () => {
      try {
        const ok = !state || await flushSave();
        api.closeReady(ok ? '' : lastSaveError || '保存失败，请检查必填项。');
      } catch (err) {
        api.closeReady(err.message || '保存失败，请返回编辑器重试。');
      }
    });

    // 发布进度
    api.onDeployProgress(handleDeployProgress);

    // 发布部署表单
    $('#panel-deploy').addEventListener('input', (event) => {
      const el = event.target.closest ? event.target.closest('[data-cfg]') : null;
      if (!el) return;
      if (el.id === 'cfg-auth') updateAuthBlocks();
      handleConfigEdited(el.dataset.cfg);
    });
    $('#panel-deploy').addEventListener('change', (event) => {
      const el = event.target.closest ? event.target.closest('[data-cfg]') : null;
      if (!el) return;
      if (el.id === 'cfg-auth') updateAuthBlocks();
      handleConfigEdited(el.dataset.cfg);
    });
    $('#btn-save-config').addEventListener('click', async () => {
      if (savingConfig || testing || deploying) return;
      savingConfig = true;
      refreshDeployButtons();
      try {
        const ok = await saveConfigFromForm({ silent: false });
        if (ok) showToast('服务器设置已保存', 'ok');
      } finally {
        savingConfig = false;
        refreshDeployButtons();
      }
    });
    $('#btn-test').addEventListener('click', testConnectionFlow);
    $('#btn-deploy').addEventListener('click', deployNow);
    $('#btn-choose-key').addEventListener('click', async () => {
      if (testing || savingConfig || deploying) return;
      let res;
      try { res = await api.chooseKeyFile(); } catch (err) { res = { ok: false, error: (err && err.message) || String(err) }; }
      if (res && res.ok === false) {
        showToast('选择私钥文件失败：' + (res.error || '未知错误'), 'error');
        return;
      }
      if (res && res.path) {
        $('#cfg-key-path').value = res.path;
        handleConfigEdited('privateKeyPath');
      }
    });
    $('#btn-clear-secrets').addEventListener('click', async () => {
      if (testing || savingConfig || deploying) return;
      const ok = await askConfirm({
        title: '清除已保存的密码',
        message: '确定要清除保存在这台电脑上的服务器密码和私钥口令吗？\n清除后，再次测试或发布时需要重新输入密码。',
        okLabel: '清除',
        danger: true,
      });
      if (!ok) return;
      let res;
      try { res = await api.clearSecrets(); } catch (err) { res = { ok: false, error: (err && err.message) || String(err) }; }
      if (!res || res.ok === false || !res.config) {
        showToast('清除失败：' + ((res && res.error) || '未知错误'), 'error');
        return;
      }
      config = { ...defaultConfig(), ...res.config };
      $('#cfg-password').value = '';
      $('#cfg-passphrase').value = '';
      testPassed = false;
      setTestResult('已清除保存的密码，请重新测试连接。', 'pending');
      updateSecretHints();
      updateSecurityNote();
      updateClearSecretsVisibility();
      setConfigStatus('已清除保存的密码和口令。', 'ok');
      refreshDeployButtons();
      showToast('已清除保存的密码', 'ok');
    });

    // 内容出错恢复
    $('#fatal-retry').addEventListener('click', () => { loadEverything(); });
    $('#fatal-history').addEventListener('click', async () => {
      const list = $('#fatal-backup-list');
      const toggle = $('#fatal-history');
      list.hidden = !list.hidden;
      toggle.setAttribute('aria-expanded', String(!list.hidden));
      if (list.hidden) return;
      list.textContent = '正在查找备份和草稿…';
      try {
        const res = await api.listBackups(true);
        if (res.ok === false) throw new Error(res.error);
        renderBackupList(list, res.backups);
      } catch (err) {
        list.textContent = '读取备份失败。' + err.message;
      }
    });
    $('#fatal-recover').addEventListener('click', async () => {
      const res = await api.recoverContent('previous');
      if (res && res.ok !== false && res.content) {
        state = res.content;
        showApp();
        hydrateContent();
        selectTab(currentTab);
        showToast('已恢复上一次保存的内容', 'ok');
      } else {
        showToast('恢复失败：' + ((res && res.error) || '未知错误'), 'error', 6000);
      }
    });
    $('#fatal-reset').addEventListener('click', async () => {
      const ok = await askConfirm({
        title: '恢复为初始示例内容',
        message: '这会用软件自带的示例内容覆盖当前所有作品、文字和图片设置；您原来的内容文件会先备份到数据文件夹的 backups 里。\n\n确定要继续吗？',
        okLabel: '恢复示例内容',
        danger: true,
      });
      if (!ok) return;
      const res = await api.resetContent();
      if (res && res.ok !== false && res.content) {
        state = res.content;
        showApp();
        hydrateContent();
        selectTab(currentTab);
        showToast('已恢复为初始示例内容', 'ok');
      } else {
        showToast('恢复失败：' + ((res && res.error) || '未知错误'), 'error', 6000);
      }
    });
  }

  async function boot() {
    bindStaticEvents();
    bindCropEvents();
    await loadEverything();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
