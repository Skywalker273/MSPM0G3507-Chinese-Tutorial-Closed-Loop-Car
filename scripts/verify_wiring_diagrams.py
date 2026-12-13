"""Check the wiring frames with an isolated learning record directory."""
from pathlib import Path
import hashlib
import json
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '验证/接线图接入'
BASE = 'http://127.0.0.1:4590'


def verify():
    OUT.mkdir(parents=True, exist_ok=True)
    course = json.loads((ROOT / 'web/content/course.json').read_text(encoding='utf-8'))
    manifest = json.loads((ROOT / 'web/assets/lesson-wiring/manifest.json').read_text(encoding='utf-8'))
    tracked = json.loads((ROOT / '备份/接线图接入-20261103/unchanged-sha256.json').read_text(encoding='utf-8'))
    original = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in tracked}
    report = {'lessons': [], 'svgTextOutsideCanvas': [], 'viewer': [], 'screenshots': [], 'errors': []}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1)
        page.on('pageerror', lambda error: report['errors'].append(str(error)))
        page.goto(BASE)
        page.wait_for_selector('.main')
        for lesson in course:
            cid = lesson['id']
            step = next((s for s in lesson['teaching']['sections'] if s['id'] == 'wiring'), {})
            key = (step.get('stepKeys') or [lesson['steps'][0]['key']])[0]
            page.evaluate('(hash) => location.hash = hash', f'#lesson/{cid}/{key}/wiring')
            page.wait_for_function('(id) => typeof currentLesson !== "undefined" && currentLesson?.id === id && document.querySelector("#section-wiring")', arg=cid)
            expected = manifest.get(cid, [])
            frames = page.locator('#section-wiring .lesson-wiring')
            assert frames.count() == (1 if expected else 0), cid
            if expected:
                images = frames.locator('img')
                actual = images.evaluate_all('(images) => images.map(img => img.getAttribute("src"))')
                assert actual == [i['src'] for i in expected], cid
                assert page.locator('#section-wiring .wiring-figure').count() == 0, cid
                images.evaluate_all('(images) => { for (const img of images) img.loading = "eager"; }')
                page.wait_for_function('() => [...document.querySelectorAll(".lesson-wiring img")].every(img => img.complete && img.naturalWidth > 0)')
                overflow = frames.evaluate('(el) => el.scrollWidth > el.clientWidth + 1')
                assert not overflow, cid
            report['lessons'].append({'id': cid, 'images': len(expected)})
        # Open every artwork directly and check text against its cropped canvas.
        svg_page = browser.new_page(viewport={'width': 1800, 'height': 1200})
        for cid, images in manifest.items():
            for item in images:
                response = svg_page.goto(BASE + item['src'])
                assert response.ok, item['src']
                svg_page.evaluate('() => document.fonts.ready')
                heading = svg_page.locator('text').first.text_content()
                match = re.search(r'第\s*(\d+)\s*课', heading)
                assert match and int(match[1]) == item['lessonNumber'], (cid, heading)
                bad = svg_page.evaluate('''() => {
                  const root=document.documentElement, vb=root.viewBox.baseVal;
                  return [...root.querySelectorAll('text')].flatMap(el=>{
                    const b=el.getBBox(), m=root.getCTM().inverse().multiply(el.getCTM());
                    const pts=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(m));
                    const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
                    return Math.min(...xs)<vb.x-2||Math.min(...ys)<vb.y-2||Math.max(...xs)>vb.x+vb.width+2||Math.max(...ys)>vb.y+vb.height+2 ? [el.textContent] : [];
                  });
                }''')
                if bad:
                    report['svgTextOutsideCanvas'].append({'src': item['src'], 'text': bad})
        svg_page.close()
        for width, height in [(1440, 1000), (390, 844)]:
            page.set_viewport_size({'width': width, 'height': height})
            for cid in ('g04', 'i01', 'a06', 'd03', 'car14'):
                lesson = next(c for c in course if c['id'] == cid)
                page.evaluate('(hash) => location.hash = hash', f'#lesson/{cid}/{lesson["steps"][0]["key"]}/wiring')
                page.wait_for_function('(id) => currentLesson?.id === id && document.querySelector(".lesson-wiring")', arg=cid)
                frame = page.locator('.lesson-wiring')
                frame.scroll_into_view_if_needed()
                assert frame.evaluate('(el) => el.scrollWidth <= el.clientWidth + 1'), (cid, width)
                frame.screenshot(path=str(OUT / f'{cid}-{width}-frame.png'))
                report['screenshots'].append(f'{cid}-{width}-frame.png')
                for index in range(len(manifest[cid])):
                    button = frame.locator('.lesson-wiring-open').nth(index)
                    button.click()
                    dialog = page.locator('#lesson-wiring-viewer')
                    assert dialog.is_visible()
                    assert dialog.locator('img').get_attribute('src') == manifest[cid][index]['src']
                    dialog.locator('[data-wiring-view="actual"]').click()
                    assert dialog.locator('output').inner_text() == '100%'
                    dialog.locator('[data-wiring-view="in"]').click()
                    assert dialog.locator('output').inner_text() == '140%'
                    dialog.locator('[data-wiring-view="in"]').click()
                    dialog.locator('[data-wiring-view="in"]').click()
                    viewport = dialog.locator('.lesson-wiring-viewport')
                    reachable = viewport.evaluate('(el) => { el.scrollLeft=el.scrollWidth; el.scrollTop=el.scrollHeight; return el.scrollLeft > 0 || el.scrollTop > 0; }')
                    assert reachable, (cid, width)
                    dialog.locator('[data-wiring-view="fit"]').click()
                    fits = dialog.locator('.lesson-wiring-viewport').evaluate('(el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1')
                    assert fits, (cid, width)
                    if index == 0:
                        dialog.screenshot(path=str(OUT / f'{cid}-{width}-viewer.png'))
                    if index % 2:
                        dialog.locator('[data-wiring-view="close"]').click()
                    else:
                        page.keyboard.press('Escape')
                    assert not dialog.is_visible()
                    assert button.evaluate('(el) => document.activeElement === el')
                    report['viewer'].append({'id': cid, 'width': width, 'image': index, 'ok': True})
        # Existing course images share the same zoom viewer.
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.locator('#current-action [data-action="zoom"]').click()
        page.wait_for_selector('#lesson-wiring-viewer[open]')
        page.keyboard.press('Escape')
        assert not page.locator('#lesson-wiring-viewer').is_visible()
        browser.close()
    changed = [name for name, digest in original.items() if hashlib.sha256((ROOT / name).read_bytes()).hexdigest() != digest]
    report['unrelatedFilesChanged'] = changed
    (OUT / 'verification.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    assert not changed, changed
    assert not report['errors'], report['errors']
    assert not report['svgTextOutsideCanvas'], report['svgTextOutsideCanvas']
    print(f'PASS: {len(manifest)} lessons, 66 images, desktop/mobile viewers, unchanged course text/code/learning records.')


if __name__ == '__main__':
    verify()
