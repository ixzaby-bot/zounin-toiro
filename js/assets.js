const finite=n=>typeof n==='number'&&Number.isFinite(n);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
function range(n,min,max,name){if(!finite(n)||n<min||n>max)throw Error(`${name} が範囲外です`);}
function validateRegion(r){
 if(!r||!['ellipse','bezier'].includes(r.type))throw Error('マスク形式が不正です');
 for(const k of ['cx','cy'])range(r[k],-2048,2048,k);
 for(const k of ['rx','ry'])range(r[k],1,2048,k);
 range(r.rotation,-360,360,'傾き');
 for(const k of ['top','bottom'])range(r[k],.1,2,k);
}
function validateFrontMask(f){
 if(!f||!Array.isArray(f.start)||f.start.length!==2||!Array.isArray(f.curves)||f.curves.length!==2||f.curves.some(a=>!Array.isArray(a)||a.length!==6))throw Error('前面曲線の形式が不正です');
 for(const n of [...f.start,...f.curves.flat()])range(n,-2048,4096,'前面曲線');
}
const layoutRanges=[['centerX',0,1024],['centerY',0,1024],['sparseSpread',.2,2],['normalSpread',.2,2],['denseSpread',.2,2],['denseScale',.5,1.5],['jitter',0,80],['mochiSpacing',20,250]];
export function validateCatalog(c){
 if(!object(c)||c.version!==2||!Array.isArray(c.assets)||!c.assets.length||!c.regions?.soup||!c.regions?.food)throw Error('v0.3の素材定義が必要です');
 for(const r of Object.values(c.regions))validateRegion(r);
 validateFrontMask(c.frontMask);
 for(const [k,min,max]of [['brightness',.2,2],['saturation',0,2],['textureStrength',0,1],['tintStrength',0,1],['edgeShade',0,1]])range(c.soupStyle?.[k],min,max,k);
 for(const [k,min,max] of layoutRanges)range(c.layout?.[k],min,max,k);
 const ids=new Set();
 for(const a of c.assets){
  if(!a||typeof a.id!=='string'||!/^[\w-]+$/.test(a.id)||ids.has(a.id))throw Error('素材IDが不正・重複しています');ids.add(a.id);
  if(!['bowl','soup','mochi','ingredient','garnish','effect'].includes(a.category)||typeof a.name!=='string'||!c.regions[a.region]||typeof a.clip!=='boolean')throw Error(`素材 ${a.id} の分類が不正です`);
  for(const n of [a.position?.x,a.position?.y,a.rotation,a.order,a.priority])range(n,-10000,10000,a.id);
  for(const n of [a.size?.width,a.size?.height])range(n,1,4096,'表示サイズ');
  if(!Number.isInteger(a.defaultCount)||a.defaultCount<1||a.defaultCount>12)throw Error('表示個数は1〜12です');
  if(typeof a.path!=='string'||!(/^assets\/[\w\-./]+\.png$/i.test(a.path)||(a.category==='bowl'&&/^assets\/bowls\/[\w-]+\.svg$/i.test(a.path)))||a.path.split('/').includes('..'))throw Error('画像はassets/内のPNGまたはお椀のSVGを指定してください');
  if(!Array.isArray(a.crop)||a.crop.length!==4||!a.crop.every(n=>finite(n)&&n>=0&&n<=20000)||a.crop[2]<=a.crop[0]||a.crop[3]<=a.crop[1])throw Error('有効描画領域が不正です');
  for(const k of ['opacity','immersion'])range(a[k],0,1,k);
  if(a.foodGroup!==undefined&&(!['ingredient','garnish'].includes(a.category)||typeof a.foodGroup!=='string'||!/^[-a-z]+$/.test(a.foodGroup)))throw Error('食材ジャンルが不正です');
  if(a.selection!==undefined){
   const {displayPriority,subcategory,aliases}=a.selection??{};
   if(!object(a.selection)|| (displayPriority!==undefined && !finite(displayPriority)) ||
      (subcategory!==undefined && (typeof subcategory!=='string'||!subcategory.trim())) ||
      (aliases!==undefined && (!Array.isArray(aliases)||!aliases.every(alias=>typeof alias==='string'&&alias.trim()))))
    throw Error('具材の表示設定が不正です');
  }
  if(a.thumbnail!==undefined&&(typeof a.thumbnail!=='string'||!/^assets\/thumbs\/[\w-]+\.png$/.test(a.thumbnail)))throw Error('縮小画像のパスが不正です');
  if(a.frontMode!==undefined&&(!a.parent||a.category!=='bowl'||a.frontMode!=='image'))throw Error('お椀前面の描画方式が不正です');
  const geometry=a.bowlGeometry;
  if(geometry!==undefined){
   if(a.category!=='bowl'||a.parent||!object(geometry))throw Error('お椀の描画基準が不正です');
   if(geometry.regions!==undefined){
    if(!object(geometry.regions))throw Error('お椀の配置領域が不正です');
    for(const [id,region] of Object.entries(geometry.regions)){
     if(!Object.hasOwn(c.regions,id))throw Error('お椀の配置領域が不正です');
     validateRegion(region);
    }
   }
   if(geometry.layout!==undefined){
    if(!object(geometry.layout))throw Error('お椀の配置基準が不正です');
    for(const [k,min,max] of layoutRanges)if(Object.hasOwn(geometry.layout,k))range(geometry.layout[k],min,max,k);
   }
   if(geometry.soupPosition!==undefined){
    for(const key of ['x','y'])range(geometry.soupPosition?.[key],-2048,2048,key);
   }
   if(geometry.innerRim!==undefined)validateFrontMask(geometry.innerRim);
   if(geometry.frontMask!==undefined)validateFrontMask(geometry.frontMask);
  }
  if(a.cooking!==undefined&&(a.category!=='mochi'||!['grilled','plain'].includes(a.cooking)))throw Error('餅の調理方法が不正です');
  if(a.mochiSize!==undefined&&(a.category!=='mochi'||!['small','medium'].includes(a.mochiSize)))throw Error('餅の素材サイズが不正です');
  const p=a.placement;
  if(p!==undefined){
   if(!object(p)||!['mochi','ingredient','garnish'].includes(a.category)||!c.regions[p.region])throw Error('配置領域が不正です');
   range(p.scale,.1,5,'基準縮尺');range(p.priority,25,59,'描画優先順位');
   if(!Array.isArray(p.anchor)||p.anchor.length!==2||!Array.isArray(p.rotation)||p.rotation.length!==2||p.rotation[0]>p.rotation[1])throw Error('配置基準または回転範囲が不正です');
   for(const n of p.anchor)range(n,-1,1,'配置基準');
   for(const n of p.rotation)range(n,-180,180,'回転範囲');
   if(p.shadow!==undefined)range(p.shadow?.opacity,0,1,'影の透明度');
  }
  if(a.tintStrength!==undefined)range(a.tintStrength,0,1,'色の濃さ');
  if(a.tint&&!/^#[\da-f]{6}$/i.test(a.tint))throw Error('色は#RRGGBBで指定してください');
 }
 const byId=new Map(c.assets.map(a=>[a.id,a]));
 const frontParents=new Set();
 for(const a of c.assets){
  if(a.parent){
   const bowl=byId.get(a.parent);
   if(a.category!=='bowl'||bowl?.category!=='bowl'||bowl.parent||frontParents.has(a.parent))throw Error('前面の親お椀が不正です');
   frontParents.add(a.parent);
  }
  if(a.variantOf){
   const mochi=byId.get(a.variantOf);
   if(a.category!=='mochi'||mochi?.category!=='mochi'||mochi.variantOf)throw Error('餅の基本素材が見つかりません');
  }
 }
 if(c.defaultBowl!==undefined&&(byId.get(c.defaultBowl)?.category!=='bowl'||byId.get(c.defaultBowl).parent))throw Error('既定のお椀が不正です');
 for(const category of ['bowl','soup','mochi'])if(!c.assets.some(a=>a.category===category))throw Error(`${category} が必要です`);
 return c;
}
export async function loadImages(catalog, ids, images=new Map()){
 const missing=[];
 const selected=catalog.assets.filter(a=>(!ids||ids.has(a.id))&&!images.has(a.id));
 await Promise.all(selected.map(async a=>{try{const img=new Image();img.src=a.path;await img.decode();if(a.crop[2]>img.naturalWidth||a.crop[3]>img.naturalHeight)throw Error();images.set(a.id,img);}catch{missing.push(a.name);}}));
 return{images,missing};
}
export function validateSettings(v){
 if(v?.format!=='zounin-toiro/0.3')throw Error('v0.3の設定JSONを選んでください（v0.2は素材ID・座標が異なります）');validateCatalog(v.catalog);
 const s=v.state,assets=new Map(v.catalog.assets.map(a=>[a.id,a]));
 if(!object(s)||!Number.isInteger(s.seed)||s.seed<0||s.seed>4294967295||![0,1,2,3].includes(s.count)||!['small','medium','large'].includes(s.size))throw Error('選択状態が不正です');
 if(s.kinakoSide!==undefined&&typeof s.kinakoSide!=='boolean')throw Error('きな粉の盛り付けが不正です');
 if(s.mochiCooking!==undefined&&!['grilled','plain','fried','grilled_simmered','separate'].includes(s.mochiCooking))throw Error('餅の調理方法が不正です');
 for(const[k,category]of [['bowl','bowl'],['soup','soup'],['mochi','mochi']]){if(k==='soup'&&s[k]==='')continue;if(!(assets.get(s[k])?.category===category&&!assets.get(s[k]).parent&&!assets.get(s[k]).variantOf))throw Error('選択素材が見つかりません');}
 for(const[k,categories]of [['ingredients',['ingredient']],['effects',['effect','garnish']]])if(!Array.isArray(s[k])||new Set(s[k]).size!==s[k].length||s[k].some(id=>!categories.includes(assets.get(id)?.category)))throw Error('具材/演出の選択が不正です');
 if(!object(s.counts)||Object.entries(s.counts).some(([id,n])=>assets.get(id)?.category!=='ingredient'||!Number.isInteger(n)||n<1||n>12))throw Error('表示個数が不正です');
 if(!object(v.overrides))throw Error('個体調整が不正です');
 for(const[key,o]of Object.entries(v.overrides)){
  if(!/^[\w-]+:\d+$/.test(key)||!assets.has(key.split(':')[0])||!object(o))throw Error('個体IDが不正です');
  for(const[k,n]of Object.entries(o)){if(k==='visible'){if(typeof n!=='boolean')throw Error('表示設定が不正です');}else if(!['x','y','scale','rotation','z','immersion','opacity'].includes(k))throw Error('未知の調整項目です');else range(n,k==='scale'?.1:['opacity','immersion'].includes(k)?0:-10000,k==='scale'?5:['opacity','immersion'].includes(k)?1:10000,k);}
 }
 return v;
}
