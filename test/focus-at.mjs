// The current point put where the user clicked, and kept there.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document;
globalThis.window = dom.window;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.Image = dom.window.Image;
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: -10, width: 80, height: 12 });

const { fromLonLat } = await import('ol/proj.js');
const { default: LineString } = await import('ol/geom/LineString.js');
const { default: Feature } = await import('ol/Feature.js');
const { default: Profile } = await import('../src/ol-elevation-profile.js');

let ok = true;
const check = (name, passed) => { console.log((passed ? 'OK  ' : 'NOK ') + name); if (!passed) ok = false; };

const POINTS = [0, 1, 2, 3, 4].map((i) => [6 + i / 100, 45, 600 + i * 10]);
const track = () => new Feature({ geometry: new LineString(POINTS.map(([lon, lat, z]) => [...fromLonLat([lon, lat]), z])) });
const at = (lon, lat = 45) => fromLonLat([lon, lat]);
const open = (options) => {
  const profile = new Profile({ dem: null, width: 600, ...options });
  profile._marker = { position: undefined, setPosition(position) { this.position = position; } };
  return profile;
};
const isShown = (profile) => profile.element.querySelector('.oep-focus').style.display !== 'none';
const isAt = (profile, lon) => isShown(profile) && !!profile._marker.position && Math.abs(profile._marker.position[0] - at(lon)[0]) < 1;
const pointer = (profile, type) => profile.element.querySelector('.oep-overlay')
  .dispatchEvent(new dom.window.MouseEvent(type, { clientX: 100, clientY: 50 }));

const profile = open();
profile.setFeature(track());
check('no point before one is asked for', !isShown(profile) && !profile._marker.position);
profile.focusAt(at(6.015, 45.001));
check('the point falls on the track, beside the click', isAt(profile, 6.015));
profile.setOptions({ height: 150 });
check('it survives a redraw', isAt(profile, 6.015));
pointer(profile, 'mousemove');
check('the pointer moves it', isShown(profile) && !isAt(profile, 6.015));
pointer(profile, 'mouseout');
check('it comes back once the pointer has left', isAt(profile, 6.015));

const length = profile.getStats().distance;
profile._pushCrop(length * 0.2, length);
check('it stays put when the view is cropped around it', isAt(profile, 6.015));
profile._exitZoom();
profile._pushCrop(length * 0.6, length);
check('outside the cropped part, it is hidden', !isShown(profile) && !profile._marker.position);
profile._exitZoom();
check('and back with the whole track', isAt(profile, 6.015));
profile.focusAt(null);
check('null removes it', !isShown(profile) && !profile._marker.position);
profile.focusAt(at(6.02)).setFeature(track());
check('another track starts without a point', !isShown(profile) && !profile._marker.position);

const kept = open({ keepFocus: true });
kept.setFeature(track());
kept.focusAt(at(6.015));
pointer(kept, 'mousemove');
const moved = kept._marker.position;
pointer(kept, 'mouseout');
check('keepFocus: the point stays where the pointer left it', isShown(kept) && kept._marker.position[0] === moved[0] && !isAt(kept, 6.015));

let answer;
globalThis.fetch = () => new Promise((resolve) => { answer = () => resolve({ ok: true, json: async () => ({ coords: POINTS }) }); });
const loading = open({ dem: { track: { url: '/profiles/{id}.json' } } });
loading.setFeature(new Feature({ id: 'a' }));
loading.focusAt(at(6.025));
check('while the profile loads, nothing is shown yet', !loading._marker.position);
await new Promise((resolve) => { loading.on('demload', resolve); setTimeout(() => answer(), 0); });
check('the point is there as soon as the profile is', isAt(loading, 6.025));

console.log(ok ? '\n>>> ALL FOCUS-AT TESTS PASS' : '\n>>> FAILURES');
process.exit(ok ? 0 : 1);
