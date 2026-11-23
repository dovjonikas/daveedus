/* The exercise list shows each lift's best the way it is logged. A bodyweight
   lift is logged as ADDED load, so its best reads "+50 kg" (or "BW" with
   nothing added) - not 125.8 kg, the body weight folded into the total the
   records use underneath. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, set, exEntry, workout } from './harness.mjs';

describe('best value in the exercise list', () => {
  const app = makeApp();
  app.S.history = [
    workout(3, [exEntry('chest-dip', [set(50, 8), set(50, 6)], { bw: 75.8 })]),
    workout(2, [exEntry('hyperextension', [set(0, 15)], { bw: 73 })]),
    workout(1, [exEntry('bench-press', [set(100, 5)]), exEntry('plank', [set(0, 60)])])
  ];
  const label = k => app.exBestTxt(k, app.exStats(k, app.exName(k)));
  test('bodyweight lifts show the added load', () => { assert.equal(label('chest-dip'), '+50 kg'); });
  test('bodyweight with nothing added shows BW', () => { assert.equal(label('hyperextension'), 'BW'); });
  test('loaded lifts and timed holds are unchanged', () => {
    assert.equal(label('bench-press'), '100 kg');
    assert.equal(label('plank'), '60 s');
  });
  test('a lift never done shows nothing', () => { assert.equal(label('deadlift'), ''); });
});
