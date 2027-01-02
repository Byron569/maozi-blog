/* 设计面板与实际网页共用同一份内容。只有已知字段能从预览定位到表单。 */
window.createDesigner = ({ api, read, switchProject, updateProfileLabels, escape: esc, markDirty, askConfirm, editEntry, changeField, chooseImage }) => {
  const { themes: classic, jobs, lists, validLink, editions, looks, supportsArt } = window.BlogDesign;
  const jobThemes = Object.fromEntries(jobs.map(key => {
    const {title,tag,accent} = window.BlogRoles[key];
    return [key,[title,tag,accent]];
  }));
  const themes = {...jobThemes,...classic};
  // 默认字段仅供读取。切换版式和修改导航时只派生展示名称有变化的部分。
  const baseDesign = window.BlogDesign, card = {'hero.topRight':'信息卡标题', roll:'信息卡内容（每行一项）'};
  const sharedHero = baseDesign.fields.hero.filter(([key]) => !['prefix','coords','scroll'].includes(key));
  const cardHero = sharedHero.map(([key,title,...rest]) => [key,card[key] || title,...rest]);
  const roleHero = [...sharedHero.filter(([key]) => !card[key]),
    ['profile.panelTitle',card['hero.topRight'],null,80], ['profile.panel',card.roll,null,1200,7]];
  let sections, fields, groups;
  function setVocabulary(d) {
    ({sections,fields,groups} = baseDesign);
    if (!d.profile) {
      if (Object.hasOwn(editions,d.look)) fields = {...fields,hero:cardHero};
      return;
    }
    fields = {...fields,hero:roleHero};
    sections = {...sections}; groups = {...groups};
    const names = {};
    function label(id, group, title) {
      sections[id] = [title,sections[id][1]];
      groups[group] = [title,groups[group][1]];
    }
    window.BlogProfiles.ids.forEach((id,i) => {
      const group = ['stories','sheet','about'][i];
      const nav = d.copy['nav-' + id].trim() || window.BlogRoles[d.theme].blocks[i].nav;
      label(id,group,nav);
      fields[group] = [[`block${i}.title`,'栏目标题',null,120],[`block${i}.intro`,'栏目介绍',null,500,3]];
      names['nav-'+id] = nav+' · 导航名称';
      names['sub-'+id] = nav+' · 栏目小字';
    });
    label('journal','journal','文章');
    fields.nav = fields.nav.filter(([key]) => key !== 'mark').map(([key,title,...rest]) => [key,names[key] || title,...rest]);
  }
  const $ = id => document.getElementById(id);
  const panel = $('panel-design');
  const frame = $('live-site');
  const options = $('design-options');
  const jump = $('jump');
  const icons = {
    design: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M17.5 14v7 M14 17.5h7',
    rail: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16',
    expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    shrink: 'M9 4v5H4m11-5v5h5m-5 11v-5h5M9 20v-5H4',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v3q0 2 2 2h12q2 0 2-2v-3',
    folder: 'M3 6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v9q0 2-2 2H5q-2 0-2-2ZM3 10h18',
    pen: 'M15 5l4 4M5 15 17 3q1-1 2 0l2 2q1 1 0 2L9 19l-5 1z',
    checklist: 'M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12q2 0 2-2V7q0-2-2-2h-3M9 3h6v4H9zM8 14l3 3 5-6',
    hero: 'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
    works: 'M3 7h18v13H3z M8 7V4h8v3 M3 12q9 5 18 0 M12 13v3',
    frames: 'M3 4h18v16H3z M3 17l5-6 5 5 3-4 5 5 M15 8h1',
    about: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
    notes: 'M5 3h14v18H5z M9 8h6m-6 4h6m-6 4h3',
    site: 'M21 12A9 9 0 1 1 3 12a9 9 0 1 1 18 0 M3 12h18 M12 3q-8 9 0 18 8-9 0-18',
    deploy: 'M12 16V3m-6 6 6-6 6 6 M4 15v5h16v-5',
    history: 'M4 6v5h5 M4 11a8 8 0 1 1 2 7 M12 8v5l3 2',
    desktop: 'M2 4h20v13H2z M12 17v4m-5 0h10',
    mobile: 'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2ZM11 19h2',
    pick: 'M5 3l15 9-7 1 4 6-3 2-4-7-4 5z',
    up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7', remove: 'M5 5l14 14M19 5 5 19',
    check: 'M4 12l6 6L20 6', eye: 'M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  };
  const svg = id => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id]}"/></svg>`;
  for (const btn of document.querySelectorAll('.tab,[data-icon],[data-device]')) {
    const {tab,icon,device} = btn.dataset;
    btn.insertAdjacentHTML('afterbegin', svg(tab || icon || device));
  }
  const shell = panel.closest('.app'), rail = $('rail-toggle'), expand = $('expand-canvas');
  function labelButton(button, title) {
    button.title = title;
    button.setAttribute('aria-label',title);
  }
  function setRail(collapsed) {
    shell.classList.toggle('rail',collapsed);
    rail.setAttribute('aria-expanded',String(!collapsed));
    labelButton(rail,collapsed ? '展开导航' : '收起导航');
  }
  try { setRail(localStorage.getItem('yeyu.rail') === '1'); } catch { setRail(false); }
  rail.onclick = () => {
    const collapsed = !shell.classList.contains('rail');
    setRail(collapsed);
    try { localStorage.setItem('yeyu.rail',collapsed ? '1' : '0'); } catch { /* 缓存不可用时仅在本次生效 */ }
  };
  function fullCanvas(active) {
    shell.classList.toggle('canvas-full',active);
    expand.setAttribute('aria-pressed',String(active));
    labelButton(expand,active ? '还原画布 (Esc)' : '放大画布');
    expand.innerHTML = svg(active ? 'shrink' : 'expand');
    resize();
  }
  const leaveCanvas = () => { if (shell.classList.contains('canvas-full')) fullCanvas(false); };
  expand.onclick = () => fullCanvas(!shell.classList.contains('canvas-full'));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) leaveCanvas();
  });

  let mode = 'theme', group = 'hero', mobile = false, picking = true;
  let origin, ready = false, timer, pendingSection;
  const send = obj => { if (ready) frame.contentWindow.postMessage(obj, origin); };
  const position = window.createPositionEditor({ read, send, markDirty, chooseImage, jump, mobile:() => mobile });
  function refresh(section, delay = 0) {
    if (section) pendingSection = section;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!ready || panel.hidden || !read()) return;
      send({content: read(), section: pendingSection, pick: picking, arrange:mode === 'position'});
      pendingSection = undefined;
    }, delay);
  }

  function resize() {
    const w = $('stage').clientWidth - 40;
    const h = $('stage').clientHeight - 28;
    if (w < 1 || h < 1) return;
    const width = mobile ? 390 : 1280;
    const full = shell.classList.contains('canvas-full');
    const height = full ? Math.max(490, Math.round(h / Math.min(1,w/width)))
      : mobile ? 844 : Math.max(800, Math.min(1080, Math.round(h * width / w)));
    const scale = Math.min(w / width, h / height, mobile || full ? 1 : 1.3);
    $('canvas-size').textContent = width + ' × ' + height + '  ·  ' + Math.round(scale*100) + '%';
    Object.assign($('preview-box').style, {width: width*scale + 'px', height: height*scale + 'px'});
    Object.assign(frame.style, {width: width + 'px', height: height + 'px', transform: `scale(${scale})`});
    send({canvasScale:scale});
    for (const el of panel.querySelectorAll('[data-device]')) el.setAttribute('aria-pressed', String((el.dataset.device === 'mobile') === mobile));
  }
  new ResizeObserver(resize).observe($('stage'));

  function updatePick() {
    const placing = mode === 'position';
    const [icon,caption,tip] = placing ? ['check','完成微调','拖动移动 · 拉角缩放 · 圆点旋转 · 粉色线对齐']
      : picking ? ['pick','点选编辑','点预览中的文字或图片，即可编辑对应内容']
      : ['eye','浏览模式','可浏览网页和打开文章，点「浏览模式」恢复编辑'];
    $('pick').ariaPressed = String(placing || picking);
    $('pick').innerHTML = svg(icon) + caption;
    $('canvas-tip').textContent = tip;
    if (!placing) send({pick:picking,arrange:false});
  }
  function locate(section) {
    if (!section || ![...jump.options].some(opt => opt.value === section)) return;
    jump.value = section;
    if (ready) send({section});
    else pendingSection = section;
  }
  function updateJump() {
    const {order, hidden} = read().design;
    const old = jump.value;
    jump.innerHTML = '<option value="top">首页首屏</option>' + order.filter(id => !hidden.includes(id))
      .map(id => `<option value="${id}">${esc(sections[id][0])}</option>`).join('') + '<option value="footer">页脚</option>';
    jump.value = old;
    if (!jump.value) jump.value = 'top';
  }

  function toggle(key, title) {
    return `<label class="switch-row">${title}<input type="checkbox" data-setting="${key}" ${read().design[key] ? 'checked' : ''}><span></span></label>`;
  }
  function select(key, choices) {
    return `<select id="design-${key}" data-setting="${key}">${Object.entries(choices).map(([k, label]) =>
      `<option value="${k}" ${read().design[key] === k ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
  }
  function choices(source, d) {
    return `<div class="theme-grid">${Object.entries(source).map(([key,[title,caption]]) => `
      <button type="button" class="theme" data-theme="${key}" aria-pressed="${key === d.theme}">
        <img alt="" src="themes/${key}.jpg"><span>${title}</span><small>${caption}</small><i>${svg('check')}</i>
      </button>`).join('')}</div>`;
  }
  function themePane(d) {
    const colors = d.look === 'lunar' || baseDesign.night(d.look) || (d.look === 'auto' && d.theme === 'dark')
      ? ['#e6aa92','#f1d78e','#9fcbb6','#c0c49b','#e8d5bc'] : ['#ab4d35','#947444','#295d53','#606d45','#353631'];
    const base = looks[d.look][1] || themes[d.theme][2];
    const labels = Object.fromEntries(Object.entries(looks)
      .filter(([id]) => d.profile || id === 'auto' || Object.hasOwn(editions,id))
      .map(([id,[title]]) => [id, !d.profile && id === 'auto' ? classic[d.theme][0] : title]));
    return `<div class="style-shelf">
      <div class="line-head"><h2>当前样式</h2><button type="button" class="subtle" data-lookbook aria-haspopup="dialog">风格对照 ↗</button></div>
      <label class="font-choice" for="design-look">页面版式${select('look',labels)}</label>
      <p class="design-help">换版式会保留你的文字和图片。${supportsArt(d) && d.coverMode !== 'art' ? '当前未使用模板插画，可在下方切换。' : ''}</p>
      ${d.look !== 'folio' ? `<button type="button" class="subtle" data-editor="hero">${supportsArt(d) ? '设置首屏插画或图片' : '更换首屏图片'}　→</button>` : ''}
      </div>
      <hr>
      <div class="line-head"><h2>强调色</h2><button type="button" class="subtle" data-color="">跟随模板</button></div>
      <div class="swatches">${['', ...colors].map(c => `<button type="button" data-color="${c}" style="--swatch:${c || base}" title="${c || '模板原色'}" aria-label="${c || '模板原色'}" aria-pressed="${c === d.accent}"></button>`).join('')}
      <label class="custom-color" title="自选颜色">＋<input type="color" id="accent" aria-label="自选强调色" value="${d.accent || base}"></label></div>
      <label class="font-choice" for="design-font">标题字体${select('font',{auto:'跟随模板', serif:'宋体', sans:'黑体', hand:'手写体'})}</label>
      <hr>
      ${toggle('motion', '页面动效')}
      ${toggle('textNotes', '手记只显示文字')}
      <button type="button" class="cta-link" data-mode="layout">调整首页栏目与顺序 <span>→</span></button>
      <hr><h2>职业主页</h2>
      <p class="design-help">每种身份都有独立草稿，切换前自动保存。</p>
      ${choices(jobThemes, d)}
      <hr><h2>图文博客</h2>
      ${choices(classic,d)}
      <p class="design-help">这四种版式共用一份图文博客内容。</p>`;
  }
  function arrows(i, n, label) {
    return ['up','down'].map((key, j) => `<button type="button" data-move="${j ? 1 : -1}" title="${j ? '下移' : '上移'}${label}" ${(j ? i === n-1 : i === 0) ? 'disabled' : ''}>${svg(key)}</button>`).join('');
  }
  function layoutPane(d) {
    const choices = {};
    for (const id of d.order) choices[id] = sections[id][0] + (d.hidden.includes(id) ? '（已隐藏）' : '');
    return `<h2>首页栏目</h2>
      <p class="design-help">调整顺序或关闭不需要的栏目。导航会同步更新，隐藏的内容仍保存在项目里。</p>
      <div class="order-list">${d.order.map((id, i) => `<div class="order-row" data-section="${id}">
        <button type="button" data-look="${id}" title="定位到预览">${esc(sections[id][0])}</button>
        ${arrows(i, d.order.length, esc(sections[id][0]))}
        <label class="switch-row"><input type="checkbox" aria-label="显示${esc(sections[id][0])}" data-visible="${id}" ${d.hidden.includes(id) ? '' : 'checked'}><span></span></label></div>`).join('')}</div>
      <button type="button" class="cta-link" data-group="nav">编辑导航名称 <span>→</span></button>
      <hr><h2>首屏按钮跳转到</h2>
      <label class="font-choice" for="design-primaryTarget">主按钮${select('primaryTarget', choices)}</label>
      <label class="font-choice" for="design-secondaryTarget">副按钮${select('secondaryTarget', choices)}</label>
      <p class="design-help">目标栏目隐藏时，对应按钮会一起隐藏。</p>
      <hr>${toggle('showForm','显示联系表单')}
      <p class="design-help">需填写收信邮箱。访客可以用自己的邮件软件发送留言。</p>`;
  }
  function input(key, label, value, max, rows) {
    const attr = `data-field="${key}" maxlength="${max || 80}" id="input-${key}" autocomplete="off"`;
    return `<div class="field"><label for="input-${key}">${esc(label)}</label>${rows
      ? `<textarea rows="${rows}" ${attr}>${esc(value)}</textarea>`
      : `<input type="text" ${attr} value="${esc(value)}">`}</div>`;
  }
  function listEditor(key, state) {
    const [, title, columns] = lists[key];
    const rows = state.design[key];
    return `<details data-list="${key}"><summary>${title} <small>${rows.length}</small></summary>
      ${rows.map((row, i) => `<div class="repeat" data-row="${i}">
        <div class="line-head"><b>${title} ${i+1}</b>${arrows(i, rows.length, title)}<button type="button" data-remove title="删除${title}">${svg('remove')}</button></div>
        ${columns.map((name, j) => input(`${key}.${i}.${j}`, name, row[j], 300, columns.length === 3 && j === 2 ? 2 : 0)).join('')}
        ${key === 'links' ? `<small class="url-error" ${validLink(row[1]) ? 'hidden' : ''}>请填写完整网址，填写正确后才会显示。</small>` : ''}
      </div>`).join('')}
      <button type="button" class="btn btn-add" data-add ${rows.length >= 30 ? 'disabled' : ''}>＋ 新增${title}</button></details>`;
  }
  function textPane(state) {
    const section = groups[group][1];
    const hidden = state.design.hidden.includes(section);
    return `<div class="group-chooser"><select id="text-group" aria-label="选择文字区域">${Object.entries(groups).map(([id, [title]]) =>
      `<option value="${id}" ${id === group ? 'selected' : ''}>${esc(title)}</option>`).join('')}</select></div>
      ${hidden ? '<p class="visibility-note">该栏目已隐藏，可在「栏目」中重新打开。</p>' : ''}
      ${group === 'form' && (!state.site.email || !state.design.showForm) ? '<p class="visibility-note">开启联系表单并填写邮箱后，表单才会显示。</p>' : ''}
      ${group === 'hero' ? '<p class="design-help">两行标题至少保留一行。主、副按钮可在「栏目」中设置跳转位置。</p>' : ''}
      ${(group === 'contact' || (group === 'about' && !state.design.profile)) ? '<p class="design-help">展开下方列表就能增删条目。删空列表会隐藏对应区块。</p>' : ''}
      ${Object.keys(lists).filter(k => lists[k][0] === group && !(state.design.profile && group === 'about')).map(k => listEditor(k, state)).join('')}
      <div class="text-fields">${fields[group].map(([key, title, initial, max, rows]) => {
        const [section, prop] = key.split('.');
        const value = section.startsWith('block') ? state.design.profile.blocks[Number(section.at(-1))][prop]
          : section === 'profile' ? state.design.profile[prop] : initial === null ? state[section][prop] : state.design.copy[key];
        return input(key, title, value, max, rows);
      }).join('')}</div>
      ${sections[section] || group === 'hero' ? `<button type="button" data-editor="${sections[section]?.[1] || 'hero'}" class="cta-link">编辑详细内容 <span>→</span></button>` : ''}`;
  }

  function draw(keepScroll = false) {
    const offset = keepScroll ? options.scrollTop : 0;
    const state = read();
    for (const el of $('design-mode').children) el.setAttribute('aria-pressed', String(el.dataset.mode === mode));
    options.hidden = mode === 'position';
    $('quick-blog').hidden = mode !== 'theme';
    $('place-panel').hidden = !options.hidden;
    updatePick();
    if (options.hidden) return position.open();
    const d = state.design;
    $('btn-choose-blog').querySelector('small').textContent = window.TemplateCatalog.keys(d.theme,!!d.profile).length + ' 款模板 · AI 帮我挑';
    options.innerHTML = mode === 'theme' ? themePane(state.design) : mode === 'layout' ? layoutPane(state.design) : textPane(state);
    options.scrollTop = offset;
  }
  function focusField(el) {
    el.scrollIntoView({block:'center'});
    el.focus({preventScroll:true});
  }
  function focusList(key, index) {
    const details = options.querySelector(`[data-list="${key}"]`);
    details.open = true;
    focusField($(`input-${key}.${index}.0`) || details.querySelector('summary'));
  }
  function pickField(field) {
    if (field === 'profileImage') return editEntry('hero');
    const [key, index] = field.split('.');
    if (/^block[0-2]$/.test(key) && /^\d+$/.test(index)) {
      return editEntry(['works','frames','about'][Number(key.at(-1))],Number(index));
    }
    const list = Object.hasOwn(lists, key);
    const match = list ? lists[key][0] : Object.keys(fields).find(k => fields[k].some(row => row[0] === field));
    if (!match) return;
    mode = 'text';
    group = match;
    draw();
    if (list) return focusList(key, Number(index));
    const el = $('input-' + field);
    if (el) { focusField(el); el.select(); }
  }
  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return;
    if (e.data?.type === 'escape') return leaveCanvas();
    if (e.data?.type === 'ready') {
      ready = true;
      $('preview-status').hidden = true;
      resize();
      refresh();
    } else if (e.data?.type === 'pickExtra' && !panel.hidden && picking && window.BlogDesign.validTarget(e.data.key)) {
      leaveCanvas();
      mode = 'position';
      draw();
      position.locate(e.data.key);
    } else if (mode === 'position' && !panel.hidden && e.data) {
      position.message(e.data);
    } else if (e.data?.type === 'pick' && !panel.hidden && picking) {
      leaveCanvas();
      if (typeof e.data.field === 'string') pickField(e.data.field);
      else if (Array.isArray(e.data.entry)) editEntry(...e.data.entry);
    }
  });
  function changed(section, redraw = false) {
    markDirty();
    if (redraw) draw(true);
    if (section) jump.value = section;
    refresh(section, section ? 0 : 100);
  }
  function applyLook(d, key) {
    d.look = key;
    d.accent = '';
    setVocabulary(d);
    changed('top', true);
  }

  function move(list, index, direction) {
    const target = index + Number(direction);
    [list[index], list[target]] = [list[target], list[index]];
    return target;
  }
  panel.addEventListener('click', async e => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled || !read()) return;
    const a = btn.dataset;
    const d = read().design;
    if (a.lookbook !== undefined) {
      const current = d.profile || d.look !== 'auto' ? d.look : d.theme;
      window.Lookbook.open(current, key => {
        if (key === current) return locate('top');
        if (Object.hasOwn(classic,key)) { d.theme = key; key = 'auto'; }
        applyLook(d,key);
      }, d.profile && d.theme, true);
    } else if (a.device) {
      mobile = a.device === 'mobile';
      resize();
      if (mode === 'position') {
        position.open();
        return refresh(jump.value);
      }
      locate(jump.value);
    } else if (btn.id === 'pick') {
      if (mode === 'position') { mode = 'theme'; picking = true; return draw(); }
      picking = !picking;
      updatePick();
    } else if (a.editor) {
      editEntry(a.editor);
    } else if (a.mode || a.group) {
      mode = a.mode || 'text';
      group = a.group || group;
      draw();
      if (mode === 'text') locate(groups[group][1]);
    } else if (a.theme) {
      if (a.theme === d.theme && (d.profile || d.look === 'auto')) return locate('top');
      if (d.profile || jobs.includes(a.theme)) return switchProject(a.theme);
      d.theme = a.theme;
      applyLook(d, 'auto');
    } else if (a.color !== undefined) {
      d.accent = a.color;
      changed(undefined, true);
    } else if (a.look) {
      locate(a.look);
    } else if (btn.closest('[data-section]')) {
      const id = btn.closest('[data-section]').dataset.section;
      move(d.order, d.order.indexOf(id), a.move);
      updateJump();
      changed(d.hidden.includes(id) ? undefined : id, true);
    } else if (btn.closest('[data-list]')) {
      const key = btn.closest('[data-list]').dataset.list;
      const rows = d[key];
      let index = Number(btn.closest('[data-row]')?.dataset.row);
      if (a.add !== undefined) {
        index = rows.length;
        rows.push(lists[key][2].map(() => ''));
      } else if (a.remove !== undefined) {
        if (!await askConfirm({title:'删除这一项？', message:rows[index].join('  ') || lists[key][1], okLabel:'删除', danger:true})) return;
        rows.splice(index, 1);
        index = Math.min(index, rows.length - 1);
      } else index = move(rows, index, a.move);
      changed(undefined, true);
      focusList(key, index);
    }
  });
  panel.addEventListener('input', e => {
    const el = e.target;
    const d = read().design;
    const { field, setting, visible } = el.dataset;
    if (el.id === 'accent') {
      d.accent = el.value;
      for (const swatch of options.querySelectorAll('.swatches button')) swatch.setAttribute('aria-pressed', 'false');
      changed();
    } else if (visible) {
      d.hidden = el.checked ? d.hidden.filter(id => id !== visible) : [...d.hidden, visible];
      updateJump();
      changed(el.checked ? visible : 'top', true);
    } else if (setting) {
      if (setting === 'look') return applyLook(d, el.value);
      d[setting] = el.type === 'checkbox' ? el.checked : el.value;
      changed(setting === 'textNotes' ? 'journal' : setting === 'showForm' ? 'contact' : undefined);
    } else if (field) {
      const [key, i, j] = field.split('.');
      if (j !== undefined) {
        d[key][i][j] = el.value;
        if (key === 'links') el.closest('.repeat').querySelector('.url-error').hidden = validLink(d[key][i][1]);
      } else if (key === 'profile' || key.startsWith('block')) {
        const target = key === 'profile' ? d.profile : d.profile.blocks[Number(key.at(-1))];
        target[i] = el.value;
      } else if (i !== undefined) {
        changeField(field, el.value);
        return refresh(undefined, 100);
      } else {
        d.copy[field] = el.value;
        if (field.startsWith('nav-')) {
          updateProfileLabels();
          setVocabulary(d);
          updateJump();
        }
      }
      changed();
    }
  });
  panel.addEventListener('change', e => {
    if (e.target === jump) locate(jump.value);
    if (e.target.id === 'text-group') {
      group = e.target.value;
      draw();
      locate(groups[group][1]);
    }
  });
  return {
    leaveCanvas,
    inspect(next, field, phone) {
      leaveCanvas();
      if (field && next === 'text') return pickField(field);
      mode = next;
      if (mode === 'position') { mobile = phone; resize(); }
      draw();
      if (mode === 'position') {
        refresh();
        setTimeout(() => position.locate(field), 0);
      }
    },
    reset() { leaveCanvas(); setVocabulary(read().design); mode = "theme"; group = "hero"; picking = true; draw(); updateJump(); refresh("top"); },
    async open() {
      setVocabulary(read().design);
      draw();
      updateJump();
      resize();
      if (origin) return refresh();
      try {
        const result = await api.designer();
        origin = new URL(result.url).origin;
        frame.setAttribute('sandbox','allow-scripts allow-same-origin');
        frame.src = result.url;
      } catch {
        $('preview-status').textContent = '未能启动预览。重新进入此页可重试。';
      }
    }
  };
};
