import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateCatalog, validateSettings} from '../js/assets.js';
import {bowlScene, preserveBowlArrangement} from '../js/bowls.js';
import {DEFAULT_STATE,makeLayout} from '../js/layout.js';
import {transformGesture} from '../js/plating-editor.js';
import {resolveQuestions,stateFromAnswers} from '../js/questions.js';

const json = async path => JSON.parse(await readFile(new URL(path,import.meta.url)));
const catalog = await json('../data/assets.json');
const definitions = await json('../data/questions.json');

test('mochi questions are last, and both existing bowls remain available', () => {
 const questions = resolveQuestions(definitions,catalog);
 assert.deepEqual(questions.slice(-4).map(q=>q.id),['bowl','mochi','count','mochiCooking']);
 assert.deepEqual(questions.find(q=>q.id==='bowl').options.map(o=>o.value),['bowl_aka','bowl_shu_urushi']);
 const shapes=questions.find(q=>q.id==='mochi').options;
 assert.deepEqual(shapes.map(o=>[o.value,o.previewAsset.id]),[
  ['mochi_square','mochi_square_plain'],['mochi_round','mochi_round_plain'],['mochi_sheep_square','mochi_sheep_plain'],['mochi_sheep_round','mochi_sheep_plain'],
  ...['filled','rice_dumpling','hanabira'].map(type=>['mochi_'+type,'mochi_'+type+'_plain'])
 ]);
 assert.deepEqual(questions.find(q=>q.id==='count').options.map(o=>o.value),[1,2,3]);
 const answers=new Map([['soup',['soup_sumashi']],['mochi',['mochi_round']],['count',[1]]]);
 assert.equal(stateFromAnswers(questions,answers).bowl,'bowl_aka');
 answers.set('bowl',['bowl_shu_urushi']);
 assert.equal(stateFromAnswers(questions,answers).bowl,'bowl_shu_urushi');
});

test('bowl switching remaps food coordinates and preserves edits and draw order', () => {
 const overrides={'chicken:0':{x:550,y:540,rotation:21,scale:1.2,z:48},'steam:0':{visible:false},'bowl_aka:0':{x:600}};
 const items=makeLayout(catalog,DEFAULT_STATE,overrides);
 const remapped=preserveBowlArrangement(catalog,'bowl_aka','bowl_shu_urushi',items,overrides);
 const from=bowlScene(catalog,'bowl_aka').regions.food, to=bowlScene(catalog,'bowl_shu_urushi').regions.food;
 const result=remapped['chicken:0'];
 assert.ok(Math.abs((result.x-to.cx)/to.rx-(550-from.cx)/from.rx)<1e-12);
 assert.ok(Math.abs((result.y-to.cy)/to.ry-(540-from.cy)/from.ry)<1e-12);
 assert.equal(result.scale,1.2);
 assert.equal(result.rotation,21);
 assert.equal(result.z,48);
 assert.deepEqual(remapped['steam:0'],{visible:false});
 assert.equal(remapped['bowl_aka:0'],undefined);
 const state={...DEFAULT_STATE,bowl:'bowl_shu_urushi'};
 const next=makeLayout(catalog,state,remapped);
 assert.equal(next.find(i=>i.assetId==='soup_sumashi').y,catalog.assets.find(a=>a.id===state.bowl).bowlGeometry.soupPosition.y);
 assert.ok(next.some(i=>i.assetId==='bowl_shu_urushi_front'));
 assert.doesNotThrow(()=>validateSettings({format:'zounin-toiro/0.3',catalog,state,overrides:remapped}));
});

test('drag, pinch and rotation use a continuous canvas-space baseline', () => {
 const initial={x:110,y:100,scale:1,rotation:0};
 const pt=(x,y)=>({x,y});
 assert.deepEqual(transformGesture(initial,[pt(100,100)],[pt(120,130)]),{x:130,y:130,scale:1,rotation:0});
 const from=[pt(90,100),pt(110,100)];
 assert.deepEqual(transformGesture(initial,from,from),initial);
 const two = transformGesture(initial,from,[pt(100,80),pt(100,120)]);
 assert.deepEqual(two,{x:100,y:120,scale:2,rotation:90});
 assert.deepEqual(transformGesture(two,[pt(100,80)],[pt(100,80)]),two);
 assert.equal(transformGesture({...initial,scale:4},from,[pt(80,100),pt(120,100)]).scale,5);
});

test('catalogs larger than 150 entries validate while malformed bowl geometry fails', () => {
 const extra=Array.from({length:200},(_,i)=>({...catalog.assets.find(a=>a.id==='chicken'),id:`chicken_${i}`}));
 assert.doesNotThrow(()=>validateCatalog({...catalog,assets:[...catalog.assets,...extra]}));
 const invalid=structuredClone(catalog);
 invalid.assets.find(a=>a.id==='bowl_shu_urushi').bowlGeometry.regions.soup.rx=0;
 assert.throws(()=>validateCatalog(invalid));
});
