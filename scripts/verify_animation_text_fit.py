"""Measure live animation SVG labels captured by verify_animation_runtime.mjs."""
from pathlib import Path
import json
from PIL import ImageFont

ROOT = Path(__file__).resolve().parents[1]
rows = json.loads((ROOT / '验证/动画文字边界输入.json').read_text(encoding='utf8'))
issues = []
for row in rows:
    mono = row['mono'] and all(ord(c) < 256 for c in row['text'])
    name = ('consolab.ttf' if row['bold'] else 'consola.ttf') if mono else ('msyhbd.ttc' if row['bold'] else 'msyh.ttc')
    font = ImageFont.truetype(str(Path('C:/Windows/Fonts') / name), int(row['size']))
    left, top, right, bottom = font.getbbox(row['text'], anchor='ls')
    width = font.getlength(row['text'])
    x = row['x'] - (width / 2 if row['anchor'] == 'middle' else width if row['anchor'] == 'end' else 0)
    bounds = [x + left, row['y'] + top, x + right, row['y'] + bottom]
    box = row['box']
    if (bounds[0] < box['x'] - .5 or bounds[1] < box['y'] - .5
            or bounds[2] > box['x'] + box['width'] + .5 or bounds[3] > box['y'] + box['height'] + .5):
        issues.append({**row, 'bounds': bounds})
report = dict(textLabels=len(rows), outOfBounds=len(issues), issues=issues,
              method='在离线页面运行时提取框中文字，用本机Microsoft YaHei/Consolas字形边界核对；不含浏览器排版验收。')
(ROOT / '验证/动画文字边界核验.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
print(json.dumps({k: v for k, v in report.items() if k != 'issues'}, ensure_ascii=False))
if issues:
    raise SystemExit(1)
