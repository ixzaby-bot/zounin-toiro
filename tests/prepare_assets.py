"""Deterministic derived PNGs and catalog. Originals are never modified."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops
import json, shutil

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'assets'/'processed'
OUT.mkdir(exist_ok=True)
audit = json.loads((ROOT/'tests/v03/asset-inspection.json').read_text(encoding='utf-8'))
by_name = {Path(a['path']).name:a for a in audit}
front = {'start':[185,380], 'curves':[[180,565,445,689,768,676],[1080,681,1354,555,1342,386]]}
source=Image.open(ROOT/'assets/bowls/bowl_aka.png').convert('RGBA')
shutil.copyfile(ROOT/'assets/bowls/bowl_aka.png',OUT/'bowl_aka_back.png')
points=[tuple(front['start'])]
for c in front['curves']:
    p0=points[-1]
    for n in range(1,401):
        t=n/400;u=1-t
        points.append((u**3*p0[0]+3*u*u*t*c[0]+3*u*t*t*c[2]+t**3*c[4],u**3*p0[1]+3*u*u*t*c[1]+3*u*t*t*c[3]+t**3*c[5]))
points += [(1536,386),(1536,1024),(0,1024),(0,380)]
mask=Image.new('L',source.size);ImageDraw.Draw(mask).polygon(points,fill=255)
mask.save(OUT/'bowl_aka_front_mask.png')
front_image=source.copy();front_image.putalpha(ImageChops.multiply(source.getchannel('A'),mask));front_image.save(OUT/'bowl_aka_front.png')

specs=[
('bowl_aka','花柄の漆椀','bowl','bowl_aka.png',1000,'bowl',1),
('soup_sumashi','すまし汁','soup','soup_sumashi.png.png',800,'soup',1),
('soup_shiromiso','白味噌','soup','soup_shiromiso.png.png',800,'soup',1),
('mochi_square','角餅','mochi','mochi_square.png',205,'hero',1),
('mochi_square_small','角餅・小','mochi','mochi_square_small.png',155,'hero',1),
('mochi_round','丸餅','mochi','mochi_round.png',190,'hero',1),
('mochi_round_small','丸餅・小','mochi','mochi_round_small.png',145,'hero',1),
('chicken','鶏肉','ingredient','chicken.png',175,'protein',1),
('daikon','大根','ingredient','daikon.png',148,'root',1),
('carrot_flower','にんじん・花形','ingredient','carrot_flower.png',123,'root',1),
('carrot_round','にんじん・輪切り','ingredient','carrot_round.png',120,'root',1),
('shiitake_decorated','しいたけ・飾り切り','ingredient','shiitake_decorated.png',126,'mushroom',1),
('shiitake_normal','しいたけ・通常','ingredient','siitake_normal.png',126,'mushroom',1),
('shiitake_sliced','しいたけ・スライス','ingredient','siitake_sliced.png',138,'mushroom',1),
('mitsuba','三つ葉','ingredient','mitsuba.png',145,'leaf',1),
('kamaboko','かまぼこ','ingredient','kamaboko.png',152,'root',1),
('satoimo','里芋','ingredient','satoimo.png',150,'root',1),
('salmon','鮭・切り身','ingredient','salmon.png',202,'protein',1),
('salmon_small','鮭・小','ingredient','salmon_small.png',144,'protein',1),
('yuzu','柚子','garnish','yuzu.png',65,'top',1),
('shichimi','七味','garnish','shichimi.png',62,'top',1),
('steam','湯気','effect','steam.png',330,'effect',1),
('soup_highlight','汁面ハイライト','effect','soup_highlight.png',590,'surface',1),
('bubbles','気泡','effect','bubbles.png',590,'surface',1),
]
assets=[]
for id,name,category,filename,width,role,count in specs:
    info=by_name[filename];path=info['path'];bounds=info['bounds'];x0,y0,x1,y1=bounds
    if id=='bowl_aka':path='assets/processed/bowl_aka_back.png';bounds=[0,0,1536,1024];height=width*1024/1536
    else:height=width*(y1-y0)/(x1-x0)
    if filename!=id+'.png' and category!='bowl':
        path=f'assets/processed/{id}.png';shutil.copyfile(ROOT/info['path'],ROOT/path)
    a={'id':id,'name':name,'category':category,'path':path,'sourcePath':info['path'],'crop':bounds,'position':{'x':512,'y':565 if category=='bowl' else 525},'size':{'width':width,'height':round(height,3)},'rotation':0,'order':10 if category=='bowl' else 20 if category=='soup' else 40,'region':'soup' if category=='soup' or role=='surface' else 'food','defaultCount':count,'priority':10,'role':role,'clip':category not in ['bowl'] and role!='effect','opacity':1,'immersion':.06 if category in ['ingredient','mochi'] else 0}
    if category=='soup':a.update(size={'width':800,'height':800},position={'x':512,'y':535},tint='#d4a249' if id=='soup_sumashi' else '#f2e4c8',opacity=.88 if id=='soup_sumashi' else .98)
    if id.endswith('_small') and category=='mochi':a['variantOf']=id.removesuffix('_small')
    if role=='leaf':a['order']=52
    if role=='top':a.update(order=65,position={'x':520,'y':515},clip=True)
    if role=='effect':a.update(order=75,opacity=.14,position={'x':512,'y':300},clip=False)
    if role=='surface':a.update(order=23,opacity=.1 if id=='soup_highlight' else .06,position={'x':512,'y':535},size={'width':590,'height':190})
    assets.append(a)
assets.insert(1,{**assets[0],'id':'bowl_aka_front','name':'漆椀の前面','parent':'bowl_aka','path':'assets/processed/bowl_aka_front.png','order':60,'role':'front'})
catalog={'version':2,'coordinateSystem':{'width':1024,'height':1024},'regions':{'soup':{'type':'ellipse','cx':512,'cy':535,'rx':337,'ry':135,'rotation':0,'top':1,'bottom':1},'food':{'type':'ellipse','cx':512,'cy':520,'rx':340,'ry':170,'rotation':0,'top':1,'bottom':1}},'frontMask':front,'soupStyle':{'brightness':1.04,'saturation':.95,'textureStrength':.8,'tintStrength':.04,'edgeShade':.12},'layout':{'centerX':512,'centerY':525,'sparseSpread':.72,'normalSpread':1,'denseSpread':1.23,'denseScale':.91,'jitter':8,'mochiSpacing':125},'assets':assets}
(ROOT/'data/assets.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2),encoding='utf-8')
shutil.copyfile(ROOT/'tests/v03/asset-inspection.json',ROOT/'data/asset-inspection.json')
print('Registered 24 originals + 1 derived front; no missing assets. Originals preserved.')
