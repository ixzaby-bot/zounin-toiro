import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateCatalog} from '../js/assets.js';
import {bowlScene} from '../js/bowls.js';
import {DEFAULT_STATE,makeLayout} from '../js/layout.js';
import {resolveQuestions,stateFromAnswers} from '../js/questions.js';

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url)));
const catalog = await read('../data/assets.json');
const definitions = await read('../data/questions.json');
const basics = new Map([['soup',['soup_sumashi']],['mochi',['mochi_round']],['count',[2]]]);

test('optional categories derive candidates from the catalog and omit empty categories', () => {
  const questions = resolveQuestions(definitions,catalog);
  assert.ok(!questions.some(q => q.id === 'unusual'));
  const extra = {...catalog.assets.find(a => a.id === 'chicken'),id:'extra',foodGroup:'unusual'};
  const extended = resolveQuestions(definitions,{...catalog,assets:[...catalog.assets,extra]});
  assert.equal(extended.find(q => q.id === 'unusual').options[0].value,'extra');
});

test('partial completion and grouped multi-select keep base effects and aggregate ingredients', () => {
  const questions = resolveQuestions(definitions,catalog);
  assert.deepEqual(stateFromAnswers(questions,basics).ingredients,[]);
  const answers = new Map([...basics,['vegetables',['daikon','carrot_flower']],['finish',['mitsuba','yuzu']]]);
  const state = stateFromAnswers(questions,answers);
  assert.deepEqual(state.ingredients,['daikon','carrot_flower','mitsuba']);
  assert.deepEqual(state.effects,[...DEFAULT_STATE.effects,'yuzu']);
  assert.throws(() => stateFromAnswers(questions,new Map([...basics,['meat',['daikon']]])));
});

test('tuned foreground and background ordering, scale, rotation and manual overrides', () => {
  const state = {...DEFAULT_STATE,ingredients:['salmon','carrot_flower','mitsuba'],count:2};
  const items = makeLayout(catalog,state,{'salmon:0':{x:600},'mitsuba:0':{immersion:0}});
  const item = id => items.find(i => i.assetId === id);
  const salmon = item('salmon'), carrot = item('carrot_flower'), leaf = item('mitsuba');
  assert.equal(salmon.x,600);
  assert.equal(leaf.immersion,0);
  assert.ok(salmon.width*salmon.scale > carrot.width*carrot.scale);
  assert.ok(salmon.z < carrot.z && carrot.z < leaf.z && leaf.z < item('bowl_aka_front').z);
  for(const image of [salmon,carrot,leaf]){
    const asset=catalog.assets.find(a=>a.id===image.assetId);
    assert.ok(image.rotation>=asset.rotation+asset.placement.rotation[0]);
    assert.ok(image.rotation<=asset.rotation+asset.placement.rotation[1]);
    assert.ok(image.shadow.opacity>0);
  }
  assert.throws(() => validateCatalog({...catalog,assets:catalog.assets.map(a=>a.id==='salmon'?{...a,placement:{...a.placement,rotation:[20,-20]}}:a)}));
});

test('legacy catalogs without placement metadata still use the legacy settings', () => {
  const original=structuredClone(catalog);
  for(const asset of original.assets)delete asset.placement;
  validateCatalog(original);
  const item=makeLayout(original,{...DEFAULT_STATE,ingredients:['salmon']}).find(i=>i.assetId==='salmon');
  assert.equal(item.scale,1);
  assert.equal(item.shadow,undefined);
});

test('right-leaning ingredient choices spread across both sides of either bowl', () => {
  const ingredients = ['daikon','shiitake_sliced','mitsuba','kamaboko','salmon_small'];
  for (const bowl of ['bowl_aka','bowl_shu_urushi']) {
    const region = bowlScene(catalog,bowl).regions.food;
    const food = makeLayout(catalog,{...DEFAULT_STATE,bowl,ingredients,count:2})
      .filter(item => ingredients.includes(item.assetId) || item.assetId === DEFAULT_STATE.mochi);
    assert.ok(food.some(item => item.x < region.cx - region.rx * .12));
    assert.ok(food.some(item => item.x > region.cx + region.rx * .12));
    const weight = item => Math.sqrt(item.width * item.height) * item.scale;
    const center = food.reduce((sum,item) => sum + (item.x - region.cx) * weight(item),0) /
      food.reduce((sum,item) => sum + weight(item),0);
    assert.ok(Math.abs(center) < region.rx * .18);
  }
});

test('automatic mochi layers are above vegetables and below finishing touches', () => {
  for (const bowl of ['bowl_aka','bowl_shu_urushi']) {
    const state = {...DEFAULT_STATE,bowl,mochi:'mochi_sheep',mochiCooking:'plain',count:3,
      ingredients:['salmon','kamaboko','mizuna','mitsuba'],effects:['yuzu','shichimi']};
    const items = makeLayout(catalog,state);
    const depth = id => items.find(item => item.assetId===id).z;
    const bottom = Math.max(...['salmon','kamaboko','mizuna'].map(depth));
    const top = Math.min(...['mitsuba','yuzu','shichimi'].map(depth));
    const mochi = items.filter(item=>item.assetId==='mochi_sheep_plain');
    assert.equal(mochi.length,3);
    for (const item of mochi) assert.ok(bottom < item.z && item.z < top);
    assert.ok(items.find(item=>item.key===bowl+'_front:0').z > depth('mitsuba'));
    const edited = makeLayout(catalog,state,{[mochi[0].key]:{z:30}});
    assert.equal(edited.find(item=>item.key===mochi[0].key).z,30);
  }
});
