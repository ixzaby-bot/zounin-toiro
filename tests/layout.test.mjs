import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makeLayout,DEFAULT_STATE,presetState} from '../js/layout.js';
import {validateCatalog,validateSettings} from '../js/assets.js';
const catalog=JSON.parse(await readFile(new URL('../data/assets.json',import.meta.url),'utf8'));
const ingredients=catalog.assets.filter(a=>a.category==='ingredient');
const settings=()=>({format:'zounin-toiro/0.3',catalog:structuredClone(catalog),state:structuredClone(DEFAULT_STATE),overrides:{}});

test('registered image files exist',async()=>{
 validateCatalog(catalog);
 for(const a of catalog.assets){const data=await readFile(new URL('../'+a.path,import.meta.url));if(a.path.endsWith('.svg'))assert.match(data.toString(),/<svg/);else assert.equal(data.subarray(1,4).toString(),'PNG');}
});
test('deterministic layout and seed variation',()=>{
 assert.deepEqual(makeLayout(catalog,DEFAULT_STATE),makeLayout(catalog,DEFAULT_STATE));
 assert.notDeepEqual(makeLayout(catalog,DEFAULT_STATE),makeLayout(catalog,{...DEFAULT_STATE,seed:43}));
});
test('ingredient selections × 2 soups × 2 shapes × 3 sizes × 3 counts',()=>{
 // Keep exhaustive coverage of the original combinations and sample interactions
 // for catalog additions so test time does not double for every new ingredient.
 const originalIds = ['chicken','daikon','carrot_flower','carrot_round','shiitake_decorated',
  'shiitake_normal','shiitake_sliced','mitsuba','kamaboko','satoimo','salmon','salmon_small','mizuna'];
 const ids = ingredients.map(a=>a.id);
 const added = ids.filter(id=>!originalIds.includes(id));
 const selections = Array.from({length:2**originalIds.length},(_,bits)=>
  originalIds.filter((_,i)=>bits&(1<<i)));
 for(const id of added)selections.push([id],[id,...DEFAULT_STATE.ingredients]);
 selections.push(added,ids);
 let count=0;
 for(const selected of selections){
  for(const soup of ['soup_sumashi','soup_shiromiso'])for(const mochi of ['mochi_square','mochi_round'])for(const size of ['small','medium','large'])for(const n of [1,2,3]){
   const items=makeLayout(catalog,{...DEFAULT_STATE,ingredients:selected,soup,mochi,size,count:n});count++;
   const wanted=size==='small'?mochi+'_small':mochi;
   assert.equal(items.filter(i=>i.assetId===wanted).length,n);
   assert.equal(items.filter(i=>selected.includes(i.assetId)).length,selected.length);
   for(const i of items){assert.ok([i.x,i.y,i.scale,i.z,i.opacity].every(Number.isFinite));assert.ok(i.scale>=.5);if(selected.includes(i.assetId)){const r=catalog.regions.food;assert.ok(Math.hypot((i.x-r.cx)/r.rx,(i.y-r.cy)/r.ry)<=.840001);}}
  }
 }
 assert.equal(count,selections.length * 36);
});
test('all 32 effect toggle combinations and grouped unit counts',()=>{
 const effects=catalog.assets.filter(a=>['effect','garnish'].includes(a.category)).map(a=>a.id);
 for(let mask=0;mask<32;mask++){
  const selected=effects.filter((_,i)=>mask&(1<<i));const items=makeLayout(catalog,{...DEFAULT_STATE,effects:selected});
  assert.deepEqual(items.filter(i=>effects.includes(i.assetId)&&i.visible).map(i=>i.assetId).sort(),selected.sort());
 }
 const items=makeLayout(catalog,{...DEFAULT_STATE,ingredients:['chicken'],counts:{chicken:3}});assert.equal(items.filter(i=>i.assetId==='chicken').length,3);
});
test('bowl halves stay aligned even when old independent front overrides are supplied',()=>{
 const overrides={'bowl_aka:0':{x:600,y:520,scale:1.2,rotation:8},'bowl_aka_front:0':{x:9,y:8,scale:.3,rotation:90}};
 const items=makeLayout(catalog,DEFAULT_STATE,overrides),back=items.find(i=>i.assetId==='bowl_aka'),front=items.find(i=>i.assetId==='bowl_aka_front');
 for(const k of ['x','y','scale','rotation','width','height'])assert.equal(back[k],front[k]);
});
test('empty, basic, and requested presets',()=>{
 const empty=makeLayout(catalog,presetState('empty',catalog));assert.equal(empty.filter(i=>i.visible).length,2);
 for(const key of ['base','A','B','C','miso','D'])assert.doesNotThrow(()=>validateSettings({...settings(),state:presetState(key,catalog)}));
 assert.deepEqual(presetState('D',catalog).ingredients,ingredients.filter(a=>!a.selection?.hidden).map(a=>a.id));
});
test('JSON round trip preserves separate material, scene and instance adjustments',()=>{
 const s=settings();s.catalog.assets[7].opacity=.7;s.catalog.frontMask.curves[0][3]=680;s.catalog.regions.soup.type='bezier';s.catalog.regions.soup.top=.8;s.catalog.layout.centerX=500;s.overrides['chicken:0']={x:420,opacity:.8,visible:false};
 assert.deepEqual(validateSettings(JSON.parse(JSON.stringify(s))),s);
});
test('malformed imports rejected before replacing current state',()=>{
 for(const change of [v=>v.format='zounin-toiro/0.2',v=>v.state.count=9,v=>v.catalog.assets[0].path='https://example.com/a.png',v=>v.catalog.assets[0].crop=[0,0,0,1],v=>v.catalog.regions.soup.rx=0,v=>v.catalog.frontMask.curves[0][0]=null,v=>v.catalog.soupStyle.brightness=99,v=>v.catalog.layout.denseScale=-1,v=>v.state.effects=['missing'],v=>v.overrides['chicken:0']={opacity:2}]){const v=settings();change(v);assert.throws(()=>validateSettings(v));}
});
