'use strict';

window.LessonWiring = (() => {
  let diagrams = {};
  let viewer, viewport, stage, image, scaleLabel, opener;
  let current = null, scale = 1, fitted = true, drag = null, openSequence = 0;
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function render(id) {
    const list = diagrams[id];
    if (!list?.length) return '';
    return `<section class="lesson-wiring" aria-label="本课接线示意图"><header class="lesson-wiring-heading"><h3>接线示意图</h3><span>点击图片放大</span></header><div class="lesson-wiring-images">${list.map((item, index) => `<figure><button type="button" class="lesson-wiring-open" data-wiring-lesson="${escape(id)}" data-wiring-index="${index}" aria-label="放大${escape(item.alt)}"><img src="${escape(item.src)}" width="${Math.round(item.width)}" height="${Math.round(item.height)}" alt="${escape(item.alt)}" loading="lazy" decoding="async"></button>${list.length > 1 ? `<figcaption>${escape(item.title)}</figcaption>` : ''}</figure>`).join('')}</div></section>`;
  }

  function ensureViewer() {
    if (viewer) return;
    viewer = document.createElement('dialog');
    viewer.id = 'lesson-wiring-viewer';
    viewer.setAttribute('aria-labelledby', 'lesson-wiring-viewer-title');
    viewer.innerHTML = '<header class="lesson-wiring-toolbar"><h2 id="lesson-wiring-viewer-title">图片查看</h2><div class="lesson-wiring-tools"><button type="button" data-wiring-view="out" aria-label="缩小图片">−</button><output aria-live="polite">100%</output><button type="button" data-wiring-view="in" aria-label="放大图片">＋</button><button type="button" data-wiring-view="fit">适应窗口</button><button type="button" data-wiring-view="actual">原尺寸</button><button type="button" data-wiring-view="close" aria-label="关闭图片">关闭 ×</button></div></header><div class="lesson-wiring-viewport" tabindex="0" aria-label="图片，可滚动查看"><div class="lesson-wiring-stage"><img alt="" draggable="false"></div></div>';
    document.body.append(viewer);
    viewport = viewer.querySelector('.lesson-wiring-viewport');
    stage = viewer.querySelector('.lesson-wiring-stage');
    image = stage.querySelector('img');
    scaleLabel = viewer.querySelector('output');
    viewer.addEventListener('click', event => {
      if (event.target === viewer) { openSequence++; viewer.close(); return; }
      const action = event.target.closest('[data-wiring-view]')?.dataset.wiringView;
      if (action === 'close') { openSequence++; viewer.close(); return; }
      if (action === 'in') setScale(scale * 1.4);
      if (action === 'out') setScale(scale / 1.4);
      if (action === 'actual') setScale(1);
      if (action === 'fit') fit();
    });
    viewer.addEventListener('cancel', () => { openSequence++; });
    viewer.addEventListener('close', () => {
      if (viewer.open) return;
      drag = null;
      viewport.classList.remove('is-dragging');
      if (opener?.isConnected) opener.focus({preventScroll: true});
    });
    viewport.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      drag = {x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop};
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
      event.preventDefault();
    });
    viewport.addEventListener('pointermove', event => {
      if (!drag) return;
      viewport.scrollLeft = drag.left + drag.x - event.clientX;
      viewport.scrollTop = drag.top + drag.y - event.clientY;
    });
    const stopDrag = () => { drag = null; viewport.classList.remove('is-dragging'); };
    viewport.addEventListener('pointerup', stopDrag);
    viewport.addEventListener('pointercancel', stopDrag);
    window.addEventListener('resize', () => { if (viewer.open) fitted ? fit() : setScale(scale); });
  }

  function setScale(value, keepFitted = false) {
    if (!current) return;
    const oldWidth = Math.max(current.width * scale, viewport.clientWidth);
    const oldHeight = Math.max(current.height * scale, viewport.clientHeight);
    const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / oldWidth;
    const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / oldHeight;
    scale = Math.max(.05, Math.min(10, value));
    fitted = keepFitted;
    const width = current.width * scale, height = current.height * scale;
    image.style.width = width + 'px';
    image.style.height = height + 'px';
    stage.style.width = Math.max(width, viewport.clientWidth) + 'px';
    stage.style.height = Math.max(height, viewport.clientHeight) + 'px';
    scaleLabel.textContent = Math.round(scale * 100) + '%';
    viewport.scrollLeft = centerX * stage.offsetWidth - viewport.clientWidth / 2;
    viewport.scrollTop = centerY * stage.offsetHeight - viewport.clientHeight / 2;
  }

  function fit() {
    setScale(Math.min((viewport.clientWidth - 24) / current.width, (viewport.clientHeight - 24) / current.height, 1), true);
    viewport.scrollLeft = viewport.scrollTop = 0;
  }

  async function svgViewBoxSize(src) {
    try {
      const url = new URL(src, document.baseURI);
      if (url.origin !== location.origin || !url.pathname.toLowerCase().endsWith('.svg')) return null;
      const response = await fetch(url.href);
      if (!response.ok) return null;
      const root = new DOMParser().parseFromString(await response.text(), 'image/svg+xml').documentElement;
      if (root.localName !== 'svg') return null;
      const width = root.getAttribute('width'), height = root.getAttribute('height');
      if (width && height && !width.includes('%') && !height.includes('%')) return null;
      const box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      if (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) return null;
      return {width: box[2], height: box[3]};
    } catch {
      return null;
    }
  }

  async function open(item, trigger) {
    const sequence = ++openSequence;
    let width = item.width, height = item.height;
    if (!(width > 0 && height > 0)) {
      const probe = new Image();
      try {
        await new Promise((resolve, reject) => {
          probe.onload = resolve;
          probe.onerror = reject;
          probe.src = item.src;
        });
      } catch {
        if (sequence === openSequence && typeof toast === 'function') toast('图片加载失败，请检查文件是否存在。');
        return;
      }
      width = probe.naturalWidth;
      height = probe.naturalHeight;
    }
    // SVGs with only a viewBox can report browser defaults as tiny as 81×150.
    // Use the drawing's own dimensions so 100% and higher zoom are meaningful.
    const vectorSize = item.lessonNumber ? null : await svgViewBoxSize(item.src);
    if (vectorSize) ({width, height} = vectorSize);
    if (sequence !== openSequence || !trigger?.isConnected || !(width > 0 && height > 0)) return;
    ensureViewer();
    opener = trigger;
    current = {...item, width, height};
    image.src = item.src;
    image.alt = item.alt || item.title || '图片';
    viewer.querySelector('h2').textContent = item.title || '图片查看';
    if (!viewer.open) viewer.showModal();
    fit();
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-wiring-lesson]');
    if (button) {
      const item = diagrams[button.dataset.wiringLesson]?.[Number(button.dataset.wiringIndex)];
      if (item) open(item, button);
      return;
    }
    const imageButton = event.target.closest('[data-image-zoom]');
    const attachment = event.target.closest('a.attachment');
    const fallback = event.target.closest('#fallback-photo');
    if (attachment && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    const trigger = imageButton || attachment || fallback;
    const sourceImage = imageButton?.querySelector('img') || attachment?.querySelector('img') || fallback;
    if (trigger && sourceImage) {
      if (attachment) event.preventDefault();
      open({src: sourceImage.currentSrc || sourceImage.src, alt: sourceImage.alt,
        width: sourceImage.naturalWidth, height: sourceImage.naturalHeight}, trigger);
      return;
    }
    const termButton = event.target.closest('[data-term-diagram]');
    const svg = termButton?.querySelector('svg');
    if (svg) {
      const copy = svg.cloneNode(true);
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      copy.setAttribute('width', '1200'); copy.setAttribute('height', '360');
      copy.style.background = '#141018';
      const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
      open({src, alt: svg.getAttribute('aria-label'), width: 1200, height: 360}, termButton);
    }
  });

  document.addEventListener('keydown', event => {
    if (event.target.id === 'fallback-photo' && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); event.target.click();
    }
  });

  return {
    async load() {
      const response = await fetch('/assets/lesson-wiring/manifest.json');
      if (!response.ok) throw new Error('接线图目录读取失败');
      diagrams = await response.json();
    },
    has: id => Boolean(diagrams[id]?.length),
    render,
    open,
  };
})();
