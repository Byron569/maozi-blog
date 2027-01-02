/* 只试穿版式。确认后由编辑器决定如何创建或更新草稿。 */
(() => {
  'use strict';
  const { themes, editions, looks, create } = window.BlogDesign;
  const storeKey = 'maozi.favoriteLooks.v1';
  const filters = {all:'全部', write:'写日常', photo:'晒照片', work:'秀作品', saved:'收藏'};
  const uses = {
    paper:['日常随笔、读书笔记','write photo'], coast:['海边旅行、度假游记','photo write'],
    dark:['人像大片、风光摄影','photo work'], diary:['成长日记、校园生活','write photo'],
    ink:['山水游记、诗词散文','write photo'], bloom:['花艺、穿搭与生活美学','photo write'],
    studio:['设计案例、视觉作品','work photo'], stamp:['城市漫游、旅行手记','photo write'],
    orbit:['乐评、复古影像','work write'], citrus:['美食日记、周末小记','write photo'],
    plinth:['艺术作品、产品展示','work photo'], cutout:['插画、手工与创意','work'],
    lunar:['夜景、演出与影评','photo work'], gridpress:['个人专栏、深度长文','write work'],
    folio:['个人简历、长文阅读','write work'], landscape:['风景摄影、户外经历','photo work'],
  };
  const icons = {
    saved:'M12 21 3.6 12.8C-2 7.1 5 0 10.6 5.4L12 6.8l1.4-1.4C19 0 26 7.1 20.4 12.8Z',
    desktop:'M3 3.5h18v13H3zM12 17v3m-4 0h8',
    mobile:'M7.5 2h9A1.5 1.5 0 0 1 18 3.5v17a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20.5v-17A1.5 1.5 0 0 1 7.5 2ZM11 18.5h2',
    zoom:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    back:'M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5',
    close:'M5 5l14 14M19 5 5 19', prev:'m15 5-7 7 7 7', next:'m9 5 7 7-7 7',
  };
  const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg>`;
  function favorites() {
    try { return new Set(JSON.parse(localStorage.getItem(storeKey))); }
    catch { return new Set(); }
  }

  window.chooseBlog = async ({ current = create(), first = false, previewUrl, content } = {}) => {
    const role = current.profile && window.BlogRoles[current.theme];
    const base = (role || Object.hasOwn(themes,current.theme)) ? current.theme : 'dark';
    const keys = role ? [base,'folio','landscape',...Object.keys(editions)] :
      Object.keys(uses).filter(k => Object.hasOwn(themes,k) || Object.hasOwn(editions,k));
    const active = current.look === 'auto' ? current.theme : current.look;
    const sample = !first && content ? structuredClone(content) : (role ? window.BlogProfiles.create(base) : structuredClone(window.MAOZI_CONTENT));
    const design = create(first ? sample.design : current);
    const title = k => (themes[k] || looks[k])?.[0] || role.title;
    const purpose = k => uses[k]?.[0] || role.tag;
    const result = k => Object.hasOwn(looks,k) ? {theme:base,look:k} : {theme:k,look:'auto'};
    const saved = favorites();
    let group = 'all', visible = keys, key = !first && keys.includes(active) ? active : keys[0];
    let ready = false, mobile = false;
    const dialog = document.createElement('dialog');
    const $ = selector => dialog.querySelector(selector);
    dialog.id = 'blog-chooser';
    dialog.setAttribute('aria-labelledby','choose-title');
    // 模板只插入内置的标题、介绍和图片路径，草稿内容仅发送至本机预览。
    dialog.innerHTML = `
      <section class="choose-catalog">
        <header>
          ${first ? '<button id="choose-import">导入备份</button>' : ''}
          <h2 id="choose-title">挑选喜欢的博客</h2>
          <p>${first ? '点图片看示例，选好再填名字。以后也能换。' : '点图片试试新样子，换款会保留你的内容。'}</p>
          <div class="choose-filters" role="group" aria-label="我想用来">
            ${Object.entries(filters).map(([id,label]) => `<button data-filter="${id}">${id === 'saved' ? icon(id) : ''}${label}</button>`).join('')}
          </div>
        </header>
        <div class="choose-cards">
          ${keys.map(k => `<div class="choose-card">
            <button data-choice="${k}"${key === k ? ' autofocus' : ''}>
              <img src="themes/${k}.jpg" alt=""><strong>${title(k)}</strong><small>${purpose(k)}</small>
              ${!first && active === k ? '<span>正在用</span>' : ''}
            </button>
            <button data-save="${k}" aria-label="收藏${title(k)}" aria-pressed="${saved.has(k)}">${icon('saved')}</button>
          </div>`).join('')}
          <div class="choose-empty" hidden>${icon('saved')}<strong>还没有收藏</strong>
            <p>点款式上的爱心，喜欢的就会留在这台电脑上。</p><button data-filter="all">看看全部款式</button>
          </div>
        </div>
      </section>
      <section class="choose-demo" aria-label="实景预览">
        <header>
          <div aria-live="polite"><h3></h3><p></p></div>
          <div class="choose-devices" role="group" aria-label="预览屏幕">
            <button data-device="desktop" aria-pressed="true">${icon('desktop')}电脑</button>
            <button data-device="mobile" aria-pressed="false">${icon('mobile')}手机</button>
          </div>
          <button id="choose-zoom" aria-label="放大预览" title="放大预览">${icon('zoom')}</button>
          <button id="choose-cancel" aria-label="关闭选款" title="关闭选款">${icon('close')}</button>
        </header>
        <div class="choose-stage">
          <div class="choose-device" hidden>
            <iframe title="博客实景预览" sandbox="allow-scripts allow-same-origin"></iframe>
          </div>
          <img alt="款式示例">
        </div>
        <p id="choose-hint" role="status">正在准备实景预览…</p>
        <footer>
          <button data-move="-1" aria-label="上一款">${icon('prev')}</button>
          <span class="choose-page"></span>
          <button data-move="1" aria-label="下一款">${icon('next')}</button>
          <button id="choose-confirm">${first ? '选这款，下一步' : '换成这款'}${icon('next')}</button>
        </footer>
      </section>`;

    const frame = $('iframe'), device = $('.choose-device'), stage = $('.choose-stage');
    const hint = $('#choose-hint'), zoom = $('#choose-zoom');
    const url = previewUrl && new URL(previewUrl);
    const observer = new ResizeObserver(fit);
    function fit() {
      const width = mobile ? 390 : 1280, height = mobile ? 844 : 800;
      const scale = Math.min((stage.clientWidth - 16) / width, (stage.clientHeight - (mobile ? 16 : 24)) / height);
      device.style.width = width * scale + 'px';
      device.style.height = height * scale + 'px';
      frame.style.cssText = `width:${width}px;height:${height}px;transform:scale(${scale})`;
    }
    function render() {
      sample.design = {...design,...result(key),accent:key === active ? design.accent : ''};
      frame.contentWindow.postMessage({content:sample,pick:false,arrange:false,section:'top'},url.origin);
    }
    function message(e) {
      if (e.source !== frame.contentWindow || e.origin !== url?.origin || e.data?.type !== 'ready') return;
      ready = true;
      $('.choose-devices').hidden = false;
      render();
      device.hidden = false;
      $('.choose-stage img').hidden = true;
      hint.textContent = first ? '这是示例内容，在大图上向下滚动，看看整页效果。' : '大图已用上你的内容，向下滚动看看整页效果。';
    }
    function select(k) {
      key = k;
      for (const btn of dialog.querySelectorAll('[data-choice]')) btn.setAttribute('aria-pressed',btn.dataset.choice === k);
      $('.choose-demo h3').textContent = title(k);
      $('.choose-demo header p').textContent = purpose(k);
      $('.choose-page').textContent = visible.length ? `${visible.indexOf(k) + 1} / ${visible.length}` : '0 / 0';
      for (const btn of dialog.querySelectorAll('[data-move]')) btn.disabled = visible.length < 2;
      $('#choose-confirm').disabled = !visible.length;
      $(`[data-choice="${k}"]`).scrollIntoView({block:'nearest'});
      if (ready) render();
      else $('.choose-stage img').src = `themes/${k}.jpg`;
    }
    function filter(id) {
      group = id;
      visible = keys.filter(k => id === 'all' || (id === 'saved' ? saved.has(k) : (uses[k]?.[1] || 'work').includes(id)));
      for (const btn of dialog.querySelectorAll('.choose-filters button')) btn.setAttribute('aria-pressed',btn.dataset.filter === id);
      for (const btn of dialog.querySelectorAll('[data-choice]')) btn.parentElement.hidden = !visible.includes(btn.dataset.choice);
      $('.choose-empty').hidden = !!visible.length;
      $('.choose-cards').scrollTop = 0;
      select(visible.includes(key) ? key : visible[0] || key);
    }
    dialog.onclick = event => {
      const btn = event.target.closest('button');
      if (!btn) return;
      const { choice, save, filter:id, device:screen, move } = btn.dataset;
      if (choice) select(choice);
      if (id) filter(id);
      if (move) select(visible[(visible.indexOf(key) + Number(move) + visible.length) % visible.length]);
      if (save) {
        saved.has(save) ? saved.delete(save) : saved.add(save);
        btn.setAttribute('aria-pressed',saved.has(save));
        try { localStorage.setItem(storeKey, JSON.stringify([...saved])); }
        catch { hint.textContent = '这台电脑无法保存收藏，关闭选款后会丢失。'; }
        if (group === 'saved') filter(group);
      }
      if (screen) {
        mobile = screen === 'mobile';
        device.classList.toggle('phone',mobile);
        for (const b of dialog.querySelectorAll('[data-device]')) b.setAttribute('aria-pressed',b === btn);
        fit();
      }
      if (btn === zoom) {
        const bigger = dialog.classList.toggle('expanded');
        zoom.innerHTML = icon(bigger ? 'back' : 'zoom');
        zoom.title = zoom.ariaLabel = bigger ? '返回选款' : '放大预览';
      }
      if (btn.id === 'choose-confirm') dialog.close('ok');
      if (btn.id === 'choose-import') dialog.close('import');
      if (btn.id === 'choose-cancel') dialog.close();
    };
    document.body.append(dialog);
    dialog.showModal();
    filter(group);
    observer.observe(stage);
    window.addEventListener('message',message);
    if (url) frame.src = url.href;
    const timer = setTimeout(() => {
      if (ready) return;
      hint.textContent = '实景预览暂时打不开，当前显示的是示例图片。';
      $('.choose-devices').hidden = true;
    },url ? 6000 : 0);
    return new Promise(resolve => {
      dialog.onclose = () => {
        clearTimeout(timer);
        observer.disconnect();
        window.removeEventListener('message',message);
        dialog.remove();
        resolve(dialog.returnValue === 'ok' ? result(key) : dialog.returnValue === 'import' ? 'import' : null);
      };
    });
  };
})();
