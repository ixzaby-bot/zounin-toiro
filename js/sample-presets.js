import {DEFAULT_STATE} from './layout.js';

const presets = [
 ['01','羊のお正月雑煮','sumashi','sheep','grilled',2,'chicken shiitake_normal carrot_flower kamaboko mitsuba'],
 ['02','シンプル雑煮','sumashi','square','grilled',1,'mitsuba yuzu'],
 ['03','上品な白味噌雑煮','shiromiso','round','plain',2,'daikon satoimo carrot_round'],
 ['04','王道のお雑煮','shoyu','square','grilled',2,'chicken daikon carrot_round komatsuna shiitake_normal kamaboko'],
 ['05','野菜たっぷり雑煮','awase_miso','round','plain',1,'napa_cabbage burdock lotus_root satoimo komatsuna shimeji maitake'],
 ['06','豪華な海鮮雑煮','sumashi','round','plain',2,'buri kuruma_prawn hamaguri ikura shiitake_normal katsuona'],
 ['07','赤味噌雑煮','akamiso','square','grilled',1,'tofu long_onion konnyaku komatsuna shiitake_normal'],
 ['08','紅白めでたい雑煮','shio','sheep','plain',1,'kamaboko naruto carrot_flower red_snow_crab daikon'],
 ['09','小豆のお雑煮','azuki','round','plain',2,'azuki'],
 ['10','超具だくさん雑煮','chicken','square','grilled',3,'chicken daikon carrot_round satoimo burdock lotus_root napa_cabbage shimeji shiitake_normal kamaboko mizuna green_onion']
];
export const samplePresets=presets.map(([id,name,soup,mochi,mochiCooking,count,foods],i)=>({
 id,name,soup:'soup_'+soup,mochi:'mochi_'+mochi,mochiCooking,count,
 foods:foods.split(' '),bowl:i%2?'bowl_shu_urushi':'bowl_aka',seed:400+i
}));

export function sampleState(preset,catalog){
 const state={...structuredClone(DEFAULT_STATE),bowl:preset.bowl,soup:preset.soup,mochi:preset.mochi,
  mochiCooking:preset.mochiCooking,count:preset.count,seed:preset.seed,ingredients:[]};
 for(const id of preset.foods){
  const asset=catalog.assets.find(a=>a.id===id);
  if(asset?.category==='ingredient')state.ingredients.push(id);
  else if(asset?.category==='garnish')state.effects.push(id);
  else throw Error('プリセットの具材が見つかりません：'+id);
 }
 return state;
}
