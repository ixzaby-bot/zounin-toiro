"""Read-only original inspection; writes reports and a contact sheet, never originals."""
from pathlib import Path
from PIL import Image, ImageDraw
import json, hashlib

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'tests' / 'v03'
OUT.mkdir(exist_ok=True)
files = sorted(p for p in (ROOT/'assets').rglob('*.png') if 'processed' not in p.parts)
rows = []
sheet = Image.new('RGB', (1200, ((len(files)+3)//4)*260), '#e4ded1')
d = ImageDraw.Draw(sheet)
for i, p in enumerate(files):
    im = Image.open(p)
    rgba = im.convert('RGBA')
    alpha = rgba.getchannel('A')
    hist = alpha.histogram()
    total = im.width*im.height
    bbox = alpha.point(lambda v: 255 if v > 12 else 0).getbbox()
    corners = [rgba.getpixel(xy) for xy in [(0,0),(im.width-1,0),(0,im.height-1),(im.width-1,im.height-1)]]
    texture = 'soups' in p.parts
    warnings = []
    if hist[0]/total < .01 and not texture: warnings.append('透明背景がほぼない：背景除去/手動確認が必要')
    if any(c[3] > 12 for c in corners) and not texture: warnings.append('四隅に不透明/半透明ピクセルあり')
    fringe = sum(1 for r,g,b,a in rgba.getdata() if 0<a<230 and (min(r,g,b)>235 or max(r,g,b)<20))
    if fringe/total > .002: warnings.append('半透明の白/黒画素あり：輪郭を目視確認（湯気等は意図的な場合あり）')
    row = {'path':p.relative_to(ROOT).as_posix(),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'mode':im.mode,'size':[im.width,im.height],'hasAlpha':('A' in im.getbands() or 'transparency' in im.info),'alpha':{'zero':hist[0],'partial':sum(hist[1:255]),'opaque':hist[255],'min':next(j for j,v in enumerate(hist) if v),'max':max(j for j,v in enumerate(hist) if v)},'corners':corners,'bounds':bbox,'marginFraction':round(1-((bbox[2]-bbox[0])*(bbox[3]-bbox[1])/total),4) if bbox else 1,'edgeLightDarkPixels':fringe,'texture':texture,'warnings':warnings}
    rows.append(row)
    x,y=(i%4)*300,(i//4)*260
    for yy in range(y,y+225,15):
        for xx in range(x,x+300,15):d.rectangle((xx,yy,xx+14,yy+14),fill='#c8c0b0' if ((xx-x)//15+(yy-y)//15)%2 else '#f0ebe2')
    thumb=rgba.copy();thumb.thumbnail((280,215));sheet.paste(thumb,(x+(300-thumb.width)//2,y+(225-thumb.height)//2),thumb)
    d.text((x+5,y+228),p.name,fill='#332b25')
    d.text((x+5,y+244),f'{im.mode} {im.width}x{im.height} zero={hist[0]/total:.1%}',fill='#332b25')
(OUT/'asset-inspection.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding='utf-8')
sheet.save(OUT/'contact-sheet.jpg')
print(json.dumps([{k:r[k] for k in ['path','mode','size','bounds','alpha','warnings']} for r in rows],ensure_ascii=False,indent=2))
