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
    'hero.image': {
      label: '首页首屏背景图',
      w: 2400, h: 1500, ratio: '16:10',
      position: '打开网站后第一屏的全屏背景图。大标题和文字叠在画面左侧，建议把人物或主体放在画面的右半边。',
    },
    'works.cover': {
      label: '作品封面图',
      w: 1600, h: 1100, ratio: '16:11',
      position: '显示在首页「作品集」列表里的大图封面；访客点开这篇作品后，它还会作为弹窗顶部的第一张「选帧」大图。',
    },
    'works.gallery.0': {
      label: '作品内页图 1',
      w: 1000, h: 1250, ratio: '4:5',
      position: '访客点开作品后，在「选帧」三张小图里显示的第 1 张内页图。',
    },
    'works.gallery.1': {
      label: '作品内页图 2',
      w: 1000, h: 1250, ratio: '4:5',
      position: '访客点开作品后，在「选帧」三张小图里显示的第 2 张内页图。',
    },
    'frames.image': {
      label: '印相墙图片',
      w: 700, h: 880, ratio: '约 4:5',
      position: '首页下方「暗房印相」胶片墙中的一格；访客点击后会在灯箱中放大查看。',
    },
    'about.portrait': {
      label: '关于我肖像',
      w: 1000, h: 1250, ratio: '4:5',
      position: '首页「关于我」区域左侧的拱形肖像。',
    },
    'notes.image': {
      label: '手记配图',
      w: 1000, h: 1250, ratio: '4:5',
      position: '首页「手记」卡片顶部的配图；访客点开文章后，它会作为文章头图显示。',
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
  let currentTab = 'hero';
  let selectedWork = 0;
  let selectedNote = 0;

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
    missing('site.brandEn', '英文品牌名');
    missing('hero.titleEn', '英文大标题');
    missing('hero.titleCn', '中文副标题');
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
    if (email === SAMPLE_EMAIL) risks.push(`联系邮箱还是示例地址 ${SAMPLE_EMAIL}`);
    if (wechat === SAMPLE_WECHAT) risks.push(`微信号还是示例 ${SAMPLE_WECHAT}`);
    const untitledWorks = content.works.filter((w) => !w.title || w.title.trim() === '未命名作品').length;
    if (untitledWorks) risks.push(`${untitledWorks} 个作品标题还是「未命名作品」`);
    const untitledNotes = content.notes.filter((n) => !n.title || n.title.trim() === '未命名手记').length;
    if (untitledNotes) risks.push(`${untitledNotes} 篇手记标题还是「未命名手记」`);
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
    checkImage(content.hero.image);
    content.works.forEach((w) => { checkImage(w.cover); (w.gallery || []).forEach(checkImage); });
    content.frames.forEach((f) => checkImage(f.image));
    checkImage(content.about.portrait);
    content.notes.forEach((n) => checkImage(n.image));
    if (placeholders) risks.push(`还有 ${placeholders} 处图片是占位图，发布后访客会看到“请更换…”提示`);
    if (samples) risks.push(`还有 ${samples} 处图片仍是软件自带的示例照片${sampleHero ? '（包括首页首屏背景）' : ''}`);
    return risks;
  }

  function updateDemoBanner() {
    const banner = $('#demo-banner');
    if (!banner) return;
    if (!state) {
      banner.hidden = true;
      return;
    }
    const risks = collectDemoRisks();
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

  /* ---------------- 作品集 ---------------- */
  function renderWorks() {
    if (!state) return;
    const works = state.works;
    selectedWork = clamp(selectedWork, 0, works.length - 1);
    $('#works-list-admin').innerHTML = works.map((w, i) => (
      `<button type="button" class="list-item${i === selectedWork ? ' is-active' : ''}" data-action="select-work" data-index="${i}" aria-current="${i === selectedWork ? 'true' : 'false'}">` +
      `<span class="list-item-no">${pad(i + 1)}</span><span class="list-item-title">${escapeHtml(w.title || '未命名作品')}</span></button>`
    )).join('');
    $('#works-count').textContent = `${works.length} / 8`;
    $('#btn-add-work').disabled = works.length >= 8;

    const i = selectedWork;
    const w = works[i];
    const title = w.title || '未命名作品';
    const editor = $('#work-editor');
    editor.innerHTML = `
      <div class="editor-head">
        <div>
          <p class="eyebrow">作品 ${pad(i + 1)} / ${pad(works.length)}</p>
          <h2 id="work-editor-title">${escapeHtml(title)}</h2>
        </div>
        <div class="editor-actions">
          <button type="button" class="btn btn-small" data-action="work-up"${i === 0 ? ' disabled' : ''}>↑ 上移</button>
          <button type="button" class="btn btn-small" data-action="work-down"${i === works.length - 1 ? ' disabled' : ''}>↓ 下移</button>
          <button type="button" class="btn btn-small" data-action="work-delete"${works.length <= 1 ? ' disabled' : ''}>删除作品</button>
        </div>
      </div>
      <h3 class="section-title">图片（封面 1 张 + 内页 2 张）</h3>
      <div class="slots">
        ${slotHTML({ pathStr: `works.${i}.cover`, specKey: 'works.cover', baseName: `work-${w.id}-cover`, label: `作品封面图（${title}）` })}
        ${slotHTML({ pathStr: `works.${i}.gallery.0`, specKey: 'works.gallery.0', baseName: `work-${w.id}-pic1`, label: `作品内页图 1（${title}）` })}
        ${slotHTML({ pathStr: `works.${i}.gallery.1`, specKey: 'works.gallery.1', baseName: `work-${w.id}-pic2`, label: `作品内页图 2（${title}）` })}
      </div>
      <h3 class="section-title">文字</h3>
      <div class="form-grid">
        ${fieldHTML(`works.${i}.title`, '作品标题', LIMITS.work.title)}
        ${fieldHTML(`works.${i}.titleEn`, '英文标题（可留空）', LIMITS.work.titleEn)}
        ${fieldHTML(`works.${i}.category`, '分类', LIMITS.work.category, { hint: '例如「ENVIRONMENTAL PORTRAIT / 环境人像」，会显示在作品弹窗的信息栏里。' })}
        ${fieldHTML(`works.${i}.location`, '拍摄地点', LIMITS.work.location, { hint: '例如「福建 · 平潭」。' })}
        ${fieldHTML(`works.${i}.year`, '年份', LIMITS.work.year, { hint: '例如 2026。', placeholder: '2026' })}
        ${fieldHTML(`works.${i}.frames`, '成片数量', LIMITS.work.frames, { hint: '例如「12 帧」。', placeholder: '12 帧' })}
        ${fieldHTML(`works.${i}.excerpt`, '首页摘要', LIMITS.work.excerpt, { multiline: true, rows: 2, wide: true, hint: '显示在首页作品列表里的简短介绍，建议 30–70 字。' })}
        ${fieldHTML(`works.${i}.story`, '作品故事（正文）', LIMITS.work.story, { multiline: true, rows: 9, wide: true, hint: '访客点开作品后阅读的完整故事，空一行表示分段。' })}
        ${fieldHTML(`works.${i}.quote`, '引言（可留空）', LIMITS.work.quote, { wide: true, hint: '单独高亮显示的一句话，不需要就留空。' })}
        ${fieldHTML(`works.${i}.credit`, '制作信息（可留空）', LIMITS.work.credit, { multiline: true, rows: 2, wide: true, hint: '每行一条，例如「摄影 / 毛子」。' })}
      </div>`;
    wireSlots(editor);
    applyFieldErrors();
    refreshCharCounters(editor);
  }

  /* ---------------- 印相墙 ---------------- */
  function renderFrames() {
    if (!state) return;
    const wrap = $('#frames-admin');
    wrap.innerHTML = state.frames.map((f, i) => {
      const n = pad(i + 1);
      const row = Math.floor(i / 5) + 1;
      const col = (i % 5) + 1;
      const position = `首页下方「暗房印相」胶片墙的第 ${n} 格（按从左到右、从上到下数；电脑大屏上位于第 ${row} 排、从左数第 ${col} 格）。访客点击后会在灯箱中放大查看。`;
      return `<div class="frame-card">
          <div class="frame-head"><h3>印相 ${n}</h3><span class="tag">胶片墙第 ${n} 格</span></div>
          ${slotHTML({ pathStr: `frames.${i}.image`, specKey: 'frames.image', baseName: `frame-${n}`, label: `印相墙第 ${n} 格图片`, position })}
          <div class="form-grid form-grid--compact">
            ${fieldHTML(`frames.${i}.caption`, '印相标题（显示在图片下方）', LIMITS.frame.caption, { wide: true })}
            ${fieldHTML(`frames.${i}.location`, '地点（放大时显示）', LIMITS.frame.location)}
            ${fieldHTML(`frames.${i}.meta`, '补充信息（放大时显示）', LIMITS.frame.meta, { placeholder: '例如 银盐 · 2025' })}
          </div>
        </div>`;
    }).join('');
    wireSlots(wrap);
    applyFieldErrors();
    refreshCharCounters(wrap);
  }

  /* ---------------- 博客手记 ---------------- */
  function renderNotes() {
    if (!state) return;
    const notes = state.notes;
    selectedNote = clamp(selectedNote, 0, notes.length - 1);
    $('#notes-list-admin').innerHTML = notes.map((n, i) => (
      `<button type="button" class="list-item${i === selectedNote ? ' is-active' : ''}" data-action="select-note" data-index="${i}" aria-current="${i === selectedNote ? 'true' : 'false'}">` +
      `<span class="list-item-no">${pad(i + 1)}</span><span class="list-item-title">${escapeHtml(n.title || '未命名手记')}</span></button>`
    )).join('');
    $('#notes-count').textContent = `${notes.length} / 6`;
    $('#btn-add-note').disabled = notes.length >= 6;

    const i = selectedNote;
    const n = notes[i];
    const title = n.title || '未命名手记';
    const editor = $('#note-editor');
    editor.innerHTML = `
      <div class="editor-head">
        <div>
          <p class="eyebrow">手记 ${pad(i + 1)} / ${pad(notes.length)}</p>
          <h2 id="note-editor-title">${escapeHtml(title)}</h2>
        </div>
        <div class="editor-actions">
          <button type="button" class="btn btn-small" data-action="note-up"${i === 0 ? ' disabled' : ''}>↑ 上移</button>
          <button type="button" class="btn btn-small" data-action="note-down"${i === notes.length - 1 ? ' disabled' : ''}>↓ 下移</button>
          <button type="button" class="btn btn-small" data-action="note-delete"${notes.length <= 1 ? ' disabled' : ''}>删除手记</button>
        </div>
      </div>
      <h3 class="section-title">配图</h3>
      <div class="slots">
        ${slotHTML({ pathStr: `notes.${i}.image`, specKey: 'notes.image', baseName: `note-${n.id}`, label: `手记配图（${title}）` })}
      </div>
      <h3 class="section-title">文字</h3>
      <div class="form-grid">
        ${fieldHTML(`notes.${i}.category`, '分类标签', LIMITS.note.category, { hint: '显示在卡片和文章顶部的小字，例如「拍摄手记」。' })}
        ${fieldHTML(`notes.${i}.title`, '标题', LIMITS.note.title)}
        ${fieldHTML(`notes.${i}.meta`, '作者 / 日期等信息', LIMITS.note.meta, { wide: true, hint: '标签之间用「·」分隔，例如「毛子 · 2026.11 · 平潭」。' })}
        ${fieldHTML(`notes.${i}.excerpt`, '首页摘要', LIMITS.note.excerpt, { multiline: true, rows: 2, wide: true, hint: '显示在手记卡片上，建议 30–70 字。' })}
        ${fieldHTML(`notes.${i}.body`, '正文', LIMITS.note.body, { multiline: true, rows: 8, wide: true, hint: '空一行表示分段。' })}
        ${fieldHTML(`notes.${i}.quote`, '引言（可留空）', LIMITS.note.quote, { wide: true, hint: '文章中间会单独高亮显示的一句话，不需要就留空。' })}
      </div>`;
    wireSlots(editor);
    applyFieldErrors();
    refreshCharCounters(editor);
  }

  /* ---------------- 内容加载 / 恢复 ---------------- */
  function hydrateContent() {
    if (!state) return;
    clearAllFieldErrors();
    selectedWork = clamp(selectedWork, 0, state.works.length - 1);
    selectedNote = clamp(selectedNote, 0, state.notes.length - 1);
    clearSaveTimer();
    revision = 0;
    savedRevision = 0;
    lastSaveError = '';
    lastSavedAt = null;
    savingPromise = null;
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
      $('#app-version').textContent = '版本 ' + info.appVersion;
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
      el.focus({ preventScroll: true });
      if (typeof el.select === 'function' && el.tagName === 'INPUT') el.select();
    } catch (_) { /* noop */ }
  }

  function addWork() {
    if (state.works.length >= 8) { showToast('最多只能放置 8 个作品。', 'error'); return; }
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
      gallery: [PLACEHOLDER_GALLERY, PLACEHOLDER_GALLERY],
    });
    selectedWork = state.works.length - 1;
    renderWorks();
    afterStructureChange();
    focusField(`works.${selectedWork}.title`);
    showToast('已新增一个作品，请填写标题和内容。', 'ok');
  }

  function moveWork(index, dir) {
    const target = index + dir;
    if (target < 0 || target >= state.works.length) return;
    const temp = state.works[index];
    state.works[index] = state.works[target];
    state.works[target] = temp;
    selectedWork = target;
    renderWorks();
    afterStructureChange();
  }

  async function deleteWork(index) {
    if (state.works.length <= 1) { showToast('至少需要保留 1 个作品。', 'error'); return; }
    const w = state.works[index];
    const ok = await askConfirm({
      title: '删除作品',
      message: `确定要删除作品「${w.title || '未命名作品'}」吗？\n\n删除后无法恢复。仅被这篇作品使用的图片，会在下次保存时自动从本机清理。`,
      okLabel: '删除作品',
      danger: true,
    });
    if (!ok) return;
    state.works.splice(index, 1);
    selectedWork = clamp(selectedWork, 0, state.works.length - 1);
    renderWorks();
    afterStructureChange();
    showToast('作品已删除', 'ok');
  }

  function addNote() {
    if (state.notes.length >= 6) { showToast('最多只能放置 6 篇手记。', 'error'); return; }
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
    selectedNote = state.notes.length - 1;
    renderNotes();
    afterStructureChange();
    focusField(`notes.${selectedNote}.title`);
    showToast('已新增一篇手记，请填写标题和内容。', 'ok');
  }

  function moveNote(index, dir) {
    const target = index + dir;
    if (target < 0 || target >= state.notes.length) return;
    const temp = state.notes[index];
    state.notes[index] = state.notes[target];
    state.notes[target] = temp;
    selectedNote = target;
    renderNotes();
    afterStructureChange();
  }

  async function deleteNote(index) {
    if (state.notes.length <= 1) { showToast('至少需要保留 1 篇手记。', 'error'); return; }
    const n = state.notes[index];
    const ok = await askConfirm({
      title: '删除手记',
      message: `确定要删除手记「${n.title || '未命名手记'}」吗？\n\n删除后无法恢复。仅被这篇手记使用的图片，会在下次保存时自动从本机清理。`,
      okLabel: '删除手记',
      danger: true,
    });
    if (!ok) return;
    state.notes.splice(index, 1);
    selectedNote = clamp(selectedNote, 0, state.notes.length - 1);
    renderNotes();
    afterStructureChange();
    showToast('手记已删除', 'ok');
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
    const workMatch = pathStr.match(/^works\.(\d+)\.title$/);
    if (workMatch) {
      const idx = Number(workMatch[1]);
      const listTitle = $(`#works-list-admin [data-index="${idx}"] .list-item-title`);
      if (listTitle) listTitle.textContent = value || '未命名作品';
      if (idx === selectedWork) {
        const headTitle = $('#work-editor-title');
        if (headTitle) headTitle.textContent = value || '未命名作品';
      }
    }
    const noteMatch = pathStr.match(/^notes\.(\d+)\.title$/);
    if (noteMatch) {
      const idx = Number(noteMatch[1]);
      const listTitle = $(`#notes-list-admin [data-index="${idx}"] .list-item-title`);
      if (listTitle) listTitle.textContent = value || '未命名手记';
      if (idx === selectedNote) {
        const headTitle = $('#note-editor-title');
        if (headTitle) headTitle.textContent = value || '未命名手记';
      }
    }
    if (fieldErrors.has(pathStr)) clearFieldError(pathStr);
    updateCharCounter(el);
    markDirty(500);
  }

  /* ---------------- 标签页 ---------------- */
  function selectTab(tab) {
    if (!TABS[tab]) return;
    if (tab !== currentTab) flushSave();
    currentTab = tab;
    $$('.tab').forEach((btn) => btn.setAttribute('aria-selected', btn.dataset.tab === tab ? 'true' : 'false'));
    $$('#panels .panel').forEach((panel) => { panel.hidden = panel.dataset.panel !== tab; });
    $('#tab-title').textContent = TABS[tab];
    $('#content').scrollTop = 0;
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
      showGuide: req.specKey === 'hero.image',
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
    const isHero = req.specKey === 'hero.image';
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
        throw new Error('图片已裁剪，但写入内容文件失败：' + (lastSaveError || '未知错误') + '。请先点击右上角「重试保存」，再重新确认。');
      }
      const pathStr = c.req.pathStr;
      const newPath = saved.path;
      c.saving = false;
      closeCrop();
      updateSlotThumb(pathStr, newPath);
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

  function renderBackupList() {
    const wrap = $('#backup-list');
    if (!wrap) return;
    wrap.textContent = '';
    if (!backupList.length) {
      const p = document.createElement('p');
      p.className = 'history-empty';
      p.textContent = '还没有可用的备份。每次保存前，软件会自动保留上一份内容；也可以点上方「立即备份当前内容」。';
      wrap.appendChild(p);
      return;
    }
    for (const backup of backupList) {
      const item = document.createElement('div');
      item.className = 'history-item';
      const main = document.createElement('div');
      main.className = 'history-item-main';
      const title = document.createElement('div');
      title.className = 'history-item-title';
      title.textContent = backup.label;
      const meta = document.createElement('div');
      meta.className = 'history-item-meta';
      meta.textContent = `${formatSavedTime(backup.savedAt)} · ${backup.works} 个作品 / ${backup.notes} 篇手记 · 首屏：${backup.title || '（空）'}`;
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
    // 尽量把当前修改先落盘（即使当前内容因必填项缺失不能保存，也仍允许恢复并保留现有磁盘上的内容）
    await flushSave();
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
  function bindStaticEvents() {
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
      const action = actionEl.dataset.action;
      if (action === 'select-work') {
        selectedWork = clamp(Number(actionEl.dataset.index) || 0, 0, state.works.length - 1);
        renderWorks();
      } else if (action === 'work-up') {
        moveWork(selectedWork, -1);
      } else if (action === 'work-down') {
        moveWork(selectedWork, 1);
      } else if (action === 'work-delete') {
        deleteWork(selectedWork);
      } else if (action === 'select-note') {
        selectedNote = clamp(Number(actionEl.dataset.index) || 0, 0, state.notes.length - 1);
        renderNotes();
      } else if (action === 'note-up') {
        moveNote(selectedNote, -1);
      } else if (action === 'note-down') {
        moveNote(selectedNote, 1);
      } else if (action === 'note-delete') {
        deleteNote(selectedNote);
      }
    });
    $('#btn-add-work').addEventListener('click', addWork);
    $('#btn-add-note').addEventListener('click', addNote);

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
        if (state) await flushSave();
      } catch (_) { /* noop */ }
      api.closeReady();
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
