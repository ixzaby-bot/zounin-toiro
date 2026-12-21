import {DEFAULT_STATE,resolveMochi} from './layout.js';
import {bowlOptions} from './bowls.js';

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
        }))
      : question.options
  }));
  if (basic.some(q => !q.options?.length)) throw Error('基本設定の回答候補がありません');
  const groups = definitions.groups.map(group => ({
    ...group, multiple: true,
    options: catalog.assets.filter(a => a.foodGroup === group.id).map(a => ({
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
    if (!question.multiple) state[question.field] = values[0];
    else for (const option of question.options) {
      if (values.includes(option.value)) state[option.field].push(option.value);
    }
  }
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
  const back = $('question-back');
  const noMochi = $('question-no-mochi');
  const shapeIndex = questions.findIndex(q => q.id === 'mochi');
  const afterMochi = questions.findIndex(q => q.id === MOCHI_QUESTIONS.at(-1)) + 1;
  const skip = $('question-skip');
  const finish = $('question-finish');
  const returnResult = $('question-cancel');
  const navigation = $('question-navigation');
  const answers = new Map();
  const firstGroup = questions.findIndex(q => q.multiple);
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
    options.replaceChildren(...question.options.map(option => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = question.multiple ? 'checkbox' : 'radio';
      input.name = 'answer';
      input.checked = selected.includes(option.value);
      input.addEventListener('change', () => {
        answers.set(question.id, question.multiple
          ? question.options.filter((_, i) => options.elements[i].checked).map(choice => choice.value)
          : [option.value]);
        if(question.id==='mochi')answers.delete('without-mochi');
        next.disabled = false;
        updateProgress();
      });
      label.append(input);
      if (option.asset) label.append(preview(option.previewAsset ?? option.asset));
      label.append(document.createTextNode(option.label));
      return label;
    }));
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
  $('adjust-ingredients').onclick = () => openQuestion(Math.max(0,firstGroup));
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
