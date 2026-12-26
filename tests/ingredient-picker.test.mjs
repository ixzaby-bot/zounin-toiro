import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ingredientChoices,resolveQuestions,stateFromAnswers} from '../js/questions.js';

const read = name => JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const questions = resolveQuestions(read('questions'),read('assets'));
const vegetables = questions.find(question => question.id === 'vegetables').options;
const seafood = questions.find(question => question.id === 'seafood').options;
const finish = questions.find(question => question.id === 'finish').options;
const values = options => options.map(option => option.value);

test('initial choices are limited to eight and expanded choices preserve the full catalog', () => {
  const featured = values(ingredientChoices(vegetables));
  assert.equal(featured.length,8);
  assert.deepEqual(featured.slice(0,3),['daikon','carrot_flower','carrot_round']);
  assert.equal(ingredientChoices(vegetables,{expanded:true}).length,vegetables.length);
  assert.equal(ingredientChoices(questions.find(question=>question.id==='meat').options).length,2);
});

test('search matches kanji, kana, half-width kana and registered alternative names outside the initial list', () => {
  assert.ok(!values(ingredientChoices(finish)).includes('kinako'));
  for(const query of ['きな粉','きなこ','キナコ','ｷﾅｺ','黄な粉']){
    assert.deepEqual(values(ingredientChoices(finish,{query})),['kinako']);
  }
  for(const query of ['とと豆','ととまめ','イクラ']){
    assert.deepEqual(values(ingredientChoices(seafood,{query})),['ikura']);
  }
  assert.deepEqual(values(ingredientChoices(vegetables,{query:'にんじん ﾊﾅｶﾞﾀ'})),['carrot_flower']);
});

test('subcategories search all candidates in the group without changing saved answers', () => {
  const answers=new Map([['soup',['soup_sumashi']],['seafood',['ikura','hamaguri']]]);
  assert.deepEqual(values(ingredientChoices(seafood,{query:'イクラ',subgroup:'魚'})),[]);
  assert.deepEqual(values(ingredientChoices(seafood,{query:'イクラ',subgroup:'魚卵'})),['ikura']);
  assert.ok(values(ingredientChoices(seafood,{subgroup:'魚卵'})).includes('gokko_roe'));
  assert.deepEqual(stateFromAnswers(questions,answers).ingredients,['ikura','hamaguri']);
});

test('only the smaller salmon illustration is offered as the fillet, including alias searches', () => {
  for(const query of ['鮭','シャケ','塩鮭','きりみ','サーモン']){
    assert.deepEqual(values(ingredientChoices(seafood,{query})),['salmon_small']);
  }
  const [fillet] = ingredientChoices(seafood);
  assert.equal(fillet.label,'鮭・切り身');
  assert.equal(fillet.asset.path,'assets/ingredients/salmon_small.png');
  assert.equal(fillet.asset.thumbnail,'assets/thumbs/salmon_small.png');
});
