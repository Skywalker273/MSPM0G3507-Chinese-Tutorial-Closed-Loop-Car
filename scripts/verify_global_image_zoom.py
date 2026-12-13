"""Exercise every distinct course image and the other image entry points."""
from pathlib import Path
import base64
import json
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://127.0.0.1:4590'
OUT = ROOT / '验证/全局图片放大'


def check_viewer(page, trigger, synthetic=False):
    if synthetic:
        trigger.evaluate('(e) => { e.focus(); e.click(); }')
    else:
        trigger.click()
    viewer = page.locator('#lesson-wiring-viewer')
    viewer.wait_for(state='visible')
    image = viewer.locator('img')
    image.wait_for(state='visible')
    page.wait_for_function('() => { const i=document.querySelector("#lesson-wiring-viewer img"); return i?.complete && i.naturalWidth > 0; }')
    viewer.locator('[data-wiring-view="actual"]').click()
    assert viewer.locator('output').inner_text() == '100%'
    viewer.locator('[data-wiring-view="in"]').click()
    assert viewer.locator('output').inner_text() == '140%'
    viewer.locator('[data-wiring-view="out"]').click()
    assert viewer.locator('output').inner_text() == '100%'
    viewer.locator('[data-wiring-view="fit"]').click()
    assert viewer.locator('.lesson-wiring-viewport').evaluate('(e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1')
    page.keyboard.press('Escape')
    assert not viewer.is_visible()
    if trigger.is_visible():
        assert trigger.evaluate('(e) => document.activeElement === e')


def verify():
    OUT.mkdir(parents=True, exist_ok=True)
    attachments = OUT / '测试数据/附件'
    attachments.mkdir(parents=True, exist_ok=True)
    Image.new('RGB', (120, 90), '#d34b66').save(attachments / 'zoom-test.webp', 'WEBP')
    (attachments / 'zoom-test.txt').write_text('test', encoding='utf8')
    course = json.loads((ROOT / 'web/content/course.json').read_text(encoding='utf8'))
    visuals = {}
    for lesson in course:
        for step in lesson['steps']:
            visuals.setdefault(step['visual'], (lesson['id'], step['key']))
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(BASE)
        page.wait_for_selector('.main')
        for src, (cid, key) in visuals.items():
            page.evaluate('(h) => location.hash = h', f'#lesson/{cid}/{key}')
            page.wait_for_function('([id,key]) => currentLesson?.id === id && document.querySelector("#current-action")?.dataset.stepKey === key', arg=[cid, key])
            trigger = page.locator('#current-action [data-action="zoom"]')
            assert trigger.get_attribute('data-src') == src
            check_viewer(page, trigger, synthetic=True)
        page.evaluate('() => location.hash = "#home"')
        page.wait_for_selector('.home-poster [data-image-zoom]')
        for i in range(2):
            check_viewer(page, page.locator('.home-poster [data-image-zoom]').nth(i))
        page.evaluate('() => location.hash = "#pins/PA18"')
        page.wait_for_selector('.pin-layout [data-action="zoom"]')
        check_viewer(page, page.locator('.pin-layout [data-action="zoom"]'))
        page.evaluate('() => location.hash = "#sources/terms"')
        page.wait_for_selector('[data-term-diagram]')
        check_viewer(page, page.locator('[data-term-diagram]').first)
        page.evaluate('() => location.hash = "#lesson/f03/f03-s01"')
        page.wait_for_function('() => currentLesson?.id === "f03"')
        page.evaluate('''() => { state.nodes.f03.attachments=[
          {url:'/attachments/zoom-test.webp',original:'zoom-test.webp'},
          {url:'/attachments/zoom-test.txt',original:'zoom-test.txt'}];
          renderLesson(currentLesson,currentStep); }''')
        assert page.request.get(BASE + '/attachments/zoom-test.webp').headers['content-type'] == 'image/webp'
        image_attachment = page.locator('a.attachment').filter(has=page.locator('img'))
        check_viewer(page, image_attachment)
        assert page.locator('a.attachment').filter(has_text='zoom-test.txt').get_attribute('href') == '/attachments/zoom-test.txt'
        page.set_viewport_size({'width': 390, 'height': 844})
        page.evaluate('() => location.hash = "#lesson/i01/v2-wire"')
        page.wait_for_function('() => currentLesson?.id === "i01"')
        check_viewer(page, page.locator('#current-action [data-action="zoom"]'))
        check_viewer(page, page.locator('.lesson-wiring-open').first)
        # Exercise the tour's fallback picture in an embedded and standalone page.
        png = base64.b64encode((ROOT / 'web/assets/board-official.png').read_bytes()).decode()
        for url in (BASE + '/launchpad-tour.html?embed=1', (ROOT / 'web/launchpad-tour.html').as_uri()):
            tour = browser.new_page(viewport={'width': 900, 'height': 700})
            tour.goto(url, wait_until='domcontentloaded')
            tour.evaluate('''(src) => { const e=document.querySelector('#error'); e.style.display='grid';
              document.querySelector('#loading').style.display='none'; document.querySelector('#fallback-photo').src=src; }''', 'data:image/png;base64,' + png)
            check_viewer(tour, tour.locator('#fallback-photo'))
            tour.close()
        browser.close()
    assert not errors, errors
    print(f'PASS: {len(visuals)} unique images across 549 steps, home, pins, terms, WebP attachments, wiring, desktop/mobile and embedded/standalone fallback.')


if __name__ == '__main__':
    verify()
