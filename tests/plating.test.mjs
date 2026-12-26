import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_STATE,makeLayout} from '../js/layout.js';
import {samplePresets,sampleState} from '../js/sample-presets.js';
import {footprints} from '../js/food-footprints.js';
import {bowlScene} from '../js/bowls.js';

const catalog=JSON.parse(readFileSync(new URL('../data/assets.json',import.meta.url)));
const bowls=['bowl_aka','bowl_shu_urushi'];

test('food footprints reflect the cropped art',()=>{
 for(const a of catalog.assets.filter(a=>a.placement)){
  const [area,x,y,w,h]=footprints[a.id];
  assert.ok(area>0&&area<=1&&Math.abs(x)<.5&&Math.abs(y)<.5&&w>0&&h>0,a.id);
 }
});

test('mochi ascend diagonally, leaving room for kamaboko, across bowls and seeds',()=>{
 for(const bowl of bowls)for(const seed of [7,77,777])for(const count of [2,3]){
  const state={...DEFAULT_STATE,bowl,seed,count,ingredients:['kuruma_prawn','kamaboko','carrot_round']};
  const items=makeLayout(catalog,state);
  const mochi=items.filter(i=>i.assetId===state.mochi).sort((a,b)=>a.x-b.x);
  assert.equal(mochi.length,count);
  for(let i=1;i<count;i++){
   assert.ok(mochi[i].x-mochi[i-1].x>90);
   assert.ok(mochi[i-1].y>mochi[i].y);
  }
  const fish=items.find(i=>i.assetId==='kamaboko');
  const r=bowlScene(catalog,bowl).regions.food;
  assert.ok(fish.x>r.cx&&fish.y<r.cy);
 }
});

test('sheep face stays clear and sparse garnish stays close',()=>{
 for(const bowl of bowls)for(const seed of [7,77,777]){
  const items=makeLayout(catalog,{...DEFAULT_STATE,bowl,seed,mochi:'mochi_sheep',ingredients:['mitsuba']});
  const sheep=items.find(i=>i.assetId==='mochi_sheep');
  const leaf=items.find(i=>i.assetId==='mitsuba');
  assert.ok(leaf.x>sheep.x&&leaf.y<sheep.y);
  assert.ok(Math.hypot(leaf.x-sheep.x,leaf.y-sheep.y)<sheep.width*sheep.scale*.8);
 }
});

test('dense bowls keep each selected instance and reduce enlargement',()=>{
 const dense=sampleState(samplePresets.at(-1),catalog);
 const sparse={...dense,ingredients:['chicken'],count:1};
 const food=state=>makeLayout(catalog,state).filter(i=>i.visible&&footprints[i.assetId]);
 const chicken=state=>food(state).find(i=>i.assetId==='chicken');
 assert.ok(chicken(dense).scale<chicken(sparse).scale);
 assert.equal(new Set(food(dense).map(i=>i.key)).size,15);
 assert.ok(Math.max(...food(dense).map(i=>i.x))-Math.min(...food(dense).map(i=>i.x))>420);
});
