import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildPinMap } from './launchpad-pin-map.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, '资料', 'LP-MSPM0G3507');
const scene = JSON.parse(await fs.readFile(path.join(SOURCE, 'mesh-work', 'board-scene.json'), 'utf8'));
const calibrations = JSON.parse(await fs.readFile(path.join(SOURCE, 'official-photos-calibration.json'), 'utf8'));
const photoSources = JSON.parse(await fs.readFile(path.join(SOURCE, 'official-photos-sources.json'), 'utf8'));
const relief = JSON.parse(await fs.readFile(path.join(SOURCE, 'reference-upgrade', 'render-parts.json'), 'utf8'));
relief.drillContours = JSON.parse(await fs.readFile(path.join(SOURCE, 'reference-upgrade', 'drill-contours.json'), 'utf8'));
const S = .08; // 12.5毫米对应一个场景单位，所有方向使用同一比例。
const pinMap = buildPinMap(scene, JSON.parse(await fs.readFile(path.join(ROOT,'web','content','pins.json'),'utf8')));
const world = (xy, y = .025) => [-xy[1] * S, y, -xy[0] * S].map(v => +v.toFixed(6));
const refs = ['MSP1', 'USB2', 'J1/J3', 'J2/J4', 'J101', 'LED1', 'LED2', 'S1', 'S2', 'S3', 'RT1', 'D1'];
const components = refs.map(ref => {
  const c = scene.components.find(c => c.ref === ref && c.fitted);
  if (!c) throw Error('Missing fitted source component: ' + ref);
  return { ref, xy: c.xy, side: c.side, description: c.description, heightMm:c.heightMm };
});
const point = (ref, y) => world(components.find(c => c.ref === ref).xy, y);
const photo = async side => {
  const name = `lp-mspm0g3507-${side}.png`;
  const bytes = await fs.readFile(path.join(SOURCE, name));
  const source = photoSources.find(p => p.file.endsWith(name));
  const calibration = calibrations.find(p => p.photo.endsWith(name));
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  if (source.sha256 !== sha256) throw Error('Photograph hash mismatch: ' + name);
  return { data: 'data:image/png;base64,' + bytes.toString('base64'), url: source.url, sha256,
    width: 2000, height: 1334, calibration: calibration.affinePixelFromCadXY };
};
const usbBody=relief.components.find(c=>c.ref==='USB2');
const usb = world(usbBody.bodyCenterMm.slice(0,2),usbBody.bboxMm[5]*S), led = point('LED2'), sensor = point('D1'), isolation = point('J101',7.65*S);
// 关键热点全部来自官方PCB器件坐标，绝不按概念板随意摆放。
const hotspots = [
  { id: 'xds110', title: 'XDS110 调试器 · Micro-B USB', desc: 'USB2 · 供电、程序下载、在线调试与回传串口', refs: ['USB2'],
    anchor: usb, lookAt: usb, cameraPos: [usb[0] - 2.6, 2.9, usb[2] + 2.5],
    endCameraPos: [usb[0] - 2.1, 2.35, usb[2] + 2.05], duration: 2.5, side: 'top', short: 'USB 调试' },
  { id: 'boosterpack', title: '40-pin BoosterPack 扩展接口', desc: 'J1–J4 · 2.54 mm 标准间距，母座位于板背面', refs: ['J1/J3', 'J2/J4'],
    anchor: point('J1/J3', -10.11*S), lookAt: [.65, -.55, .1], cameraPos: [-1.8, -5.8, 5.7],
    endCameraPos: [2.2, -5.1, 5.4], endLookAt: [1.1, -.55, 0], duration: 2.5, side: 'bottom', short: '扩展接口' },
  { id: 'user-io', title: '用户 LED / S1、S2 按键', desc: 'LED1 红灯 / LED2 RGB · 状态指示与用户输入', refs: ['LED1', 'LED2', 'S1', 'S2'],
    anchor: led, lookAt: [1.25, .02, .2], cameraPos: [3.3, 7.1, 6.1],
    endCameraPos: [2.7, 6.2, 5.6], duration: 2.5, side: 'top', short: '灯光与按键' },
  { id: 'sensors', title: '光电二极管 + TMP61 热敏电阻', desc: 'D1 光信号 / RT1 PTC 温度信号 · 模拟量采集', refs: ['D1', 'RT1'],
    anchor: sensor, lookAt: [2.8, .02, -.05], cameraPos: [4.7, 5.9, 4.6],
    endCameraPos: [3.8, 5.2, 4.2], duration: 2.5, side: 'top', short: '光与温度' },
  { id: 'isolation', title: 'J101 调试器隔离跳线', desc: '供电 / UART / SWD / 复位 / BSL · 按需连接或隔离', refs: ['J101'],
    anchor: isolation, lookAt: isolation, cameraPos: [isolation[0] + 1.3, 4.3, isolation[2] + 4.1],
    endCameraPos: [isolation[0] + .6, 3.8, isolation[2] + 3.6], duration: 2, side: 'top', short: '隔离跳线' }
];
const data = {
  mode: 'official-photo-pbr-relief', product: 'LP-MSPM0G3507', revision: 'MCU098A / Rev A',
  durationSeconds: 16, scale: S,
  board: { widthMm: 58.42, heightMm: 106.553, thicknessMm: 1.6, outline: scene.board.outline },
  components, hotspots, relief, pinMap, photos: { top: await photo('top'), bottom: await photo('bottom') },
  sourcePage: 'https://www.ti.com/tool/LP-MSPM0G3507',
  designSource: 'https://www.ti.com/lit/zip/SLAR172', manual: 'https://www.ti.com/lit/pdf/slau873',
  disclosure: '官方实物纹理、真实PCB/钻孔/原生小器件及封装名义尺寸组成材质分区立体导览；61个STEP占位包络均不作为可见实体。接插件局部细节为照片与封装资料复原，非精密扫描或实测光学材质。',
  packageSources: {msp1:'https://www.ti.com/lit/pdf/slasex6',xds1:'https://www.ti.com/lit/ds/symlink/msp432e401y.pdf'},
  libraryVersions: { three: '0.160.0', gsap: '3.12.5' }
};
const vendors = {
  three: { url: 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js', source: await fs.readFile(path.join(SOURCE, 'vendor', 'three-r160.min.js'), 'utf8') },
  gsap: { url: 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js', source: await fs.readFile(path.join(SOURCE, 'vendor', 'gsap-3.12.5.min.js'), 'utf8') }
};
const json = value => JSON.stringify(value).replace(/</g, '\\u003c');
const awaitedReliefSource = await fs.readFile(path.join(ROOT, 'scripts', 'launchpad-relief.js'), 'utf8');
const pinExplorerCss = await fs.readFile(path.join(ROOT,'scripts','launchpad-pin-explorer.css'),'utf8');
const pinExplorerJs = await fs.readFile(path.join(ROOT,'scripts','launchpad-pin-explorer.js'),'utf8');
let html = await fs.readFile(path.join(ROOT, 'scripts', 'launchpad-tour.template.html'), 'utf8');
html = html.replace('__PIN_EXPLORER_CSS__', () => '/* Pin explorer */\n' + pinExplorerCss).replace('__PIN_EXPLORER_JS__', () => pinExplorerJs);
html = html.replace('__TOUR_DATA_JSON__', () => json(data)).replace('__VENDOR_JSON__', () => json(vendors));
html = html.replace('__RELIEF_SOURCE__', () => '/* Embedded source-backed material/geometry layer */\n'+awaitedReliefSource);
const imageViewerCss = await fs.readFile(path.join(ROOT, 'web', 'wiring-diagrams.css'), 'utf8');
const imageViewerJs = await fs.readFile(path.join(ROOT, 'web', 'wiring-diagrams.js'), 'utf8');
if (/<\/style/i.test(imageViewerCss) || /<\/script/i.test(imageViewerJs)) throw Error('Unsafe inline image viewer source');
html = html.replace('__IMAGE_VIEWER_CSS__', () => imageViewerCss).replace('__IMAGE_VIEWER_JS__', () => imageViewerJs);
if (html.includes('__TOUR_DATA_JSON__') || html.includes('__VENDOR_JSON__') || html.includes('__RELIEF_SOURCE__') || html.includes('__IMAGE_VIEWER_CSS__') || html.includes('__IMAGE_VIEWER_JS__')) throw Error('Unexpanded template');
await fs.writeFile(path.join(ROOT, 'web', 'launchpad-tour.html'), html);
await fs.writeFile(path.join(ROOT,'web','content','board-pin-map.json'),JSON.stringify(pinMap,null,2));
console.log(JSON.stringify({ file: 'web/launchpad-tour.html', bytes: Buffer.byteLength(html), duration: data.durationSeconds, mode: data.mode, hotspots: hotspots.length }));
