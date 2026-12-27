import {setupSharing,shareText,drawLogo} from './sharing.js';
import {POSTCARD_WIDTH as WIDTH, POSTCARD_HEIGHT as HEIGHT, postcardTemplates} from './postcard-templates.js';

const segmenter = Intl.Segmenter ? new Intl.Segmenter('ja', {granularity: 'grapheme'}) : null;
const characters = text => segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);

export function wrapCardText(text, width, measure) {
  return text.split('\n').flatMap(paragraph => {
    const lines = [];
    let line = '';
    for (const character of characters(paragraph.trim())) {
      if (line && measure(line + character) > width) {
        lines.push(line.trimEnd());
        line = '';
      }
      if (line || character.trim()) line += character;
    }
    return [...lines, line.trimEnd()];
  });
}

export function fitCardText(text, width, maxLines, maxSize, minSize, measure) {
  let lines;
  const value = text.trim();
  for (let size = maxSize; size >= minSize; size--) {
    lines = wrapCardText(value, width, line => measure(line, size));
    if (lines.length <= maxLines) return {lines, size, truncated: false};
  }
  const kept = lines.slice(0, maxLines);
  const last = characters(kept.at(-1));
  while (last.length && measure(last.join('') + '…', minSize) > width) last.pop();
  kept[maxLines - 1] = last.join('').trimEnd() + '…';
  return {lines: kept, size: minSize, truncated: true};
}

function ink(ctx, text, {y, width, rows, maxSize, minSize, face}) {
  const font = size => `${size}px ${face}`;
  const {lines, size, truncated} = fitCardText(text, width, rows, maxSize, minSize, (line, size) => {
    ctx.font = font(size);
    return ctx.measureText(line).width;
  });
  ctx.font = font(size);
  const step = size * 1.28;
  lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, y + step * (i - (lines.length - 1) / 2), width));
  return truncated;
}

function paintBackground(ctx, template, image) {
  ctx.fillStyle = template.paper;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (image) {
    ctx.drawImage(image, 0, 0, WIDTH, HEIGHT);
    return;
  }
  ctx.strokeStyle = template.accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(54, 54, WIDTH - 108, HEIGHT - 108);
  ctx.strokeStyle = template.motif;
  ctx.lineWidth = 2;
  ctx.strokeRect(66, 66, WIDTH - 132, HEIGHT - 132);
  ctx.fillStyle = template.motif;
  for (const [x, y, scale] of [[155, 190, 1], [1055, 275, .7], [1040, 1595, 1.1], [155, 1510, .65]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    for (let petal = 0; petal < 5; petal++) {
      ctx.rotate(Math.PI * 2 / 5);
      ctx.beginPath();
      ctx.ellipse(0, -21, 13, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function visibleBounds({data, width, height}) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const padding = 12;
  const x = Math.max(0, left - padding), y = Math.max(0, top - padding);
  return {x, y, width: Math.min(width, right + padding + 1) - x, height: Math.min(height, bottom + padding + 1) - y};
}

export function drawPostcard(ctx, bowl, bounds, design, template, image) {
  paintBackground(ctx, template, image);
  if (bounds) {
    const scale = Math.min(790 / bounds.width, 620 / bounds.height) * design.scale / 100;
    const w = bounds.width * scale, h = bounds.height * scale;
    ctx.drawImage(bowl, bounds.x, bounds.y, bounds.width, bounds.height, (WIDTH - w) / 2, 840 - h / 2, w, h);
  }
  ctx.fillStyle = template.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const serif = '"Yu Mincho", "Hiragino Mincho ProN", serif';
  const caption = '"Yu Gothic", "Hiragino Sans", sans-serif';
  const heading = ink(ctx, design.heading, {y: 333, width: 930, rows: design.heading === 'Happy New Year！' ? 1 : 2, maxSize: 116, minSize: 45, face: serif, ...template.text?.heading});
  const message = ink(ctx, design.message, {y: 1375, width: 890, rows: 5, maxSize: 56, minSize: 31, face: caption, ...template.text?.message});
  const year = ink(ctx, design.year, {y: 1606, width: 760, rows: 1, maxSize: 60, minSize: 30, face: serif, ...template.text?.year});
  return heading || message || year;
}

export function setupPostcard(snapshot, saveCanvas, sampleMode) {
  const $ = id => document.getElementById(id);
  const screen = $('postcard-screen'), workspace = $('workspace');
  const open = $('open-postcard'), save = $('postcard-save');
  const canvas = $('postcard-canvas'), ctx = canvas.getContext('2d');
  const form = $('postcard-form'), status = $('postcard-status');
  const fields = Object.fromEntries(['template','heading','headingText','message','messageText','year','yearText','scale']
    .map(name => [name, form.elements.namedItem(name)]));
  const now = new Date();
  const year = now.getFullYear();
  const suggestedYear = Math.max(2027, now.getMonth() === 11 ? year + 1 : year);
  for (const y of [suggestedYear, suggestedYear === year ? year + 1 : year]) {
    fields.year.add(new Option(`${y}年`, `${y}年`));
  }
  fields.year.add(new Option('表示しない', ''));
  fields.year.add(new Option('自由入力', 'custom'));
  for (const template of postcardTemplates) fields.template.add(new Option(template.label, template.id));
  const images = new Map();
  let bowl, bounds, cardYear='';
  const artwork=document.createElement('canvas');
  artwork.width=WIDTH; artwork.height=HEIGHT;
  const sharing=setupSharing({
    root:$('card-share'),save,filename:'zounin-toiro-nengajo.png',saveCanvas,
    output:()=>canvas,text:()=>shareText({year:cardYear}),onLogo:render
  });

  function show(panel, heading) {
    screen.hidden = panel !== screen;
    workspace.hidden = panel !== workspace;
    heading.focus({preventScroll: true});
    window.scrollTo(0, 0);
  }

  function render() {
    if (!bowl || screen.hidden) return;
    const design = {scale: Number(fields.scale.value)};
    for (const key of ['heading', 'message', 'year']) {
      const custom = fields[key].value === 'custom';
      fields[key + 'Text'].parentElement.hidden = !custom;
      design[key] = custom ? fields[key + 'Text'].value : fields[key].value;
    }
    form.querySelector('output').textContent = design.scale + '%';
    const template = postcardTemplates.find(entry => entry.id === fields.template.value);
    if (template.image && !images.has(template.id)) {
      const image = new Image();
      images.set(template.id, {pending: true});
      image.src = template.image.href;
      image.decode().then(
        () => images.set(template.id, {image}),
        () => images.set(template.id, {failed: true})
      ).then(render);
    }
    const asset = images.get(template.id);
    const truncated = drawPostcard(artwork.getContext("2d"), bowl, bounds, design, template, asset?.image);
    ctx.drawImage(artwork,0,0);
    cardYear=design.year;
    sharing.enableLogo(!sampleMode() && template.logo!==false);
    if(sharing.branded())drawLogo(ctx,{x:600,y:1660,width:195,color:template.ink,...template.logo});
    sharing.setPending(Boolean(asset?.pending));
    sharing.refresh();
    status.textContent = asset?.failed ? '背景画像を読み込めなかったため、同じ配色の背景で表示しています。'
      : asset?.pending ? '背景画像を読み込んでいます…'
      : truncated ? '長い文字は末尾を省略して表示しています。' : '';
  }

  open.onclick = () => {
    try {
      bowl = snapshot();
      bounds = visibleBounds(bowl.getContext('2d').getImageData(0, 0, bowl.width, bowl.height));
    } catch (error) {
      $('status').textContent = error.message;
      return;
    }
    workspace.classList.remove('result-reveal');
    sharing.reset();
    show(screen, $('postcard-title'));
    render();
  };
  $('postcard-back').onclick = () => {
    bowl = bounds = undefined;
    show(workspace, open);
  };
  form.oninput = event => { if(!event.target.closest('.share-panel'))render(); };
  form.onsubmit = event => event.preventDefault();
}
