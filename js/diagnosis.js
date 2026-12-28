import {cookingCategory} from './layout.js';
import {dashiLabels,comparableDashi} from './dashi.js';

const single = (answers, id) => answers.get(id)?.[0] ?? null;

export function diagnosisAnswers(questions, answers, config) {
  const mapped = (dimension, value) => config.assetIds[dimension][value] ?? null;
  const foodId = assetId => mapped('ingredients', assetId) ?? 'game:' + assetId;
  const comparableFoods = new Set();
  const ingredients = new Set();
  for (const question of questions.filter(q => q.multiple)) {
    const selected = answers.get(question.id);
    if (selected == null) continue;
    for (const option of question.options) comparableFoods.add(foodId(option.value));
    for (const id of selected) ingredients.add(foodId(id));
  }
  const noMochi = answers.has('without-mochi');
  const mochi = noMochi ? 'none' : mapped('mochi', single(answers, 'mochi'));
  const excluded = config.excludedMochiTypes?.includes(mochi);
  const soup=mapped('soup',single(answers,'soup'));
  return {
    soup,
    dashi:new Set(soup==='azuki'?[]:(answers.get('dashi')??[]).filter(comparableDashi)),
    mochi: excluded ? null : mochi,
    mochiCooking: noMochi || excluded ? null : cookingCategory(single(answers, 'mochiCooking')),
    comparableFoods, ingredients
  };
}

// A related set (e.g. fish and roe) shares one vote. Mixed regional
// signatures split the strongest vote instead of stacking bonuses.
function compareSignatures(dish, recipe, candidates, config, stock) {
  let budget=0, total=0, matched=0;
  const highlights=new Set();
  for (const group of config.signatureGroups ?? []) {
    const soup=group.soup && dish.soup===group.soup && recipe.soup!=null;
    const selected=group.foods.filter(id=>dish.comparableFoods.has(id) && dish.ingredients.has(id));
    if (!soup && !selected.length) continue;
    const weight=soup ? group.soupWeight : group.weight;
    total+=weight;
    budget=Math.max(budget,weight);
    if (soup && recipe.soup===dish.soup) highlights.add('soup');
    const shared=selected.filter(id=>candidates.has(id));
    for (const id of shared) highlights.add(id);
    if (soup ? recipe.soup===dish.soup : shared.length) matched+=weight;
  }
  for(const id of stock.size ? dish.dashi : []){
    const weight=config.dashiBonuses[id];
    if(!weight)continue;
    total+=weight;
    budget=Math.max(budget,weight);
    if(stock.has(id)){
      matched+=weight;
      highlights.add('dashi');
    }
  }
  return {budget, ratio:total ? matched/total : 0, highlights};
}

export function compareRecipe(dish, recipe, config, foods) {
  let points = 0, coverage = 0, evidence = 0;
  const matches = [];
  const weights=dish.dashi?.size ? config.withDashi : config.weights;
  const stock=new Set(dish.dashi?.size ? recipe.dashi?.filter(comparableDashi) : []);
  function add(key, ratio, count) {
    const weight = weights[key];
    coverage += weight;
    points += ratio * weight;
    evidence += count;
  }
  for (const key of ['soup','mochi','mochiCooking']) {
    if (dish[key] == null || recipe[key] == null) continue;
    const exact = dish[key] === recipe[key];
    const partial = config.partial[key]?.[dish[key]]?.[recipe[key]] ?? 0;
    const alternative = key === 'soup' ? recipe.soupAlternates?.[dish[key]] ?? 0 : 0;
    const ratio = exact ? 1 : Math.max(partial, alternative);
    add(key, ratio, 1);
    if (ratio) matches.push({
      key,
      text: (config.featureLabels[key]?.[dish[key]] ?? dish[key]) + (exact ? '' : 'に近い'),
      value: weights[key] * ratio
    });
  }
  if(stock.size){
    const shared=[...stock].filter(id=>dish.dashi.has(id));
    const ratio=shared.length/new Set([...stock,...dish.dashi]).size;
    add('dashi',ratio,1);
    if(shared.length)matches.push({key:'dashi',text:shared.map(id=>dashiLabels[id]).join('＋')+'の出汁',value:weights.dashi*ratio});
  }
  // Recipe IDs preserve the source record. Only the comparison set merges
  // ingredients covered by an explicitly shared question option.
  const candidates = new Map();
  for (const sourceId of recipe.ingredients) {
    const id = config.ingredientImageReuse?.[sourceId]?.comparisonFoodId ?? sourceId;
    if (!dish.comparableFoods.has(id)) continue;
    if (!candidates.has(id) || sourceId === id) candidates.set(id, sourceId);
  }
  // A general name in the source can match one selected member, never the reverse.
  // Keep additional varieties in the union and reserve specific matches first.
  for(const sourceId of recipe.ingredients){
    const members=config.genericIngredients?.[sourceId];
    if(!members || candidates.has(sourceId))continue;
    const choices=members.filter(id=>dish.comparableFoods.has(id) && !candidates.has(id));
    if(!choices.length)continue;
    const selected=choices.find(id=>dish.ingredients.has(id));
    candidates.set(selected??sourceId,sourceId);
  }
  // Exclude unavailable foods, but still count extra selections from answered groups.
  if (dish.comparableFoods.size && (candidates.size || dish.ingredients.size || !recipe.ingredients.length)) {
    const union = new Set([...candidates.keys(), ...dish.ingredients]);
    let intersectionWeight = 0, unionWeight = 0;
    for (const id of union) {
      const weight = config.foodWeights[id] ?? 1;
      unionWeight += weight;
      if (!candidates.has(id) || !dish.ingredients.has(id)) continue;
      intersectionWeight += weight;
      const sourceId = candidates.get(id);
      const text = sourceId === id ? foods[id] ?? id : foods[sourceId] + '（' + (foods[id] ?? id) + 'と比較）';
      matches.push({key:id, text, value: weight});
    }
    add('ingredients', unionWeight ? intersectionWeight / unionWeight : 1, Math.max(1, candidates.size));
  }
  if (!coverage) return null;
  // Keep coverage and evidence tied to actual answers, even for a strong match.
  const signature=compareSignatures(dish,recipe,candidates,config,stock);
  const score = 100 * (points + signature.budget * signature.ratio) / (coverage + signature.budget);
  const priority=match=>Number(signature.highlights.has(match.key));
  const percent = Math.round(score);
  return {
    recipe, score, percent, coverage, signatureMatch:signature.ratio>0,
    insufficient: coverage < config.minimumWeight || evidence < config.minimumEvidence,
    matches: matches.sort((a,b)=>priority(b)-priority(a) || b.value-a.value).slice(0,config.featureLimit).map(match=>match.text)
  };
}

const recorded=recipe=>['source_recorded','verified'].includes(recipe.verificationStatus);

export function rankRecipes(dish, survey, config) {
  const compare = (a,b)=>b.score-a.score || b.coverage-a.coverage || a.recipe.id.localeCompare(b.recipe.id);
  const results = survey.recipes.filter(recorded)
    .map(recipe=>compareRecipe(dish,recipe,config,survey.foods)).filter(Boolean).sort(compare);
  const regional = new Map();
  for (const result of results) {
    if (!regional.has(result.recipe.prefecture)) regional.set(result.recipe.prefecture,result);
  }
  // A skipped category should not bury an exact signature. Keep the reference warning.
  const defer=result=>Number(result.insufficient && !result.signatureMatch);
  const top = [...regional.values()].sort((a,b)=>defer(a)-defer(b) || compare(a,b));
  return top.slice(0,config.resultLimit).map((result,index)=>{
    const peers=top.filter(peer=>peer.percent===result.percent && peer.insufficient===result.insufficient);
    return {...result,tied:peers.length>1,rank:top.indexOf(peers[0])+1};
  });
}

const sources=['https://www.jatcc.or.jp/','https://www.ozoni-zukan.jp/','https://chefgohan.gnavi.co.jp/'];
function reference(recipe) {
  const linked=sources.some(prefix=>recipe.sourceUrl?.startsWith(prefix));
  const node=document.createElement(linked?'a':'small');
  node.textContent='参考：'+recipe.sourceName;
  if(linked) Object.assign(node,{href:recipe.sourceUrl,target:'_blank',rel:'noopener noreferrer'});
  return node;
}

export function setupRegionalList(survey,config) {
  const select=document.getElementById('regional-prefecture');
  const list=document.getElementById('regional-examples');
  const recipes=survey.recipes.filter(recorded);
  for(const pref of new Set(recipes.map(r=>r.prefecture))) select.add(new Option(pref,pref));
  const labels={...config.featureLabels.soup,...config.featureLabels.mochi,
    grilled:'焼く',plain:'焼かない',fried:'揚げる'};
  function showExamples(){
    list.replaceChildren();
    for(const recipe of recipes.filter(r=>r.prefecture===select.value)){
      const item=document.createElement('li');
      const features=document.createElement('span');
      features.textContent=[labels[recipe.soup],labels[recipe.mochi],recipe.cookingDetail??labels[recipe.mochiCooking],
        ...recipe.ingredients.map(id=>survey.foods[id])].filter(Boolean).join('・');
      item.append(recipe.name,features);
      if(recipe.dashi?.length){
        const stock=document.createElement('span');
        stock.textContent='出汁：'+recipe.dashi.map(id=>dashiLabels[id]).join(' ＋ ');
        item.append(stock);
      }
      if(recipe.servingNote)features.append('（'+recipe.servingNote+'）');
      item.append(reference(recipe));
      list.append(item);
    }
  }
  select.addEventListener('change',showExamples);
  showExamples();
  document.getElementById('regional-list').hidden=false;
}

export function renderDiagnosis(panel, results, config) {
  const h = (tag, text, className) => {
    const node=document.createElement(tag);
    node.textContent=text;
    if(className)node.className=className;
    return node;
  };
  panel.replaceChildren(h('h2','お雑煮ふるさと診断'));
  panel.hidden=false;
  const [best]=results;
  if (!best) {
    panel.append(h('p',config?.insufficientMessage ?? '診断データを読み込めませんでした。'));
    return;
  }
  const {recipe,percent,insufficient}=best;
  const prefecture=recipe.prefecture;
  const message=config.messages.find(entry=>percent>=entry.min)?.text.replace('{prefecture}',prefecture);
  const headline=best.tied && percent>=60 ? '似ている一椀が、いくつかの地域にありました！' : message;
  panel.append(h('p',insufficient ? config.insufficientMessage : headline,'diagnosis-headline'));
  if (best.tied) panel.append(h('p','同率の地域があります。'));
  if (best.matches.length) panel.append(h('p','一致・類似した特徴：'+best.matches.join('、')));
  const list=h('ol','','diagnosis-candidates');
  list.setAttribute('aria-label','似ている地域と出典');
  for (const item of results) {
    const row=h('li','');
    const {recipe}=item;
    const score=item.insufficient ? '参考' : '一致度 '+item.percent+'％';
    const heading=h('div','','diagnosis-candidate-heading');
    heading.append(h('strong',(item.tied?'同率':'')+item.rank+'位 '+recipe.prefecture),
      h('span',score,'diagnosis-score'));
    row.append(heading,h('span',recipe.name,'diagnosis-dish'));
    if (recipe.sourceName) row.append(reference(recipe));
    list.append(row);
  }
  panel.append(list,h('p','お雑煮は同じ地域でも家庭ごとにさまざま。一致度は複数の資料をもとにした本作独自の目安です。「こんなお雑煮もあるんだ！」と気軽にお楽しみください。','diagnosis-note'));
}
