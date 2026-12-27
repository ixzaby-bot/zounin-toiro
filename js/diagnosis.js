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
  return {
    soup: mapped('soup', single(answers, 'soup')),
    mochi: excluded ? null : mochi,
    mochiCooking: noMochi || excluded ? null : single(answers, 'mochiCooking'),
    comparableFoods, ingredients
  };
}

// A related set (e.g. fish and roe) shares one vote. Mixed regional
// signatures split the strongest vote instead of stacking bonuses.
function compareSignatures(dish, recipe, candidates, config) {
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
  return {budget, ratio:total ? matched/total : 0, highlights};
}

export function compareRecipe(dish, recipe, config, foods) {
  let points = 0, coverage = 0, evidence = 0;
  const matches = [];
  function add(key, ratio, count) {
    const weight = config.weights[key];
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
      value: config.weights[key] * ratio
    });
  }
  // Recipe IDs preserve the source record. Only the comparison set merges
  // ingredients covered by an explicitly shared question option.
  const candidates = new Map();
  for (const sourceId of recipe.ingredients) {
    const id = config.ingredientImageReuse?.[sourceId]?.comparisonFoodId ?? sourceId;
    if (!dish.comparableFoods.has(id)) continue;
    if (!candidates.has(id) || sourceId === id) candidates.set(id, sourceId);
  }
  // A recipe consisting entirely of unavailable or skipped foods cannot score this section.
  if (dish.comparableFoods.size && (candidates.size || !recipe.ingredients.length)) {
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
  const signature=compareSignatures(dish,recipe,candidates,config);
  const score = 100 * (points + signature.budget * signature.ratio) / (coverage + signature.budget);
  const priority=match=>Number(signature.highlights.has(match.key));
  const percent = Math.round(score);
  return {
    recipe, score, percent, coverage, signatureMatch:signature.ratio>0,
    insufficient: coverage < config.minimumWeight || evidence < config.minimumEvidence,
    limitedPerfect: percent === 100 && coverage < Object.values(config.weights).reduce((total, weight)=>total+weight, 0),
    matches: matches.sort((a,b)=>priority(b)-priority(a) || b.value-a.value).slice(0,config.featureLimit).map(match=>match.text)
  };
}

export function rankRecipes(dish, survey, config) {
  const compare = (a,b)=>b.score-a.score || b.coverage-a.coverage || a.recipe.id.localeCompare(b.recipe.id);
  const results = survey.recipes.filter(recipe=>recipe.verificationStatus==='source_recorded' || recipe.verificationStatus==='verified')
    .map(recipe=>compareRecipe(dish,recipe,config,survey.foods)).filter(Boolean).sort(compare);
  const regional = new Map();
  for (const result of results) {
    if (!regional.has(result.recipe.prefecture)) regional.set(result.recipe.prefecture,result);
  }
  // A skipped category should not bury an exact signature. Keep the reference warning.
  const defer=result=>Number(result.insufficient && !result.signatureMatch);
  const top = [...regional.values()].sort((a,b)=>defer(a)-defer(b) || compare(a,b));
  return top.slice(0,config.resultLimit).map((result,index)=>{
    const peers=top.filter(peer=>peer.percent===result.percent && peer.insufficient===result.insufficient && peer.limitedPerfect===result.limitedPerfect);
    return {...result,tied:peers.length>1,rank:top.indexOf(peers[0])+1};
  });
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
  const {recipe,percent,insufficient,limitedPerfect}=best;
  const prefecture=recipe.prefecture.replace(/[都府県]$/,'');
  const message=config.messages.find(entry=>percent>=entry.min)?.text.replace('{prefecture}',prefecture);
  const reference=insufficient || limitedPerfect;
  panel.append(h('p',reference ? config.insufficientMessage : message,'diagnosis-headline'));
  if (best.tied) panel.append(h('p','同率の地域があります。'));
  if (best.matches.length) panel.append(h('p','一致・類似した特徴：'+best.matches.join('、')));
  const list=h('ol','','diagnosis-candidates');
  list.setAttribute('aria-label','似ている地域と出典');
  for (const item of results) {
    const row=h('li','');
    const {recipe}=item;
    const score=item.insufficient || item.limitedPerfect ? '参考' : '一致度 '+item.percent+'％';
    const heading=h('div','','diagnosis-candidate-heading');
    heading.append(h('strong',(item.tied?'同率':'')+item.rank+'位 '+recipe.prefecture),
      h('span',score,'diagnosis-score'));
    row.append(heading,h('span',recipe.name,'diagnosis-dish'));
    if (recipe.sourceUrl?.startsWith('https://www.jatcc.or.jp/')) {
      const link=h('a','出典：'+(recipe.sourceName || '全国調理師養成施設協会'));
      Object.assign(link,{href:recipe.sourceUrl,target:'_blank',rel:'noopener noreferrer'});
      row.append(link);
    } else if (recipe.sourceName) row.append(h('small','出典：'+recipe.sourceName));
    list.append(row);
  }
  panel.append(list,h('p','資料に採録されたお雑煮との比較です。','diagnosis-note'));
}
