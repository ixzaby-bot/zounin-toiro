import {bowlScene} from './bowls.js';
import {placeFood} from './plating.js';

export const DEFAULT_STATE = {bowl:'bowl_aka',soup:'soup_sumashi',mochi:'mochi_square',size:'medium',mochiCooking:'grilled',count:1,ingredients:['chicken','daikon','carrot_flower','shiitake_decorated','mitsuba'],effects:['steam','soup_highlight'],counts:{},seed:42};
export function random(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=Math.imul(a^a>>>15,a|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
/* local-only */
export function presetState(key,catalog){
 const presets={empty:{soup:'',count:0,ingredients:[],effects:[]},base:{ingredients:[],effects:[]},A:{ingredients:['chicken','mitsuba']},B:{mochi:'mochi_round',count:2,ingredients:['daikon','carrot_flower']},C:{},miso:{soup:'soup_shiromiso',mochi:'mochi_round',ingredients:['chicken','daikon','carrot_flower','shiitake_decorated']},D:{count:2,ingredients:catalog.assets.filter(a=>a.category==='ingredient'&&!a.selection?.hidden).map(a=>a.id)}};
 return {...structuredClone(DEFAULT_STATE),bowl:catalog.defaultBowl??DEFAULT_STATE.bowl,...presets[key]};
}
/* end-local */
// Each illustration may contain several pieces; its whole group is one unit.
const ROLE_SLOTS={protein:[[-128,27],[135,32],[-215,12]],root:[[116,-51],[-124,-47],[177,72],[-167,75]],mushroom:[[-64,79],[73,84],[207,-28]],leaf:[[42,-82]]};
export function cookingCategory(value){
 return value==='grilled_simmered'?'grilled':value==='separate'?'plain':value;
}
export function resolveMochi(catalog,state){
 const base=catalog.assets.find(a=>a.id===state.mochi);
 const variants=catalog.assets.filter(a=>a.variantOf===state.mochi);
 const cooking=state.mochiCooking==='fried'?'plain':cookingCategory(state.mochiCooking??'grilled');
 const size=state.size==='small'?'small':'medium';
 return variants.find(a=>(a.cooking??'grilled')===cooking&&(a.mochiSize??'small')===size)
  ?? (base?.cooking===cooking&&size==='medium'?base:undefined)
  ?? variants.find(a=>a.cooking===cooking&&a.mochiSize==='medium')
  ?? (size==='small'?variants.find(a=>(a.cooking??'grilled')==='grilled'&&(a.mochiSize??'small')==='small'):undefined)
  ?? base;
}
export function makeLayout(catalog,state,overrides={}){
 catalog=bowlScene(catalog,state.bowl);
 const rng=random(state.seed),items=[],layout=catalog.layout,food=[];
 const selected=catalog.assets.filter(a=>state.ingredients.includes(a.id)&&a.category==='ingredient');
 const spread=selected.length<=3?layout.sparseSpread:selected.length<=6?layout.normalSpread:layout.denseSpread;
 const shrink=selected.length>=7?layout.denseScale:1;
 const add=(a,index,changes={})=>{const key=`${a.id}:${index}`;items.push({key,assetId:a.id,x:a.position.x,y:a.position.y,width:a.size.width,height:a.size.height,scale:1,rotation:a.rotation,z:a.order,visible:true,opacity:a.opacity,immersion:a.immersion,...changes,...overrides[key]});};
 for(const a of catalog.assets){
  if(a.category==='bowl'&&(a.id===state.bowl||a.parent===state.bowl))add(a,0);
  if(a.category==='soup'&&a.id===state.soup)add(a,0,catalog.soupPosition&&{x:catalog.soupPosition.x,y:catalog.soupPosition.y});
  if(['effect','garnish'].includes(a.category)){
   if(a.id==='kinako'&&state.kinakoSide&&state.effects.includes(a.id)){
    add(a,0,{x:205,y:823,width:135,height:80,z:85,immersion:0});
   }else if(a.placement&&state.effects.includes(a.id))food.push({asset:a,count:1,size:1});
   else add(a,0,{visible:state.effects.includes(a.id)});
  }
 }
 const mochi=resolveMochi(catalog,state);
 const mochiScale=state.size==='large'?1.16:(state.size==='small' && mochi?.mochiSize!=='small' ? .78 : 1);
 if(mochi?.placement)food.push({asset:mochi,count:state.count,size:mochiScale*(state.count===3?.92:1)});
 else if(mochi)for(let i=0;i<state.count;i++)add(mochi,i,{x:layout.centerX+mochi.position.x-512+(i-(state.count-1)/2)*layout.mochiSpacing,y:layout.centerY+mochi.position.y-525+(i%2)*25,scale:(state.size==='large'?1.16:1)*(state.count===3?.92:1),rotation:mochi.rotation+(i-(state.count-1)/2)*8,z:mochi.order+i});
 const used={};
 for(const a of [...selected].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
  if(a.placement){food.push({asset:a,count:state.counts[a.id]??a.defaultCount,size:1});continue;}
  const slots=ROLE_SLOTS[a.role]||ROLE_SLOTS.root;
  for(let i=0;i<(state.counts[a.id]??a.defaultCount);i++){
   const index=used[a.role]||0;used[a.role]=index+1;
   const [dx,dy]=slots[index%slots.length],extra=Math.floor(index/slots.length);
   let x=layout.centerX+a.position.x-512+dx*spread+(rng()-.5)*layout.jitter+extra*14;
   let y=layout.centerY+a.position.y-525+dy*spread+(rng()-.5)*layout.jitter-extra*12;
   const r=catalog.regions.food,angle=r.rotation*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
   let localX=(x-r.cx)*cos+(y-r.cy)*sin,localY=-(x-r.cx)*sin+(y-r.cy)*cos;
   const ry=r.ry*(r.type==='bezier'?(localY<0?r.top:r.bottom):1),d=Math.hypot(localX/r.rx,localY/ry);
   if(d>.84){localX*=.84/d;localY*=.84/d;x=r.cx+localX*cos-localY*sin;y=r.cy+localX*sin+localY*cos;}
   add(a,i,{x,y,scale:shrink,rotation:a.rotation+(rng()-.5)*12,z:a.role==='leaf'?a.order:a.order+(y>=layout.centerY?7:-10)+i*.01});
  }
 }
 // A complete sample already records every transform. Partial manual edits
 // still need a deterministic layout for the remaining instances.
 const restored=food.every(({asset,count})=>{
  for(let i=0;i<count;i++){
   const item=overrides[asset.id+':'+i];
   if(!item||!['x','y','scale','rotation','z'].every(k=>Number.isFinite(item[k])))return false;
  }
  return true;
 });
 if(restored){
  for(const {asset,count} of food)for(let i=0;i<count;i++)add(asset,i,{shadow:asset.placement.shadow});
 }else placeFood(catalog,food,add,rng);
 // Lock both halves to the same source canvas and transform.
 const back=items.find(i=>i.assetId===state.bowl),front=items.find(i=>catalog.assets.find(a=>a.id===i.assetId)?.parent===state.bowl);
 if(back&&front)for(const k of ['x','y','width','height','scale','rotation'])front[k]=back[k];
 return items.sort((a,b)=>a.z-b.z||a.key.localeCompare(b.key));
}
