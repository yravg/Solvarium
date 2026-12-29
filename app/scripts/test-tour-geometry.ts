import assert from 'node:assert/strict';
import { tourCardPosition } from '../src/onboarding/tourGeometry.ts';

const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const card = { width: 340, height: 285 };
assert.deepEqual(tourCardPosition({ left: 24, top: 600, width: 90, height: 38 }, card, phone), { left: 24, top: 303 });
assert.deepEqual(tourCardPosition({ left: 320, top: 24, width: 64, height: 45 }, card, phone), { left: 38, top: 81 });
assert.deepEqual(tourCardPosition({ left: 1300, top: 815, width: 120, height: 48 }, card, desktop), { left: 948, top: 603 });
assert.deepEqual(tourCardPosition({ left: 8, top: 8, width: 1400, height: 850 }, card, desktop), { left: 12, top: 603 });
assert.deepEqual(tourCardPosition(null, card, phone), { left: 38, top: 547 });
console.log('Tour geometry: 5/5');
