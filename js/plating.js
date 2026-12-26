import {footprints} from './food-footprints.js';

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const fallback = [.7, 0, 0, 1, 1];
const accents = new Set(['kuruma_prawn','red_snow_crab','sweet_shrimp','dried_grilled_shrimp']);
const layerOrder = {kamaboko:51,lotus_root:50,ikura:53};
const positions = [];
for(let row=-3;row<=3;row++)for(let col=-4;col<=4;col++){
  const x=col*.19, y=row*.235;
  if(x*x+y*y<.7)positions.push([x,y]);
}

// Preferences are in bowl radii. They compete with occupied space rather than
// assigning any ingredient an absolute coordinate.
function preference(unit, compact, rice, count, paired) {
  const {asset:a,finish}=unit;
  if(finish && rice.length){
    const last=rice.at(-1);
    return compact ? [last.x+.22,last.y-.39] : [last.x+.24,last.y+.1];
  }
  if(count===1)return [0,0];
  if(a.id==='kamaboko')return [.59,-.53];
  if(a.id==='naruto')return [.04,-.27];
  if(accents.has(a.id))return [.59,-.07];
  if(a.id==='ikura'||a.id==='gokko_roe')return [0,.12];
  if(a.id==='azuki')return [0,.47];
  if(a.id==='lotus_root')return [0,.44];
  if(a.id.startsWith('carrot'))return paired ? [-.58,.35] : [.55,-.37];
  if(a.id==='tofu')return [-.54,-.28];
  if(a.id==='konnyaku')return [.54,-.28];
  if(a.role==='leaf')return [.3,-.36];
  return a.placement.anchor;
}

function placementOrder(asset,rice,finish){
  if(rice)return 0;
  if(finish)return 4;
  if(asset.id==='kamaboko')return 1;
  if(accents.has(asset.id))return 2;
  if(['lotus_root','tofu','konnyaku','ikura','azuki','naruto'].includes(asset.id)||asset.id.startsWith('carrot'))return 2.5;
  return 3;
}

function sizeBoost(unit,solo,seafood,crowd){
  const a=unit.asset;
  if(unit.rice)return (solo ? 1.45 : seafood>=3 ? 1 : 1.21)-.11*crowd;
  if(unit.finish)return (a.category==='garnish' ? 1.42 : 1.13)-.13*crowd;
  if(a.id==='ikura')return 1.8-.7*crowd;
  if(accents.has(a.id)||a.id==='kamaboko'||a.id==='lotus_root')return 1.69-.5*crowd;
  return 1.46-.46*crowd;
}

function mochiCenter(count,sideCount,paired){
  if(!sideCount)return [count===1 ? -.1 : 0,0];
  if(count===1){
    if(paired)return [-.49,-.19];
    return sideCount>=6 ? [-.2,-.42] : [0,.08];
  }
  return [count===3 ? -.25 : sideCount===1 ? -.22 : -.32,sideCount>1 ? -.57 : -.12];
}

// Alpha-weighted ellipses approximate the visible contours. Reserve the face
// separately since finishing touches draw over the rice cakes.
function cost(x,y,unit,placed,r,compact){
  let penalty=0;
  for(const other of placed){
    const dx=(x-other.x)*r.rx, dy=(y-other.y)*r.ry;
    const sx=2*dx/(other.w+unit.w), sy=2*dy/(other.h+unit.h);
    const distance=sx*sx+sy*sy;
    let limit=.81;
    if(compact&&unit.finish&&other.finish)limit=.24;
    else if(unit.finish&&!other.finish)limit=.23;
    else if(unit.priority===2||unit.asset.id==='ikura'||unit.asset.id==='naruto')limit=.54;
    if(distance<limit)penalty+=(limit-distance)**2*(compact?2:5);
    if(other.rice&&!unit.finish&&distance<.35)penalty+=4*(.35-distance);
    if(other.sheep&&unit.finish){
      const fx=dx/(other.w*.28+unit.w*.49),fy=(dy-other.h*.09)/(other.h*.2+unit.h*.49);
      if(fx*fx+fy*fy<1)penalty+=100;
    }
  }
  return penalty;
}

export function placeFood(catalog, food, add, random) {
  const {layout,regions}=catalog;
  // Independent placement regions use their own available area and axes.
  if(food.some(entry=>entry.asset.placement.region!==food[0].asset.placement.region)){
    for(const region of new Set(food.map(entry=>entry.asset.placement.region)))
      placeFood(catalog,food.filter(entry=>entry.asset.placement.region===region),add,random);
    return;
  }
  const units=[];
  let area=0;
  for(const {asset,count,size} of food){
    const p=asset.placement, shape=footprints[asset.id]??fallback;
    const base=p.scale*size;
    const mass=shape[0]*asset.size.width*asset.size.height*base*base;
    const rice=asset.category==='mochi';
    const finish=asset.category==='garnish'||asset.foodGroup==='finish';
    const sheep=(asset.variantOf??asset.id)==='mochi_sheep';
    const priority=placementOrder(asset,rice,finish);
    area+=count*mass;
    for(let i=0;i<count;i++)units.push({asset,i,base,shape,mass,rice,finish,sheep,priority});
  }
  if(!units.length)return;
  units.sort((a,b)=>a.priority-b.priority||b.mass-a.mass||a.asset.id.localeCompare(b.asset.id));
  const n=units.length, r=regions[units[0].asset.placement.region];
  const riceCount=units.filter(u=>u.rice).length;
  const sides=units.filter(u=>!u.rice&&!u.finish);
  const compact=sides.length===0;
  const seafood=sides.filter(u=>u.asset.foodGroup==='seafood').length;
  const pair=sides.some(u=>accents.has(u.asset.id)||u.asset.id==='kamaboko');
  // Apply the catalog density factor once, then taper the extra enlargement
  // using painted area as well as the number of separate illustrations.
  const density=n>=7?layout.denseScale:1;
  const coverage=area*density*density/(Math.PI*r.rx*r.ry);
  const crowd=clamp((n-8)/12+(coverage-.72)*1.5,0,1);
  const spread=n<=3?layout.sparseSpread/.72:n<=6?layout.normalSpread:layout.denseSpread/1.23;
  const candidates=positions.slice();
  // Keep additional centres available for unusually large selections.
  const extra=Math.min(180,n*2-positions.length);
  for(let k=0;k<extra;k++){
    const radius=.8*Math.sqrt((k+.5)/extra);
    candidates.push([radius*Math.cos(k*2.4),radius*Math.sin(k*2.4)]);
  }
  const placed=[], rice=[];
  const angle=r.rotation*Math.PI/180, cos=Math.cos(angle), sin=Math.sin(angle);
  for(const u of units){
    const {asset:a,i,shape}=u, p=a.placement;
    const boost=sizeBoost(u,compact&&riceCount===1,seafood,crowd);
    const scale=clamp(u.base*density*boost*Math.min(1,Math.sqrt(1.6/coverage)),.5,5);
    const width=a.size.width*scale,height=a.size.height*scale;
    u.w=width*shape[3];u.h=height*shape[4];
    const jx=((random()-.5)*layout.jitter+a.position.x-512+layout.centerX-r.cx)/r.rx;
    const jy=((random()-.5)*layout.jitter+a.position.y-525+layout.centerY-r.cy)/r.ry;
    let x,y;
    if(u.rice){
      const triple=riceCount===3;
      const spacing=clamp(width*(triple ? .67:.72)*layout.mochiSpacing/125/r.rx,triple ? .32:.37,triple ? .42:.52);
      const [center,depth]=mochiCenter(riceCount,sides.length,pair);
      x=center+(i-(riceCount-1)/2)*spacing+jx;
      y=depth-(i-(riceCount-1)/2)*(triple ? .19:.33)+jy;
    }else{
      const [ax,ay]=preference(u,compact,rice,n,pair);
      const tx=ax*spread+jx,ty=ay*spread+jy;
      let best=Infinity;
      for(const [px,py] of [[tx,ty],...candidates]){
        const dx=px-tx,dy=py-ty;
        let score=(dx*dx+.65*dy*dy)*(u.priority===2?3:u.finish||u.priority<3?1.5:.31);
        const excess=Math.max(0,Math.abs(px)+width*.46/r.rx-1);
        score+=excess*excess*40;
        if(a.id==='ikura'||a.id==='azuki'||a.id==='naruto')score+=4*px*px;
        if(compact&&u.finish&&rice.length&&px<rice.at(-1).x)score+=1;
        if(px*px+py*py>.82**2)continue;
        if(py>0)score+=Math.max(0,py+.42*px*px-.56)*2;
        if(score>=best)continue;
        score+=cost(px,py,u,placed,r,compact);
        if(score<best){best=score;x=px;y=py;}
      }
    }
    const fit=Math.max(1,Math.hypot(x,y)/.82);
    x/=fit;y/=fit;
    const lx=x*r.rx-width*shape[1],ly=y*r.ry-height*shape[2];
    // Guard the curved sides even when the centroid is off-centre.
    const clearance=Math.max(.25*r.rx,r.rx-width*.49);
    const limit=Math.max(1,Math.hypot(lx/r.rx,ly/r.ry)/.84,Math.abs(lx)/clearance);
    const point={x:r.cx+(lx*cos-ly*sin)/limit,y:r.cy+(lx*sin+ly*cos)/limit};
    const [min,max]=p.rotation;
    const rotation=a.rotation+min+random()*(max-min);
    const depth=.009*(point.y-r.cy)+i*.001;
    const order=accents.has(a.id)?52:layerOrder[a.id]??(a.order+p.priority-40);
    const z=u.finish&&a.category==='garnish'?59+clamp(depth,-.1,.1):
      u.finish||u.rice?(u.finish?58:55.5)+clamp(depth,-.9,.9):
      Math.min(54.5,order+depth);
    add(a,i,{...point,scale,rotation,z,shadow:p.shadow});
    u.x=x;u.y=y;placed.push(u);
    if(u.rice)rice.push(u);
  }
}
