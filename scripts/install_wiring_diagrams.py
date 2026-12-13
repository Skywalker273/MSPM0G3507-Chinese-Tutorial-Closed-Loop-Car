"""Copy the approved wiring artwork into the local tutorial without editing lessons."""
from pathlib import Path
import json
import re
import xml.etree.ElementTree as ET
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
REVIEW = ROOT / '接线图审阅稿'
DEST = ROOT / 'web/assets/lesson-wiring'


def install():
    course = json.loads((ROOT / 'web/content/course.json').read_text(encoding='utf-8'))
    teaching = json.loads((ROOT / 'web/content/teaching.json').read_text(encoding='utf-8'))
    ids = {c['id'] for c in course}
    order = list(dict.fromkeys(teaching['main'] + teaching['car'] + [cid for branch in teaching['branches'] for cid in branch.get('lessons', branch.get('ids', []))]))
    order = [cid for cid in order if cid in ids]
    order += [c['id'] for c in course if c['id'] not in order]
    DEST.mkdir(parents=True, exist_ok=True)
    manifest = {}
    ET.register_namespace('', 'http://www.w3.org/2000/svg')
    for folder in ('01基础', '02通信', '03系统综合', '04小车'):
        for source in sorted((REVIEW / folder).glob('*.svg')):
            match = re.match(r'(?:第)?(\d+)', source.stem)
            if not match:
                continue
            number = int(match[1])
            lesson = course[number - 1]
            display_number = order.index(lesson['id']) + 1
            detail = '反馈局部' in source.stem
            measurement = '电流测量' in source.stem
            suffix = '-feedback' if detail else '-current' if measurement else ''
            name = f'lesson-{number:02d}-{lesson["id"]}{suffix}.svg'
            svg = ET.fromstring(source.read_text(encoding='utf-8'))
            # Match the course number shown by the website's learning route.
            # The approved source artwork remains untouched.
            numbering = re.compile(rf'第(\s*)(0?{number})(\s*)课')
            def renumber(match):
                value = f'{display_number:02d}' if match[2].startswith('0') else str(display_number)
                return f'第{match[1]}{value}{match[3]}课'
            for element in svg.iter():
                if element.text:
                    element.text = numbering.sub(renumber, element.text)
                if 'aria-label' in element.attrib:
                    element.set('aria-label', numbering.sub(renumber, element.get('aria-label')))
            vb = [float(x) for x in svg.attrib.get('viewBox', '').split()]
            if len(vb) != 4:
                raise ValueError(f'Missing viewBox: {source}')
            # Trim only the uniform outer background. Keep labels, tips and wires.
            with Image.open(source.with_suffix('.png')).convert('RGB') as bitmap:
                diff = ImageChops.difference(bitmap, Image.new('RGB', bitmap.size, bitmap.getpixel((0, 0))))
                channels = diff.split()
                mask = ImageChops.lighter(ImageChops.lighter(channels[0], channels[1]), channels[2]).point(lambda p: 255 if p > 15 else 0)
                bbox = mask.getbbox()
                if bbox:
                    sx, sy = vb[2] / bitmap.width, vb[3] / bitmap.height
                    pad = 24
                    left = max(vb[0], vb[0] + bbox[0] * sx - pad)
                    top = max(vb[1], vb[1] + bbox[1] * sy - pad)
                    right = min(vb[0] + vb[2], vb[0] + bbox[2] * sx + pad)
                    bottom = min(vb[1] + vb[3], vb[1] + bbox[3] * sy + pad)
                    cropped = [left, top, right - left, bottom - top]
                else:
                    cropped = vb
            # Resolve background percentages before changing the viewport size.
            for rect in svg.findall('{http://www.w3.org/2000/svg}rect'):
                if rect.attrib.get('width') == '100%':
                    rect.set('width', str(vb[2]))
                if rect.attrib.get('height') == '100%':
                    rect.set('height', str(vb[3]))
            svg.set('viewBox', ' '.join(f'{x:.2f}' for x in cropped))
            svg.set('width', f'{cropped[2]:.2f}')
            svg.set('height', f'{cropped[3]:.2f}')
            ET.ElementTree(svg).write(DEST / name, encoding='utf-8', xml_declaration=False)
            title = '反馈连接局部图' if detail else '电流测量接线' if measurement else '功能验证接线' if number == 41 else '接线示意图'
            manifest.setdefault(lesson['id'], []).append(dict(
                src='/assets/lesson-wiring/' + name,
                width=round(cropped[2], 2), height=round(cropped[3], 2),
                title=title,
                alt=f'{lesson["title"]} · {title}',
                lessonNumber=display_number,
            ))
    for images in manifest.values():
        images.sort(key=lambda image: ('-feedback.' in image['src'] or '-current.' in image['src'], image['src']))
    expected = {c['id'] for i, c in enumerate(course, 1) if i not in (1, 2, 4, 5, 53)}
    if set(manifest) != expected or sum(map(len, manifest.values())) != 66:
        raise ValueError('The approved artwork does not cover the expected 64 lessons / 66 images.')
    (DEST / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Installed {sum(map(len, manifest.values()))} images for {len(manifest)} lessons.')


if __name__ == '__main__':
    install()
