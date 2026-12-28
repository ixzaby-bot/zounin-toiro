import {bowlScene} from './bowls.js';

// All rendering uses a 1024px scene. PNG source dimensions are independent.
export function regionPath(ctx,r){
 ctx.beginPath();
 if(r.type==='ellipse'){ctx.ellipse(r.cx,r.cy,r.rx,r.ry,r.rotation*Math.PI/180,0,Math.PI*2);return;}
 // Four cubic segments; top and bottom curvature can be adjusted independently.
 ctx.save();ctx.translate(r.cx,r.cy);ctx.rotate(r.rotation*Math.PI/180);
 const x=r.rx,y=r.ry,k=.55228475,t=r.top,b=r.bottom;
 ctx.moveTo(-x,0);ctx.bezierCurveTo(-x,-y*k*t,-x*k,-y*t,0,-y*t);
 ctx.bezierCurveTo(x*k,-y*t,x,-y*k*t,x,0);
 ctx.bezierCurveTo(x,y*k*b,x*k,y*b,0,y*b);
 ctx.bezierCurveTo(-x*k,y*b,-x,y*k*b,-x,0);ctx.closePath();ctx.restore();
}
export function frontPath(ctx,mask,w,h){
 ctx.beginPath();ctx.moveTo(...mask.start);
 for(const curve of mask.curves)ctx.bezierCurveTo(...curve);
 ctx.lineTo(w,mask.curves.at(-1)[5]);ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.lineTo(0,mask.start[1]);ctx.closePath();
}
const surface=()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;return canvas;};
export const isFood = asset => ['mochi','ingredient','garnish'].includes(asset.category);

export class Renderer{
 constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.layer=surface();this.bowlSnapshot=surface();}
 transform(ctx,item){ctx.translate(item.x,item.y);ctx.rotate(item.rotation*Math.PI/180);ctx.scale(item.scale,item.scale);}
 image(ctx,image,asset,item){const[x0,y0,x1,y1]=asset.crop;ctx.drawImage(image,x0,y0,x1-x0,y1-y0,-item.width/2,-item.height/2,item.width,item.height);}
 frontClip(ctx,item,image,mask){
  ctx.save();this.transform(ctx,item);ctx.translate(-item.width/2,-item.height/2);
  ctx.scale(item.width/image.naturalWidth,item.height/image.naturalHeight);frontPath(ctx,mask,image.naturalWidth,image.naturalHeight);ctx.restore();
 }
 draw(catalog,images,items,state,debug={}){
  catalog=bowlScene(catalog,state.bowl);
  const ctx=this.ctx;ctx.clearRect(0,0,1024,1024);
  if(!debug.transparentBackground){ctx.fillStyle='#f7f2e7';ctx.fillRect(0,0,1024,1024);}
  let hasBowl=false;
  let innerRim;
  const assets=new Map(catalog.assets.map(asset=>[asset.id,asset]));
  const foreground=[];
  const drawing=debug.editing?items.filter(item=>{
   if(!isFood(assets.get(item.assetId)))return true;
   foreground.push(item);return false;
  }):items;
  for(const item of drawing){
   if(!item.visible||item.opacity===0)continue;
   const a=assets.get(item.assetId),img=images.get(a.id);
   if(!img)continue; // Missing originals are not replaced with invented artwork.
   if(a.parent){
    const source=images.get(a.parent);if(!source)continue;
    if(a.frontMode==='image'){
     ctx.save();ctx.globalAlpha=item.opacity;this.transform(ctx,item);this.image(ctx,img,a,item);ctx.restore();continue;
    }
    ctx.save();this.frontClip(ctx,item,source,catalog.frontMask);ctx.clip();
    ctx.globalAlpha=item.opacity;
    // Restore the original bowl-on-paper pixels rather than double-blending its alpha.
    // With an empty bowl this is an identity, including flowers and the antialiased edge.
    if(hasBowl){
     const front=this.layer.getContext('2d');
     front.clearRect(0,0,1024,1024);front.save();
     front.drawImage(this.bowlSnapshot,0,0);
     front.globalCompositeOperation='destination-in';
     this.transform(front,item);this.image(front,source,a,item);front.restore();
     ctx.drawImage(this.layer,0,0);
    }
    else{this.transform(ctx,item);this.image(ctx,source,a,item);}
    ctx.restore();continue;
   }
   const lc=this.layer.getContext('2d');lc.clearRect(0,0,1024,1024);lc.save();
   if(a.clip&&!isFood(a)){regionPath(lc,catalog.regions[a.region]);lc.clip();}
   if(a.category==='soup')this.soup(lc,img,a,item,catalog);
   else{
    this.transform(lc,item);this.drawFood(lc,img,a,item,state);
    if(item.immersion>0&&state.soup){
     lc.globalCompositeOperation='source-atop';
     const color=catalog.assets.find(a=>a.id===state.soup)?.tint||'#d4a249';
     const gradient=lc.createLinearGradient(0,item.height*.14,0,item.height*.5);
     gradient.addColorStop(0,color+'00');gradient.addColorStop(1,color+Math.round(item.immersion*255).toString(16).padStart(2,'0'));
     lc.fillStyle=gradient;lc.fillRect(-item.width/2,item.height*.14,item.width,item.height*.36);
    }
   }
   lc.restore();
   ctx.save();ctx.globalAlpha=item.opacity;
   if(innerRim&&!(a.id==='kinako'&&state.kinakoSide)&&(isFood(a)||a.category==='soup'))ctx.clip(innerRim);
   if(state.soup&&item.shadow?.opacity)this.foodShadow(ctx,item,catalog.regions.soup);
   ctx.drawImage(this.layer,0,0);ctx.restore();
   if(a.category==='bowl'){
    const rim=a.bowlGeometry?.innerRim;
    if(rim){
     // Follow the inside of the front lip, leaving the top open for tall food.
     const path=new Path2D();
     path.moveTo(...rim.start);
     for(const curve of rim.curves)path.bezierCurveTo(...curve);
     path.lineTo(rim.curves.at(-1)[4],-img.naturalHeight);
     path.lineTo(rim.start[0],-img.naturalHeight);
     path.closePath();
     ctx.save();this.transform(ctx,item);ctx.translate(-item.width/2,-item.height/2);
     ctx.scale(item.width/img.naturalWidth,item.height/img.naturalHeight);
     innerRim=new Path2D();innerRim.addPath(path,ctx.getTransform());ctx.restore();
    }
    const bc=this.bowlSnapshot.getContext('2d');bc.clearRect(0,0,1024,1024);bc.drawImage(this.canvas,0,0);hasBowl=true;
   }
  }
  if(debug.liftSelection!==false)foreground.sort((a,b)=>Number(a.key===debug.selected)-Number(b.key===debug.selected));
  for(const item of foreground){
   const img=images.get(item.assetId);
   if(!item.visible||!item.opacity||!img)continue;
   ctx.save();ctx.globalAlpha=item.opacity;this.transform(ctx,item);
   const asset=assets.get(item.assetId);
   if(!asset.tint && !(asset.category==='mochi'&&state.mochiCooking==='fried') && !(asset.id==='kinako'&&state.kinakoSide)){
    this.image(ctx,img,asset,item);ctx.restore();continue;
   }
   const layer=this.layer.getContext('2d');
   layer.clearRect(0,0,1024,1024);layer.save();layer.translate(512,512);
   this.drawFood(layer,img,asset,item,state);layer.restore();
   ctx.drawImage(this.layer,-512,-512);ctx.restore();
  }
  this.guides(catalog,images,items,debug);
 }
 drawFood(ctx,img,asset,item,state){
  if(asset.id==='kinako' && state.kinakoSide){
   for(const [y,rx,ry,color] of [[14,105,55,'#783827'],[9,106,55,'#bd4e30'],[9,101,51,'#f9e4ad'],[9,98,49,'#fff5e0'],[10,87,42,'#ead7b3']]){
    ctx.beginPath();ctx.ellipse(0,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
   }
  }
  this.image(ctx,img,asset,item);
  const fried=asset.category==='mochi'&&state.mochiCooking==='fried';
  if(!fried&&!asset.tint)return;
  ctx.save();
  ctx.globalCompositeOperation='source-atop';
  const w=item.width,h=item.height;
  if(fried){
   const crust=ctx.createRadialGradient(0,0,0,0,0,w*.54);
   crust.addColorStop(0,'#ffbf4666');crust.addColorStop(1,'#c46a11bc');
   ctx.fillStyle=crust;
  }else ctx.fillStyle=asset.tint+({surimi:'76',white_onion:'c5',white_kamaboko:'b5'}[asset.id]??'45');
  ctx.fillRect(-w/2,-h/2,w,h);
  if(fried){
   // Fixed flecks keep the same crust when the user moves or exports the mochi.
   for(let i=0;i<135;i++){
    ctx.fillStyle=i%3?'#fff4c874':'#95400f55';
    ctx.beginPath();ctx.arc(Math.sin(i*74.39)*w*.49,Math.sin(i*3.33)*h*.48,1+i%4*.55,0,Math.PI*2);ctx.fill();
   }
  }
  ctx.restore();
 }
 foodShadow(ctx,item,region){
  ctx.save();
  regionPath(ctx,region);ctx.clip();
  ctx.translate(item.x,item.y+item.height*item.scale*.23);
  ctx.rotate(item.rotation*Math.PI/180);
  ctx.scale(item.width*item.scale*.55,item.height*item.scale*.38);
  const shade=ctx.createRadialGradient(0,0,.1,0,0,1);
  shade.addColorStop(0,`rgba(75,43,23,${item.shadow.opacity})`);
  shade.addColorStop(1,'rgba(75,43,23,0)');
  ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);
  ctx.restore();
 }
 soup(ctx,image,a,item,catalog){
  const s=catalog.soupStyle,r=catalog.regions.soup;
  ctx.fillStyle=a.tint;ctx.fillRect(0,0,1024,1024);
  ctx.save();ctx.globalAlpha=s.textureStrength;ctx.filter=`brightness(${s.brightness}) saturate(${s.saturation})`;
  this.transform(ctx,item);this.image(ctx,image,a,item);ctx.restore();
  ctx.save();ctx.globalAlpha=a.tintStrength??s.tintStrength;ctx.fillStyle=a.tint;ctx.fillRect(0,0,1024,1024);ctx.restore();
  ctx.save();ctx.translate(r.cx,r.cy);ctx.rotate(r.rotation*Math.PI/180);ctx.scale(r.rx,r.ry);
  const shade=ctx.createRadialGradient(0,0,.72,0,0,1.04);shade.addColorStop(0,'#51301d00');shade.addColorStop(1,`rgba(81,48,29,${s.edgeShade})`);ctx.fillStyle=shade;ctx.fillRect(-2,-2,4,4);ctx.restore();
 }
 guides(catalog,images,items,debug){
  const ctx=this.ctx;
  if(debug.mask){for(const[id,color]of [['soup','#258eaa'],['food','#668c43']]){ctx.save();regionPath(ctx,catalog.regions[id]);ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash([10,7]);ctx.stroke();ctx.fillStyle=color+'13';ctx.fill();ctx.restore();}}
  if(debug.front){const i=items.find(i=>catalog.assets.find(a=>a.id===i.assetId)?.parent);if(i){const a=catalog.assets.find(a=>a.id===i.assetId),img=images.get(a.parent);if(img){ctx.save();this.frontClip(ctx,i,img,catalog.frontMask);ctx.fillStyle='#d3427922';ctx.fill();ctx.strokeStyle='#d34279';ctx.lineWidth=2;ctx.stroke();ctx.restore();}}}
  if(debug.points){ctx.save();ctx.font='16px sans-serif';for(const i of items.filter(i=>i.visible)){ctx.strokeStyle='#387068';ctx.beginPath();ctx.moveTo(i.x-8,i.y);ctx.lineTo(i.x+8,i.y);ctx.moveTo(i.x,i.y-8);ctx.lineTo(i.x,i.y+8);ctx.stroke();ctx.fillStyle='#387068';ctx.fillText(i.key,i.x+10,i.y-8);}ctx.restore();}
  const selected=items.find(i=>i.key===debug.selected);if(selected){ctx.save();this.transform(ctx,selected);ctx.strokeStyle='#973f30';ctx.lineWidth=2/selected.scale;ctx.setLineDash([8,6]);ctx.strokeRect(-selected.width/2,-selected.height/2,selected.width,selected.height);ctx.restore();}
 }
 hitTest(items,x,y,padding=0){return[...items].reverse().find(i=>{if(!i.visible||!i.opacity)return false;const r=-i.rotation*Math.PI/180,dx=x-i.x,dy=y-i.y;return Math.abs(dx*Math.cos(r)-dy*Math.sin(r))<=i.width*i.scale/2+padding&&Math.abs(dx*Math.sin(r)+dy*Math.cos(r))<=i.height*i.scale/2+padding;});}
 exportFront(catalog,images,bowlId=catalog.defaultBowl??catalog.assets.find(a=>a.category==='bowl'&&!a.parent).id){
  const front=catalog.assets.find(a=>a.parent===bowlId);
  const ownImage=front?.frontMode==='image';
  const img=images.get(ownImage?front.id:bowlId);
  if(!img)throw Error('お椀画像が未読込です');
  const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
  const ctx=c.getContext('2d');
  if(!ownImage){frontPath(ctx,bowlScene(catalog,bowlId).frontMask,c.width,c.height);ctx.clip();}
  ctx.drawImage(img,0,0);return c;
 }
}
