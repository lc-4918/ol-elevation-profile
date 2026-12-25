// The background of the cursor label must sit under its text, wherever the cursor is.
//
// The text is anchored by its middle, its start or its end depending on the room left, and
// its box moves with that anchor. Measuring the box before setting the anchor left the
// background where the text used to be: on the first hover, and at each anchor change.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document;
globalThis.window = dom.window;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.Image = dom.window.Image;

// jsdom does no layout: this box follows the anchor, as a browser's does.
const TEXT_WIDTH = 80, TEXT_HEIGHT = 12;
dom.window.SVGElement.prototype.getBBox = function () {
  const x = Number(this.getAttribute('x')), y = Number(this.getAttribute('y'));
  const shift = { middle: TEXT_WIDTH / 2, end: TEXT_WIDTH }[this.getAttribute('text-anchor')] || 0;
  return { x: x - shift, y: y - TEXT_HEIGHT, width: TEXT_WIDTH, height: TEXT_HEIGHT };
};

const { fromLonLat } = await import('ol/proj.js');
const { default: Profile } = await import('../src/ol-elevation-profile.js');

let ok = true;
const check = (name, passed) => { console.log((passed ? 'OK  ' : 'NOK ') + name); if (!passed) ok = false; };

const geometry = {
  getType: () => 'LineString',
  getCoordinates: () => [[6.0, 45.0], [6.05, 45.02]].map((lonLat) => [...fromLonLat(lonLat), 600]),
  getClosestPoint: () => [0, 0], getExtent: () => [0, 0, 1, 1]
};

const openProfile = () => {
  const profile = new Profile({ dem: null, width: 600, height: 200 });
  profile.setFeature({ getGeometry: () => geometry, get: () => undefined,
                       getProperties: () => ({}), getStyle: () => null });
  return profile;
};
const hover = (profile, fraction) => {
  const samples = profile._samples;
  profile._setFocus(profile._sampleAt(samples[samples.length - 1].x * fraction));
  const text = profile.element.querySelector('.oep-focus-txt');
  const background = profile.element.querySelector('.oep-focus-bg');
  return {
    anchor: text.getAttribute('text-anchor'),
    aligned: Math.abs(Number(background.getAttribute('x')) - (text.getBBox().x - 4)) < 1e-6
  };
};

const CASES = [['left edge', 0, 'start'], ['middle', 0.5, 'middle'], ['right edge', 1, 'end']];
for (const [place, fraction, anchor] of CASES) {
  const label = hover(openProfile(), fraction);
  check(`first hover, ${place}: text anchored by its ${anchor}`, label.anchor === anchor);
  check(`first hover, ${place}: background under the text`, label.aligned);
}

const profile = openProfile();
for (const [place, fraction] of [...CASES, ...CASES.slice().reverse()]) {
  check(`moving to the ${place}: background under the text`, hover(profile, fraction).aligned);
}

// ---- the label that never covers the curve -----------------------------------
// Peaks and valleys narrower than the label: its neighbours matter, not only the point.
const HEIGHTS = [600, 900, 620, 640, 1000, 600, 610, 980, 990, 605, 600];
const rugged = {
  getType: () => 'LineString',
  getCoordinates: () => HEIGHTS.map((z, i) => [...fromLonLat([6 + i / 100, 45]), z]),
  getClosestPoint: () => [0, 0], getExtent: () => [0, 0, 1, 1]
};
const clear = new Profile({ dem: null, width: 600, height: 200, focusLabel: 'clear', margins: { top: 30 },
  tooltipFormat: (point) => [`${Math.round(point.x)} m`, `${Math.round(point.z)} m`] });
clear.setFeature({ getGeometry: () => rugged, get: () => undefined, getProperties: () => ({}), getStyle: () => null });
let covered = 0, outside = 0;
const tops = new Set();
for (let step = 0; step <= 400; step++) {
  clear._setFocus(clear._sampleAt(clear.getStats().distance * step / 400));
  const box = clear.element.querySelector('.oep-focus-bg');
  const [left, top, width, height] = ['x', 'y', 'width', 'height'].map((name) => Number(box.getAttribute(name)));
  tops.add(Math.round(top));
  if (left < 0 || left + width > clear._dims.innerW + 1e-6 || top < -clear._dims.mt) outside++;
  for (let px = left; px <= left + width; px++) {
    const curve = clear._y(clear._sampleAt(clear._x.invert(px)).z);
    if (curve >= top && curve <= top + height) { covered++; break; }
  }
}
check('clear: the label never covers the curve', covered === 0);
check('clear: it stays inside the panel', outside === 0);
check('clear: it follows the relief rather than a fixed line', tops.size > 5);
// ---- the automatic top margin ------------------------------------------------
const flatThenPeak = (heights, options) => {
  const line = { ...rugged, getCoordinates: () => heights.map((z, i) => [...fromLonLat([6 + i / 100, 45]), z]) };
  const sized = new Profile({ dem: null, width: 600, height: 200, focusLabel: 'clear', margins: { top: 'auto' }, ...options });
  sized.setFeature({ getGeometry: () => line, get: () => undefined, getProperties: () => ({}), getStyle: () => null });
  return sized;
};
const LABEL_HEIGHT = TEXT_HEIGHT + 4;
const summit = flatThenPeak(HEIGHTS);
let highestTop = Infinity;
for (let step = 0; step <= 400; step++) {
  summit._setFocus(summit._sampleAt(summit.getStats().distance * step / 400));
  highestTop = Math.min(highestTop, Number(summit.element.querySelector('.oep-focus-bg').getAttribute('y')));
}
check('auto margin: the label above the summit fits, with nothing to spare',
  highestTop >= -summit._dims.mt && highestTop + summit._dims.mt <= 2);
check('auto margin: never more than the label and its gap', summit._dims.mt <= LABEL_HEIGHT + 8 + 1);
const low = flatThenPeak([600, 601, 600, 602, 600], { verticalScale: 200 });
check('auto margin: next to nothing when the label fits under the top of the chart', low._dims.mt === 8);
const svgHeight = Number(summit.element.querySelector('.oep-svg').getAttribute('height'));
check('auto margin: the height stays a maximum', svgHeight <= 200);

const items = [...clear.element.querySelectorAll('.oep-focus-item')].map((item) => item.textContent);
check('clear: one item per text of tooltipFormat', items.length === 2 && items[1] === '600 m');

const flat = openProfile();
check('a slope that rounds to zero carries no minus sign',
  flat.options.tooltipItems.length === 2 && (flat.options.tooltipItems = ['slope'], flat._tooltipTexts({ x: 0, z: 0, slope: -0.02 })[0] === '+0.0 %'));

const french = new Profile({ dem: null, width: 600, height: 200, lang: 'fr', tooltipItems: ['distance', 'slope'] });
check('figures take the decimal separator of the language',
  french._tooltipTexts({ x: 5500, z: 0, slope: 1.25 }).join() === '5,50 km,+1,3 %'
  && openProfile()._tooltipTexts({ x: 5500, z: 0 })[0] === '5.50 km');

console.log(ok ? '\n>>> ALL FOCUS LABEL TESTS PASS' : '\n>>> FAILURES');
process.exit(ok ? 0 : 1);
