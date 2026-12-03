import {bowlScene} from './bowls.js';
const $=id=>document.getElementById(id);
export function setupDebug(app){
 const fields=['x','y','scale','rotation','z','opacity','immersion'];
 const current=()=>app.items.find(i=>i.key===$('instance').value);
 function sync(){const item=current(),asset=app.catalog.assets.find(a=>a.id===item?.assetId);for(const f of fields){$(f).value=item?Math.round(item[f]*1000)/1000:'';$(f).disabled=!item||!!asset?.parent&&['x','y','scale','rotation'].includes(f);}$('visible').checked=item?.visible??false;buildAsset();}
 app.updateDebug=()=>{const previous=$('instance').value;$('instance').replaceChildren(...app.items.map(i=>new Option(`${app.catalog.assets.find(a=>a.id===i.assetId).name} #${Number(i.key.split(':')[1])+1}`,i.key)));if(app.items.some(i=>i.key===previous))$('instance').value=previous;sync();};
 const change=patch=>{const item=current();if(!item)return;app.overrides[item.key]={...app.overrides[item.key],...patch};app.refresh();};
 for(const f of fields)$(f).addEventListener('change',()=>{const n=Number($(f).value),unit=['opacity','immersion'].includes(f);if(!$(f).value||!Number.isFinite(n)||Math.abs(n)>10000||(f==='scale'&&(n<.1||n>5))||(unit&&(n<0||n>1))){sync();return;}change({[f]:n});});
 $('visible').onchange=()=>change({visible:$('visible').checked});$('instance').onchange=()=>{sync();app.draw();};
 for(const id of ['showMask','showFront','showPoints'])$(id).onchange=()=>app.draw();$('debug').ontoggle=()=>app.draw();
 app.debugOptions=()=>({mask:$('showMask').checked&&$('debug').open,front:$('showFront').checked&&$('debug').open,points:$('showPoints').checked&&$('debug').open,selected:$('debug').open?$('instance').value:null});
 function numberField(container,title,value,min,max,step,onChange){const label=document.createElement('label');label.textContent=title;const input=document.createElement('input');Object.assign(input,{type:'number',min,max,step,value});input.onchange=()=>{const n=Number(input.value);if(!input.value||!Number.isFinite(n)||n<min||n>max){input.value=value;return;}onChange(n);app.refresh();};label.append(input);container.append(label);}
 function buildAsset(){
  const container=$('assetFields');container.replaceChildren();const item=current();if(!item)return;let a=app.catalog.assets.find(a=>a.id===item.assetId);if(a.parent)a=app.catalog.assets.find(b=>b.id===a.parent);
  for(const[k,title,min,max,step]of [['width','基準幅',1,4096,1],['height','基準高さ',1,4096,1]])numberField(container,title,a.size[k],min,max,step,n=>a.size[k]=n);
  for(const[k,title]of [['x','基準X'],['y','基準Y']])numberField(container,title,a.position[k],-2048,2048,1,n=>a.position[k]=n);
  for(const[k,title,min,max,step]of [['rotation','基準角度',-360,360,1],['order','基準描画順',0,100,1],['opacity','基準透明度',0,1,.05],['immersion','基準沈み込み',0,1,.02]])numberField(container,title,a[k],min,max,step,n=>a[k]=n);
 }
 app.buildSceneControls=()=>{
  const scene=bowlScene(app.catalog,app.state.bowl);
  const geometry=app.catalog.assets.find(a=>a.id===app.state.bowl)?.bowlGeometry;
  $('maskFields').replaceChildren();
  for(const[id,title]of [['soup','汁面'],['food','具材配置・クリップ領域']]){
   const heading=document.createElement('h3');heading.textContent=title;$('maskFields').append(heading);const container=document.createElement('div');container.className='field-grid';$('maskFields').append(container);const r=scene.regions[id];
   const label=document.createElement('label');label.textContent='形状';const select=document.createElement('select');select.append(new Option('楕円','ellipse'),new Option('ベジェ曲線','bezier'));select.value=r.type;select.onchange=()=>{r.type=select.value;app.draw();};label.append(select);container.append(label);
   for(const[k,text,min,max,step]of [['cx','中心X',-2048,2048,1],['cy','中心Y',-2048,2048,1],['rx','横半径',1,2048,1],['ry','縦半径',1,2048,1],['rotation','傾き',-360,360,1],['top','上の曲率（ベジェ）',.1,2,.05],['bottom','下の曲率（ベジェ）',.1,2,.05]])numberField(container,text,r[k],min,max,step,n=>r[k]=n);
  }
  $('frontFields').replaceChildren();const mask=scene.frontMask;
  mask.start.forEach((n,i)=>numberField($('frontFields'),`開始${i?'Y':'X'}`,n,-2048,4096,1,v=>mask.start[i]=v));
  mask.curves.forEach((curve,j)=>curve.forEach((n,i)=>numberField($('frontFields'),`曲線${j+1} ${i<4?'制御点'+(Math.floor(i/2)+1):'終点'}${i%2?'Y':'X'}`,n,-2048,4096,1,v=>curve[i]=v)));
  $('soupFields').replaceChildren();
  for(const[k,title,min,max]of [['brightness','明るさ',.2,2],['saturation','彩度',0,2],['textureStrength','テクスチャの濃さ',0,1],['tintStrength','色味の強さ',0,1],['edgeShade','縁の陰影',0,1]])numberField($('soupFields'),title,app.catalog.soupStyle[k],min,max,.05,n=>app.catalog.soupStyle[k]=n);
  const soup=app.catalog.assets.find(a=>a.id===app.state.soup);$('soupTint').disabled=!soup;$('soupTint').value=soup?.tint||'#d4a249';$('soupTint').onchange=()=>{if(soup){soup.tint=$('soupTint').value;app.draw();}};
  $('layoutFields').replaceChildren();
  for(const[k,title,min,max,step]of [['centerX','中心X',0,1024,1],['centerY','中心Y',0,1024,1],['sparseSpread','1〜3種類の広がり',.2,2,.05],['normalSpread','4〜6種類の広がり',.2,2,.05],['denseSpread','7種類以上の広がり',.2,2,.05],['denseScale','7種類以上の倍率',.5,1.5,.05],['jitter','配置の揺らぎ',0,80,1],['mochiSpacing','餅の間隔',20,250,1]])numberField($('layoutFields'),title,scene.layout[k],min,max,step,n=>{const target=Object.hasOwn(geometry?.layout??{},k)?geometry.layout:app.catalog.layout;target[k]=n;});
 };
 let drag=null;const canvas=$('canvas'),point=e=>{const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*1024/r.width,y:(e.clientY-r.top)*1024/r.height};};
 canvas.addEventListener('pointerdown',e=>{if(!$('debug').open||(e.pointerType==='touch'&&!$('touch-drag').checked))return;const p=point(e);let item=current();if(!app.renderer.hitTest(item?[item]:[],p.x,p.y))item=app.renderer.hitTest(app.items.filter(i=>app.catalog.assets.find(a=>a.id===i.assetId).category!=='bowl'),p.x,p.y);if(!item)return;const a=app.catalog.assets.find(a=>a.id===item.assetId);if(a.parent)item=app.items.find(i=>i.assetId===a.parent);$('instance').value=item.key;drag={id:e.pointerId,key:item.key,dx:p.x-item.x,dy:p.y-item.y};canvas.setPointerCapture(e.pointerId);sync();app.draw();});
 canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const p=point(e);app.overrides[drag.key]={...app.overrides[drag.key],x:Math.round(p.x-drag.dx),y:Math.round(p.y-drag.dy)};app.refresh();});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>drag=null);
 $('reset').onclick=()=>{app.overrides={};app.refresh();app.status('個体の上書きを初期化しました。素材とマスクの基準値は保持しています。');};
 $('resetScene').onclick=async()=>{await app.restoreCatalog();};
}
