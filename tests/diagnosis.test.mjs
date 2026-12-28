import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareRecipe,diagnosisAnswers,rankRecipes} from '../js/diagnosis.js';
import {resolveQuestions,stateFromAnswers} from '../js/questions.js';

const read = name=>JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const config=read('diagnosis-config'), survey=read('regional-recipes');
const questions=resolveQuestions(read('questions'),read('assets'));
const foodId=name=>Object.keys(survey.foods).find(id=>survey.foods[id]===name);
const kyoto=survey.recipes.find(recipe=>recipe.prefecture==='京都府');
const newBowl=entries=>diagnosisAnswers(questions,new Map(entries),config);
const match=(dish,recipe=kyoto,settings=config)=>compareRecipe(dish,recipe,settings,survey.foods);
const kyotoAnswers=[['soup',['soup_shiromiso']],['mochi',['mochi_round']],['mochiCooking',['plain']],
 ['vegetables',['daikon','carrot_flower']]];

test('source-backed recipes retain 46 prefectures, provenance and unsupported ingredients', () => {
  assert.equal(survey.recipes.length,111);
  assert.equal(new Set(survey.recipes.map(r=>r.id)).size,111);
  for(const [host,count] of [['www.jatcc.or.jp',46],['www.ozoni-zukan.jp',46],['chefgohan.gnavi.co.jp',19]]){
    assert.equal(survey.recipes.filter(r=>new URL(r.sourceUrl).hostname===host).length,count);
  }
  for(const r of survey.recipes)assert.ok(r.ingredients.every(id=>survey.foods[id]),r.id);
  assert.equal(new Set(survey.recipes.map(recipe=>recipe.prefecture)).size,46);
  assert.deepEqual(survey.excludedPrefectures.map(entry=>entry.prefecture),['沖縄県']);
  assert.ok(survey.recipes.every(recipe=>new URL(recipe.sourceUrl).protocol==='https:'));
  assert.ok(kyoto.ingredients.includes(foodId('頭芋')));
  assert.ok(!survey.recipes.find(recipe=>recipe.prefecture==='山形県').ingredients.includes(foodId('干ししいたけ')));
  assert.equal(survey.recipes.find(recipe=>recipe.prefecture==='福井県').mochiCooking,null);
  assert.equal(survey.aliases['雑煮大根'],foodId('大根'));
  for(const asset of Object.values(config.assetIds.ingredients)) assert.ok(survey.foods[asset]);
});

test('sheep choices use the same illustration and rank exactly like the chosen ordinary shape', () => {
  for (const shape of ['square','round']) for (const cooking of ['plain','grilled']) {
    const answers = [...kyotoAnswers,['mochiCooking',[cooking]],['mochi',['mochi_sheep_'+shape]]];
    const state = stateFromAnswers(questions,new Map(answers));
    assert.equal(state.mochi,'mochi_sheep');
    assert.equal(state.mochiCooking,cooking);
    const sheep = newBowl(answers);
    const ordinary = newBowl([...answers,['mochi',['mochi_'+shape]]]);
    assert.equal(sheep.mochi,shape);
    assert.deepEqual(rankRecipes(sheep,survey,config),rankRecipes(ordinary,survey,config));
  }
});

test('legacy sheep mochi with no specified shape excludes shape and cooking', () => {
  const base = kyotoAnswers.filter(([key]) => !['mochi','mochiCooking'].includes(key));
  const expected = rankRecipes(newBowl(base),survey,config);
  for (const cooking of ['plain','grilled']) {
    const dish = newBowl([...base,['mochi',['mochi_sheep']],['mochiCooking',[cooking]]]);
    assert.deepEqual(rankRecipes(dish,survey,config),expected);
    for (const shape of ['square','round']) {
      const result = match(dish,{...kyoto,mochi:shape});
      assert.equal(result.coverage,70);
      assert.equal(result.percent,100);
      assert.deepEqual(result.matches,match(newBowl(base)).matches);
    }
  }
});

test('complete matching, wrong soup or mochi, and scaled partial match', () => {
  const exact=newBowl(kyotoAnswers);
  assert.equal(match(exact).percent,100);
  assert.equal(match(exact).coverage,100);
  assert.equal(match({...exact,soup:'soy'}).percent,70);
  assert.equal(match({...exact,mochi:'square'}).percent,80);
  const soy={...kyoto,soup:'soy'};
  assert.equal(match({...exact,soup:'clear'},soy).percent,94);
});

test('weighted Jaccard penalizes extra foods, deduplicates variants and ignores quantities', () => {
  const exact=newBowl(kyotoAnswers);
  const base=new Map(kyotoAnswers);
  base.set('vegetables',['daikon','carrot_flower','carrot_round']);
  base.set('count',[3]);
  assert.deepEqual(newBowl(base),exact);
  base.set('vegetables',['daikon','carrot_flower','satoimo','mizuna','turnip','burdock']);
  base.set('seafood',['salmon','salmon_small']);
  const extra=newBowl(base);
  assert.equal(match(extra).percent,71);
  const settings={...config,foodWeights:{[foodId('大根')]:3}};
  assert.equal(match(extra,kyoto,settings).percent,78);
});

test('skipped groups, explicit empty selections, unknown cooking and no mochi differ', () => {
  const skip=newBowl([['soup',['soup_shiromiso']],['vegetables',null]]);
  assert.equal(match(skip).coverage,30);
  assert.ok(match(skip).insufficient);
  const empty=newBowl([['soup',['soup_shiromiso']],['vegetables',[]]]);
  assert.equal(match(empty).coverage,70);
  assert.equal(match(empty).percent,43);
  const unknown=match(newBowl(kyotoAnswers),{...kyoto,mochiCooking:null});
  assert.equal(unknown.coverage,90);
  assert.ok(unknown.limitedPerfect);
  assert.equal(newBowl([['without-mochi',[]]]).mochi,'none');
  assert.deepEqual(stateFromAnswers(questions,new Map([['soup',['soup_shiromiso']],['vegetables',null]])).ingredients,[]);
});

test('region ranking deduplicates recipes and displays ties and weak original combinations', () => {
  const sample=newBowl(kyotoAnswers);
  const named=(id,prefecture,base=kyoto)=>({...base,id,prefecture});
  const ranked=rankRecipes(sample,{...survey,recipes:[
    named('A','京都府'),named('B','京都府',{...kyoto,soup:'soy'}),
    named('C','大阪府'),named('D','三重県',{...kyoto,soup:'red_miso'})
  ]},config);
  assert.deepEqual(ranked.map(item=>[item.recipe.id,item.rank,item.tied]),[['A',1,true],['C',1,true],['D',3,false]]);
  const unusual=newBowl([['soup',['soup_chicken']],['mochi',['mochi_sheep']],['mochiCooking',['grilled']],
    ['vegetables',['lotus_root','napa_cabbage']],['finish',['shichimi']]]);
  assert.ok(rankRecipes(unusual,survey,config)[0].percent<40);
});

test('shared illustrations preserve regional food identities and score each choice once', () => {
  const dish=newBowl([
    ['mushrooms',['shiitake_normal','shiitake_sliced']],
    ['seafood',['salmon','salmon_small']]
  ]);
  const dried=foodId('干ししいたけ'), fresh=foodId('しいたけ'), salted=foodId('塩鮭');
  const original={...kyoto,ingredients:[dried,salted]};
  const doubled={...original,ingredients:[dried,fresh,salted,foodId('鮭')]};
  assert.equal(match(dish,original).percent,100);
  assert.deepEqual(match(dish,original).matches,['干ししいたけ（しいたけと比較）','塩鮭（鮭と比較）']);
  assert.equal(match(dish,doubled).percent,100);
  assert.equal(match(dish,doubled).matches.length,2);
  assert.ok(survey.recipes.find(recipe=>recipe.prefecture==='新潟県').ingredients.includes(salted));
  assert.equal(config.ingredientImageReuse[dried].imageAssetId,'shiitake_normal');
  const recolored=structuredClone(config);
  recolored.ingredientImageReuse[dried].imageAssetId='future_recolored_shiitake';
  assert.equal(match(dish,original,recolored).percent,100);
});

const fullDish=(soup,...selected)=>newBowl([
  ['soup',[soup]],['mochi',['mochi_square']],['mochiCooking',['grilled']],
  ...questions.filter(q=>q.multiple).map(q=>[q.id,selected.filter(id=>q.options.some(o=>o.value===id))])
]);
const baseline={...config,signatureGroups:[]};

test('signature soup and foods outweigh common ingredients, while ordinary bowls are unchanged',()=>{
  const ordinary=fullDish('soup_sumashi','daikon','carrot_round','kamaboko');
  assert.deepEqual(rankRecipes(ordinary,survey,config),rankRecipes(ordinary,survey,baseline));
  for(const [dish,region,label] of [
    [fullDish('soup_azuki','daikon','carrot_round'),'島根県','小豆汁'],
    [fullDish('soup_sumashi','gokko','daikon','carrot_round','kamaboko'),'北海道','ごっこ'],
    [fullDish('soup_sumashi','gokko_roe'),'北海道','ごっこの卵'],
    [fullDish('soup_shiromiso','kinako'),'奈良県','きな粉']
  ]){
    const [best]=rankRecipes(dish,survey,config);
    assert.equal(best.recipe.prefecture,region);
    assert.equal(best.matches[0],label);
    assert.ok(best.score>match(dish,best.recipe,baseline).score);
  }
});

test('related signatures share a budget, mixed signatures split it, and sparse answers stay tentative',()=>{
  for(const dish of [fullDish('soup_sumashi','gokko','gokko_roe'),fullDish('soup_azuki','azuki')]){
    const [best]=rankRecipes(dish,survey,config);
    const base=match(dish,best.recipe,baseline);
    const budget=dish.soup==='azuki'?110:90;
    assert.ok(Math.abs(best.score-(base.score*base.coverage+100*budget)/(base.coverage+budget))<1e-8);
  }
  const mixed=rankRecipes(fullDish('soup_sumashi','gokko','hoya'),survey,config);
  assert.deepEqual(new Set(mixed.slice(0,2).map(r=>r.recipe.prefecture)),new Set(['北海道','岩手県']));
  assert.ok(mixed[0].percent<80);
  const shared=rankRecipes(fullDish('soup_sumashi','katsuona'),survey,config);
  assert.deepEqual(new Set(shared.slice(0,2).map(r=>r.recipe.prefecture)),new Set(['福岡県','佐賀県']));
  const [early,other]=rankRecipes(newBowl([['soup',['soup_azuki']],['vegetables',['daikon']]]),survey,config);
  assert.ok(early.tied && other.tied);
  assert.deepEqual(new Set([early.recipe.prefecture,other.recipe.prefecture]),new Set(['鳥取県','島根県']));
  assert.ok(early.insufficient);
  assert.equal(early.coverage,30);
});

test('different preparations of azuki soup and multiple examples per prefecture',()=>{
  const dish={...fullDish('soup_azuki','azuki'),mochi:'round'};
  for(const [mochiCooking,pref] of [['plain','鳥取県'],['grilled','島根県']]){
    const results=rankRecipes({...dish,mochiCooking},survey,config);
    assert.equal(results[0].recipe.prefecture,pref);
    assert.equal(results[0].percent,100);
    assert.equal(new Set(results.map(r=>r.recipe.prefecture)).size,3);
  }
});

test('all recorded recipes retain a perfect match on their comparable features',()=>{
  const {comparableFoods}=fullDish('soup_sumashi');
  for(const group of config.signatureGroups) for(const id of group.foods){
    assert.ok(comparableFoods.has(id) && survey.recipes.some(r=>r.ingredients.includes(id)),group.label);
  }
  for(const recipe of survey.recipes){
    const ingredients=new Set(recipe.ingredients.map(id=>config.ingredientImageReuse[id]?.comparisonFoodId??id)
      .filter(id=>comparableFoods.has(id)));
    const dish={soup:recipe.soup,mochi:recipe.mochi,mochiCooking:recipe.mochiCooking,ingredients,comparableFoods};
    assert.equal(match(dish,recipe).percent,100,recipe.name);
  }
});
