import {DEFAULT_STATE,resolveMochi} from './layout.js';
import {bowlOptions} from './bowls.js';
import {setupDashi,setSeasoning} from './dashi.js';

const FEATURED_LIMIT = 8;

function normalizeSearch(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, character =>
    String.fromCharCode(character.charCodeAt(0) - 0x60));
}

export function ingredientChoices(options, {query='', subgroup='', expanded=false}={}) {
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  const ordered = [...options].sort((a,b)=>
    (a.asset?.selection?.displayPriority ?? Infinity) - (b.asset?.selection?.displayPriority ?? Infinity));
  const filtered = ordered.filter(option => {
    if (subgroup && (option.asset?.selection?.subcategory ?? 'その他') !== subgroup) return false;
    if (!terms.length) return true;
    const names = [option.label, ...(option.asset?.selection?.aliases ?? [])].map(normalizeSearch);
    return terms.every(term => names.some(name => name.includes(term)));
  });
  return expanded || subgroup || terms.length ? filtered : filtered.slice(0,FEATURED_LIMIT);
}

const MOCHI_QUESTIONS = ['mochi','count','mochiCooking'];

export function resolveQuestions(definitions, catalog) {
  const option = asset => ({value: asset.id, label: asset.name, asset});
  const basic = definitions.questions.map(question => ({
    ...question,
    options: question.source
      ? catalog.assets.filter(a => a.category === question.source.category && !a.parent && !a.variantOf).map(asset => ({
          ...option(asset),
          previewAsset: question.id === 'mochi'
            ? resolveMochi(catalog, {...DEFAULT_STATE, mochi:asset.id, mochiCooking:'plain'})
            : asset
        })).flatMap(item => {
          const choices = question.source.choicesByAsset?.[item.value];
          return choices ? choices.map(choice => ({...item, ...choice})) : [item];
        })
      : question.options
  }));
  if (basic.some(q => !q.options?.length)) throw Error('基本設定の回答候補がありません');
  const soup=basic.find(q=>q.id==='soup');
  soup.options.push({value:'soup_unknown',label:'その他・不明',imageId:'soup_sumashi'});
  const groups = definitions.groups.map(group => ({
    ...group, multiple: true,
    options: catalog.assets.filter(a => a.foodGroup === group.id && !a.selection?.hidden).map(a => ({
      ...option(a), field: a.category === 'garnish' ? 'effects' : 'ingredients'
    }))
  })).filter(group => group.options.length);
  const bowls = bowlOptions(catalog).map(option);
  const defaultValue = catalog.defaultBowl ?? bowls.find(o => o.value === DEFAULT_STATE.bowl)?.value ?? bowls[0]?.value;
  return [...basic.filter(q=>!MOCHI_QUESTIONS.includes(q.id)), ...groups,
    {...definitions.bowl, options: bowls, defaultValue}, ...MOCHI_QUESTIONS.flatMap(id=>basic.filter(q=>q.id===id))];
}

export function stateFromAnswers(questions, answers) {
  const state = structuredClone(DEFAULT_STATE);
  state.ingredients = [];
  for (const question of questions) {
    if (answers.has('without-mochi') && MOCHI_QUESTIONS.includes(question.id)) {
      state.count = 0;
      continue;
    }
    const fallback = question.defaultValue ?? (['mochi','count'].includes(question.id) ? DEFAULT_STATE[question.field] : undefined);
    const values = answers.get(question.id) ?? (fallback === undefined ? [] : [fallback]);
    if ((!question.multiple && values.length !== 1) ||
        values.some(value => !question.options.some(option => option.value === value))) {
      throw Error(`「${question.title}」の回答を確認してください`);
    }
    if (!question.multiple) {
      // Multiple answers can share one illustration while keeping distinct diagnosis IDs.
      const selected = question.options.find(option => option.value === values[0]);
      state[question.field] = selected.imageId ?? selected.asset?.id ?? selected.value;
    }
    else for (const option of question.options) {
      if (values.includes(option.value)) state[option.field].push(option.value);
    }
  }
  if(state.effects.includes('kinako') && answers.get('kinakoSide')?.[0])state.kinakoSide=true;
  return state;
}

export function setupQuestions(questions, generate, reset) {
  const $ = id => document.getElementById(id);
  const title = $('title-screen');
  const form = $('question-screen');
  const cooking = $('cooking-screen');
  const cookingSkip = $('cooking-skip');
  const cookingStatus = $('cooking-status');
  const workspace = $('workspace');
  const options = $('answer-options');
  const next = $('question-next');
  const picker = $('ingredient-picker');
  const search = $('ingredient-search');
  const subgroup = $('ingredient-subcategory');
  const selectedPanel = $('selected-ingredients');
  const selectedCount = $('selected-ingredient-count');
  const selectedList = $('selected-ingredient-list');
  const more = $('ingredient-more');
  let expanded = false;

  search.oninput = event => { if (!event.isComposing) renderChoices(); };
  search.oncompositionend = renderChoices;
  search.onkeydown = event => {
    if(event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) event.preventDefault();
  };
  subgroup.onchange = renderChoices;
  more.onclick = () => {
    expanded = !expanded;
    renderChoices();
  };
  const back = $('question-back');
  const noMochi = $('question-no-mochi');
  const shapeIndex = questions.findIndex(q => q.id === 'mochi');
  const afterMochi = questions.findIndex(q => q.id === MOCHI_QUESTIONS.at(-1)) + 1;
  const skip = $('question-skip');
  const finish = $('question-finish');
  const returnResult = $('question-cancel');
  const navigation = $('question-navigation');
  const answers = new Map();
  const syncDashi=setupDashi(options);
  const side=$('kinako-side');
  side.onchange=()=>answers.set('kinakoSide',[side.checked]);
  function showSideChoice(){
    $('kinako-side-choice').hidden=questions[index].id!=='finish'||!answers.get('finish')?.includes('kinako');
    side.checked=Boolean(answers.get('kinakoSide')?.[0]);
  }
  let index = 0;
  let resultAnswers;
  let skipCooking;

  cooking.onclick = () => {
    if (!skipCooking || cookingSkip.disabled) return;
    cookingStatus.textContent = 'お雑煮の合成を待っています…';
    cookingStatus.focus({preventScroll: true});
    cookingSkip.disabled = true;
    skipCooking();
  };
  cookingStatus.tabIndex = -1;

  function show(screen, heading, reveal = false) {
    workspace.classList.toggle('result-reveal', reveal);
    for (const panel of [title, form, cooking, workspace]) panel.hidden = panel !== screen;
    $(heading).focus({preventScroll: true});
    window.scrollTo(0, 0);
  }

  function preview(asset) {
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    if(asset.id.startsWith('mochi_hanabira'))img.style.transform='scaleY(.6)';
    if(asset.id.startsWith('mochi_rice_dumpling'))img.style.transform='scale(.65)';
    if(asset.id==='white_onion')img.style.filter='saturate(.15) brightness(1.2)';
    if(asset.id==='white_kamaboko')img.style.filter='saturate(.1) brightness(1.08)';
    if(asset.id==='spinach')img.style.filter='hue-rotate(18deg) brightness(.82)';
    img.src = asset.thumbnail ?? asset.path;
    img.addEventListener('error', () => { img.hidden = true; });
    return img;
  }

  function updateProgress() {
    const done = questions.filter(q=>answers.has(q.id) || (answers.has('without-mochi') && MOCHI_QUESTIONS.includes(q.id))).length;
    const meter=$('question-meter');
    meter.setAttribute('aria-valuemax',questions.length);
    meter.setAttribute('aria-valuenow',done);
    meter.firstElementChild.style.width=`${done / questions.length * 100}%`;
    $('question-progress').textContent = `${done} / ${questions.length} 問完了 · 残り ${questions.length-done} 問`;
    for(const tab of navigation.children)tab.classList.toggle('answered',answers.has(tab.dataset.question));
  }

  function updateIngredient(question, id, checked) {
    const selected = new Set(answers.get(question.id) ?? []);
    if (checked) selected.add(id);
    else selected.delete(id);
    answers.set(question.id, question.options.filter(option=>selected.has(option.value)).map(option=>option.value));
    updateProgress();
    showSideChoice();
    renderSelected(question);
  }

  function renderSelected(question) {
    const selected = answers.get(question.id) ?? [];
    selectedPanel.hidden = !selected.length;
    if (!selected.length) selectedPanel.open = false;
    selectedCount.textContent = '選択済み（' + selected.length + '）';
    selectedList.replaceChildren(...question.options.filter(option=>selected.includes(option.value)).map(option=>{
      const item = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = option.label + ' ×';
      remove.setAttribute('aria-label', option.label + 'を選択解除');
      remove.onclick = () => {
        const index = [...selectedList.children].indexOf(item);
        updateIngredient(question,option.value,false);
        const checkbox = options.querySelector('input[value="' + CSS.escape(option.value) + '"]');
        if (checkbox) checkbox.checked = false;
        const nextItem = selectedList.children[Math.min(index, selectedList.children.length - 1)];
        (nextItem?.firstElementChild ?? search).focus();
      };
      item.append(remove);
      return item;
    }));
  }

  function renderChoices() {
    const question = questions[index];
    const selected = answers.get(question.id) ?? (question.defaultValue === undefined ? [] : [question.defaultValue]);
    const query = search.value.trim();
    const filtered = Boolean(query || subgroup.value);
    const choices = question.multiple
      ? ingredientChoices(question.options,{query,subgroup:subgroup.value,expanded})
      : question.options;
    const request = $('ingredient-request');
    request.hidden = !question.multiple;
    request.classList.toggle('no-match', !choices.length);
    request.textContent = choices.length ? '＋ 具材をリクエスト' : '見つからない具材をリクエスト';
    more.hidden = !question.multiple || filtered || question.options.length <= FEATURED_LIMIT;
    more.setAttribute('aria-expanded', expanded);
    more.textContent = expanded ? '定番具材だけを見る' : 'もっと具材を見る（全' + question.options.length + '種類）';
    $('ingredient-results').textContent = filtered
      ? (choices.length ? choices.length + '件の具材' : '該当する具材はありません。')
      : '';
    options.replaceChildren(...choices.map(option => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = question.multiple ? 'checkbox' : 'radio';
      input.name = 'answer';
      input.value = option.value;
      input.checked = selected.includes(option.value);
      input.addEventListener('change', () => {
        if (question.multiple) {
          updateIngredient(question, option.value, input.checked);
        } else {
          if(question.id==='soup'){
            setSeasoning(answers,option.value);
            syncDashi(answers);
            $('question-hint').textContent=seasoningHint(question);
          }else answers.set(question.id,[option.value]);
          if(question.id==='mochi')answers.delete('without-mochi');
          next.disabled = false;
          updateProgress();
        }
      });
      label.append(input);
      if (option.asset) label.append(preview(option.previewAsset ?? option.asset));
      label.append(document.createTextNode(option.label));
      return label;
    }));
  }

  function seasoningHint(question){
    if(answers.get('soup')?.[0]==='soup_azuki')return '小豆汁は出汁を選ばずに進みます。';
    return answers.get('soup')?.[0]==='soup_unknown'
      ? 'すまし汁の画像で表示し、味付けは診断から外します。' : question.hint;
  }

  function showQuestion() {
    const question = questions[index];
    const selected = answers.get(question.id) ?? (question.defaultValue === undefined ? [] : [question.defaultValue]);

    $('question-title').textContent = question.title;
    $('question-hint').textContent = question.hint ?? (question.multiple ? 'いくつでも選べます。' : '');
    noMochi.hidden = index !== shapeIndex;
    back.textContent = index === 0 ? 'タイトルに戻る' : '前の質問';
    next.textContent = index === questions.length - 1 ? 'お雑煮を作る' : '次の質問';
    next.disabled = !question.multiple && !selected.length;
    skip.hidden = !question.multiple;
    finish.hidden = !question.multiple;
    finish.textContent = answers.has('mochi') || answers.has('without-mochi') ? 'ここまでで完成' : '角餅1個で途中完成';
    returnResult.hidden = !resultAnswers;
    $('question-status').textContent = '';
    navigation.replaceChildren(...questions.flatMap((q, target) => {
      if (!q.multiple) return [];
      const link = document.createElement('button');
      link.type = 'button';
      link.textContent = q.title;
      link.dataset.question=q.id;
      if(target===index)link.setAttribute('aria-current','step');
      link.onclick = () => { index = target; showQuestion(); };
      return [link];
    }));
    updateProgress();
    expanded = false;
    search.value = '';
    selectedPanel.open = false;
    showSideChoice();
    picker.hidden = !question.multiple;
    options.classList.toggle('ingredient-options',question.multiple);
    const categories = new Set(question.options.map(option=>option.asset?.selection?.subcategory ?? 'その他'));
    subgroup.replaceChildren(new Option('すべて',''), ...[...categories].map(label=>new Option(label,label)));
    $('ingredient-subcategory-field').hidden = categories.size <= 1;
    if (question.multiple) renderSelected(question);
    renderChoices();
    options.classList.toggle('seasoning',question.id==='soup');
    syncDashi(question.id==='soup'?answers:null);
    if(question.id==='soup')$('question-hint').textContent=seasoningHint(question);
    show(form, 'question-title');
  }

  function openQuestion(target) {
    index = target;
    showQuestion();
  }

  const confirm = $('restart-dialog');
  $('more-bowl').onclick = () => {
    confirm.returnValue = '';
    confirm.showModal();
  };
  confirm.addEventListener('close', () => {
    if (confirm.returnValue !== 'restart') return;
    reset();
    answers.clear();
    resultAnswers = undefined;
    openQuestion(0);
  });

  $('begin').onclick = () => openQuestion(0);
  returnResult.onclick = () => {
    answers.clear();
    for (const [id, values] of resultAnswers) answers.set(id, values);
    show(workspace, 'result-title');
  };
  back.onclick = () => index === 0 ? show(title, 'title-heading') : openQuestion(
    index === afterMochi && answers.has('without-mochi') ? shapeIndex : index - 1
  );
  noMochi.onclick = () => { answers.set('without-mochi', []); advance(afterMochi); };

  async function complete() {
    if (skipCooking) return;
    const soup = questions.findIndex(q=>q.id==='soup');
    if(!answers.has('soup')){
      openQuestion(soup);
      $('question-status').textContent='完成する前に汁を選んでください。';
      return;
    }
    updateProgress();
    let timer;
    const presentation = new Promise(resolve => {
      skipCooking = () => {
        clearTimeout(timer);
        resolve();
      };
      timer = setTimeout(skipCooking, 2000);
    });
    cookingSkip.disabled = false;
    cookingStatus.textContent = '';
    show(cooking, 'cooking-title');
    try {
      await Promise.all([presentation, generate(stateFromAnswers(questions, answers), new Map(answers))]);
      resultAnswers = new Map(answers);
      show(workspace, 'result-title', true);
    } catch (error) {
      showQuestion();
      $('question-status').textContent = `お雑煮を作れませんでした。 ${error.message}`;
    } finally {
      skipCooking();
      skipCooking = undefined;
    }
  }

  function advance(target = index + 1) {
    if (target >= questions.length) void complete();
    else openQuestion(target);
  }

  skip.onclick = () => {
    answers.set(questions[index].id, null);
    advance();
  };
  finish.onclick = complete;
  $('question-form').onsubmit = event => {
    event.preventDefault();
    if (next.disabled) return;
    const q = questions[index];
    if (!q.multiple && answers.get(q.id) == null && q.defaultValue!==undefined) answers.set(q.id,[q.defaultValue]);
    if (q.id === 'mochi') answers.delete('without-mochi');
    if (q.multiple && !answers.has(q.id)) answers.set(q.id, []);
    advance();
  };
  return {
    setBowl(id) {
      if (!questions.find(q=>q.id==='bowl').options.some(option => option.value === id)) return;
      answers.set('bowl', [id]);
      resultAnswers?.set('bowl', [id]);
    }
  };
}
