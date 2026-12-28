import {setupSharing,shareText,drawLogo,intentUrl} from './sharing.js';
import {validateCatalog,loadImages,validateSettings} from './assets.js';
import {DEFAULT_STATE,makeLayout} from './layout.js';
import {Renderer} from './renderer.js';
import {bowlOptions,preserveBowlArrangement} from './bowls.js';
import {setupPlatingEditor} from './plating-editor.js';
/* local-only */
import {presetState} from './layout.js';
import {setupDebug} from './debug.js';
/* end-local */
import {resolveQuestions,setupQuestions} from './questions.js';
import {setupDashi,setSeasoning} from './dashi.js';
import {diagnosisAnswers,rankRecipes,renderDiagnosis,setupRegionalList} from './diagnosis.js';
import {setupPostcard} from './postcard.js';
/* local-only */
import {captureSample,setupSamples} from './plating-samples.js';
/* end-local */
const $=id=>document.getElementById(id);
const requestDialog = $('request-dialog');
const requestFood = $('request-food');
$('request-form').href = 'https://docs.google.com/forms/d/e/1FAIpQLSfez-TBWIjiPPmaN8y0jgch-VAgUZWkyAvOkP2ojaWU4u5wBQ/viewform';
function updateRequestLinks(){
  const food = requestFood.value.trim();
  const intro = 'お雑煮に入れたい具材は「'+(food || '　')+'」！';
  $('request-x').href = intentUrl(intro+'\n雑煮ン十色にも追加してほしいです。\n\n#雑煮ン十色 #具材リクエスト');
}
for(const button of document.querySelectorAll('.request-open')){
  button.onclick=()=>{
    requestFood.value=button.id==='ingredient-request' ? $('ingredient-search').value.trim().slice(0,45) : '';
    updateRequestLinks();
    requestDialog.showModal();
  };
}
requestFood.oninput=updateRequestLinks;
const developer = new URLSearchParams(location.search).get('debug') === '1';
$('about-open').onclick=()=>$('about').showModal();
if(developer){
  const commit=new URL(import.meta.url).searchParams.get('v');
  $('revision').textContent=commit ? 'commit '+commit.slice(0,7) : 'ローカル';
  $('revision').hidden=false;
}
for(const el of document.querySelectorAll('#debug,#audit,.seed,#preset')){
  const panel=el.closest('label,details');
  if(panel)panel.hidden=!developer;
}
const startupControls=[...$('workspace').querySelectorAll('button,input,select')];
for(const el of startupControls)el.disabled=true;
const app={state:structuredClone(DEFAULT_STATE),overrides:{},items:[],renderer:new Renderer($('canvas')),
 status(message){$('status').textContent=message;},
 missingAssets(items=this.items, catalog=this.catalog, images=this.images){
  const visibleIds=new Set(items.filter(item=>item.visible).map(item=>item.assetId));
  return catalog.assets.filter(asset=>visibleIds.has(asset.id)&&
    (!images.has(asset.id)||(asset.parent&&!images.has(asset.parent)))).map(asset=>asset.name);
 },
 draw(){
  this.renderer.draw(this.catalog,this.images,this.items,this.state,
    plating.active()?{selected:plating.selection(),editing:true,liftSelection:plating.liftSelection()}:this.debugOptions?.());
  if(!plating.active())previewLogo();
 },
 persistSample(){samples?.persist(true);},
 previewPlating(){this.items=makeLayout(this.catalog,this.state,this.overrides);this.draw();samples?.persist();},
 async refresh(message){
  const {catalog,images}=this;
  const items=this.items=makeLayout(catalog,this.state,this.overrides);
  this.updateDebug?.();
  $('editor-kinako-choice').hidden=!this.state.effects.includes('kinako');
  $('editor-kinako-side').checked=Boolean(this.state.kinakoSide);
  const garnishes=this.state.effects.filter(id=>catalog.assets.some(a=>a.id===id&&a.category==='garnish')).length;
  $('summary').textContent=`具材 ${this.state.ingredients.length+garnishes}種類 ・ お餅 ${this.state.count}個`;
  if(this.missingAssets().length){
   sharing.setPending(true);
   this.waitingForImages=true;
   this.status('選んだ素材を読み込んでいます…');
   await loadImages(catalog,requiredImages(items,catalog),images);
   if(this.items!==items)return;
   const missing=this.missingAssets();
   message=missing.length?`読み込めない素材があります（${missing.join('、')}）。`:(message??'');
   sharing.setPending(missing.length>0);
  }else sharing.setPending(false);
  if(this.waitingForImages&&message===undefined)message='';
  this.waitingForImages=false;
  this.draw();
  if(message!==undefined)this.status(message);
 },
/* local-only */
 restoreCatalog(){sceneRevision++;this.catalog=structuredClone(this.initialCatalog);this.images=initialImages;this.overrides={};this.state=presetState('C',this.catalog);controls();$('preset').value='C';this.buildSceneControls();void this.refresh('起動時の素材定義・配置・選択状態へ戻しました。');}
/* end-local */
};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function custom(){ if($('preset'))$('preset').value='custom'; }
function controls(){
 for(const[id,category]of [['bowl','bowl'],['soup','soup'],['mochi','mochi']]){
  const options=app.catalog.assets.filter(a=>a.category===category&&!a.parent&&!a.variantOf).map(a=>{const o=new Option(a.name,a.id);return o;});
  if(id==='soup'){
    options.unshift(new Option('なし（空のお椀）',''));
    if(!sampleMode){
      const legacy=options.find(o=>o.value==='soup_chicken');
      if(legacy && app.state.soup!=='soup_chicken')options.splice(options.indexOf(legacy),1);
      options.push(new Option('その他・不明（すまし汁の画像）','soup_unknown'));
    }
  }
  $(id).replaceChildren(...options);
 }
 $('mochiCooking').replaceChildren(...activeQuestions.find(q=>q.id==='mochiCooking').options.map(o=>new Option(o.label,o.value)));
 $('mochiCooking').value=app.state.mochiCooking??'grilled';
 for(const id of ['bowl','soup','mochi','size','count','seed'])if($(id))$(id).value=app.state[id];
 $('ingredients').replaceChildren();
 for(const a of app.catalog.assets.filter(a=>a.category==='ingredient'&&!a.selection?.hidden)){
  const row=document.createElement('div');row.className='ingredient';const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=app.state.ingredients.includes(a.id);
  check.onchange=()=>{app.state.ingredients=check.checked?[...app.state.ingredients,a.id]:app.state.ingredients.filter(id=>id!==a.id);custom();app.refresh();};label.append(check,document.createTextNode(a.name));
  const count=document.createElement('input');Object.assign(count,{type:'number',min:1,max:12,step:1,value:app.state.counts[a.id]??a.defaultCount});count.setAttribute('aria-label',`${a.name}の表示単位`);
  count.onchange=()=>{const n=Number(count.value);if(!Number.isInteger(n)||n<1||n>12){count.value=app.state.counts[a.id]??a.defaultCount;return;}app.state.counts[a.id]=n;custom();app.refresh();};row.append(label,count);$('ingredients').append(row);
 }
 $('editor-kinako-choice').hidden=!app.state.effects.includes('kinako');
 $('editor-kinako-side').checked=Boolean(app.state.kinakoSide);
 $('editor-kinako-side').onchange=()=>{
  app.state.kinakoSide=$('editor-kinako-side').checked;
  delete app.overrides['kinako:0'];
  custom();app.refresh();
 };
 $('effects').replaceChildren();
 for(const a of app.catalog.assets.filter(a=>['effect','garnish'].includes(a.category))){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=app.state.effects.includes(a.id);input.onchange=()=>{app.state.effects=input.checked?[...app.state.effects,a.id]:app.state.effects.filter(id=>id!==a.id);if(app.overrides[`${a.id}:0`])delete app.overrides[`${a.id}:0`].visible;custom();app.refresh();};label.append(input,document.createTextNode(' '+a.name));$('effects').append(label);}
}
for(const id of ['soup','mochi','mochiCooking','size','count','seed'])if($(id))$(id).onchange=()=>{let value=$(id).value;if(['count','seed'].includes(id)){value=Number(value);if(!$(id).value||!Number.isInteger(value)||value<0||value>(id==='count'?3:4294967295)){$(id).value=app.state[id];return;}}app.state[id]=id==='soup' && value==='soup_unknown'?'soup_sumashi':value;custom();app.buildSceneControls?.();app.refresh();};
/* local-only */
$('preset').onchange=()=>{app.state=presetState($('preset').value,app.catalog);app.overrides={};controls();app.buildSceneControls?.();void app.refresh('プリセットを適用しました。個体上書きはリセットし、素材・マスクの基準値を維持しています。');};
$('export').onclick=()=>download(new Blob([JSON.stringify({format:'zounin-toiro/0.3',catalog:app.catalog,state:app.state,overrides:app.overrides},null,2)],{type:'application/json'}),'zounin-toiro-v03-settings.json');
/* end-local */
function requiredImages(items,catalog){
 const ids=new Set(items.filter(item=>item.visible).map(item=>item.assetId));
 for(const asset of catalog.assets)if(ids.has(asset.id)&&asset.parent)ids.add(asset.parent);
 return ids;
}
let sceneRevision=0;
/* local-only */
let importBusy=false;
$('import').onchange=async e=>{if(importBusy)return;try{const file=e.target.files[0];if(!file)return;importBusy=true;const revision=++sceneRevision;const data=validateSettings(JSON.parse(await file.text()));if(revision!==sceneRevision)return;app.catalog=data.catalog;app.state=data.state;app.overrides=data.overrides;app.images=new Map();controls();custom();app.buildSceneControls?.();await app.refresh('設定を読み込みました。');}catch(error){app.status(`読み込めませんでした：${error.message}`);}finally{importBusy=false;e.target.value='';}};
/* end-local */
function saveCanvas(canvas,name,status=message=>app.status(message)){canvas.toBlob(blob=>{if(blob){download(blob,name);status(`${canvas.width} × ${canvas.height}pxのPNGを保存しました。`);}else status('PNGの作成に失敗しました。');},'image/png');}
let diagnosis={},sampleMode=false;
const logoLayer=$('bowl-logo');
const sharing=setupSharing({
  root:$('bowl-share'),save:$('png'),filename:'zounin-toiro.png',
  output:bowlOutput,text:()=>shareText(diagnosis),saveCanvas,onLogo:previewLogo
});
function previewLogo(){
  const ctx=logoLayer.getContext('2d');
  ctx.clearRect(0,0,1024,1024);
  if(!sharing.branded())return;
  // Search the paper margins if a hand-placed item occupies the usual corner.
  const points=[[892,962],[132,962],[892,62],[132,62],[512,962],[512,62]];
  const [x,y]=points.find(([x,y])=>{
    const data=app.renderer.ctx.getImageData(x-96,y-26,192,52).data;
    for(let i=0;i<data.length;i+=4)if(data[i]!==247||data[i+1]!==242||data[i+2]!==231)return false;
    return true;
  })??points[0];
  drawLogo(ctx,{x,y});
}
function bowlOutput(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  new Renderer(canvas).draw(app.catalog,app.images,app.items,app.state);
  if(sharing.branded())canvas.getContext('2d').drawImage(logoLayer,0,0);
  return canvas;
}
setupPostcard(() => {
 if(app.missingAssets().length)throw Error('素材が読み込まれてからお試しください。');
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=1024;
 new Renderer(canvas).draw(app.catalog,app.images,app.items,app.state,{transparentBackground:true});
 return canvas;
},saveCanvas,()=>sampleMode);
/* local-only */
$('frontPng').onclick=()=>{try{saveCanvas(app.renderer.exportFront(app.catalog,app.images,app.state.bowl),`${app.state.bowl}_front.png`);}catch(e){app.status(e.message);}};
async function showAudit(){try{const r=await fetch('data/asset-inspection.json');if(!r.ok)throw Error();const rows=await r.json();$('audit').replaceChildren();for(const row of rows){const div=document.createElement('div');div.className='audit-row';const title=document.createElement('strong');title.textContent=row.path;const total=row.size[0]*row.size[1],corners=row.corners.map(v=>v[3]);const stats=document.createElement('span');stats.textContent=`${row.mode} / ${row.size.join(' × ')} / 透明 ${(row.alpha.zero/total*100).toFixed(1)}% ・ 半透明 ${(row.alpha.partial/total*100).toFixed(1)}% ・ 不透明 ${(row.alpha.opaque/total*100).toFixed(1)}% / α ${row.alpha.min}〜${row.alpha.max} / 四隅α ${corners.join(', ')} / 外側余白 ${(row.marginFraction*100).toFixed(1)}%`;div.append(title,stats);const note=document.createElement('p');note.className=row.warnings.length?'audit-warning':'hint';note.textContent=row.texture?'不透明の水彩テクスチャとして登録。':row.warnings.length?row.warnings.join(' / '):'透明領域あり。輪郭品質は合成画像で確認。';div.append(note);$('audit').append(div);}}catch{$('audit').textContent='検査レポートを取得できませんでした。';}}
/* end-local */
function setEditor(open){
  $('editor').hidden=!open;
  $('advanced-editor').setAttribute('aria-expanded',open);
  $('advanced-editor').textContent=open?'詳細カスタマイズを閉じる':'詳細カスタマイズ';
  $('workspace').classList.toggle('editing',open);
  if(!open) {
    if($('debug'))$('debug').open=false;
    app.draw();
  }
}

const plating=setupPlatingEditor(app);
let questionFlow;
let samples;
let diagnosisData;
let diagnosisRevision=0;
const diagnosisPanel=$('diagnosis');
$('advanced-editor').onclick=()=>setEditor($('editor').hidden);
$('edit-plating').onclick=()=>{
  $('workspace').classList.remove('result-reveal');
  sceneRevision++;
  setEditor(false);
  plating.open();
};

function resetBowl(){
  samples?.leave();
  sceneRevision++;
  setEditor(false);
  app.items=[];
  $('postcard-form').reset();
  diagnosisRevision++;
  diagnosisPanel.hidden=true;
  diagnosisPanel.replaceChildren();
  app.overrides={};
  app.state=structuredClone(DEFAULT_STATE);
  app.waitingForImages=false;
  for(const id of ['showMask','showFront','showPoints','touch-drag'])if($(id))$(id).checked=false;
  app.renderer.ctx.clearRect(0,0,1024,1024);
  app.status('');
}

async function changeBowl(id){
  if(id===app.state.bowl)return;
  const revision=++sceneRevision;
  const {catalog,images}=app;
  if(!bowlOptions(catalog).some(asset=>asset.id===id))throw Error('お椀が見つかりません。');
  const needed=new Set(catalog.assets.filter(asset=>asset.id===id||asset.parent===id).map(a=>a.id));
  const {missing}=await loadImages(catalog,needed,images);
  if(revision!==sceneRevision)return;
  if(missing.length)throw Error(`読み込めない素材があります（${missing.join('、')}）。`);
  const overrides=preserveBowlArrangement(catalog,app.state.bowl,id,app.items,app.overrides);
  app.state={...app.state,bowl:id};
  app.overrides=overrides;
  questionFlow.setBowl(id);
  $('bowl').value=id;
  custom();
  app.buildSceneControls?.();
  await app.refresh('お椀を変更しました。');
}

$('bowl').onchange=async()=>{
  try{await changeBowl($('bowl').value);}
  catch(error){$('bowl').value=app.state.bowl;app.status(error.message);}
};

const bowlDialog=$('bowl-dialog');
const bowlFieldset=$('bowl-options');
const bowlApply=$('bowl-apply');
const bowlCancel=$('bowl-cancel');
$('change-bowl').onclick=()=>{
  $('bowl-status').textContent='';
  const choices=bowlOptions(app.catalog);
  bowlFieldset.replaceChildren(...choices.map(asset=>{
    const label=document.createElement('label');
    const input=document.createElement('input');
    Object.assign(input,{type:'radio',name:'bowl-choice',value:asset.id,checked:asset.id===app.state.bowl});
    const img=document.createElement('img');
    Object.assign(img,{alt:'',src:asset.thumbnail??asset.path,loading:'lazy',decoding:'async'});
    label.append(input,img,document.createTextNode(asset.name));
    return label;
  }));
  bowlApply.disabled=true;
  if(choices.length===1)$('bowl-status').textContent='現在選べるお椀は1種類です。';
  bowlDialog.showModal();
};
bowlFieldset.onchange=()=>{bowlApply.disabled=bowlFieldset.querySelector(':checked')?.value===app.state.bowl;};
bowlCancel.onclick=()=>bowlDialog.close();
bowlDialog.addEventListener('cancel',event=>{if(bowlFieldset.disabled)event.preventDefault();});
$('bowl-form').onsubmit=async event=>{
  event.preventDefault();
  const id=bowlFieldset.querySelector(':checked')?.value;
  if(!id||bowlApply.disabled)return;
  bowlFieldset.disabled=bowlApply.disabled=bowlCancel.disabled=true;
  $('bowl-status').textContent='お椀の素材を読み込んでいます…';
  try{
    await changeBowl(id);
    bowlDialog.close();
  }catch(error){
    $('bowl-status').textContent=error.message;
  }finally{
    bowlFieldset.disabled=bowlApply.disabled=bowlCancel.disabled=false;
  }
};

async function readData(path){
  const response=await fetch(path+new URL(import.meta.url).search);
  if(!response.ok)throw Error(`${path} を取得できません`);
  return response.json();
}

const initialImages=new Map();
let editorReady=false;
async function generate(state,answers,settings){
  if(answers)samples?.leave();
  const catalog=structuredClone(settings?.catalog??app.initialCatalog);
  const overrides=structuredClone(settings?.overrides??{});
  validateSettings({format:'zounin-toiro/0.3',catalog,state,overrides});
  const items=makeLayout(catalog,state,overrides);
  sceneRevision++;
  if(!settings)await loadImages(catalog,requiredImages(items,catalog),initialImages);
  const sceneImages=settings?await loadImages(catalog,requiredImages(items,catalog)).then(result=>result.images):initialImages;
  const missing=app.missingAssets(items,catalog,sceneImages);
  if(missing.length){
    throw Error(`読み込めない素材があります（${missing.join('、')}）。`);
  }

  sampleMode=Boolean(settings);
  sharing.enableLogo(!sampleMode);
  diagnosis={};
  sharing.reset();
  app.catalog=catalog;
  app.images=sceneImages;
  app.state=state;
  app.overrides=overrides;
  if(!editorReady){
    for(const el of startupControls)el.disabled=false;
/* local-only */
    if(developer){ setupDebug(app); showAudit(); }
/* end-local */
    editorReady=true;
  }
  controls();
  custom();
  app.buildSceneControls?.();
  await app.refresh();
  setEditor(false);
  app.status('');
  currentAnswers=answers && new Map(answers);
  syncEditorDashi(currentAnswers);
  if(currentAnswers?.get('soup')?.[0]==='soup_unknown')$('soup').value='soup_unknown';
  updateDiagnosis(currentAnswers);
}

let currentAnswers;
const syncEditorDashi=setupDashi($('soup').closest('.row'),updateDiagnosis);
syncEditorDashi(null);
function updateDiagnosis(answers){
  const revision=++diagnosisRevision;
  diagnosisPanel.hidden=true;
  if(!answers)return;
  void diagnosisData.then(data=>{
    if(revision!==diagnosisRevision)return;
    if(!data){renderDiagnosis(diagnosisPanel,[]);return;}
    const {questions,survey,config}=data;
    const results=rankRecipes(diagnosisAnswers(questions,answers,config),survey,config);
    const best=results[0];
    diagnosis={best,original:config.messages.find(m=>best?.percent>=m.min)?.original};
    sharing.refresh();
    renderDiagnosis(diagnosisPanel,results,config);
  }).catch(()=>{
    if(revision===diagnosisRevision)renderDiagnosis(diagnosisPanel,[]);
  });
}

// Preserve skipped groups and the chosen sheep shape when other answers change.
$('editor').addEventListener('change',event=>{
  if(!currentAnswers || sampleMode)return;
  const {id}=event.target;
  const {ingredients,effects,count,mochi,soup}=app.state;
  if(id==='soup'){
    setSeasoning(currentAnswers,event.target.value);
    syncEditorDashi(currentAnswers);
  }
  else if(id==='mochi'||id==='count'||id==='mochiCooking'){
    if(!count)currentAnswers.set('without-mochi',[]);
    else currentAnswers.delete('without-mochi');
    if(id==='mochi'||!currentAnswers.has('mochi'))currentAnswers.set('mochi',[mochi]);
    currentAnswers.set('mochiCooking',[app.state.mochiCooking]);
  }else if(event.target.closest('#ingredients,#effects')){
    const selected=new Set([...ingredients,...effects]);
    for(const q of activeQuestions.filter(q=>q.multiple)){
      const values=q.options.map(o=>o.value).filter(value=>selected.has(value));
      if(values.length || currentAnswers.get(q.id))currentAnswers.set(q.id,values);
    }
  }else return;
  updateDiagnosis(currentAnswers);
});

let activeQuestions;
async function start(){
  try{
    const [catalog,definitions]=await Promise.all([
      readData('data/assets.json'),
      readData('data/questions.json')
    ]);
    app.initialCatalog=validateCatalog(catalog);
    const questions=resolveQuestions(definitions,app.initialCatalog);
    activeQuestions=questions;
    diagnosisData=Promise.all([readData('data/regional-recipes.json'),readData('data/diagnosis-config.json')])
      .then(([survey,config])=>({survey,config,questions})).catch(()=>null);
    void diagnosisData.then(data=>{if(data)setupRegionalList(data.survey,data.config);});
    questionFlow=setupQuestions(questions,generate,resetBowl);
    $('begin').disabled=false;
    $('title-status').textContent='';
/* local-only */
    if(developer){
      void setupSamples({
        catalog:app.initialCatalog,
        show:async settings=>{
          await generate(structuredClone(settings.state),null,settings);
          for(const id of ['title-screen','question-screen','cooking-screen','postcard-screen'])$(id).hidden=true;
          $('workspace').hidden=false;
          $('edit-plating').focus({preventScroll:true});
          window.scrollTo(0,0);
        },
        snapshot:()=>captureSample(app.catalog,app.state,app.items),
        render:async settings=>{
          const items=makeLayout(settings.catalog,settings.state,settings.overrides);
          const {images}=await loadImages(settings.catalog,requiredImages(items,settings.catalog));
          if(app.missingAssets(items,settings.catalog,images).length)throw Error('PNG用の素材を読み込めませんでした。');
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=1024;
          new Renderer(canvas).draw(settings.catalog,images,items,settings.state);
          return canvas;
        },
        download,editing:plating.active,finishEditing:()=>$('plating-done').click()
      }).then(controller=>{samples=controller;}).catch(error=>{$('sample-status').textContent=error.message;});
    }
/* end-local */
  }catch(error){
    $('title-status').textContent='読み込めませんでした。通信環境を確認して、もう一度ページを開いてください。';
  }
}

start();
