"""Verify 1000% zoom, actual image dimensions, panning, and shared entry points."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://127.0.0.1:4590'
OUT = ROOT / '验证/图片1000放大'


def exercise(page, trigger, expected=None, screenshot=None):
    trigger.evaluate('(e) => { e.focus(); e.click(); }')
    viewer = page.locator('#lesson-wiring-viewer')
    viewer.wait_for(state='visible')
    viewport = viewer.locator('.lesson-wiring-viewport')
    image = viewer.locator('img')
    page.wait_for_function('() => { const i=document.querySelector("#lesson-wiring-viewer img"); return i?.complete && i.naturalWidth > 0; }')
    viewer.locator('[data-wiring-view="actual"]').click()
    assert viewer.locator('output').inner_text() == '100%'
    original = image.evaluate('(e) => ({width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height})')
    if expected:
        assert abs(original['width'] - expected[0]) < 1 and abs(original['height'] - expected[1]) < 1, original
    viewer.locator('[data-wiring-view="in"]').click()
    viewer.locator('[data-wiring-view="in"]').evaluate('(e) => { for (let n=0;n<8;n++) e.click(); }')
    assert viewer.locator('output').inner_text() == '1000%'
    enlarged = image.evaluate('(e) => ({width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height})')
    assert abs(enlarged['width'] - original['width'] * 10) < 1, (original, enlarged)
    assert abs(enlarged['height'] - original['height'] * 10) < 1, (original, enlarged)
    limits = viewport.evaluate('''(e) => {
      e.scrollLeft = e.scrollTop = 0;
      const left = e.scrollLeft, top = e.scrollTop;
      e.scrollLeft = e.scrollWidth; e.scrollTop = e.scrollHeight;
      return {left, top, right:e.scrollLeft, bottom:e.scrollTop,
        maxX:e.scrollWidth-e.clientWidth, maxY:e.scrollHeight-e.clientHeight};
    }''')
    assert limits['left'] == limits['top'] == 0
    assert abs(limits['right'] - limits['maxX']) <= 1 and abs(limits['bottom'] - limits['maxY']) <= 1, limits
    # Drag from the middle of the large image and verify it actually moves.
    if limits['maxX'] > 300 and limits['maxY'] > 300:
        viewport.evaluate('(e) => { e.scrollLeft=200; e.scrollTop=200; }')
        box = viewport.bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x - 90, y - 70, steps=4); page.mouse.up()
        moved = viewport.evaluate('(e) => ({x:e.scrollLeft,y:e.scrollTop})')
        assert moved['x'] > 250 and moved['y'] > 240, moved
    if screenshot:
        viewer.screenshot(path=str(OUT / screenshot))
    viewer.locator('[data-wiring-view="out"]').click()
    assert viewer.locator('output').inner_text() == '714%'
    viewer.locator('[data-wiring-view="fit"]').click()
    assert viewport.evaluate('(e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1')
    page.keyboard.press('Escape')
    assert not viewer.is_visible()
    assert trigger.evaluate('(e) => document.activeElement === e')


def verify():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 900})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE + '/#lesson/car14/v2-wire')
        page.wait_for_selector('#current-action [data-action="zoom"]')
        # This is the exact long SVG shown in the user's screenshot.
        exercise(page, page.locator('#current-action [data-action="zoom"]'), (1000, 1841), '长图-1000.png')
        exercise(page, page.locator('.lesson-wiring-open').first, screenshot='接线图-1000.png')
        page.evaluate('() => location.hash = "#home"')
        page.wait_for_selector('.home-poster [data-image-zoom]')
        exercise(page, page.locator('.home-poster [data-image-zoom]').first)
        page.evaluate('() => location.hash = "#sources/terms"')
        page.wait_for_selector('[data-term-diagram]')
        exercise(page, page.locator('[data-term-diagram]').first, (1200, 360))
        page.set_viewport_size({'width': 390, 'height': 844})
        page.evaluate('() => location.hash = "#lesson/car14/v2-wire"')
        page.wait_for_function('() => currentLesson?.id === "car14"')
        exercise(page, page.locator('#current-action [data-action="zoom"]'), (1000, 1841), '手机长图-1000.png')
        exercise(page, page.locator('.lesson-wiring-open').first)
        # The self-contained board tour embeds the exact same viewer source.
        tour = (ROOT / 'web/launchpad-tour.html').read_text(encoding='utf8')
        source = (ROOT / 'web/wiring-diagrams.js').read_text(encoding='utf8')
        assert '<script>' + source + '</script>' in tour
        assert not errors, errors
        browser.close()
    print('PASS: 1000% real size, maximum clamp, panning, fit, desktop/mobile, vector/raster, and embedded viewer source.')


if __name__ == '__main__':
    verify()
