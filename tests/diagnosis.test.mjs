import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareRecipe,diagnosisAnswers,rankRecipes} from '../js/diagnosis.js';
import {ingredientChoices,resolveQuestions,stateFromAnswers} from '../js/questions.js';
import {comparableDashi,setSeasoning} from '../js/dashi.js';

const read = name=>JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const config=read('diagnosis-config'), survey=read('regional-recipes');
const questions=resolveQuestions(read('questions'),read('assets'));
const foodId=name=>Object.keys(survey.foods).find(id=>survey.foods[id]===name);
const kyoto=survey.recipes.find(recipe=>recipe.prefecture==='京都府');
const newBowl=entries=>diagnosisAnswers(questions,new Map(entries),config);
const match=(dish,recipe=kyoto,settings=config)=>compareRecipe(dish,recipe,settings,survey.foods);
const kyotoAnswers=[['soup',['soup_shiromiso']],['mochi',['mochi_round']],['mochiCooking',['plain']],
 ['vegetables',['daikon','carrot_flower','kashira_imo']]];

test('source-backed recipes retain 46 prefectures, provenance and unsupported ingredients', () => {
  assert.equal(survey.recipes.length,112);
  assert.equal(new Set(survey.recipes.map(r=>r.id)).size,112);
  for(const [host,count] of [['www.jatcc.or.jp',46],['www.ozoni-zukan.jp',46],['chefgohan.gnavi.co.jp',20]]){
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
  base.set('vegetables',['daikon','carrot_flower','carrot_round','kashira_imo']);
  base.set('count',[3]);
  assert.deepEqual(newBowl(base),exact);
  base.set('vegetables',['daikon','carrot_flower','satoimo','mizuna','turnip','burdock','kashira_imo']);
  base.set('seafood',['salmon','salmon_small']);
  const extra=newBowl(base);
  assert.equal(match(extra).percent,75);
  const settings={...config,foodWeights:{[foodId('大根')]:3}};
  assert.equal(match(extra,kyoto,settings).percent,80);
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
  assert.equal(unknown.insufficient,false);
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
  assert.equal(early.coverage,70); // The extra daikon counts even when the azuki group was skipped.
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
    const ingredients=new Set(recipe.ingredients.map(id=>config.ingredientImageReuse[id]?.comparisonFoodId??config.genericIngredients[id]?.[0]??id)
      .filter(id=>comparableFoods.has(id)));
    const dish={soup:recipe.soup,mochi:recipe.mochi,mochiCooking:recipe.mochiCooking,ingredients,comparableFoods};
    assert.equal(match(dish,recipe).percent,100,recipe.name);
  }
});

test('seasoning and optional dashi share a step and do not add visible food',()=>{
  const answers=new Map([['soup',['soup_shoyu']],['dashi',['ago','kombu','ago']]]);
  assert.equal(questions.length,11);
  assert.ok(!questions[0].options.some(o=>o.value==='soup_chicken'));
  assert.deepEqual(newBowl(answers).dashi,new Set(['ago','kombu']));
  assert.deepEqual(stateFromAnswers(questions,answers),stateFromAnswers(questions,new Map([['soup',['soup_shoyu']]])));
  setSeasoning(answers,'soup_unknown');
  assert.equal(newBowl(answers).soup,null);
  assert.equal(stateFromAnswers(questions,answers).soup,'soup_sumashi');
  setSeasoning(answers,'soup_azuki');
  assert.ok(!answers.has('dashi'));
  answers.set('dashi',['ago']);
  assert.equal(newBowl(answers).dashi.size,0);
});

test('dashi uses recorded roles and omits unavailable stocks',()=>{
  const withStock=survey.recipes.filter(r=>r.dashi);
  assert.equal(withStock.length,96);
  for(const r of withStock){
    assert.equal(new Set(r.dashi).size,r.dashi.length);
    assert.ok(r.dashi.every(comparableDashi),r.id);
    assert.notEqual(r.soup,'azuki');
  }
  const stock=id=>survey.recipes.find(r=>r.id===id).dashi;
  assert.deepEqual(stock('Z40'),['ago','kombu','shiitake']);
  assert.deepEqual(stock('C5093'),['ingredients']);
  assert.deepEqual(new Set(stock('C4303')),new Set(['niboshi','kombu']));
  assert.deepEqual(stock('Z13'),['katsuo','kombu']);
  assert.ok(!stock('R26-01'));
});

test('multi-stock overlap is proportional, no information is neutral',()=>{
  const dish=newBowl(kyotoAnswers);
  const recipe={...kyoto,dashi:['kombu','katsuo']};
  const withStock=(...dashi)=>newBowl([...kyotoAnswers,['dashi',dashi]]);
  for(const id of ['unknown','instant'])assert.deepEqual(withStock(id),dish);
  assert.equal(match(withStock('kombu','katsuo'),recipe).percent,100);
  assert.equal(match(withStock('kombu'),recipe).score,92.5);
  assert.equal(match(withStock('kombu','chicken'),recipe).percent,90);
  assert.equal(match(withStock('chicken'),recipe).percent,85);
  const unknown=match(withStock('kombu'),kyoto);
  assert.equal(unknown.coverage,85);
  assert.equal(unknown.percent,100);
  assert.equal(unknown.insufficient,false);
});

test('Yaizu uses the available evidence even without a recorded stock',()=>{
  const ids=['satoimo','daikon','carrot_flower','shiitake_sliced','mizuna','katsuobushi'];
  const answers=[['soup',['soup_shoyu']],['mochi',['mochi_sheep_square']],['mochiCooking',['plain']],['dashi',['katsuo']],
    ...questions.filter(q=>q.multiple).map(q=>[q.id,ids.filter(id=>q.options.some(o=>o.value===id))])];
  const [best]=rankRecipes(newBowl(answers),survey,config);
  assert.equal(best.recipe.id,'R22-01');
  assert.equal(best.coverage,85);
  assert.equal(best.percent,100);
  assert.equal(best.insufficient,false);
  const partial=match(newBowl([...answers,['mochiCooking',['grilled']]]),best.recipe);
  assert.ok(partial.percent<100);
  assert.equal(partial.insufficient,false);
  const sparse=match(newBowl(answers.slice(0,1)),best.recipe);
  assert.equal(sparse.percent,100);
  assert.equal(sparse.insufficient,true);
});

test('changing only the stock can change the regional result',()=>{
  const base=[['soup',['soup_shoyu']],['vegetables',['daikon']]];
  for(const [id,region] of [['haze','宮城県'],['ago','福岡県']]){
    const [best]=rankRecipes(newBowl([...base,['dashi',[id]]]),survey,config);
    assert.equal(best.recipe.prefecture,region);
    assert.ok(best.matches[0].includes('出汁'));
  }
});

test('regional names search and score as one choice without changing source records',()=>{
  for(const [key,names] of [['green_onion',['細ねぎ']],['koya_dofu',['凍み豆腐']],
    ['tofu',['絹豆腐']],['shimeji',['白しめじ','茶しめじ']]]){
    const group=questions.find(q=>q.multiple && q.options.some(o=>o.value===key));
    for(const query of names){
      assert.ok(ingredientChoices(group.options,{query}).some(o=>o.value===key));
      assert.ok(survey.recipes.some(r=>r.ingredients.includes(foodId(query))));
    }
    const recipe={...kyoto,ingredients:names.map(foodId)};
    const result=match(newBowl([[group.id,[key]]]),recipe);
    assert.equal(result.percent,100);
    assert.equal(result.matches.length,1);
  }
});

test('Yaizu and Toyama differ with six foods, even without stock or with finish skipped',()=>{
  const toyama=survey.recipes.find(r=>r.id==='Z16');
  const dish={...fullDish('soup_shoyu','satoimo','daikon','carrot_flower','shiitake_sliced','mizuna','katsuobushi'),mochiCooking:'plain'};
  const [first,second]=rankRecipes(dish,survey,config);
  assert.equal(first.recipe.id,'R22-01');
  assert.equal(first.percent,100);
  assert.ok(!first.tied && second.percent<100);
  assert.equal(match(dish,toyama).percent,60);
  assert.equal(match({...dish,dashi:new Set(['katsuo'])},toyama).percent,45);
  assert.equal(match({...dish,ingredients:new Set([foodId('青ねぎ')])},toyama).percent,100);
  const base=[['soup',['soup_shoyu']],['finish',null]];
  assert.equal(match(newBowl(base),toyama).coverage,30);
  assert.equal(match(newBowl([...base,['vegetables',['daikon']]]),toyama).coverage,70);
  assert.equal(match(newBowl([...base,['finish',[]]]),toyama).percent,43);
});

test('extra selectable ingredients lower the score for every regional example',()=>{
  const base=fullDish('soup_shoyu');
  for(const recipe of survey.recipes){
    const known=new Set(recipe.ingredients.map(id=>config.ingredientImageReuse[id]?.comparisonFoodId??id));
    const extra=[...base.comparableFoods].find(id=>!known.has(id));
    const dish={...base,soup:recipe.soup,mochi:recipe.mochi,mochiCooking:recipe.mochiCooking,ingredients:new Set([extra])};
    assert.ok(match(dish,recipe).percent<100,recipe.id);
  }
});

test('all 109 recorded visible foods have a selectable counterpart, shared ID or explicit generic rule',()=>{
  const {comparableFoods}=fullDish('soup_shoyu');
  const ids=new Set(survey.recipes.flatMap(r=>r.ingredients));
  assert.equal(ids.size,109);
  for(const id of ids){
    const options=config.genericIngredients[id]??[config.ingredientImageReuse[id]?.comparisonFoodId??id];
    assert.ok(options.length && options.every(k=>comparableFoods.has(k)),survey.foods[id]);
  }
  for(const [generic,first,second] of [['ねぎ','long_onion','green_onion'],['きのこ','maitake','enoki'],['海苔','iwa_nori','nama_nori']]){
    const recipe={...kyoto,soup:null,mochi:null,mochiCooking:null,ingredients:[foodId(generic)]};
    assert.equal(match(fullDish('soup_shoyu',first),recipe).percent,100);
    assert.equal(match(fullDish('soup_shoyu',first,second),recipe).percent,50);
    assert.equal(match(fullDish('soup_shoyu',second),{...recipe,ingredients:[config.assetIds.ingredients[first]]}).percent,0);
  }
});
test('new cooking details score once and fried mochi has its own comparison',()=>{
  for(const [method,key] of [['separate','plain'],['grilled_simmered','grilled'],['fried','fried']]){
    const dish=newBowl([['mochiCooking',[method]]]);
    assert.equal(dish.mochiCooking,key);
    assert.equal(match(dish,{...kyoto,mochiCooking:key}).percent,100);
  }
  for(const [rid,soup,mochi,cooking] of [
    ['C4107','soup_mentsuyu','mochi_square','fried'],['C4457','soup_milk_miso','mochi_square','grilled'],
    ['C5001','soup_unseasoned','mochi_round','plain'],['Z37','soup_shiromiso','mochi_filled','plain'],
    ['R19-01','soup_shoyu','mochi_rice_dumpling','plain'],['C4803','soup_sumashi','mochi_hanabira','grilled']]){
    const recipe=survey.recipes.find(r=>r.id===rid);
    const dish=newBowl([['soup',[soup]],['mochi',[mochi]],['mochiCooking',[cooking]]]);
    assert.equal(match(dish,recipe).percent,100,rid);
  }
});
test('white and pink kamaboko share one score and serving kinako separately leaves scores unchanged',()=>{
  const entries=[['soup',['soup_light_miso']],['finish',['kinako']],['other',['kamaboko','white_kamaboko']]];
  const side=[...entries,['kinakoSide',[true]]];
  assert.equal(newBowl(entries).ingredients.size,2);
  assert.deepEqual(newBowl(entries),newBowl(side));
  assert.equal(stateFromAnswers(questions,new Map(side)).kinakoSide,true);
});
