const $ = id => document.getElementById(id);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function center(points) {
  const [first, second = first] = points;
  return {x: (first.x + second.x) / 2, y: (first.y + second.y) / 2};
}

export function transformGesture(item, from, to) {
  const start = center(from), end = center(to);
  let scale = item.scale, angle = 0;
  if (from.length === 2 && to.length === 2) {
    const x = from[1].x - from[0].x, y = from[1].y - from[0].y;
    const dx = to[1].x - to[0].x, dy = to[1].y - to[0].y;
    const distance = Math.hypot(x, y), next = Math.hypot(dx, dy);
    if (distance >= 8 && next >= 8) {
      scale = clamp(item.scale * next / distance, .1, 5);
      angle = Math.atan2(x * dy - y * dx, x * dx + y * dy);
    }
  }
  const factor = scale / item.scale, x = item.x - start.x, y = item.y - start.y;
  return {
    x: clamp(end.x + factor * (x * Math.cos(angle) - y * Math.sin(angle)), 0, 1024),
    y: clamp(end.y + factor * (x * Math.sin(angle) + y * Math.cos(angle)), 0, 1024),
    scale,
    rotation: (item.rotation + angle * 180 / Math.PI) % 360
  };
}

export function setupPlatingEditor(app) {
  const canvas = $('canvas');
  const panel = $('plating-tools');
  const select = $('plating-item');
  const undo = $('plating-undo');
  const pointers = new Map();
  let original, selected, gesture;
  let history = [];

  const active = () => !panel.hidden;
  const food = () => {
    const ids = new Set(app.catalog.assets.filter(a => ['mochi', 'ingredient', 'garnish'].includes(a.category)).map(a => a.id));
    return app.items.filter(item => item.visible && item.opacity > 0 && ids.has(item.assetId));
  };
  const current = () => app.items.find(item => item.key === selected);
  const snapshot = () => structuredClone(app.overrides);
  const remember = state => {
    history.push(state);
    if (history.length > 50) history.shift();
    undo.disabled = false;
  };
  function updateButtons() {
    for (const button of panel.querySelectorAll('[data-adjust]')) button.disabled = !selected;
    undo.disabled = !history.length;
    select.value = selected ?? '';
  }
  function choose(key) {
    selected = key || null;
    updateButtons();
    app.draw();
  }
  function refreshOptions() {
    const names = new Map(app.catalog.assets.map(a => [a.id, a.name]));
    select.replaceChildren(new Option('選択なし', ''), ...food().map(item =>
      new Option(`${names.get(item.assetId)} #${Number(item.key.split(':')[1])+1}`,item.key)));
    if (selected && !food().some(item => item.key === selected)) selected = null;
    updateButtons();
  }
  function finishPointerSequence(cancel = false) {
    if (gesture?.changed) {
      if (cancel) {
        app.overrides = gesture.before;
        app.previewPlating();
      } else remember(gesture.before);
    }
    gesture = null;
    const ids = [...pointers.keys()];
    pointers.clear();
    for (const id of ids) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function close(cancel) {
    finishPointerSequence(cancel);
    if (cancel) app.overrides = original;
    original = selected = null;
    history = [];
    panel.hidden = true;
    $('result-actions').hidden = false;
    $('preview-footer').hidden = false;
    $('workspace').classList.remove('direct-editing');
    void app.refresh(cancel ? '盛り付けの変更を取り消しました。' : '盛り付けを反映しました。');
    $('edit-plating').focus({preventScroll: true});
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return {x: (event.clientX - rect.left) * 1024 / rect.width, y: (event.clientY - rect.top) * 1024 / rect.height};
  }
  function rebase() {
    gesture.from = [...pointers.values()];
    gesture.item = {...current()};
    gesture.thresholdPassed = false;
  }
  function apply(patch) {
    app.overrides[selected] = {...app.overrides[selected], ...patch};
    app.previewPlating();
  }

  canvas.addEventListener('pointerdown', event => {
    if (!active() || event.button !== 0 || pointers.size >= 2) return;
    const position = point(event);
    if (!pointers.size) {
      const item = current();
      const candidates = item ? [item] : [];
      const hit = app.renderer.hitTest(candidates,position.x,position.y)
        ?? app.renderer.hitTest(food(),position.x,position.y);
      choose(hit?.key);
      if (!selected) return;
      gesture = {before: snapshot(), changed: false};
    }
    pointers.set(event.pointerId, position);
    canvas.setPointerCapture(event.pointerId);
    rebase();
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, point(event));
    const positions = [...pointers.values()];
    if (positions.length === 2 && Math.hypot(gesture.from[1].x-gesture.from[0].x,gesture.from[1].y-gesture.from[0].y) < 8) {
      rebase();
      return;
    }
    if (!gesture.thresholdPassed) {
      const threshold = 4 * 1024 / canvas.getBoundingClientRect().width;
      if (positions.every((p, i) => Math.hypot(p.x-gesture.from[i].x,p.y-gesture.from[i].y) < threshold)) return;
      gesture.thresholdPassed = true;
    }
    gesture.changed = true;
    apply(transformGesture(gesture.item, gesture.from, positions));
  });
  canvas.addEventListener('pointerup', event => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) rebase();
    else {
      finishPointerSequence();
      refreshOptions();
    }
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => {
      if (pointers.has(event.pointerId)) finishPointerSequence(true);
    });
  }

  select.onchange = () => { finishPointerSequence(); choose(select.value); };
  $('plating-clear').onclick = () => { finishPointerSequence(); choose(null); };
  $('plating-done').onclick = () => close(false);
  $('plating-cancel').onclick = () => close(true);
  undo.onclick = () => {
    finishPointerSequence();
    if (!history.length) return;
    app.overrides = history.pop();
    void app.refresh();
    refreshOptions();
  };
  $('plating-reset').onclick = () => {
    finishPointerSequence();
    const before = snapshot();
    const ids = new Set(app.catalog.assets.filter(a => ['mochi', 'ingredient', 'garnish'].includes(a.category)).map(a => a.id));
    const edited = Object.keys(app.overrides).filter(key => ids.has(key.split(':')[0]));
    if (!edited.length) return;
    remember(before);
    for (const key of edited) delete app.overrides[key];
    void app.refresh();
    refreshOptions();
  };
  panel.addEventListener('click', event => {
    const action = event.target.closest('[data-adjust]')?.dataset.adjust;
    if (!action || !selected) return;
    finishPointerSequence();
    const item = current();
    const before = snapshot();
    if (action === 'forward' || action === 'backward') {
      const items = food();
      const neighbor = items[items.findIndex(i => i.key === selected) + (action === 'forward' ? 1 : -1)];
      if (!neighbor) return;
      apply({z: neighbor.z + (action === 'forward' ? .0001 : -.0001)});
    } else if (action === 'grow' || action === 'shrink') {
      apply({scale: clamp(item.scale * (action === 'grow' ? 1.1 : 1 / 1.1), .1, 5)});
    } else apply({rotation: (item.rotation + (action === 'right' ? 10 : -10)) % 360});
    remember(before);
    refreshOptions();
  });

  return {
    active,
    selection: () => active() ? selected : null,
    open() {
      original = snapshot();
      selected = null;
      history = [];
      panel.hidden = false;
      $('result-actions').hidden = true;
      $('preview-footer').hidden = true;
      $('workspace').classList.add('direct-editing');
      refreshOptions();
      app.draw();
      $('plating-heading').focus({preventScroll: true});
    }
  };
}
