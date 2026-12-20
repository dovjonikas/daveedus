/* Switching ×2 on, or entering a machine's own weight, for a lift that already
   has entries without it. Those entries were typed some other way, so the
   first session after the switch would read as a jump: a false record and a
   leap in est. 1RM. The app asks once how they were typed and makes them count
   the same way as the new ones, with undo. It never asks twice for a lift. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { makeApp, exEntry, set, workout } from './harness.mjs';

const plain = v => JSON.parse(JSON.stringify(v));
const DB = 'incline-db-press', LP = 'leg-press';
const lastTwo = () => [
  workout(3, [exEntry(DB, [set(30, 8), set(30, 8)]), exEntry(LP, [set(100, 10), set(100, 10)])], { tplId: 'tA' }),
  workout(10, [exEntry(DB, [set(28, 8)]), exEntry(LP, [set(95, 10)])], { tplId: 'tA' })];
const setup = (hist, slots) => {
  const app = makeApp();
  app.ACT_ICONS = app.TAB_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` }); /* ui.js is not loaded */
  app.showSummary = () => {};
  vm.runInContext(`__modal = ""; openModal = h => { __modal = h; }; __toasts = []; toast = m => { __toasts.push(m); };
    __undos = []; undoToast = (m, r) => { __undos.push({ m, r }); }; go = s => { V.screen = s; };`, app);
  const f = app.S.folders.find(x => !x.free);
  app.S.templates = [{ id: 'tA', name: 'Upper A', folderId: f.id, ex: slots || [
    { id: 's1', k: DB, s: 3, r: '8' },
    { id: 's2', k: LP, s: 3, r: '10' }] }];
  app.S.history = hist || lastTwo();
  app.startWorkout('tA');
  return app;
};
/* the app as it opens again in the middle of a workout: nothing shared in memory */
const reload = app => { app.S = app.hydrate(plain(app.S)); };
const entries = (app, k) => app.S.history.flatMap(h => h.exercises).filter(e => e.k === k);
const weights = (app, k) => entries(app, k).flatMap(e => e.sets.map(s => s.weight));
const series = (app, k) => app.e1rmSeries(k).map(p => p.v);
const prev = (app, xi) => { const ex = app.S.active.exercises[xi]; return app.ghostW(ex, app.ghostFor(ex, 0)); };
const enterBase = (app, xi, v) => {
  app.document.querySelector = s => (s === '#base-in' ? { value: v, focus() {} } : null);
  app.openBaseEdit(xi); app.saveBase(xi);
};
/* tick every set of a lift the way a lifter does, wherever its card has moved */
const tick = (app, k, w, r) => {
  for (;;) {
    const xi = app.S.active.exercises.findIndex(e => e.k === k), ex = app.S.active.exercises[xi];
    const si = ex.sets.findIndex(x => !x.done);
    if (si < 0) return;
    ex.sets[si].w = String(w); ex.sets[si].r = String(r); app.toggleSet(xi, si);
  }
};
const close = (a, b) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9), `${a} vs ${b}`);

describe('×2 switched on for a lift with earlier entries', () => {
  test('asks once how they were typed, in place of the usual line', () => {
    const app = setup();
    app.__askAnswer = 'alt'; /* closed without an answer */
    app.toggleX2(0);
    assert.equal(app.__asks.length, 1);
    assert.equal(app.__askLast.msg, app.t('oldX2Q'));
    assert.equal(app.__askLast.okLabel, app.t('oldX2One'));
    assert.equal(app.__askLast.opts.no.label, app.t('oldX2Both'));
    assert.ok(!app.__toasts.includes(app.t('x2On')), 'one thing at a time');
    assert.deepEqual(weights(app, DB), [30, 30, 28], 'no answer, nothing changed');
    assert.ok(entries(app, DB).every(e => !e.x2));
    app.toggleX2(0); app.toggleX2(0);
    assert.equal(app.__asks.length, 1, 'off and on again: not a second time');
    reload(app);
    app.S.active = null; app.startWorkout('tA');
    app.toggleX2(0); app.toggleX2(0);
    assert.equal(app.__asks.length, 1, 'nor after the app opens again');
  });
  test('one dumbbell: the earlier entries count both, so the next session is no jump', () => {
    const app = setup();
    app.toggleX2(0); /* the main button */
    assert.ok(entries(app, DB).every(e => e.x2 === 1));
    assert.deepEqual(weights(app, DB), [30, 30, 28], 'the numbers stay as typed');
    assert.equal(app.__undos.length, 1);
    assert.equal(app.__undos[0].m, app.t('oldX2OneDone'));
    tick(app, DB, 30, 8);
    app.finishWorkout(true);
    const v = series(app, DB);
    assert.equal(v.length, 3);
    assert.ok(Math.abs(v[2] - v[1]) < 1e-9, 'the same 30 kg dumbbells, the same est. 1RM: no false record');
  });
  test('undo puts them back as they were', () => {
    const app = setup();
    const before = series(app, DB);
    app.toggleX2(0);
    app.__undos[0].r();
    assert.ok(entries(app, DB).every(e => !e.x2));
    assert.deepEqual(weights(app, DB), [30, 30, 28]);
    close(series(app, DB), before);
  });
  test('both together: the earlier entries show one dumbbell and keep their totals', () => {
    const app = setup();
    reload(app);
    const before = series(app, DB);
    app.__askAnswer = false; /* the second answer */
    app.toggleX2(0);
    assert.deepEqual(weights(app, DB), [15, 15, 14]);
    assert.ok(entries(app, DB).every(e => e.x2 === 1));
    close(series(app, DB), before);
    assert.equal(prev(app, 0), 15, 'last time on the card is one dumbbell too');
    assert.equal(app.__undos[0].m, app.t('oldX2BothDone'));
    app.__undos[0].r();
    assert.deepEqual(weights(app, DB), [30, 30, 28]);
    assert.ok(entries(app, DB).every(e => !e.x2));
    assert.equal(prev(app, 0), 30);
  });
});

describe("a machine's own weight entered for a lift with earlier entries", () => {
  test('asks once: only the plates, or the plates and the machine', () => {
    const app = setup();
    app.__askAnswer = 'alt';
    enterBase(app, 1, '45');
    assert.equal(app.__asks.length, 1);
    assert.equal(app.__askLast.msg, app.t('oldMbQ'));
    assert.equal(app.__askLast.okLabel, app.t('oldMbPlates'));
    assert.equal(app.__askLast.opts.no.label, app.t('oldMbAll'));
    enterBase(app, 1, '50');
    assert.equal(app.__asks.length, 1, 'a new number for the same machine is no new question');
    enterBase(app, 1, ''); enterBase(app, 1, '45');
    assert.equal(app.__asks.length, 1, 'off and on again: not a second time');
  });
  test('only the plates: the earlier entries get the machine too, and today starts from the same plates', () => {
    const app = setup();
    reload(app);
    enterBase(app, 1, '45');
    assert.ok(entries(app, LP).every(e => e.mb === 45));
    assert.deepEqual(weights(app, LP), [100, 100, 95]);
    assert.equal(prev(app, 1), 100);
    assert.equal(app.__undos[0].m, "Earlier entries now count the machine's 45 kg too");
    tick(app, LP, 100, 10);
    app.finishWorkout(true);
    const v = series(app, LP);
    assert.ok(Math.abs(v[2] - v[1]) < 1e-9, 'the same plates, the same est. 1RM: no false record');
  });
  test('the line under it says the weight in the unit it was typed in', () => {
    const app = setup();
    app.S.unit = 'lb';
    enterBase(app, 1, '100');
    assert.equal(app.__undos[0].m, "Earlier entries now count the machine's 100 lb too");
  });
  test('undo takes the machine off them again', () => {
    const app = setup();
    reload(app);
    const before = series(app, LP);
    enterBase(app, 1, '45');
    app.__undos[0].r();
    assert.ok(entries(app, LP).every(e => !e.mb));
    close(series(app, LP), before);
    assert.equal(prev(app, 1), 55, 'read as the whole load again, the way it was');
  });
  test('the plates and the machine: nothing to change, nothing to undo', () => {
    const app = setup();
    const before = series(app, LP);
    app.__askAnswer = false;
    enterBase(app, 1, '45');
    assert.ok(entries(app, LP).every(e => !e.mb));
    close(series(app, LP), before);
    assert.equal(app.__undos.length, 0);
    assert.equal(prev(app, 1), 55);
  });
});

describe('nothing to ask', () => {
  test('a lift with no earlier entries', () => {
    const app = setup([]);
    app.toggleX2(0);
    enterBase(app, 1, '45');
    assert.equal(app.__asks.length, 0);
    assert.ok(app.__toasts.includes(app.t('x2On')));
  });
  test('earlier entries that already have it', () => {
    const app = setup([workout(3, [exEntry(DB, [set(30, 8)], { x2: 1 }), exEntry(LP, [set(100, 10)], { mb: 40 })], { tplId: 'tA' })]);
    app.toggleX2(0);
    enterBase(app, 1, '45');
    assert.equal(app.__asks.length, 0);
  });
  test('earlier entries with no weight in them', () => {
    const app = setup([workout(3, [exEntry(DB, [set(0, 8)]), exEntry(LP, [set(0, 10)])], { tplId: 'tA' })]);
    app.toggleX2(0);
    enterBase(app, 1, '45');
    assert.equal(app.__asks.length, 0);
  });
  test('switching ×2 off, or the machine weight off', () => {
    const app = setup(null, [{ id: 's1', k: DB, s: 3, r: '8', x2: true }, { id: 's2', k: LP, s: 3, r: '10', base: 45 }]);
    app.toggleX2(0);
    assert.equal(app.S.active.exercises[0].x2, false);
    enterBase(app, 1, '');
    assert.equal(app.__asks.length, 0);
  });
});

describe('saves', () => {
  test('an old save loads with nothing asked, and junk is dropped', () => {
    const app = makeApp();
    const s = plain(app.S);
    delete s.oldAsked;
    assert.deepEqual(plain(app.hydrate(plain(s)).oldAsked), {});
    for (const bad of [[1, 2], 'x', 7, null])
      assert.deepEqual(plain(app.hydrate({ ...plain(s), oldAsked: bad }).oldAsked), {});
    assert.deepEqual(plain(app.hydrate({ ...plain(s), oldAsked: { [DB]: 1, x: 'yes', '': 1, ['k'.repeat(200)]: 1 } }).oldAsked), { [DB]: 1 });
  });
  test('the answer is kept when the app opens again', () => {
    const app = setup();
    app.toggleX2(0);
    reload(app);
    assert.deepEqual(plain(app.S.oldAsked), { [DB]: 1 });
  });
});
