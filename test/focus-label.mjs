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

console.log(ok ? '\n>>> ALL FOCUS LABEL TESTS PASS' : '\n>>> FAILURES');
process.exit(ok ? 0 : 1);
