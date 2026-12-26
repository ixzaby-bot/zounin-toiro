export const publicUrl = 'https://ixzaby-bot.github.io/zounin-toiro/';
const copy = {
  intro: 'うちのお雑煮、こんな一椀。',
  question: 'あなたのおうちのお雑煮は？',
  original: '全国のお雑煮と比べた結果、\n前代未聞のオリジナル雑煮が完成しました！',
  tags: '#雑煮ン十色 #うちのお雑煮',
  postcard: 'あけましておめでとうございます！\n\n今年もよろしくお願いします。\n我が家のお雑煮で年賀状を作ってみました。',
  cardTags: '#雑煮ン十色 #お正月'
};

export function shareText({best, original, year} = {}) {
  if (year !== undefined) {
    // Never include personal messages or arbitrary free-form input in a hashtag.
    const digits = year.normalize('NFKC').trim().match(/^(\d{4})年?(?:\s*元旦)?$/);
    return copy.postcard + '\n\n' + copy.cardTags + (digits ? ' #'+digits[1]+'年' : '');
  }
  const parts = [copy.intro];
  if (!best || best.insufficient || best.limitedPerfect) parts.push(copy.question);
  else if (original) parts.push(copy.original);
  else parts.push(`お雑煮ふるさと診断の結果は、\n【${best.recipe.prefecture}・${best.recipe.name}】と一致度${best.percent}％！`, copy.question);
  return [...parts,copy.tags].join('\n\n');
}

export function intentUrl(text) {
  const url = new URL('https://twitter.com/intent/tweet');
  url.searchParams.set('text',text);
  url.searchParams.set('url',publicUrl);
  return url.href;
}

export function drawLogo(ctx, options = {}) {
  const {x=892, y=962, width=182, color='#913e30'} = options;
  ctx.save();
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='900 '+Math.round(width/5)+'px "Yu Mincho","Hiragino Mincho ProN","Noto Serif CJK JP",serif';
  ctx.lineJoin='round';
  ctx.strokeStyle='#fff6e3dc';
  ctx.lineWidth=4;
  ctx.strokeText('雑煮ン十色',x,y,width);
  ctx.fillStyle=color;
  ctx.fillText('雑煮ン十色',x,y,width);
  ctx.restore();
}

export function sharePayload(api,file,text,forX=false) {
  const files=[file];
  if (!api.share || !api.canShare?.({files})) return null;
  // A separate URL can be treated as a link preview instead of a photo.
  const full=forX ? {files,text:text+'\n\n'+publicUrl} : {files,text,url:publicUrl};
  return api.canShare(full) ? full : {files};
}

function pngFile(canvas,name) {
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if (!blob) return reject(Error('PNG'));
    resolve(new File([blob],name,{type:'image/png'}));
  },'image/png'));
}

export function setupSharing({root,save,filename,output,text,saveCanvas,onLogo}) {
  root.append(document.getElementById('share-controls').content.cloneNode(true));
  const get=selector=>root.querySelector(selector);
  get('.share-buttons').append(save);
  const only=get('.share-only');
  const logo=get('input'), share=get('.share-image'), note=get('[role=status]');
  const details=get('.share-draft'), draft=get('textarea');
  const x=get('.share-x'), web=get('.x-web'), copyImage=get('.copy-image');
  const canCopy=Boolean(navigator.clipboard?.write && window.ClipboardItem);
  copyImage.hidden=!canCopy;
  if(!canCopy) web.querySelector('p').textContent='「画像を保存」で保存した画像を、Xの投稿画面で添付してください。';
  if(!navigator.share||!navigator.canShare) get('.share-hint').textContent='「Xで共有」で画像の添付方法を確認できます。';
  let branding=true, busy=false;
  const fullText=()=>text()+'\n\n'+publicUrl;
  function refresh() {
    only.hidden=true;
    draft.value=fullText();
    note.textContent='';
  }
  function fallback(forX=false) {
    refresh();
    if(forX){
      web.open=true;
      web.querySelector('summary').focus();
      note.textContent='この環境ではXに直接画像を渡せません。';
      return;
    }
    details.open=true;
    note.textContent='画像を保存し、投稿文をコピーして共有先に貼り付けてください。';
  }
  logo.onchange=onLogo;
  copyImage.onclick=async()=>{
    if(save.disabled)return;
    try {
      // Start the clipboard write in the tap handler, even while PNG encoding runs.
      await navigator.clipboard.write([new ClipboardItem({'image/png':pngFile(output(),filename)})]);
      note.textContent='画像をコピーしました。Xの投稿欄に貼り付けてください。';
    } catch {
      note.textContent='画像をコピーできませんでした。「画像を保存」で保存し、Xで添付してください。';
    }
  };
  get('.open-x').onclick=()=>{
    window.open(intentUrl(text()),'_blank','noopener,noreferrer');
    note.textContent='Xで画像を貼り付けるか、保存した画像を添付してください。';
  };
  get('.share-copy').onclick=async()=>{
    draft.value=fullText();
    try {
      await navigator.clipboard.writeText(draft.value);
      note.textContent='投稿文とURLをコピーしました。';
    } catch {
      draft.focus(); draft.select();
      note.textContent='選択した投稿文をコピーしてください。';
    }
  };
  save.onclick=()=>saveCanvas(output(),filename,message=>{note.textContent=message;});
  async function send(filesOnly,forX=false){
    if (busy||save.disabled) return;
    if (!navigator.share||!navigator.canShare) return fallback(forX);
    busy=true;
    x.disabled=share.disabled=true;
    note.textContent='';
    let combined=false;
    try {
      const message=text();
      const file=await pngFile(output(),filename);
      const payload=sharePayload(navigator,file,message,forX);
      if (!payload) return fallback(forX);
      combined=!filesOnly && Boolean(payload.text);
      await navigator.share(combined ? payload : {files:payload.files});
      if (!combined) {
        details.open=true;
        note.textContent='画像のみ共有しました。投稿文は下からコピーできます。';
      }
    } catch(error) {
      if (error.name==='AbortError') note.textContent='共有をキャンセルしました。';
      else {
        fallback(forX);
        if(combined){
          details.open=true;
          only.hidden=false;
          note.textContent='画像だけで再度お試しいただくか、画像を保存して投稿文をコピーしてください。';
        }
      }
    } finally {
      busy=false;
      x.disabled=share.disabled=save.disabled;
    }
  }
  x.onclick=()=>send(false,true);
  share.onclick=()=>send(false);
  only.onclick=()=>send(true);
  return {
    refresh,
    branded:()=>branding&&logo.checked,
    enableLogo(enabled) { branding=enabled; logo.closest('label').hidden=!enabled; },
    setPending(pending) { save.disabled=pending; x.disabled=share.disabled=pending||busy; },
    reset() { web.open=details.open=false; refresh(); }
  };
}
