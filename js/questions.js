import {DEFAULT_STATE} from './layout.js';

export function resolveQuestions(definitions, catalog) {
  return definitions.questions.map(question => {
    const options = question.source
      ? catalog.assets
        .filter(asset => asset.category === question.source.category && !asset.parent && !asset.variantOf)
        .map(asset => ({value: asset.id, label: asset.name}))
      : question.options;
    if (!options?.length) throw Error(`「${question.title}」の回答候補がありません`);
    return {...question, options};
  });
}

export function stateFromAnswers(questions, answers) {
  const state = structuredClone(DEFAULT_STATE);
  for (const question of questions) {
    const values = answers.get(question.id);
    if (!Array.isArray(values) || (!question.multiple && values.length !== 1) ||
        values.some(value => !question.options.some(option => option.value === value))) {
      throw Error(`「${question.title}」の回答を確認してください`);
    }
    state[question.field] = question.multiple ? [...values] : values[0];
  }
  return state;
}

export function setupQuestions(questions, generate) {
  const byId = id => document.getElementById(id);
  const title = byId('title-screen');
  const form = byId('question-screen');
  const workspace = byId('workspace');
  const options = byId('answer-options');
  const next = byId('question-next');
  const back = byId('question-back');
  const answers = new Map();
  let index = 0;

  function show(screen, heading) {
    for (const panel of [title, form, workspace]) panel.hidden = panel !== screen;
    byId(heading).focus();
    window.scrollTo(0, 0);
  }

  function showQuestion() {
    const question = questions[index];
    if (question.multiple && !answers.has(question.id)) answers.set(question.id, []);
    byId('question-progress').textContent = `${index + 1} / ${questions.length}`;
    byId('question-title').textContent = question.title;
    byId('question-hint').textContent = question.hint ?? '';
    back.textContent = index === 0 ? 'タイトルに戻る' : '前の質問';
    next.textContent = index === questions.length - 1 ? 'お雑煮を作る' : '次の質問';
    next.disabled = !answers.has(question.id);
    byId('question-status').textContent = '';
    options.replaceChildren(...question.options.map(option => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = question.multiple ? 'checkbox' : 'radio';
      input.name = 'answer';
      input.checked = answers.get(question.id)?.includes(option.value) ?? false;
      input.addEventListener('change', () => {
        answers.set(question.id, question.multiple
          ? question.options.filter((_, i) => options.elements[i].checked).map(choice => choice.value)
          : [option.value]);
        next.disabled = false;
      });
      label.append(input, document.createTextNode(option.label));
      return label;
    }));
    show(form, 'question-title');
  }

  byId('begin').addEventListener('click', () => {
    index = 0;
    showQuestion();
  });
  byId('edit-answers').addEventListener('click', () => {
    index = 0;
    showQuestion();
  });
  back.addEventListener('click', () => {
    if (index === 0) show(title, 'title-heading');
    else {
      index--;
      showQuestion();
    }
  });
  byId('question-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (next.disabled) return;
    if (index < questions.length - 1) {
      index++;
      showQuestion();
      return;
    }

    next.disabled = back.disabled = options.disabled = true;
    const status = byId('question-status');
    status.textContent = '素材を読み込み、お雑煮を作っています…';
    try {
      await generate(stateFromAnswers(questions, answers));
      show(workspace, 'result-title');
    } catch (error) {
      status.textContent = `お雑煮を作れませんでした。 ${error.message}`;
    } finally {
      next.disabled = back.disabled = options.disabled = false;
    }
  });
}
