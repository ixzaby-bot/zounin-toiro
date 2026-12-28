export const dashiLabels={
  katsuo:'かつお節',kombu:'昆布',niboshi:'煮干し・いりこ',ago:'あご・焼きあご',
  chicken:'鶏肉・鶏がら',shiitake:'干ししいたけ',haze:'焼きはぜ',shrimp:'干しえび・焼きえび',
  fish:'魚のあら',surume:'するめ',saba:'さば節',clam:'はまぐり',
  instant:'市販のだし',ingredients:'具材の旨みだけ',unknown:'その他・不明'
};
const exclusive=['ingredients','unknown'];
export const comparableDashi=id=>Object.hasOwn(dashiLabels,id) && id!=='unknown' && id!=='instant';

export function setSeasoning(answers,id){
  answers.set('soup',[id]);
  if(!id || id==='soup_azuki')answers.delete('dashi');
}

export function setupDashi(parent,onChange=()=>{}){
  const panel=document.createElement('details');
  panel.className='dashi-picker';
  const summary=document.createElement('summary');
  const hint=document.createElement('p');
  hint.textContent='出汁を取る材料をいくつでも。未選択、市販のだしのみ、その他・不明の場合は出汁を診断に使いません。';
  const grid=document.createElement('div');
  grid.className='dashi-grid';
  panel.append(summary,hint,grid);
  parent.after(panel);
  let answers;
  function refresh(){
    const values=answers?.get('dashi')??[];
    for(const box of grid.querySelectorAll('input'))box.checked=values.includes(box.value);
    const selected=values.length>2 ? values.length+'種類' : values.map(id=>dashiLabels[id]).join(' ＋ ');
    summary.textContent='出汁にもこだわる（任意）'+(selected?'　'+selected:'');
  }
  for(const [id,name] of Object.entries(dashiLabels)){
    const label=document.createElement('label');
    const input=document.createElement('input');
    input.type='checkbox';
    input.value=id;
    input.onchange=()=>{
      const values=[...grid.querySelectorAll('input:checked')].map(box=>box.value);
      const next=input.checked && exclusive.includes(id)?[id]:values.filter(v=>!exclusive.includes(v));
      if(next.length)answers.set('dashi',next);
      else answers.delete('dashi');
      refresh();
      onChange(answers);
    };
    label.append(input,name);
    grid.append(label);
  }
  return function sync(map){
    if(answers!==map)panel.open=false;
    answers=map;
    const soup=map?.get('soup')?.[0];
    panel.hidden=!map || soup==='soup_azuki' || soup==='' || soup==='soup_chicken';
    if(panel.hidden)panel.open=false;
    refresh();
  };
}
