import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {makeLayout} from '../js/layout.js';
import {captureSample,validateSample,resumeSample,sampleFiles} from '../js/plating-samples.js';
import {samplePresets,sampleState} from '../js/sample-presets.js';
import {makeZip} from '../js/sample-zip.js';
const catalog=JSON.parse(readFileSync(new URL('../data/assets.json',import.meta.url)));

test('ten sample presets have deterministic layouts and exact editable snapshots',()=>{
 assert.equal(samplePresets.length,10);
 assert.equal(new Set(samplePresets.map(p=>p.seed)).size,10);
 assert.equal(new Set(samplePresets.map(p=>p.bowl)).size,2);
 for(const preset of samplePresets){
  const state=sampleState(preset,catalog),items=makeLayout(catalog,state);
  assert.deepEqual(makeLayout(catalog,state),items);
  const auto=captureSample(catalog,state,items);
  const food=items.find(item=>preset.foods.includes(item.assetId));
  const edited=makeLayout(catalog,state,{[food.key]:{x:400,y:475,scale:1.25,rotation:12,z:46}});
  const manual=captureSample(catalog,state,edited);
  const sample=validateSample(JSON.parse(JSON.stringify({format:'zounin-toiro/plating-sample/1',
   preset,auto,manual,catalogVersion:catalog.version})));
  assert.deepEqual(makeLayout(sample.manual.catalog,sample.manual.state,sample.manual.overrides),edited);
  assert.equal(Object.keys(manual.ingredientCounts).length,preset.foods.length);
 }
});
test('sample ZIP contains all three file names and a valid directory and CRC',async()=>{
 const names=['sample_01_auto.png','sample_01_manual.png','sample_01.json'];
 const zip=await makeZip(names.map(name=>[name,new Blob(['123456789'])]));
 const data=new Uint8Array(await zip.arrayBuffer()),view=new DataView(data.buffer);
 const end=data.length-22;
 assert.equal(view.getUint32(0,true),0x04034b50);
 assert.equal(view.getUint32(14,true),0xcbf43926);
 assert.equal(view.getUint32(end,true),0x06054b50);
 assert.equal(view.getUint16(end+10,true),3);
 let offset=view.getUint32(end+16,true);
 for(const name of names){
  assert.equal(view.getUint32(offset,true),0x02014b50);
  const length=view.getUint16(offset+28,true);
  assert.equal(new TextDecoder().decode(data.slice(offset+46,offset+46+length)),name);
  offset+=46+length;
 }
 assert.equal(offset,end);
});

test('resume preset 04 with current lacquer rim and original auto/manual positions',()=>{
 const preset=samplePresets.find(p=>p.id==='04'),state=sampleState(preset,catalog);
 const old=structuredClone(catalog);
 const geometry=c=>c.assets.find(a=>a.id==='bowl_shu_urushi').bowlGeometry;
 delete geometry(old).innerRim;
 geometry(old).regions.soup.bottom=.78;
 const auto=captureSample(old,state,makeLayout(old,state));
 const manual=captureSample(old,state,makeLayout(old,state,{'chicken:0':{x:830,y:540,scale:1.3}}));
 const draft=resumeSample({auto,manual},catalog);
 for(const step of ['auto','manual']){
  assert.deepEqual(draft[step].catalog,catalog);
  assert.deepEqual(draft[step].overrides,({auto,manual})[step].overrides);
 }
 assert.equal(geometry(manual.catalog).regions.soup.bottom,.78);
 assert.deepEqual(resumeSample(draft,catalog),draft);
});

test('export legacy samples 01–03 with corrected PNGs and matching JSON without changing saved records',async()=>{
 const old=structuredClone(catalog);
 const geometry=c=>c.assets.find(a=>a.id==='bowl_shu_urushi').bowlGeometry;
 delete geometry(old).innerRim;
 geometry(old).regions.soup.bottom=.78;
 const rendered=[];
 for(const preset of samplePresets.slice(0,3)){
  const state=sampleState(preset,old);
  const auto=captureSample(old,state,makeLayout(old,state));
  const manual=captureSample(old,state,makeLayout(old,state,{[preset.foods[0]+':0']:{x:630,y:521}}));
  const saved={sample:{preset,auto,manual},auto:new Blob(['auto']),manual:new Blob(['manual'])};
  const files=await sampleFiles(saved,catalog,async step=>{
   rendered.push(step);
   return new Blob([JSON.stringify(step)]);
  });
  const json=JSON.parse(await files[2][1].text());
  for(const [i,key] of ['auto','manual'].entries()){
   assert.deepEqual(json[key].catalog,catalog);
   assert.deepEqual(json[key].overrides,saved.sample[key].overrides);
   if(preset.id==='02')assert.deepEqual(JSON.parse(await files[i][1].text()),json[key]);
   else assert.equal(files[i][1],saved[key]);
   assert.equal(geometry(saved.sample[key].catalog).regions.soup.bottom,.78);
  }
 }
 assert.equal(rendered.length,2);
});
