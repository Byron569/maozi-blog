/* 编辑器和离线预览共用一套缩略图。只用可信的内置清单创建选项。 */
(function () {
  const assets = new URL('themes/', document.currentScript.src);
  const { themes, editions, looks } = window.BlogDesign;
  const image = key => new URL(key + '.jpg', assets).href;
  function open(current, onSelect, role, editing = false) {
    const cards = role ? Object.entries(looks).map(([id,[name,,tag]]) => [id,name,tag || '当前职业主页',id === 'auto' ? role : id])
      : [...Object.entries(themes).map(([id,[name,tag]]) => [id,name,tag]), ...Object.entries(editions).map(([id,[name,,tag]]) => [id,name,tag])];
    const dialog = document.createElement('dialog');
    dialog.className = 'lookbook';
    dialog.setAttribute('aria-labelledby','lookbook-title');
    dialog.innerHTML = `<div class="book-top">
      <div><h2 id="lookbook-title">模板库 · ${cards.length} 款</h2>
      <p>${editing ? '选中后套用到当前草稿，保留你的内容。' : '点选样式，查看当前身份的完整页面。'}</p></div>
      <button class="book-close" aria-label="关闭风格选择" type="button" autofocus>×</button>
    </div><div class="book-grid">${cards.map(([key,title,tag,thumb=key]) =>
      `<button type="button" data-edition="${key}" aria-pressed="${current === key}">
        <img alt="" src="${image(thumb)}"><strong>${title}</strong><small>${tag}</small></button>`).join('')}
    </div>`;
    dialog.addEventListener('click', event => {
      const btn = event.target.closest('button');
      if (!btn && event.target !== dialog) return;
      if (!btn) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX >= rect.left && event.clientX < rect.right && event.clientY >= rect.top && event.clientY < rect.bottom) return;
      }
      dialog.close();
      if (btn?.dataset.edition) onSelect(btn.dataset.edition);
    });
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    document.body.appendChild(dialog);
    dialog.showModal();
  }
  window.Lookbook = { open };
})();
