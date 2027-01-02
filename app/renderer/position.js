/* 拖动期间只刷新坐标。松手后记录一次修改，沿用草稿的自动保存和备份。 */
window.createPositionEditor = ({ read, send, markDirty, mobile }) => {
  const { layoutKey, validTarget, validPosition } = window.BlogDesign;
  const $ = id => document.getElementById('place-' + id);
  const history = new WeakMap();
  let target, scope, undo, redo;
  const offsets = () => read().design.offsets[scope] || {};
  const value = () => offsets()[target] || [0,0];

  function display([x,y] = value()) {
    $('element').value = target || '';
    $('x').value = target ? x : '';
    $('y').value = target ? y : '';
    $('coordinates').disabled = !target;
    $('reset').disabled = !target || !(x || y);
    $('undo').disabled = !undo.length;
    $('redo').disabled = !redo.length;
    $('area').textContent = mobile() ? '手机' : '电脑';
  }

  function open() {
    const design = read().design;
    scope = layoutKey(design, mobile());
    if (!history.has(design)) history.set(design, {});
    const stacks = history.get(design);
    ({ undo, redo } = stacks[scope] ??= {undo:[], redo:[]});
    target = null;
    display();
    send({arrange:true, place:null});
  }

  function save(xy, {record=true, echo=true, typing=false} = {}) {
    if (!target || !validPosition(xy)) return;
    const before = value();
    if (before[0] === xy[0] && before[1] === xy[1]) return;
    if (record) {
      undo.push({key:target, before, after:xy});
      if (undo.length > 100) undo.shift();
      redo.length = 0;
    }
    const all = read().design.offsets;
    if (xy[0] || xy[1]) (all[scope] ??= {})[target] = xy;
    else if (all[scope]) {
      delete all[scope][target];
      if (!Object.keys(all[scope]).length) delete all[scope];
    }
    if (echo) send({place:target, xy});
    if (!typing) display();
    else {
      $('reset').disabled = !(xy[0] || xy[1]);
      $('undo').disabled = false;
      $('redo').disabled = true;
    }
    markDirty();
  }

  function step(forward) {
    const change = (forward ? redo : undo).pop();
    if (!change) return;
    (forward ? undo : redo).push(change);
    target = change.key;
    save(forward ? change.after : change.before, {record:false});
  }

  function message({type, key, xy, items, redo:forward}) {
    if (type === 'historyPlace') return step(forward);
    if (type === 'placeList') {
      $('element').replaceChildren(new Option('在画布点选，或从列表选择', ''),
        ...items.filter(i => validTarget(i.key)).map(i => new Option(i.label, i.key)));
      return display();
    }
    if (type === 'selectPlace' && key === null) { target = null; return display(); }
    if (!validTarget(key) || !validPosition(xy)) return;
    if (type === 'selectPlace') target = key;
    if (key !== target) return;
    if (type === 'commitPlace') save(xy, {echo:false});
    else display(xy);
  }

  const pane = $('panel');
  $('element').onchange = e => {
    target = e.target.value || null;
    send({place:target, xy:value(), locate:true});
    display();
  };
  $('undo').onclick = () => step(false);
  $('redo').onclick = () => step(true);
  $('reset').onclick = () => save([0,0]);
  for (const [i, input] of [$('x'),$('y')].entries()) {
    input.oninput = () => {
      if (input.value === '' || !input.validity.valid) return;
      save(value().with(i, input.valueAsNumber), {typing:true});
    };
    input.onblur = () => display();
    input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
  }
  pane.addEventListener('click', e => {
    const name = e.target.closest('[data-nudge]')?.dataset.nudge;
    if (!target || !name) return;
    const [x,y] = name.split(',').map(Number);
    const amount = e.shiftKey ? 10 : 1;
    save(value().map((n,i) => Math.max(-2000,Math.min(2000,n + [x,y][i] * amount))));
  });
  document.addEventListener('keydown', e => {
    if (pane.hidden || !pane.offsetWidth || !(e.ctrlKey || e.metaKey) || !/^[zy]$/i.test(e.key)) return;
    e.preventDefault();
    step(e.shiftKey || e.key.toLowerCase() === 'y');
  });
  return {open, message, locate(key) {
    target = key;
    send({place:target, xy:value(), locate:true});
    display();
  }};
};
