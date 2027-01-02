/* 编辑器和离线预览共用一套缩略图。只用可信的内置清单创建选项。 */
(function () {
  const assets = new URL('themes/', document.currentScript.src);
  const { editions } = window.BlogDesign;
  const image = key => new URL(key + '.jpg', assets).href;
  function open(current, onSelect, editing = false) {
    const dialog = document.createElement('dialog');
    dialog.className = 'lookbook';
    dialog.setAttribute('aria-labelledby','lookbook-title');
    dialog.innerHTML = `<div class="book-top">
      <div><h2 id="lookbook-title">${Object.keys(editions).length} 款通用风格</h2>
      <p>统一使用工程师示例对比。${editing ? '选中后套用到当前草稿，保留你的内容。' : '点选样式，查看当前身份的完整页面。'}</p></div>
      <button class="book-close" aria-label="关闭风格选择" type="button" autofocus>×</button>
    </div><div class="book-grid">${Object.entries(editions).map(([key,[title,,tag]]) =>
      `<button type="button" data-edition="${key}" aria-pressed="${current === key}">
        <img alt="" src="${image(key)}"><strong>${title}</strong><small>${tag}</small></button>`).join('')}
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
