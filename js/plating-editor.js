import {bowlScene} from './bowls.js';
import {isFood} from './renderer.js';

const $ = id => document.getElementById(id);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function center(points) {
  const [first, second = first] = points;
  return {x: (first.x + second.x) / 2, y: (first.y + second.y) / 2};
}

export function canvasPoint(rect,clientX,clientY) {
  return {x:(clientX-rect.left)*1024/rect.width,y:(clientY-rect.top)*1024/rect.height};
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
    x: clamp(end.x + factor * (x * Math.cos(angle) - y * Math.sin(angle)), 24, 1000),
    y: clamp(end.y + factor * (x * Math.sin(angle) + y * Math.cos(angle)), 24, 1000),
    scale,
    rotation: (item.rotation + angle * 180 / Math.PI) % 360
  };
}

export function setupPlatingEditor(app) {
  const canvas = $('canvas');
  const stage = canvas.parentElement;
  const panButton = $('view-pan');
  let view, pan, panning = false;
  const panel = $('plating-tools');
  const select = $('plating-item');
  const order = $('plating-order');
  let lift = true;
  const undo = $('plating-undo');
  const pointers = new Map();
  let original, selected, gesture;
  let history = [];

  const active = () => !panel.hidden;
  const food = () => {
    const ids = new Set(app.catalog.assets.filter(a => isFood(a)).map(a => a.id));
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
    for(const button of order.querySelectorAll('[data-food]'))button.setAttribute('aria-pressed',String(button.dataset.food===selected));
  }
  function choose(key) {
    selected = key || null;
    lift = true;
    updateButtons();
    app.draw();
  }
  function refreshOptions() {
    const names = new Map(app.catalog.assets.map(a => [a.id, a.name]));
    select.replaceChildren(new Option('選択なし', ''), ...food().map(item =>
      new Option(`${names.get(item.assetId)} #${Number(item.key.split(':')[1])+1}`,item.key)));
    const layers = food().reverse();
    order.replaceChildren(...layers.map((item,index)=>{
      const name = names.get(item.assetId) + " #" + (Number(item.key.split(":")[1])+1);
      const row=document.createElement('li');
      const label=document.createElement('button');
      label.type='button';label.dataset.food=item.key;label.textContent=name;
      label.onclick=()=>focusFood(item.key);
      row.append(label);
      for(const [direction,text,disabled] of [[1,'↑',index===0],[-1,'↓',index===layers.length-1]]){
        const move=document.createElement('button');
        move.type='button';move.textContent=text;move.disabled=disabled;move.dataset.direction=direction;
        move.setAttribute('aria-label',name+(direction>0?'を手前へ':'を奥へ'));
        move.onclick=()=>{
          moveLayer(item.key,direction);
          const buttons=[...order.querySelectorAll('[data-food]')];
          const next=buttons.find(button=>button.dataset.food===item.key);
          const control=next.parentElement.querySelector('[data-direction="'+direction+'"]');
          (control.disabled?next:control).focus({preventScroll:true});
        };
        row.append(move);
      }
      return row;
    }));
    $('plating-empty').hidden=layers.length>0;
    if (selected && !layers.some(item => item.key === selected)) selected = null;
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
    if(pan)ids.push(pan.id);
    pan=null;
    pointers.clear();
    for (const id of ids) if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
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
    canvas.style.removeProperty('transform');
    setPan(false);
    void app.refresh(cancel ? '盛り付けの変更を取り消しました。' : '盛り付けを反映しました。');
    app.persistSample?.();
    $('edit-plating').focus({preventScroll: true});
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return canvasPoint(rect,event.clientX,event.clientY);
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

  stage.addEventListener('pointerdown', event => {
    if (!active() || (event.pointerType==='mouse' && event.button!==0) || pan || pointers.size >= 2) return;
    const position = point(event);
    if (!pointers.size) {
      const item = current();
      const candidates = item ? [item] : [];
      const items=food();
      const padding=12*1024/canvas.getBoundingClientRect().width;
      const hit = app.renderer.hitTest(candidates,position.x,position.y)
        ?? app.renderer.hitTest(items,position.x,position.y)
        ?? app.renderer.hitTest(items,position.x,position.y,padding);
      if(!hit&&panning){
        pan={id:event.pointerId,x:event.clientX,y:event.clientY};
        stage.setPointerCapture(event.pointerId);
        return;
      }
      setPan(false);
      choose(hit?.key);
      if (!selected) return;
      gesture = {before: snapshot(), changed: false};
    }
    pointers.set(event.pointerId, position);
    stage.setPointerCapture(event.pointerId);
    rebase();
  });
  stage.addEventListener('pointermove', event => {
    if(pan?.id===event.pointerId){
      view.x-=(event.clientX-pan.x)/view.scale;view.y-=(event.clientY-pan.y)/view.scale;
      pan.x=event.clientX;pan.y=event.clientY;
      drawView();return;
    }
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
  stage.addEventListener('pointerup', event => {
    if(pan?.id===event.pointerId){pan=null;setPan(false);}
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) rebase();
    else {
      finishPointerSequence();
      refreshOptions();
    }
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    stage.addEventListener(name, event => {
      if(pan?.id===event.pointerId){pan=null;setPan(false);}
      if (pointers.has(event.pointerId)) finishPointerSequence(true);
    });
  }

  function drawView(){
    view.x=clamp(view.x,0,1024);view.y=clamp(view.y,0,1024);
    const x=stage.clientWidth/2-view.x*view.scale;
    const y=stage.clientHeight/2-view.y*view.scale;
    canvas.style.transform=`translate(${x}px,${y}px) scale(${view.scale})`;
  }
  function fitScale(){
    return Math.min(stage.clientWidth,stage.clientHeight)/1024;
  }
  function fit(full){
    finishPointerSequence();
    const region=bowlScene(app.catalog,app.state.bowl).regions.food;
    view=full?{x:512,y:512,scale:fitScale()}:
      {x:region.cx,y:region.cy,scale:Math.min(stage.clientWidth/(region.rx*2+24),stage.clientHeight/(region.ry*2+48))};
    drawView();
  }
  function zoom(factor){
    finishPointerSequence();
    view.scale=clamp(view.scale*factor,fitScale()*.8,fitScale()*5);
    drawView();
  }
  function setPan(enabled){
    panning=enabled;
    panButton.setAttribute('aria-pressed',String(enabled));
    stage.classList.toggle('panning',enabled);
  }
  $('view-zoom-in').onclick=()=>zoom(1.25);
  $('view-zoom-out').onclick=()=>zoom(.8);
  $('view-fit').onclick=()=>{setPan(false);fit(true);};
  panButton.onclick=()=>{finishPointerSequence();setPan(!panning);};
  window.addEventListener('resize',()=>{if(active()){finishPointerSequence(true);drawView();}});

  select.onchange = () => focusFood(select.value);
  function focusFood(key) {
    finishPointerSequence();
    setPan(false);
    choose(key);
    const item=current();
    if(item){
      const rect=stage.getBoundingClientRect(), scene=canvas.getBoundingClientRect();
      const x=scene.left+item.x*view.scale,y=scene.top+item.y*view.scale;
      if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom){view.x=item.x;view.y=item.y;drawView();}
    }
  }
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
    const ids = new Set(app.catalog.assets.filter(a => isFood(a)).map(a => a.id));
    const edited = Object.keys(app.overrides).filter(key => ids.has(key.split(':')[0]));
    if (!edited.length) return;
    remember(before);
    for (const key of edited) delete app.overrides[key];
    void app.refresh();
    refreshOptions();
  };
  function moveLayer(key,direction){
    finishPointerSequence();
    const items=food();
    const index=items.findIndex(item=>item.key===key);
    const neighbor=items[index+direction];
    if(index<0||!neighbor)return;
    remember(snapshot());
    selected=key;
    lift=false;
    const levels=items.map(item=>item.z);
    const step=direction>0?1:-1;
    [items[index],items[index+step]]=[items[index+step],items[index]];
    for(let i=0;i<items.length;i++){
      const z=i===0?levels[i]:Math.max(levels[i],levels[i-1]+.00001);
      levels[i]=z;
      if(z!==items[i].z)app.overrides[items[i].key]={...app.overrides[items[i].key],z};
    }
    app.previewPlating();
    refreshOptions();
  }
  panel.addEventListener('click', event => {
    const action = event.target.closest('[data-adjust]')?.dataset.adjust;
    if (!action || !selected) return;
    finishPointerSequence();
    const item = current();
    const before = snapshot();
    if (action === 'forward' || action === 'backward') {
      moveLayer(selected,action === 'forward' ? 1 : -1);
      return;
    } else if (action === 'grow' || action === 'shrink') {
      apply({scale: clamp(item.scale * (action === 'grow' ? 1.1 : 1 / 1.1), .1, 5)});
    } else apply({rotation: (item.rotation + (action === 'right' ? 10 : -10)) % 360});
    remember(before);
    refreshOptions();
  });

  return {
    active,
    selection: () => active() ? selected : null,
    liftSelection: () => lift,
    open() {
      original = snapshot();
      selected = null;
      history = [];
      panel.hidden = false;
      panel.scrollTop = 0;
      $('result-actions').hidden = true;
      $('preview-footer').hidden = true;
      $('workspace').classList.add('direct-editing');
      fit(false);
      refreshOptions();
      app.draw();
      $('plating-heading').focus({preventScroll: true});
    }
  };
}
