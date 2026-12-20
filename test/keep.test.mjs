/* A change made in the middle of a workout is for today, and one small button
   keeps it for next time: a set more or less, an exercise taken out or put in.
   Nothing asks about it, nothing is stored - the card is compared with the
   program every time it is drawn. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { makeApp, fakeGitHub, exEntry, set, workout } from './harness.mjs';

const plain = v => JSON.parse(JSON.stringify(v));

/* Upper A: rows and bench. Upper B has the same rows, with its own plan. */
const setup = (exA) => {
  const app = makeApp();
  app.ACT_ICONS = app.TAB_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` }); /* ui.js is not loaded */
  app.showSummary = () => {};
  vm.runInContext('__modal = ""; openModal = h => { __modal = h; }; undoToast = (m, r) => { __undoMsg = m; __undo = r; };', app);
  const f = app.S.folders.find(x => !x.free);
  app.S.templates = [
    { id: 'tA', name: 'Upper A', folderId: f.id, ex: exA || [
      { id: 'sRow', k: 'db-row', s: 3, r: '8-10' },
      { id: 'sBench', k: 'bench-press', s: 3, r: '5' }] },
    { id: 'tB', name: 'Upper B', folderId: f.id, ex: [{ id: 'sRowB', k: 'db-row', s: 3, r: '12' }] }
  ];
  app.S.history = [];
  return app;
};
const started = exA => { const app = setup(exA); app.startWorkout('tA'); return app; };
const tplA = app => app.S.templates.find(d => d.id === 'tA');
const exOf = (app, xi) => app.S.active.exercises[xi];
const workRows = ex => ex.sets.filter(s => !s.warm && !s.drop).length;
/* one exercise card on the workout screen */
const card = (app, xi) => app.htmlWorkout().split('<div class="card')[xi + 1] || '';
const words = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const marks = html => (html.match(/class="setnum[^"]*\bxtra\b/g) || []).length;
/* tap a button by the words on it - the real onclick runs */
const tap = (app, html, label) => {
  const b = [...html.matchAll(/<button[^>]*onclick="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)].find(m => words(m[2]).includes(label));
  assert.ok(b, `a button that says "${label}"`);
  vm.runInContext(b[1], app);
};
const logAll = (app, xi) => exOf(app, xi).sets.forEach((s, si) => { if (!s.done) { s.w = '40'; s.r = '10'; app.toggleSet(xi, si); } });
/* an exercise added from the picker, the way the "+ Add exercise" button does it */
const addToday = (app, k) => { app.addWorkoutEx(); app.V.pickerCb(app.exInfo(k)); return app.S.active.exercises.length - 1; };
const halfDeload = app => { app.S.deloads = [{ s: Date.now(), e: 0, tpls: ['tA'], done: [], pct: 0.6, vol: 0.5 }]; };

describe('a set more or less than planned', () => {
  test('+ Set says so in one line under the buttons, on that card only', () => {
    const app = started();
    assert.ok(!card(app, 0).includes('just today'), 'nothing to say while the card follows the plan');
    app.addSet(0);
    const h = card(app, 0);
    assert.ok(words(h).includes('1 extra set, just today'));
    assert.ok(h.indexOf('1 extra set') > h.indexOf('class="setctl"'), 'under the set buttons');
    assert.ok(!card(app, 1).includes('just today'));
    app.addSet(0);
    assert.ok(words(card(app, 0)).includes('2 extra sets, just today'));
  });
  test('− Set says one fewer', () => {
    const app = started();
    app.removeSet(0);
    assert.ok(words(card(app, 0)).includes('1 set fewer, just today'));
    app.removeSet(0);
    assert.ok(words(card(app, 0)).includes('2 sets fewer, just today'));
  });
  test('the added row is marked, the planned ones are not', () => {
    const app = started();
    assert.equal(marks(card(app, 0)), 0);
    app.addSet(0);
    const h = card(app, 0);
    assert.equal(marks(h), 1);
    assert.match(h, /class="setnum[^"]*\bxtra\b[^>]*>4</, 'the fourth set');
  });
  test('Keep writes the count to this slot, the line and the mark go, and Undo takes it back', () => {
    const app = started();
    app.addSet(0);
    tap(app, card(app, 0), 'Keep');
    assert.equal(tplA(app).ex[0].s, 4);
    assert.equal(app.__undoMsg, 'Upper A: 4 sets of Dumbbell Row from now on');
    assert.ok(!card(app, 0).includes('just today'));
    assert.equal(marks(card(app, 0)), 0);
    assert.ok(words(card(app, 0)).includes('4×8-10'), 'the chip says the new plan');
    app.__undo();
    assert.equal(tplA(app).ex[0].s, 3);
    assert.ok(words(card(app, 0)).includes('1 extra set, just today'), 'for today again');
  });
  test('Keep after − Set lowers the plan', () => {
    const app = started();
    app.removeSet(0); app.removeSet(0);
    tap(app, card(app, 0), 'Keep');
    assert.equal(tplA(app).ex[0].s, 1);
    assert.equal(app.__undoMsg, 'Upper A: 1 set of Dumbbell Row from now on');
  });
  test('ignored, it asks nothing at the finish and the plan is back next time', () => {
    const app = started();
    app.addSet(0);
    logAll(app, 0); logAll(app, 1);
    app.finishWorkout();
    assert.deepEqual(plain(app.__asks), []);
    assert.equal(app.S.active, null, 'saved');
    assert.equal(tplA(app).ex[0].s, 3);
    app.startWorkout('tA');
    assert.equal(exOf(app, 0).sets.length, 3);
    assert.ok(!card(app, 0).includes('just today'));
  });
  test('taking the extra set away takes the line away', () => {
    const app = started();
    app.addSet(0); app.removeSet(0);
    assert.ok(!card(app, 0).includes('just today'));
    app.removeSet(1); app.addSet(1);
    assert.ok(!card(app, 1).includes('just today'));
  });
  test('it is right after a reload and after Continue from History', () => {
    const app = started();
    app.addSet(0);
    app.S = app.hydrate(plain(app.S));
    assert.ok(words(card(app, 0)).includes('1 extra set, just today'), 'after a reload');
    assert.equal(marks(card(app, 0)), 1);
    logAll(app, 0); logAll(app, 1);
    app.finishWorkout(true);
    app.continueWorkout();
    assert.ok(words(card(app, 0)).includes('1 extra set, just today'), 'after Continue');
    tap(app, card(app, 0), 'Keep');
    assert.equal(tplA(app).ex[0].s, 4);
  });
  test('the same lift in another workout keeps its own count', () => {
    const app = started();
    app.addSet(0);
    tap(app, card(app, 0), 'Keep');
    assert.equal(app.S.templates.find(d => d.id === 'tB').ex[0].s, 3);
  });
  test('two slots of one lift: only the card\'s own slot changes', () => {
    const app = started([{ id: 's1', k: 'bench-press', s: 3, r: '5' }, { id: 's2', k: 'bench-press', s: 2, r: '10' }]);
    app.addSet(1);
    assert.ok(!card(app, 0).includes('just today'));
    tap(app, card(app, 1), 'Keep');
    assert.deepEqual(plain(tplA(app).ex.map(e => e.s)), [3, 3]);
  });
  test('a card whose slot was deleted in the editor never borrows another slot of the same lift', () => {
    const app = started([{ id: 's1', k: 'bench-press', s: 4, r: '5' }, { id: 's2', k: 'bench-press', s: 2, r: '10' }]);
    app.delTplEx('tA', 1);
    assert.equal(app.tplEntryFor(exOf(app, 1)), null);
    assert.ok(!card(app, 1).includes('just today'));
    app.openTargetEdit(1); app.wtSets(1, 1);
    assert.equal(tplA(app).ex[0].s, 4);
  });
});

describe('what counts as a work set', () => {
  test('warm-ups and drop rows are no extra sets', () => {
    const app = started();
    exOf(app, 0).sets[0].w = '100';
    app.autoWarmup(0);
    assert.ok(exOf(app, 0).sets.some(s => s.warm), 'the ramp is in');
    const si = exOf(app, 0).sets.length - 1;
    app.addDrop(0, si);
    assert.ok(!card(app, 0).includes('just today'));
    assert.equal(marks(card(app, 0)), 0);
    app.addSet(0);
    assert.ok(words(card(app, 0)).includes('1 extra set, just today'));
    assert.equal(marks(card(app, 0)), 1);
    tap(app, card(app, 0), 'Keep');
    assert.equal(tplA(app).ex[0].s, 4, 'work sets only');
  });
  test('− Set never takes the last work set', () => {
    const app = started([{ id: 's1', k: 'bench-press', s: 1, r: '5' }]);
    exOf(app, 0).sets[0].w = '100';
    app.autoWarmup(0);
    const n = exOf(app, 0).sets.length;
    app.removeSet(0);
    assert.equal(exOf(app, 0).sets.length, n);
    assert.equal(workRows(exOf(app, 0)), 1);
  });
  test('the plan stops at 12 sets, like the editor: Keep is not offered past it', () => {
    const app = started([{ id: 's1', k: 'bench-press', s: 11, r: '5' }]);
    app.addSet(0); app.addSet(0);
    tap(app, card(app, 0), 'Keep');
    assert.equal(tplA(app).ex[0].s, 12);
    const h = card(app, 0);
    assert.ok(words(h).includes('1 extra set, just today'));
    assert.ok(!words(h).includes('Keep'), 'nothing left to keep');
  });
});

describe('the target sheet and the set buttons agree', () => {
  const sheet = (app, d) => { app.openTargetEdit(0); app.wtSets(0, d); };
  test('3 planned, one + Set, then + in the sheet: 4 sets on both sides', () => {
    const app = started();
    app.addSet(0);
    sheet(app, 1);
    const ex = exOf(app, 0);
    assert.equal(ex.targetSets, 4);
    assert.equal(workRows(ex), 4);
    assert.equal(tplA(app).ex[0].s, 4);
    assert.ok(!card(app, 0).includes('just today'));
  });
  test('3 planned, one − Set, then − in the sheet: 2 sets on both sides', () => {
    const app = started();
    app.removeSet(0);
    sheet(app, -1);
    const ex = exOf(app, 0);
    assert.deepEqual([ex.targetSets, workRows(ex), tplA(app).ex[0].s], [2, 2, 2]);
  });
  test('a set still missing today comes back when the plan goes up', () => {
    const app = started();
    app.removeSet(0);
    sheet(app, 1);
    assert.deepEqual([exOf(app, 0).targetSets, workRows(exOf(app, 0))], [4, 4]);
  });
  test('a second extra set stays an extra set', () => {
    const app = started();
    app.addSet(0); app.addSet(0);
    sheet(app, 1);
    assert.deepEqual([exOf(app, 0).targetSets, workRows(exOf(app, 0))], [4, 5]);
    assert.ok(words(card(app, 0)).includes('1 extra set, just today'));
  });
  test('done sets are never taken away', () => {
    const app = started();
    app.addSet(0);
    logAll(app, 0);
    sheet(app, -1);
    assert.deepEqual([exOf(app, 0).targetSets, workRows(exOf(app, 0)), tplA(app).ex[0].s], [3, 4, 3]);
  });
  test('an added exercise has no plan to differ from: its target is the rows it has', () => {
    const app = started();
    const xi = addToday(app, 'face-pull');
    app.addSet(xi);
    assert.equal(exOf(app, xi).targetSets, 4);
    app.removeSet(xi); app.removeSet(xi);
    assert.equal(exOf(app, xi).targetSets, 2);
  });
});

describe('a deload pass', () => {
  test('with half sets the count belongs to the pass: no line, no mark, nothing written', () => {
    const app = setup();
    halfDeload(app);
    app.startWorkout('tA');
    assert.equal(workRows(exOf(app, 0)), 2);
    assert.ok(!card(app, 0).includes('just today'), 'half the sets is the plan today');
    app.addSet(0);
    assert.ok(!card(app, 0).includes('just today'));
    assert.equal(marks(card(app, 0)), 0);
    app.keepSets(0);
    assert.equal(tplA(app).ex[0].s, 3);
  });
  test('the half count stays out of the plan even when the deload ends mid-session', () => {
    const app = setup();
    halfDeload(app);
    app.startWorkout('tA');
    app.S.deloads[0].e = Date.now();
    app.addSet(0); app.keepSets(0);
    app.openTargetEdit(0); app.wtSets(0, 1);
    assert.equal(tplA(app).ex[0].s, 3);
    assert.ok(!card(app, 0).includes('just today'));
  });
  test('with all the sets it is an ordinary count: the line shows and Keep works', () => {
    const app = setup();
    halfDeload(app); app.S.deloads[0].vol = 1;
    app.startWorkout('tA');
    app.addSet(0);
    tap(app, card(app, 0), 'Keep');
    assert.equal(tplA(app).ex[0].s, 4);
  });
});

describe('an alternative in the slot', () => {
  test('the set count belongs to the slot, and the toast names the planned lift', () => {
    const app = started([{ id: 'sRow', k: 'db-row', s: 3, r: '8-10', alts: ['seated-cable-row'] }, { id: 'sBench', k: 'bench-press', s: 3, r: '5' }]);
    app.swapExercise(0, 'seated-cable-row');
    app.addSet(0);
    assert.ok(words(card(app, 0)).includes('1 extra set, just today'));
    tap(app, card(app, 0), 'Keep');
    assert.equal(tplA(app).ex[0].s, 4);
    assert.equal(tplA(app).ex[0].k, 'db-row', 'still the planned lift');
    assert.equal(app.__undoMsg, 'Upper A: 4 sets of Dumbbell Row from now on');
  });
});

describe('a kept change is an edit of the program', () => {
  const dirtyAfter = (app, fn) => { app.S.ghDirty = 0; fn(); const d = app.S.ghDirty; app.__stopTimers(); return d; };
  test('it goes to cloud sync, and so does taking it back', () => {
    const app = started();
    fakeGitHub(app);
    app.addSet(0);
    assert.equal(dirtyAfter(app, () => app.keepSets(0)), 1);
    assert.equal(dirtyAfter(app, () => app.__undo()), 1);
    const xi = addToday(app, 'face-pull');
    assert.equal(dirtyAfter(app, () => app.pinToTpl(xi)), 1);
    assert.equal(dirtyAfter(app, () => app.removeWorkoutEx(0)), 0, 'just today is not an edit');
    assert.equal(dirtyAfter(app, () => app.removeWorkoutEx(0, true)), 1);
    assert.equal(dirtyAfter(app, () => app.__undo()), 1);
  });
  test('it goes into the share code', () => {
    const app = started();
    app.addSet(0); app.keepSets(0);
    app.shareTpl('tA');
    const code = app.__modal.match(/<textarea[^>]*>([^<]*)<\/textarea>/)[1];
    assert.equal(app.decodeShare(code).ex[0].s, 4);
  });
  test('on a ladder the rung keeps the count', () => {
    const app = started([{ id: 's1', k: 'hollow-hold', s: 3, r: '20-30', n: 'Hollow Hold (tuck)', lvl: 0, lvlN: 0,
      lvls: [{ k: 'hollow-hold', s: 3, r: '20-30', n: 'Hollow Hold (tuck)' }, { k: 'hollow-hold', s: 3, r: '30-45' }] }]);
    app.addSet(0); app.keepSets(0);
    assert.equal(app.__undoMsg, 'Upper A: 4 sets of Hollow Hold (tuck) from now on');
    app.setTplLvl('tA', 0, 1); app.setTplLvl('tA', 0, 0);
    assert.equal(tplA(app).ex[0].s, 4);
  });
});

describe('removing an exercise', () => {
  const opened = (app, xi) => { app.openExMenu(xi); tap(app, app.__modal, 'Remove exercise'); return words(app.__modal); };
  test('the sheet offers today first, then for good, and takes nothing yet', () => {
    const app = started();
    const s = opened(app, 0);
    assert.ok(s.includes('Remove Dumbbell Row'));
    assert.ok(s.indexOf('Just today') > 0 && s.indexOf('Just today') < s.indexOf('From Upper A for good'));
    assert.ok(s.includes('Its history and records stay'));
    assert.ok(app.__modal.includes('onclick="closeModal()"'), '✕ only closes');
    assert.equal(app.S.active.exercises.length, 2);
  });
  test('done sets are counted: how many go with it', () => {
    const app = started();
    assert.ok(!/done sets? go/.test(opened(app, 0)), 'nothing done, nothing to say');
    const ex = exOf(app, 0);
    ex.sets[0].w = '40'; ex.sets[0].r = '10'; app.toggleSet(0, 0);
    assert.ok(opened(app, 0).includes('1 done set goes with it'));
    ex.sets[1].w = '40'; ex.sets[1].r = '10'; app.toggleSet(0, 1);
    assert.ok(opened(app, 0).includes('2 done sets go with it'));
    app.swapExercise(0, 'seated-cable-row');
    assert.ok(opened(app, 0).includes('2 done sets go with it'), 'sets of the swapped-away lift go too');
  });
  test('just today: the card goes, the program stays, and Undo brings it back', () => {
    const app = started();
    opened(app, 0);
    tap(app, app.__modal, 'Just today');
    assert.deepEqual(plain(app.S.active.exercises.map(e => e.k)), ['bench-press']);
    assert.equal(tplA(app).ex.length, 2);
    assert.equal(app.__undoMsg, 'Dumbbell Row removed');
    app.__undo();
    assert.deepEqual(plain(app.S.active.exercises.map(e => e.k)), ['db-row', 'bench-press']);
  });
  test('for good: the slot leaves the workout, and Undo puts the same one back in its place', () => {
    const slot = { id: 'sRow', k: 'db-row', n: 'Rows', s: 3, r: '8-10', alts: ['seated-cable-row'], pnote: 'elbow in', rt: 150, x2: true, base: 5,
      dp: 2.5, bo: 0.9, wave: { form: '5431', base: 30, step: 2.5, inc: 2.5, idx: 2, rounds: 1, startBest: 0, started: 1 },
      lvls: [{ k: 'db-row', s: 3, r: '8-10', n: 'Rows' }, { k: 'barbell-row', s: 3, r: '6-8' }], lvl: 0, lvlN: 1 };
    const app = started([{ id: 's0', k: 'bench-press', s: 3, r: '5' }, plain(slot), { id: 's2', k: 'lateral-raise', s: 2, r: '15' }]);
    opened(app, 1);
    tap(app, app.__modal, 'From Upper A for good');
    assert.deepEqual(plain(tplA(app).ex.map(e => e.id)), ['s0', 's2']);
    assert.deepEqual(plain(app.S.active.exercises.map(e => e.teId)), ['s0', 's2']);
    assert.equal(app.__undoMsg, 'Rows removed from Upper A');
    app.__undo();
    assert.deepEqual(plain(tplA(app).ex.map(e => e.id)), ['s0', 'sRow', 's2']);
    assert.deepEqual(plain(tplA(app).ex[1]), slot);
    assert.deepEqual(plain(app.S.active.exercises.map(e => e.teId)), ['s0', 'sRow', 's2']);
  });
  test('the same lift elsewhere stays, and so do its sets in History', () => {
    const app = setup();
    app.S.history = [workout(7, [exEntry('db-row', [set(40, 10)], { te: 'sRow' })], { tplId: 'tA', name: 'Upper A' })];
    app.startWorkout('tA');
    app.removeWorkoutEx(0, true);
    assert.deepEqual(plain(tplA(app).ex.map(e => e.id)), ['sBench']);
    assert.equal(app.S.templates.find(d => d.id === 'tB').ex.length, 1);
    assert.equal(app.S.history[0].exercises[0].k, 'db-row');
  });
  test('on an alternative the sheet says which planned lift goes', () => {
    const app = started([{ id: 'sRow', k: 'db-row', s: 3, r: '8-10', alts: ['seated-cable-row'] }, { id: 'sBench', k: 'bench-press', s: 3, r: '5' }]);
    app.swapExercise(0, 'seated-cable-row');
    assert.ok(opened(app, 0).includes('Dumbbell Row goes too'));
  });
  test('nothing to ask: an added exercise, a max test, a workout or slot that is gone', () => {
    const app = started();
    const added = addToday(app, 'face-pull');
    app.__modal = '';
    app.askRemoveEx(added);
    assert.equal(app.__modal, '');
    assert.equal(app.S.active.exercises.length, 2);
    assert.equal(app.__undoMsg, 'Face Pull removed');
    app.addMaxCard(1);
    const mx = app.S.active.exercises.findIndex(e => e.max);
    app.__modal = '';
    app.askRemoveEx(mx);
    assert.equal(app.__modal, '');
    assert.ok(!app.S.active.exercises.some(e => e.max));
    app.delTplEx('tA', 1);
    app.askRemoveEx(1);
    assert.equal(app.__modal, '', 'its slot is gone');
    app.S.templates = app.S.templates.filter(d => d.id !== 'tA');
    app.askRemoveEx(0);
    assert.equal(app.__modal, '', 'the workout is gone');
    assert.equal(app.S.active.exercises.length, 0);
    app.__undo();
    assert.equal(app.S.active.exercises.length, 1, 'Undo as always');
  });
  test('Undo after the session has ended still puts the slot back, and leaves the session alone', () => {
    const app = started();
    app.removeWorkoutEx(0, true);
    assert.equal(tplA(app).ex.length, 1);
    app.S.active = null;
    app.__undo();
    assert.deepEqual(plain(tplA(app).ex.map(e => e.id)), ['sRow', 'sBench']);
    assert.equal(app.S.active, null);
  });
});

describe('a superset loses one half', () => {
  /* bench + rows are a superset, the raises are a stranger */
  const trio = () => [{ id: 's1', k: 'bench-press', s: 3, r: '5', ss: true }, { id: 's2', k: 'db-row', s: 3, r: '8' }, { id: 's3', k: 'lateral-raise', s: 2, r: '15' }];
  const links = app => ({ today: plain(app.S.active.exercises.map(e => !!e.ss)), plan: plain(tplA(app).ex.map(e => !!e.ss)) });
  test('the second half goes: the first one links to nobody, today and in the program', () => {
    const app = started(trio());
    app.removeWorkoutEx(1, true);
    assert.deepEqual(links(app), { today: [false, false], plan: [false, false] });
    app.__undo();
    assert.deepEqual(links(app), { today: [true, false, false], plan: [true, false, false] });
  });
  test('the first half goes: the second one stays alone', () => {
    const app = started(trio());
    app.removeWorkoutEx(0, true);
    assert.deepEqual(links(app), { today: [false, false], plan: [false, false] });
  });
  test('the middle of three goes: the other two stay together', () => {
    const app = started([{ id: 's1', k: 'bench-press', s: 3, r: '5', ss: true }, { id: 's2', k: 'db-row', s: 3, r: '8', ss: true }, { id: 's3', k: 'lateral-raise', s: 2, r: '15' }]);
    app.removeWorkoutEx(1, true);
    assert.deepEqual(links(app), { today: [true, false], plan: [true, false] });
  });
  test('just today: the link in the program stays', () => {
    const app = started(trio());
    app.removeWorkoutEx(1);
    assert.deepEqual(links(app), { today: [false, false], plan: [true, false, false] });
  });
  test('deleting a half in the editor does not link a stranger either', () => {
    const app = started(trio());
    app.delTplEx('tA', 1);
    assert.equal(!!tplA(app).ex[0].ss, false);
    app.__undo();
    assert.deepEqual(links(app).plan, [true, false, false]);
  });
});

describe('what comes back next time', () => {
  const lastTime = te => workout(7, [
    exEntry('db-row', [set(40, 10)], te ? { te: 'sRow' } : {}),
    exEntry('bench-press', [set(80, 5)], te ? { te: 'sBench' } : {}),
    exEntry('face-pull', [set(20, 15)], { adhoc: 1 })], { tplId: 'tA', name: 'Upper A' });
  const faded = app => plain(app.S.active.exercises.filter(e => e.ghost).map(e => e.k));
  for (const te of [true, false]) test(`an exercise removed for good is no "done last time" card (history ${te ? 'with' : 'without'} slot ids)`, () => {
    const app = setup();
    app.S.history = [lastTime(te)];
    app.startWorkout('tA');
    assert.deepEqual(faded(app), ['face-pull'], 'an extra from last time is still offered');
    app.removeWorkoutEx(0, true);
    assert.equal(tplA(app).ex.length, 1);
    app.S.active = null; /* left without saving: last time is still the old one */
    app.startWorkout('tA');
    assert.deepEqual(faded(app), ['face-pull']);
  });
  test('removed for today only, it is back in its place', () => {
    const app = started();
    app.removeWorkoutEx(0);
    logAll(app, 0);
    app.finishWorkout(true);
    app.startWorkout('tA');
    assert.deepEqual(plain(app.S.active.exercises.map(e => e.k)), ['db-row', 'bench-press']);
  });
});

describe('a workout left with nothing', () => {
  test('the last exercise of the program: the sheet says so under "for good"', () => {
    const app = started([{ id: 's1', k: 'db-row', s: 3, r: '8' }]);
    app.askRemoveEx(0);
    const s = words(app.__modal);
    assert.ok(s.includes('That leaves Upper A with no exercises'));
    assert.ok(s.includes('That leaves nothing for today'));
  });
  test('the last card today says so under "just today" only', () => {
    const app = started();
    app.removeWorkoutEx(1);
    app.askRemoveEx(0);
    const s = words(app.__modal);
    assert.ok(s.includes('That leaves nothing for today'));
    assert.ok(!s.includes('with no exercises'), 'the program still has bench');
  });
  test('a faded suggestion is no exercise of today', () => {
    const app = setup([{ id: 's1', k: 'db-row', s: 3, r: '8' }]);
    app.S.history = [workout(7, [exEntry('face-pull', [set(20, 15)], { adhoc: 1 })], { tplId: 'tA', name: 'Upper A' })];
    app.startWorkout('tA');
    assert.equal(app.S.active.exercises.length, 2);
    app.askRemoveEx(0);
    assert.ok(words(app.__modal).includes('That leaves nothing for today'));
  });
  test('otherwise it says nothing of the kind', () => {
    const app = started();
    app.askRemoveEx(0);
    assert.ok(!words(app.__modal).includes('That leaves'));
  });
});

describe('an exercise added today', () => {
  test('the same quiet line takes the place of the pin, and Keep puts it in the workout', () => {
    const app = started();
    const xi = addToday(app, 'face-pull');
    const h = card(app, xi);
    assert.ok(words(h).includes('Added just today'));
    assert.ok(!h.includes('pinex'), 'no pin in the header');
    tap(app, h, 'Keep');
    const te = plain(tplA(app).ex[2]);
    assert.deepEqual([te.k, te.s, te.r], ['face-pull', 3, '10']);
    assert.equal(app.__undoMsg, 'Upper A: 3 sets of Face Pull from now on');
    assert.ok(!card(app, xi).includes('just today'));
    assert.equal(exOf(app, xi).teId, te.id);
    app.__undo();
    assert.equal(tplA(app).ex.length, 2);
    assert.ok(words(card(app, xi)).includes('Added just today'));
  });
  test('kept with every set it has, warm-ups left out, and then an extra set is extra', () => {
    const app = started();
    const xi = addToday(app, 'face-pull');
    app.addSet(xi);
    app.pinToTpl(xi);
    assert.equal(tplA(app).ex[2].s, 4);
    app.addSet(xi);
    assert.ok(words(card(app, xi)).includes('1 extra set, just today'));
  });
  test('what was set up on the card is kept with it', () => {
    const app = started();
    const xi = addToday(app, 'face-pull');
    const ex = exOf(app, xi);
    ex.alts = ['reverse-cable-fly'];
    app.setPnote(xi, 'thumbs back');
    app.setBoFor(xi, 0.9);
    app.pinToTpl(xi);
    const te = plain(tplA(app).ex[2]);
    assert.deepEqual([te.alts, te.pnote, te.bo], [['reverse-cable-fly'], 'thumbs back', 0.9]);
    assert.equal(app.boOf(ex), 0.9);
  });
  test('swapped before Keep: the lift on the card is the one kept, the other an alternative', () => {
    const app = started();
    const xi = addToday(app, 'face-pull');
    app.swapExercise(xi, 'lateral-raise');
    app.pinToTpl(xi);
    const te = plain(tplA(app).ex[2]);
    assert.deepEqual([te.k, te.alts], ['lateral-raise', ['face-pull']]);
    assert.ok(!card(app, xi).includes('class="altbar"'), 'the card is the plan now');
  });
  test('a last slot with a leftover superset flag does not link it', () => {
    const app = started([{ id: 's1', k: 'bench-press', s: 3, r: '5' }, { id: 's2', k: 'db-row', s: 3, r: '8', ss: true }]);
    app.pinToTpl(addToday(app, 'face-pull'));
    assert.deepEqual(plain(tplA(app).ex.map(e => !!e.ss)), [false, false, false]);
  });
  test('a max test and a workout that is gone have nothing to keep', () => {
    const app = started();
    app.addMaxCard(0);
    const mx = app.S.active.exercises.findIndex(e => e.max);
    assert.ok(!card(app, mx).includes('just today'));
    const xi = addToday(app, 'face-pull');
    app.S.templates = app.S.templates.filter(d => d.id !== 'tA');
    assert.ok(!card(app, xi).includes('just today'));
  });
});
