import {validateSettings} from './assets.js';
import {samplePresets,sampleState} from './sample-presets.js';
import {makeZip} from './sample-zip.js';

const FORMAT='zounin-toiro/plating-sample/1';
const KEYS=['x','y','scale','rotation','z','immersion','opacity','visible'];
export function captureSample(catalog,state,items){
 const overrides=Object.fromEntries(items.map(item=>[item.key,Object.fromEntries(
  KEYS.filter(key=>item[key]!==undefined).map(key=>[key,item[key]])
 )]));
 const foodIds=new Set(catalog.assets.filter(a=>a.category==='ingredient'||a.category==='garnish').map(a=>a.id));
 const ingredientCounts={};
 for(const item of items)if(item.visible&&foodIds.has(item.assetId))
  ingredientCounts[item.assetId]=(ingredientCounts[item.assetId]??0)+1;
 return structuredClone({format:'zounin-toiro/0.3',catalog,state,overrides,instances:items,ingredientCounts});
}

export function validateSample(sample){
 if(sample?.format!==FORMAT || !samplePresets.some(p=>p.id===sample.preset?.id))
  throw Error('対応するお手本JSONを選んでください。');
 for(const step of ['auto','manual'])validateSettings(sample[step]);
 if(sample.catalogVersion!==sample.manual.catalog.version)throw Error('素材カタログのバージョンが一致しません。');
 return sample;
}

// Old samples embed their own catalog. Upgrade only the stock lacquer rim
// on a working copy, leaving saved PNGs and user placements untouched.
export function resumeSample(sample,catalog){
 const geometry=catalog.assets.find(a=>a.id==='bowl_shu_urushi')?.bowlGeometry;
 const draft=structuredClone(sample);
 if(!geometry?.innerRim)return draft;
 for(const step of [draft.auto,draft.manual]){
  const old=step.catalog.assets.find(a=>a.id==='bowl_shu_urushi')?.bowlGeometry;
  if(!old||old.innerRim)continue;
  old.innerRim=structuredClone(geometry.innerRim);
  if(old.regions?.soup?.bottom===.78)old.regions.soup.bottom=geometry.regions.soup.bottom;
 }
 return draft;
}

// Rebuild only images whose active bowl was migrated. Keep the original
// blobs for unaffected bowls and serialize the same settings used to render.
export async function sampleFiles(saved,catalog,renderPng){
 const sample=resumeSample(saved.sample,catalog);
 const prefix='sample_'+sample.preset.id;
 const files=[];
 for(const key of ['auto','manual']){
  const step=sample[key];
  const rim=settings=>settings.catalog.assets.find(a=>a.id===step.state.bowl)?.bowlGeometry?.innerRim;
  const changed=!rim(saved.sample[key])&&rim(step);
  files.push([prefix+'_'+key+'.png',changed?await renderPng(step):saved[key]]);
 }
 files.push([prefix+'.json',new Blob([JSON.stringify(sample,null,2)],{type:'application/json'})]);
 return files;
}

function database(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('zounin-toiro-plating-samples',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('samples',{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('別のタブでお手本データを開いています。'));
 });
}
function operation(db,mode,action){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('samples',mode),request=action(tx.objectStore('samples'));
  tx.oncomplete=()=>resolve(request.result);
  tx.onabort=()=>reject(tx.error ?? Error('ブラウザに保存できませんでした。'));
 });
}
const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>{
 if(blob)resolve(blob);else reject(Error('PNGを作成できませんでした。'));
},'image/png'));

export async function setupSamples({catalog,show,snapshot,render,download,editing,finishEditing}){
 const $=id=>document.getElementById(id);
 const panel=$('sample-tools'),picker=$('sample-preset'),status=$('sample-status'),list=$('sample-progress');
 const save=$('sample-save'),stepSave=$('sample-edit-save');
 panel.hidden=false;
 let db;
 try{db=await database();}catch(error){status.textContent='お手本の保存先を開けませんでした。 '+error.message;return null;}
 const records=new Map((await operation(db,'readonly',store=>store.getAll())).map(record=>[record.id,record]));
 let active=null,busy=false,timer;
 const put=record=>operation(db,'readwrite',store=>store.put(record));

 function progress(){
  const selected=picker.value||samplePresets[0].id;
  picker.replaceChildren(...samplePresets.map(p=>{
   const record=records.get(p.id);
   const state=record?.draft?'編集中':record?.saved?'保存済み':'未作成';
   return new Option(p.id+' '+p.name+'（'+state+'）',p.id);
  }));
  picker.value=selected;
  list.textContent=[...records.values()].filter(r=>r.saved).length+' / 10 保存済み';
  save.disabled=stepSave.disabled=!active;
  stepSave.hidden=!active;
  $('sample-one-zip').disabled=!records.get(selected)?.saved;
  $('sample-zip').disabled=![...records.values()].some(r=>r.saved);
 }

 async function flush(){
  clearTimeout(timer);timer=undefined;
  if(!active || !records.get(active)?.draft)return;
  const record=records.get(active);
  record.draft.manual=snapshot();
  await put(record);
 }

 function persist(immediate=false){
  if(!active||busy)return;
  clearTimeout(timer);
  const write=()=>void flush().catch(error=>{status.textContent='途中経過を保存できませんでした。 '+error.message;});
  if(immediate)write();else timer=setTimeout(write,160);
 }

 async function run(task){
  if(busy)return;
  busy=true;
  const controls=[...panel.querySelectorAll('button,input,select'),stepSave];
  for(const control of controls)control.disabled=true;
  status.textContent='処理中…';
  try{await task();}catch(error){status.textContent=error.message||'処理に失敗しました。';}
  finally{busy=false;for(const control of controls)control.disabled=false;progress();}
 }

 async function open(id, fresh=false, imported){
  if(active)await flush();
  const preset=samplePresets.find(p=>p.id===id),record=records.get(id)??{id};
  const source=imported??(!fresh&&(record.draft??record.saved?.sample));
  const previous=source?resumeSample(source,catalog):null;
  await show(previous?.manual??{catalog,state:sampleState(preset,catalog),overrides:{}});
  const manual=snapshot();
  record.draft={format:FORMAT,catalogVersion:manual.catalog.version,
   preset:{id:preset.id,name:preset.name},auto:previous?.auto??manual,manual};
  records.set(id,record);
  active=id;
  picker.value=id;
  await put(record);
  status.textContent='今の一杯：'+preset.id+' '+preset.name;
 }
 picker.onchange=progress;
 $('sample-load').onclick=()=>run(()=>open(picker.value));
 $('sample-new').onclick=()=>run(()=>open(picker.value,true));
 async function saveNext(){
  if(!active)return;
  if(editing())finishEditing();
  await flush();
  const record=records.get(active),sample=validateSample(record.draft);
  const [auto,manual]=await Promise.all([render(sample.auto).then(png),render(sample.manual).then(png)]);
  const saved={id:record.id,saved:{sample,auto,manual}};
  await put(saved);
  records.set(saved.id,saved);
  const id=active;
  active=null;
  const next=samplePresets[samplePresets.findIndex(p=>p.id===id)+1];
  if(next)await open(next.id);
  else status.textContent='10 を保存しました。一括ZIPを出力できます。';
 }
 save.onclick=stepSave.onclick=()=>run(saveNext);
 async function exportSamples(ids,filename){
  const files=[];
  for(const id of ids){
   const saved=records.get(id)?.saved;
   if(!saved)continue;
   files.push(...await sampleFiles(saved,catalog,step=>render(step).then(png)));
  }
  download(await makeZip(files),filename);
  status.textContent=files.length/3+'件のお手本をZIPに出力しました。';
 }
 $('sample-zip').onclick=()=>run(()=>exportSamples(samplePresets.map(p=>p.id),'zounin-toiro-samples.zip'));
 $('sample-one-zip').onclick=()=>run(()=>exportSamples([picker.value],'sample_'+picker.value+'.zip'));
 $('sample-import').onchange=event=>{
  const file=event.target.files[0];event.target.value='';
  if(file)void run(async()=>{const sample=validateSample(JSON.parse(await file.text()));await open(sample.preset.id,false,sample);});
 };
 window.addEventListener('pagehide',()=>persist(true));
 progress();
 const draft=samplePresets.find(p=>records.get(p.id)?.draft);
 if(draft)picker.value=draft.id;
 return {persist,leave(){persist(true);active=null;progress();}};
}
