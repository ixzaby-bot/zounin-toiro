from pathlib import Path
from PIL import Image, ImageChops
import hashlib, json

root = Path(__file__).resolve().parents[1]
rows = json.loads((root/'tests/v03/asset-inspection.json').read_text(encoding='utf-8'))
for row in rows:
    assert hashlib.sha256((root/row['path']).read_bytes()).hexdigest() == row['sha256'], row['path']
original = Image.open(root/'assets/bowls/bowl_aka.png').convert('RGBA')
back = Image.open(root/'assets/processed/bowl_aka_back.png').convert('RGBA')
front = Image.open(root/'assets/processed/bowl_aka_front.png').convert('RGBA')
mask = Image.open(root/'assets/processed/bowl_aka_front_mask.png').convert('L')
assert original.size == back.size == front.size == mask.size == (1536,1024)
assert original.tobytes() == back.tobytes()
assert front.getchannel('A').tobytes() == ImageChops.multiply(original.getchannel('A'),mask).tobytes()
assert front.getpixel((768,150))[3] == 0
assert front.getpixel((768,800)) == original.getpixel((768,800))
print('PASS: all 24 original SHA-256 hashes unchanged; back is pixel-identical; front preserves exterior RGBA and removes interior.')

lines = ['# 正式素材の検査結果', '', '元画像24点を検査。未登録素材なし。汁2点は意図した不透明RGB、それ以外22点はRGBAで実際の透明領域あり。全24点の元ファイルのSHA-256を照合済みで、元画像の変更はありません。', '',
         '透明領域はα=0、半透明は1〜254、不透明は255。四隅は各1画素のα値。余白はα>12の外接矩形の外側面積比です。半透明率が高いのはα254の画素が多いためで、画像全体が薄いという意味ではありません。', '',
         '| 元ファイル | モード・寸法 | 透明 / 半透明 / 不透明 | α範囲 | 四隅α | 外側余白 | 注意 |', '|---|---|---|---|---|---|---|']
for r in rows:
    total=r['size'][0]*r['size'][1]
    fractions=' / '.join(f"{r['alpha'][k]/total:.1%}" for k in ['zero','partial','opaque'])
    note='汁用の不透明テクスチャ' if r['texture'] else '半透明の白/黒画素を検出・目視確認対象' if r['warnings'] else '透明領域あり'
    lines.append(f"| {r['path']} | {r['mode']} {r['size'][0]}×{r['size'][1]} | {fractions} | {r['alpha']['min']}–{r['alpha']['max']} | {', '.join(str(c[3]) for c in r['corners'])} | {r['marginFraction']:.1%} | {note} |")
lines += ['', '## 目視確認と制限', '', '市松模様の比較背景へ合成したコンタクトシートで24点を確認しました。明瞭な焼き込み市松・全面の黒背景は見当たりませんでした。お椀は元画像の細部も確認しました。輪郭の白/黒画素の検出は粗いヒューリスティックで、食材内部の白や輪郭線も含むため、自動的な不合格判定には使用していません。全輪郭の全背景色に対する無欠陥を保証する検査ではありません。背景除去・色補正を元画像に対して実施していません。', '',
          '鶏肉、大根、鮭・切り身、しいたけ3種、丸餅・小、湯気は、暗い背景や高倍率でも再確認する候補です。湯気の白色半透明は意図的な表現です。', '',
          '元画像の有効領域（α>12の外接矩形）をcropメタデータに登録。餅・小や鮭・小の大きな余白を、食材そのものの大きさと混同しないようにしています。', '',
          '![検査コンタクトシート](contact-sheet.jpg)', '', '全画素数・RGBA四隅・有効領域・SHA-256は [asset-inspection.json](asset-inspection.json) に記録しています。']
(root/'tests/v03/ASSET-REPORT.md').write_text('\n'.join(lines),encoding='utf-8')
