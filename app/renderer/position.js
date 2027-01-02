/* 画布和右侧面板共用一份状态。图文随模板保存，位置和样式按设备分别记录。 */
window.createPositionEditor = ({ read, send, markDirty, mobile, chooseImage, jump }) => {
  const { layoutName, layoutKey, validTarget, validPosition, patchPosition, appearance, extraLimit } = window.BlogDesign;
  const $ = id => document.getElementById('place-' + id);
  const pane = $('panel'), history = new WeakMap(), texts = new Set(), inks = new Map();
  const controls = ['x','y','scale','turn','opacity','layer'];
  let target, layout, scope, peer, stacks, undo, redo, clipboard, editing;
  const design = () => read().design;
  const extras = () => design().extras[layout] || {};
  const item = () => extras()[target];
  const value = () => design().offsets[scope]?.[target] || [0,0];
  const isText = () => item() ? !item().image : texts.has(target);
  const status = msg => { $('status').textContent = msg; };

  function display(xy = value(), input) {
    const [x,y,opts] = xy, style = {...appearance,...opts}, extra = item();
    $('element').value = target || '';
    for (const id of controls) {
      if ($(id) !== input) $(id).value = !target ? '' : id === 'x' ? x : id === 'y' ? y : style[id];
    }
    $('coordinates').disabled = !target;
    $('reset').disabled = !target || !(x || y);
    $('style-reset').disabled = !opts;
    $('paste').disabled = !clipboard;
    $('undo').disabled = !undo.length;
    $('redo').disabled = !redo.length;
    $('area').textContent = mobile() ? '手机' : '电脑';
    $('type').hidden = !isText();
    $('font').value = style.font;
    $('bold').setAttribute('aria-pressed',String(style.bold));
    $('ink-reset').disabled = !style.color;
    if (input !== $('color')) $('color').value = style.color || inks.get(target) || '#202431';
    $('extra').hidden = !extra;
    if (extra) {
      $('replace').hidden = !extra.image;
      $('caption').textContent = extra.image ? '图片说明' : '文字内容';
      $('content').placeholder = extra.image ? '给看不到图片的读者写一句描述' : '输入文字，留空不会发布';
      if ($('content').value !== extra.text) $('content').value = extra.text;
      $('section').value = extra.section;
    }
    const full = Object.keys(extras()).length >= extraLimit;
    $('add-image').disabled = $('add-text').disabled = full;
    $('instruction').textContent = full ? '当前模板已添加 ' + extraLimit + ' 项，移除一项后可继续添加。' :
      '点选元素，拖动角点缩放，拖圆点旋转。新增图文仅用于当前模板。';
  }

  function open() {
    const d = design();
    layout = layoutName(d);
    scope = layoutKey(d, mobile());
    peer = layoutKey(d, !mobile());
    if (!history.has(d)) history.set(d, {});
    stacks = history.get(d);
    ({ undo, redo } = stacks[scope] ??= {undo:[], redo:[]});
    $('section').replaceChildren(...Array.from(jump.options, opt => new Option(opt.text,opt.value)));
    target = editing = null;
    inks.clear();
    texts.clear();
    pane.scrollTop = 0;
    status('');
    display();
    send({arrange:true, place:null});
  }

  function write(store, group, key, next) {
    if (next) (store[group] ??= {})[key] = next;
    else if (store[group]) {
      delete store[group][key];
      if (!Object.keys(store[group]).length) delete store[group];
    }
  }
  function apply(change, state, {echo=true, input, locate=false} = {}) {
    const {key, shared} = change, {xy, extra} = state;
    const d = design();
    write(d.offsets,scope,key,xy.some(Boolean) ? xy : null);
    if (shared) {
      write(d.extras,layout,key,extra);
      if (change.presence) write(d.offsets,peer,key,extra ? change.peerXY : null);
      // 跨设备修改了同一段内容时，丢弃对端已失效的内容版本，避免旧撤销覆盖新文字。
      if (stacks[peer]) for (const stack of Object.values(stacks[peer])) {
        for (let i = stack.length-1; i >= 0; i--) {
          if (stack[i].key === key && (change.presence || stack[i].shared)) stack.splice(i,1);
        }
      }
    }
    target = shared && !extra ? null : key;
    if (echo) send({...(shared && {content:read()}), place:target, xy, locate});
    display(value(),input);
    markDirty();
  }
  function save(xy, {extra=item(), input, ...options} = {}) {
    if (!target || !validPosition(xy)) return;
    const before = {xy:value(),extra:item()}, after = {xy,extra:extra || undefined};
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    const shared = before.extra !== after.extra, presence = !!before.extra !== !!after.extra;
    // 一次连续键入或拖动只占一个撤销步骤。
    const last = undo.at(-1);
    if (input && editing === input && last?.key === target && !last.presence) last.after = after;
    else {
      undo.push({key:target, before, after, shared, presence, peerXY:design().offsets[peer]?.[target]});
      if (undo.length > 100) undo.shift();
    }
    editing = input;
    redo.length = 0;
    apply(undo.at(-1),after,{input,...options});
  }
  function step(forward) {
    const [source, dest] = forward ? [redo,undo] : [undo,redo];
    const change = source.pop();
    if (!change) return;
    editing = null;
    dest.push(change);
    apply(change,forward ? change.after : change.before,{locate:target !== change.key});
  }

  function message({type, key, xy, items, text, ink, redo:forward}) {
    if (type === 'historyPlace') return step(forward);
    if (type === 'placeList') {
      texts.clear();
      const choices = items.filter(i => validTarget(i.key)).map(i => {
        if (i.text) texts.add(i.key);
        return new Option(i.label,i.key);
      });
      $('element').replaceChildren(new Option('在画布点选，或从列表选择', ''), ...choices);
      return display(value(),editing);
    }
    if (type === 'selectPlace' && key === null) { target = null; return display(); }
    if (!validTarget(key) || !validPosition(xy)) return;
    if (type === 'selectPlace') {
      target = key;
      if (text) texts.add(key);
      if (ink && !xy[2]?.color) inks.set(key,ink);
    }
    if (key !== target) return;
    if (type === 'commitPlace') save(xy, {echo:false});
    else display(xy,editing);
  }
  function locate(key) {
    target = key;
    send({place:target, xy:value(), locate:true});
    display();
  }

  function add(image) {
    if (Object.keys(extras()).length >= extraLimit) return;
    target = 'extra.' + crypto.randomUUID();
    const section = jump.value || 'top';
    const extra = image ? {section,image,text:''} : {section,text:''};
    save([0,0],{extra,locate:true});
    if (!image) { $('content').focus(); $('content').select(); }
  }
  function picture(button, replace) {
    const prev = design(), zone = scope, key = target;
    chooseImage(button, path => {
      if (design() !== prev || scope !== zone || pane.hidden || !pane.offsetWidth || (replace && target !== key))
        throw new Error('画布已切换，请重新选择图片。');
      if (replace) save(value(), {extra:{...item(),image:path}});
      else add(path);
    });
  }
  $('add-text').onclick = () => add();
  $('add-image').onclick = e => picture(e.currentTarget,false);
  $('replace').onclick = e => picture(e.currentTarget,true);
  $('delete').onclick = () => save([0,0],{extra:null});
  $('content').oninput = e => save(value(), {extra:{...item(),text:e.target.value},input:e.target});
  $('section').onchange = e => save(value(), {extra:{...item(),section:e.target.value},locate:true});
  $('element').onchange = e => locate(e.target.value || null);
  $('undo').onclick = () => step(false);
  $('redo').onclick = () => step(true);
  $('reset').onclick = () => save(patchPosition([0,0,value()[2]]));
  $('style-reset').onclick = () => save(value().slice(0,2));
  $('copy').onclick = () => {
    clipboard = {style:{...appearance,...value()[2]},text:isText()};
    $('paste').disabled = false;
    status('已复制样式。选中另一项，点「粘贴样式」。');
  };
  $('paste').onclick = () => {
    if (!clipboard) return;
    const style = {...clipboard.style};
    if (!isText() || !clipboard.text) for (const k of ['color','font','bold']) delete style[k];
    save(patchPosition(value(),style));
    status('样式已粘贴，原位置保持不变。');
  };
  $('ink-reset').onclick = () => save(patchPosition(value(),{color:''}));
  $('bold').onclick = () => save(patchPosition(value(),{bold:!value()[2]?.bold}));
  $('font').onchange = e => save(patchPosition(value(),{font:e.target.value}));
  $('color').oninput = e => save(patchPosition(value(),{color:e.target.value}), {input:e.target});
  for (const [i,id] of controls.entries()) {
    const input = $(id);
    input.oninput = () => {
      if (input.value === '' || !input.validity.valid) return;
      const n = input.valueAsNumber;
      save(i < 2 ? value().with(i,n) : patchPosition(value(),{[id]:n}), {input});
    };
    input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
  }
  pane.addEventListener('focusout', e => {
    if (e.target === editing) editing = null;
    if (e.target.type === 'number') display();
  });
  pane.addEventListener('click', e => {
    const name = e.target.closest('[data-nudge]')?.dataset.nudge;
    if (!target || !name) return;
    const xy = value().slice();
    name.split(',').forEach((n,i) => { xy[i] = Math.max(-2000,Math.min(2000,xy[i] + Number(n) * (e.shiftKey ? 10 : 1))); });
    save(xy);
  });
  document.addEventListener('keydown', e => {
    if (pane.hidden || !pane.offsetWidth || document.querySelector('dialog[open]') ||
        !(e.ctrlKey || e.metaKey) || !/^[zy]$/i.test(e.key)) return;
    e.preventDefault();
    step(e.shiftKey || e.key.toLowerCase() === 'y');
  });
  return {open, message, locate};
};
