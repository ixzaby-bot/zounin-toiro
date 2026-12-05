import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DEFAULT_STATE,resolveMochi,makeLayout} from '../js/layout.js';
import {resolveQuestions,stateFromAnswers} from '../js/questions.js';
import {canvasPoint,transformGesture} from '../js/plating-editor.js';

const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url)));
const catalog=await json('../data/assets.json');
const questions=resolveQuestions(await json('../data/questions.json'),catalog);

test('zoomed pointer coordinates preserve scene units and gesture bounds',()=>{
 const from=canvasPoint({left:-120,top:-180,width:640,height:640},100,120);
 const to=canvasPoint({left:-120,top:-180,width:640,height:640},125,132.5);
 const item={x:330,y:420,scale:1,rotation:0};
 assert.deepEqual(transformGesture(item,[from],[to]),{x:370,y:440,scale:1,rotation:0});
 assert.equal(transformGesture(item,[from],[{x:-2000,y:to.y}]).x,24);
});

test('mochi cooking defaults, restores, and can be skipped for no mochi',()=>{
 const answers=new Map([['soup',['soup_sumashi']],['mochi',['mochi_round']],['mochiCooking',['plain']],['count',[2]]]);
 const state=stateFromAnswers(questions,answers);
 assert.equal(state.mochiCooking,'plain');
 assert.equal(resolveMochi(catalog,state).id,'mochi_round_plain');
 const legacy={...catalog,assets:catalog.assets.filter(a=>a.id!=='mochi_round_plain')};
 assert.equal(resolveMochi(legacy,state).id,'mochi_round');
 const base=catalog.assets.find(a=>a.id==='mochi_round');
 const extended={...catalog,assets:[...legacy.assets,{...base,id:'mochi_round_plain',variantOf:base.id,cooking:'plain'}]};
 assert.equal(resolveMochi(extended,state).id,'mochi_round_plain');
 answers.set('without-mochi',[]);
 assert.equal(stateFromAnswers(questions,answers).count,0);
 assert.equal(resolveMochi(catalog,{...DEFAULT_STATE,mochiCooking:undefined,size:'small'}).id,'mochi_square_small');
 assert.equal(makeLayout(catalog,{...state,count:0}).some(item=>item.assetId.startsWith('mochi')),false);
});
