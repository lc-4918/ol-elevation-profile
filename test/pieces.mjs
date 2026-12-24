// A track in several pieces: nothing joins one piece to the next.
//
// The gap between two pieces used to be counted as if it were ridden. The distance grew by
// every jump, and the cursor travelled along the straight lines between pieces, beside the
// track drawn on the map.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body></body>');
globalThis.document = dom.window.document;
globalThis.window = dom.window;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.Image = dom.window.Image;

const { fromLonLat } = await import('ol/proj.js');
const { getDistance } = await import('ol/sphere.js');
const { default: MultiLineString } = await import('ol/geom/MultiLineString.js');
const { default: Feature } = await import('ol/Feature.js');
const { default: Profile } = await import('../src/ol-elevation-profile.js');

let ok = true;
const check = (name, passed) => { console.log((passed ? 'OK  ' : 'NOK ') + name); if (!passed) ok = false; };

// Two pieces of the same parallel, one degree apart, 500 m lower on the second.
const WEST = [[6.0, 45, 900], [6.02, 45, 920], [6.04, 45, 910]];
const EAST = [[7.0, 45, 400], [7.01, 45, 415], [7.02, 45, 430]];
const lengthOf = (piece) => piece.slice(1).reduce((sum, point, i) => sum + getDistance(piece[i], point), 0);
const REAL_LENGTH = lengthOf(WEST) + lengthOf(EAST);
const isOnTrack = (coordinate) => [WEST, EAST].some((piece) =>
  coordinate[0] >= fromLonLat(piece[0])[0] - 1e-6 && coordinate[0] <= fromLonLat(piece[piece.length - 1])[0] + 1e-6);

const checkProfile = (source, profile) => {
  const stats = profile.getStats();
  check(`${source}: the gap is not counted in the distance`, Math.abs(stats.distance - REAL_LENGTH) < 1);
  check(`${source}: nor its drop in the ascent and descent`, stats.ascent === 50 && stats.descent === 10);
  const positions = Array.from({ length: 501 }, (_, i) => profile._sampleAt(stats.distance * i / 500).coord);
  check(`${source}: the cursor never leaves the track`, positions.every(isOnTrack));
  const between = profile._projectOn(profile._samples, fromLonLat([6.5, 45]));
  check(`${source}: a map position between two pieces falls back on one of them`, isOnTrack(between.coord));
  const line = profile.element.querySelector('.oep-line').getAttribute('d');
  check(`${source}: the curve is drawn piece by piece`, line.match(/M/g).length === 2);
};

const feature = () => new Feature({ geometry: new MultiLineString([WEST, EAST].map((piece) =>
  piece.map(([lon, lat, z]) => [...fromLonLat([lon, lat]), z]))) });
const drawn = new Profile({ dem: null, width: 600 });
drawn.setFeature(feature());
checkProfile('MultiLineString', drawn);

// Smoothing stays within a piece: 900 m and 400 m must not average into a slope.
const smoothed = new Profile({ dem: null, width: 600, smoothing: 1e6 });
smoothed.setFeature(feature());
const heights = [...new Set(smoothed._samples.map((sample) => Math.round(sample.z)))];
check('smoothing: each piece keeps its own heights', heights.length === 2 && heights[0] === 910 && heights[1] === 415);

// Decimation keeps both ends of every piece.
const decimated = new Profile({ dem: null, width: 600, maxPoints: 2 });
decimated.setFeature(feature());
check('decimation: no piece is shortened', Math.abs(decimated.getStats().distance - REAL_LENGTH) < 1);

const fetchProfile = (pieces) => new Promise((resolve) => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ coords: pieces }) });
  const profile = new Profile({ width: 600, dem: { track: { url: '/profiles/{id}.json' } } });
  profile.on('demload', (event) => resolve({ event, profile }));
  profile.setFeature(new Feature({ id: 'a' }));
});
const fetched = await fetchProfile([WEST, EAST]);
check('track source: a list of pieces is accepted', fetched.event.ok === true);
checkProfile('track source', fetched.profile);
const refused = await fetchProfile([WEST, [[7, 45, null], [7.02, 45, 430]]]);
check('track source: one missing elevation refuses the whole', refused.event.ok === false);

console.log(ok ? '\n>>> ALL PIECES TESTS PASS' : '\n>>> FAILURES');
process.exit(ok ? 0 : 1);
