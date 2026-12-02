/* The built-in exercise list: the common lifts are there, so nobody has to
   create them, the list is clean enough to search, and the search finds a
   lift the way people type it in a gym. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { makeApp } from './harness.mjs';

const app = makeApp();
const GROUPS = vm.runInContext('EX_GROUPS', app); /* a top-level const: not a property of the sandbox */
const KIT = ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight', 'kettlebell', 'other'];
const byName = n => app.EX_DB.find(x => x.n === n);
const find = q => app.filterExercises(q, 'all').map(x => x.n);

describe('the built-in exercise list', () => {
  test('ids are unique and safe, names unique, every group and kit known', () => {
    const ids = new Set(), names = new Set();
    for (const x of app.EX_DB) {
      assert.match(x.id, /^[a-z0-9-]+$/, x.id);
      assert.ok(!ids.has(x.id), 'duplicate id ' + x.id); ids.add(x.id);
      const n = x.n.toLowerCase();
      assert.ok(!names.has(n), 'duplicate name ' + x.n); names.add(n);
      assert.ok(GROUPS.includes(x.g), x.id + ' group ' + x.g);
      assert.ok(KIT.includes(x.e), x.id + ' kit ' + x.e);
      assert.ok(x.m === undefined || x.m === 't', x.id);
    }
  });
  test('every exercise the seeded programs use is in the list', () => {
    for (const tp of app.S.templates) for (const e of tp.ex) {
      for (const k of [e.k, ...(e.alts || []), ...((e.lvls || []).map(v => v.k))]) assert.ok(app.exInfo(k), tp.name + ': ' + k);
    }
  });
  test('wrist curls with dumbbells, and the other common lifts, need no creating', () => {
    const want = {
      forearms: ['Dumbbell Wrist Curl', 'Dumbbell Reverse Wrist Curl', 'Barbell Reverse Wrist Curl', 'Cable Wrist Curl', 'Dumbbell Reverse Curl', 'Wrist Roller'],
      chest: ['Incline Dumbbell Fly', 'Low-to-High Cable Fly'],
      back: ['Single-Arm Lat Pulldown', 'Barbell Seal Row', 'Chest-Supported T-Bar Row'],
      shoulders: ['Standing Dumbbell Press', 'Push Press', 'Landmine Press'],
      biceps: ['Dumbbell Spider Curl', 'Bayesian Cable Curl', 'Machine Curl'],
      triceps: ['Dumbbell Skull Crusher', 'Bench Dip'],
      quads: ['Belt Squat', 'Pendulum Squat', 'Dumbbell Split Squat'],
      hamstrings: ['Single-Leg Romanian Deadlift', 'Standing Leg Curl'],
      glutes: ['Cable Pull-Through', 'Cable Hip Abduction'],
      core: ['Dead Bug', 'Decline Sit-Up', 'Cable Woodchop']
    };
    for (const [g, list] of Object.entries(want)) for (const n of list) {
      const x = byName(n);
      assert.ok(x, n + ' is missing');
      assert.equal(x.g, g, n);
    }
    assert.equal(byName('Dumbbell Wrist Curl').e, 'dumbbell');
  });
  test('holds and intervals count seconds', () => {
    for (const k of ['wall-sit', 'plate-pinch', 'battle-ropes', 'jump-rope']) assert.ok(app.isTimeEx(k), k);
    assert.ok(!app.isTimeEx('db-wrist-curl'));
  });
});

describe('searching for an exercise', () => {
  test('words in any order', () => {
    assert.ok(find('curl wrist').includes('Dumbbell Wrist Curl'));
    assert.ok(find('wrist').length >= 6, 'every wrist curl and the roller');
  });
  test('gym shorthand', () => {
    assert.ok(find('db wrist').includes('Dumbbell Wrist Curl'));
    assert.equal(find('db wrist').filter(n => !n.startsWith('Dumbbell')).length, 0, 'db means dumbbell');
    assert.ok(find('rdl').includes('Romanian Deadlift') && find('rdl').includes('Dumbbell Romanian Deadlift'));
    assert.ok(find('ohp').includes('Overhead Press'));
    assert.ok(!find('ohp').includes('Dumbbell Overhead Triceps Extension'), 'overhead AND press');
    assert.ok(find('pullup').includes('Pull-Up'));
  });
  test('a dash is a space', () => {
    assert.ok(find('push up').includes('Push-Up'));
    assert.ok(find('chest supported').includes('Chest-Supported T-Bar Row'));
  });
  test('an empty search lists everything, nonsense lists nothing', () => {
    assert.equal(find('').length, app.allExercises().length);
    assert.equal(find('zzzz').length, 0);
  });
  test('your own exercises are found the same way', () => {
    app.S.customEx = [{ id: 'custom-x1', n: 'DB Zercher Carry', g: 'other', e: 'dumbbell' }];
    assert.ok(find('db carry').includes('DB Zercher Carry'), 'db typed literally still matches');
    app.S.customEx = [];
  });
});
