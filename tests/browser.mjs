import {validateCatalog,loadImages} from '../js/assets.js';
import {makeLayout,presetState} from '../js/layout.js';
import {Renderer} from '../js/renderer.js';
const output=document.getElementById('result');
try {
  const catalog=validateCatalog(await(await fetch('../data/assets.json')).json());
  // Paths are intentionally site-relative. This test page lives one directory below index.
  const testCatalog=structuredClone(catalog);
  for(const a of testCatalog.assets)a.path='../'+a.path;
  const {images,missing}=await loadImages(testCatalog);
  if(missing.length)throw Error('Missing images: '+missing.join(', '));
  const canvas=()=>{const c=document.createElement('canvas');c.width=c.height=1024;return c;};
  const results=[];
  const empty=presetState('empty',catalog),items=makeLayout(catalog,empty),full=canvas(),back=canvas();
  new Renderer(full).draw(catalog,images,items,empty);
  new Renderer(back).draw(catalog,images,items.filter(i=>i.assetId!=='bowl_aka_front'),empty);
  const a=full.getContext('2d').getImageData(0,0,1024,1024).data,b=back.getContext('2d').getImageData(0,0,1024,1024).data;
  let differences=0,max=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);if(d)differences++;max=Math.max(max,d);}
  if(differences)throw Error(`Empty bowl differs in ${differences} channels (max ${max})`);
  results.push('PASS：空のお椀 前面ON/OFFの全RGBA画素一致（差分0）');
  const fixtures=[['empty','01-empty','空のお椀'],['A','02-sumashi','すまし汁＋角餅＋具材2種類'],['miso','03-miso','白味噌＋丸餅＋具材4種類'],['D','04-all','具材全部入り']];
  for(const[key,id,title]of fixtures){
    const state=presetState(key,catalog),c=canvas(),renderer=new Renderer(c);c.id=id;
    renderer.draw(catalog,images,makeLayout(catalog,state),state);
    const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('PNG failed');
    const decoded=await createImageBitmap(blob);if(decoded.width!==1024||decoded.height!==1024)throw Error('PNG size');decoded.close();
    const section=document.createElement('section'),h=document.createElement('h2'),link=document.createElement('a');h.textContent=title;link.href=URL.createObjectURL(blob);link.download=id+'.png';link.textContent=title+' PNG保存';section.append(h,c,link);document.getElementById('gallery').append(section);
  }
  results.push('PASS：4プリセットのPNGエンコード/デコード・1024×1024');
  const front=new Renderer(canvas()).exportFront(catalog,images);
  if(front.width!==1536||front.height!==1024)throw Error('Front source canvas mismatch');
  const fc=front.getContext('2d');if(fc.getImageData(768,150,1,1).data[3]!==0||fc.getImageData(768,800,1,1).data[3]===0)throw Error('Front mask includes interior or loses exterior');
  results.push('PASS：前面PNG 1536×1024・内側は透明・外壁を保持');
  // All illustrations and controls get at least one actual Canvas render beyond the fixtures.
  const c=canvas(),renderer=new Renderer(c);
  for(const asset of catalog.assets.filter(a=>a.category==='ingredient'))for(const soup of ['soup_sumashi','soup_shiromiso']){
    const state={...presetState('base',catalog),soup,ingredients:[asset.id],effects:['steam','soup_highlight','bubbles','yuzu','shichimi']};renderer.draw(catalog,images,makeLayout(catalog,state),state);
  }
  for(const mochi of ['mochi_square','mochi_round'])for(const size of ['small','medium','large'])for(const count of [1,2,3]){const state={...presetState('base',catalog),mochi,size,count};renderer.draw(catalog,images,makeLayout(catalog,state),state);}
  const extra={...presetState('base',catalog),soup:'soup_mentsuyu',mochi:'mochi_filled',mochiCooking:'fried',
    ingredients:['aburaage','chikuwa','zenmai','spinach'],effects:['kinako'],kinakoSide:true};
  const drawExtra=(state,debug={})=>renderer.draw(catalog,images,makeLayout(catalog,state),state,debug);
  const patch=(x,y)=>c.getContext('2d').getImageData(x,y,20,20).data;
  for(const editing of [false,true]){
    drawExtra({...extra,kinakoSide:false},{editing});
    const blank=patch(195,818);
    drawExtra(extra,{editing});
    if(!patch(195,818).some((v,i)=>v!==blank[i]))throw Error('Missing kinako plate');
  }
  drawExtra(extra);
  const friedPixels=c.getContext('2d').getImageData(300,390,420,220).data;
  drawExtra({...extra,mochiCooking:'plain'});
  if(!c.getContext('2d').getImageData(300,390,420,220).data.some((v,i)=>v!==friedPixels[i]))throw Error('Missing fried crust');
  results.push('PASS：No.09の具材、揚げ餅と別皿きな粉の通常・編集表示');
  const soups=catalog.assets.filter(asset=>asset.category==='soup');
  for(const bowl of catalog.assets.filter(asset=>asset.category==='bowl'&&!asset.parent)){
    const colors=new Set();
    for(const {id:soup} of soups){
      const state={...empty,bowl:bowl.id,soup};
      const items=makeLayout(catalog,state);
      renderer.draw(catalog,images,items,state);
      const {x,y}=items.find(item=>item.assetId===soup);
      const ctx=c.getContext('2d');
      colors.add([...ctx.getImageData(x,y,1,1).data].join(','));
      if(ctx.getImageData(0,0,1,1).data.join(',')!=='247,242,231,255')
        throw Error('Soup texture escaped the bowl: '+soup);
    }
    if(colors.size!==soups.length)throw Error('Soup previews should be distinct: '+bowl.id);
  }
  const curved=structuredClone(catalog);curved.regions.soup.type='bezier';curved.regions.soup.top=.9;curved.regions.soup.rotation=3;curved.frontMask.curves[0][3]-=8;
  renderer.draw(curved,images,makeLayout(curved,presetState('D',curved)),presetState('D',curved),{mask:true,front:true,points:true});
  results.push('PASS：全登録具材×基本2汁、全登録の汁×全お椀、餅18パターン、全演出、ベジェマスクをCanvas描画');
  const switched={...presetState('A',catalog),bowl:'bowl_shu_urushi'};
  const edited=canvas(),editedRenderer=new Renderer(edited);
  const baseline=makeLayout(catalog,switched);
  editedRenderer.draw(catalog,images,baseline,switched);
  const original=edited.getContext('2d').getImageData(0,0,1024,1024).data;
  const changes={'chicken:0':{x:580,y:475,rotation:50,scale:1.25}};
  editedRenderer.draw(catalog,images,makeLayout(catalog,switched,changes),switched);
  const png=await new Promise(resolve=>edited.toBlob(resolve,'image/png'));
  const decoded=await createImageBitmap(png);
  const outputCanvas=canvas(),outputCtx=outputCanvas.getContext('2d');
  outputCtx.drawImage(decoded,0,0);decoded.close();
  const changed=outputCtx.getImageData(0,0,1024,1024).data;
  if(!changed.some((value,i)=>value!==original[i]))throw Error('Edited lacquer bowl PNG matches the unedited image');
  const redFront=editedRenderer.exportFront(catalog,images,'bowl_shu_urushi');
  if(redFront.width!==502||redFront.height!==451)throw Error('Lacquer bowl front dimensions');
  results.push('PASS：朱色のお椀の前後合成と、手動編集のPNG反映');
  const baseState=presetState('A',catalog);
  const edgeItems=makeLayout(catalog,baseState,{'chicken:0':{x:90,y:735}});
  const edgeCanvas=canvas(),edgeRenderer=new Renderer(edgeCanvas);
  edgeRenderer.draw(catalog,images,edgeItems,baseState,{editing:true,selected:'chicken:0'});
  const edge=edgeCanvas.getContext('2d').getImageData(36,660,108,150).data;
  const differs=edge.some((v,i)=>i%4===0&&v!==247);
  if(!differs)throw Error('Food outside the bowl is hidden while editing');
  edgeRenderer.draw(catalog,images,edgeItems,baseState);
  const final=edgeCanvas.getContext('2d').getImageData(36,660,108,150).data;
  if(!final.some((v,i)=>i%4===0&&v!==247))throw Error('Bowl front erases food outside the silhouette');
  const nearSide={...baseState,bowl:'bowl_shu_urushi'};
  const bowlOnly=makeLayout(catalog,nearSide).filter(i=>i.assetId.startsWith('bowl_'));
  const withSoup=makeLayout(catalog,nearSide).filter(i=>i.assetId.startsWith('bowl_')||i.assetId===nearSide.soup);
  const pixel=(x,y)=>edgeCanvas.getContext('2d').getImageData(x,y,1,1).data.join(',');
  edgeRenderer.draw(catalog,images,bowlOnly,nearSide);
  const interior=pixel(550,620),lip=pixel(550,636);
  edgeRenderer.draw(catalog,images,withSoup,nearSide);
  if(pixel(550,620)===interior||pixel(550,636)!==lip)throw Error('Soup must fill the front gap without covering the lip');
  const nearSideItems=makeLayout(catalog,nearSide,{'chicken:0':{x:940,y:585}});
  edgeRenderer.draw(catalog,images,nearSideItems,nearSide,{editing:true});
  const outside=()=>edgeCanvas.getContext('2d').getImageData(930,550,70,100).data
    .some((value,i)=>i%4===0&&value!==247);
  if(!outside())throw Error('Lacquer bowl editing preview should show food outside the rim');
  edgeRenderer.draw(catalog,images,nearSideItems,nearSide);
  if(outside())throw Error('Food spills beyond the lacquer bowl side');
  results.push('PASS：お椀外の具材表示と前面・朱漆椀側面の遮蔽範囲');
  output.textContent=results.join('\n');
} catch(error){output.textContent='FAIL: '+error.message;}
