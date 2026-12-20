/* Top set + back-off sets, and the 5-4-3-1 top-set wave that belongs to one
   workout slot: Upper A's bench waves, Upper B's bench keeps its 3 x 6-8. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { makeApp } from './harness.mjs';

const plain = v => JSON.parse(JSON.stringify(v));
/* Upper A: bench as one top set and three back-offs at 90 %; Upper B: plain bench */
const setup = () => {
  const app = makeApp();
  app.ACT_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` });
  app.confirm = () => true;
  app.showSummary = () => {};
  const f = app.S.folders.find(x => !x.free);
  app.S.templates = [
    { id: 'tA', name: 'Upper A', folderId: f.id, ex: [{ id: 'sA', k: 'bench-press', s: 4, r: '5', bo: 0.9 }] },
    { id: 'tB', name: 'Upper B', folderId: f.id, ex: [{ id: 'sB', k: 'bench-press', s: 3, r: '6-8', dp: 2.5 }] }
  ];
  app.S.history = [];
  return app;
};
const typeBase = (app, v) => { app.document.querySelector = sel => sel === '#wave-base' ? { value: String(v), focus(){} } : null; };
const startWave = (app, base) => { app.openWaveModal('bench-press', 'tA', 'sA'); typeBase(app, base); app.saveWave(); };
const slotA = app => app.S.templates[0].ex[0];
const tick = (app, si) => app.toggleSet(0, si);
const tickAll = app => app.S.active.exercises[0].sets.forEach((s, si) => tick(app, si));

describe('top set and back-off sets', () => {
  test('type the top set and the back-offs offer 90 % of it with the same reps', () => {
    const app = setup();
    app.startWorkout('tA');
    const ex = app.S.active.exercises[0];
    ex.sets[0].w = '100'; ex.sets[0].r = '5';
    for (const si of [1, 2, 3]) assert.deepEqual(plain(app.planFor(ex, si)), { w: 90, r: 5 });
    assert.equal(app.planFor(ex, 0), null, 'the top set itself has no plan without a wave');
  });
  test('one tap logs a back-off as offered, and the load lands on the plate step', () => {
    const app = setup();
    app.startWorkout('tA');
    const ex = app.S.active.exercises[0];
    ex.sets[0].w = '102.5'; ex.sets[0].r = '5';
    tick(app, 0); tick(app, 1);
    assert.equal(ex.sets[1].w, '92.5', '92.25 snaps to 92.5');
    assert.equal(ex.sets[1].r, '5');
  });
  test('a back-off typed by hand is never overwritten', () => {
    const app = setup();
    app.startWorkout('tA');
    const ex = app.S.active.exercises[0];
    ex.sets[0].w = '100'; ex.sets[0].r = '5';
    ex.sets[2].w = '85';
    ex.sets[0].w = '110';
    assert.equal(ex.sets[2].w, '85', 'kept');
    assert.equal(app.planFor(ex, 1).w, 100, 'the others follow the new top set (99 -> 100)');
    tick(app, 0); tick(app, 1); tick(app, 2);
    assert.equal(ex.sets[2].w, '85');
  });
  test('last time\'s numbers feed the top set when nothing is typed, and the back-offs follow it', () => {
    const app = setup();
    app.startWorkout('tA');
    app.S.active.exercises[0].sets.forEach(s => { s.w = '100'; s.r = '5'; });
    app.S.active.exercises[0].sets.forEach((s, si) => { if (si) { s.w = '90'; } });
    tickAll(app);
    app.finishWorkout(true);
    app.startWorkout('tA');
    const ex = app.S.active.exercises[0];
    assert.deepEqual(plain(app.planFor(ex, 2)), { w: 90, r: 5 });
  });
  test('the double-progression offer raises the top set only - the back-offs follow', () => {
    const app = setup();
    app.S.templates[0].ex[0].dp = 2.5;
    app.startWorkout('tA');
    app.S.active.exercises[0].sets.forEach((s, si) => { s.w = si ? '90' : '100'; s.r = '5'; });
    tickAll(app);
    app.finishWorkout(true);
    app.startWorkout('tA');
    const ex = app.S.active.exercises[0];
    app.applyDp(0);
    assert.equal(ex.sets[0].w, '102.5');
    assert.equal(ex.sets[1].w, '', 'no fixed number on a back-off');
    assert.equal(app.planFor(ex, 1).w, 92.5);
  });
});

describe('the 5-4-3-1 top-set wave', () => {
  test('five, four, three, then a single - one step heavier each week', () => {
    const app = setup();
    const wv = { form: '5431', base: 100, step: 2.5, inc: 2.5, idx: 0 };
    assert.deepEqual([0, 1, 2, 3].map(i => plain(app.waveTarget({ ...wv, idx: i }))),
      [{ w: 100, r: 5 }, { w: 102.5, r: 4 }, { w: 105, r: 3 }, { w: 107.5, r: 1 }]);
    assert.deepEqual(plain(app.waveTarget({ base: 100, step: 2.5, idx: 3 })), { w: 100, r: 6 }, 'the classic 5-4-3-6 is unchanged');
  });
  test('it belongs to Upper A\'s bench: Upper B\'s bench keeps its own progression', () => {
    const app = setup();
    startWave(app, 100);
    assert.equal(slotA(app).wave.form, '5431');
    assert.equal(slotA(app).wave.base, 100);
    assert.equal(app.S.waves['bench-press'], undefined, 'not on the lift everywhere');
    app.startWorkout('tB');
    assert.equal(app.waveFor(app.S.active.exercises[0]), null);
    app.discardActive();
    app.startWorkout('tA');
    assert.equal(app.waveFor(app.S.active.exercises[0]), slotA(app).wave);
  });
  test('the week\'s top set and its back-offs are one tap each', () => {
    const app = setup();
    startWave(app, 100);
    slotA(app).wave.idx = 3;
    app.startWorkout('tA');
    const ex = app.S.active.exercises[0];
    assert.deepEqual(plain(app.planFor(ex, 0)), { w: 107.5, r: 1 }, 'the single');
    assert.deepEqual(plain(app.planFor(ex, 1)), { w: 97.5, r: 1 }, 'back-offs at 90 %, same reps');
  });
  test('after the single: RPE 9 or easier starts the next round heavier', () => {
    const app = setup();
    startWave(app, 100);
    slotA(app).wave.idx = 3;
    app.startWorkout('tA');
    app.__asks.length = 0;
    tick(app, 0);
    assert.ok(app.__asks.some(q => q.includes('RPE 9')), 'asked right after the single');
    for (const si of [1, 2, 3]) tick(app, si);
    app.finishWorkout(true);
    const w = slotA(app).wave;
    assert.equal(w.idx, 0);
    assert.equal(w.base, 102.5, 'next round starts 2.5 kg heavier');
    assert.equal(w.rounds, 1);
  });
  test('harder than RPE 9: the round repeats at the same weights', () => {
    const app = setup();
    startWave(app, 100);
    slotA(app).wave.idx = 3;
    app.startWorkout('tA');
    app.__askAnswer = 'alt';
    tickAll(app);
    app.__askAnswer = true;
    app.finishWorkout(true);
    assert.equal(slotA(app).wave.idx, 0);
    assert.equal(slotA(app).wave.base, 100);
  });
  test('no answer at the single: Finish asks before it saves', () => {
    const app = setup();
    startWave(app, 100);
    slotA(app).wave.idx = 3;
    app.startWorkout('tA');
    app.__askAnswer = false;   /* sheet dismissed */
    tickAll(app);
    app.finishWorkout(true);
    assert.ok(app.S.active, 'not finished without the answer');
    app.__askAnswer = true;
    app.finishWorkout(true);
    assert.equal(app.S.active, null);
    assert.equal(slotA(app).wave.base, 102.5);
  });
  test('weeks one to three just move on', () => {
    const app = setup();
    startWave(app, 100);
    app.startWorkout('tA');
    app.__asks.length = 0;
    tickAll(app);
    app.finishWorkout(true);
    assert.equal(slotA(app).wave.idx, 1);
    assert.ok(!app.__asks.some(q => q.includes('RPE 9')), 'no RPE question on a five');
    const h = app.S.history[0].exercises[0].sets.map(s => s.weight + 'x' + s.reps).join(' ');
    assert.equal(h, '100x5 90x5 90x5 90x5');
  });
  test('Continue after Finish puts the wave back, and leaving again re-applies it', () => {
    const app = setup();
    startWave(app, 100);
    slotA(app).wave.idx = 3;
    app.startWorkout('tA');
    tickAll(app);
    app.finishWorkout(true);
    assert.equal(slotA(app).wave.base, 102.5);
    app.continueWorkout();
    assert.equal(slotA(app).wave.base, 100, 'rolled back');
    assert.equal(slotA(app).wave.idx, 3);
    app.cancelWorkout();
    assert.equal(slotA(app).wave.base, 102.5, 'the saved workout came back, and its wave step with it');
    assert.equal(slotA(app).wave.idx, 0);
  });
  test('a wave the lift had before slots kept them moves onto the slot when edited', () => {
    const app = setup();
    app.S.waves['bench-press'] = { base: 95, step: 2.5, idx: 2, startBest: 0, started: Date.now(), rounds: 0 };
    app.startWorkout('tB');
    assert.ok(app.waveFor(app.S.active.exercises[0]), 'the old wave still runs everywhere');
    app.discardActive();
    app.openWaveModal('bench-press', 'tA', 'sA');
    typeBase(app, 95);
    app.saveWave();
    assert.equal(slotA(app).wave.idx, 2, 'same week');
    assert.equal(slotA(app).wave.form, '5436', 'same form');
    assert.equal(app.S.waves['bench-press'], undefined);
  });
  test('stopping it frees the lift for double progression again', () => {
    const app = setup();
    startWave(app, 100);
    app.openWaveModal('bench-press', 'tA', 'sA');
    app.stopWave();
    assert.equal(slotA(app).wave, undefined);
  });
});

describe('share codes and saved data', () => {
  test('a shared workout carries the back-off share and the wave set-up', () => {
    const app = setup();
    startWave(app, 100);
    slotA(app).wave.idx = 2;
    const p = plain(app.slotShare(slotA(app)));
    assert.equal(p.bo, 0.9);
    assert.deepEqual(p.wave, { form: '5431', base: 100, step: 2.5, inc: 2.5 }, 'the set-up, not the week it is in');
  });
  test('importing one sets both up, starting at week one; junk is left out', () => {
    const app = setup();
    const f = app.S.folders[0].id;
    const tpl = app.importTplPayload({ name: 'Prime', ex: [
      { k: 'bench-press', s: 4, r: '5', bo: 0.9, wave: { form: '5431', base: 100, step: 2.5, inc: 2.5 } },
      { k: 'deadlift', s: 4, r: '5', bo: 3, wave: { form: 'x', base: 140 } }
    ] }, f);
    assert.equal(tpl.ex[0].bo, 0.9);
    assert.deepEqual(plain({ ...tpl.ex[0].wave, started: 0 }), { form: '5431', base: 100, step: 2.5, inc: 2.5, idx: 0, rounds: 0, startBest: 0, started: 0 });
    assert.equal(tpl.ex[1].bo, undefined);
    assert.equal(tpl.ex[1].wave, undefined);
  });
  test('saved data with a broken back-off or wave is repaired, a good one kept', () => {
    const app = setup();
    const s = plain(app.S);
    s.templates[0].ex[0].bo = 'lots';
    s.templates[0].ex[0].wave = { form: '5431', base: -5, step: 2.5, inc: 2.5, idx: 0 };
    s.templates[1].ex[0].bo = 0.85;
    s.templates[1].ex[0].wave = { form: '5431', base: 100, step: 2.5, inc: 2.5, idx: 9 };
    const h = app.hydrate(s);
    assert.equal(h.templates[0].ex[0].bo, undefined);
    assert.equal(h.templates[0].ex[0].wave, undefined);
    assert.equal(h.templates[1].ex[0].bo, 0.85);
    assert.equal(h.templates[1].ex[0].wave, undefined, 'week 10 of a four-week wave');
  });
});

describe('the share-code format document', () => {
  test('its example imports as written: back-offs and waves on the right slots', () => {
    const app = setup();
    const md = fs.readFileSync(new URL('../docs/SHARE-CODES.md', import.meta.url), 'utf8');
    const blocks = md.split('```json\n').slice(1).map(b => b.split('```')[0]);
    const example = JSON.parse(blocks[blocks.length - 1]);
    app.document.querySelector = sel => sel === '#import-code' ? { value: app.encodeShare(example) } : null;
    app.doImport();
    const f = app.S.folders.find(x => x.name === 'Prime v8');
    assert.ok(f, 'the program arrived');
    const ua = app.S.templates.find(x => x.folderId === f.id && x.name === 'Upper A').ex[0];
    assert.equal(ua.bo, 0.9);
    assert.equal(ua.wave.form, '5431');
    assert.equal(ua.wave.idx, 0);
    const la = app.S.templates.find(x => x.folderId === f.id && x.name === 'Lower A').ex[0];
    assert.equal(la.k, 'deadlift');
    assert.equal(la.wave.step, 5);
  });
});

describe('back-off from the workout card', () => {
  /* Upper A bench with no back-off yet, on a wave, mid-workout */
  const gym = form => {
    const app = setup();
    delete slotA(app).bo;
    slotA(app).wave = { form: form || '5431', base: 100, step: 2.5, inc: 2.5, idx: 0, rounds: 0, startBest: 0, started: Date.now() };
    app.startWorkout('tA');
    vm.runInContext('openModal = h => { __modal = h; };', app);
    return app;
  };
  const ws = app => app.S.active.exercises[0].sets.map(s => (s.w || '') + '/' + (s.r || '')).join(' ');
  test('the card menu has Back-off next to Wave, under More', () => {
    const app = gym();
    app.openExMore(0);
    const m = app.__modal;
    assert.ok(m.includes('openBoFor(0)'), 'Back-off is there');
    assert.ok(m.indexOf('openWaveFor(0)') < m.indexOf('openBoFor(0)'), 'right after Wave');
  });
  test('switching it on saves it to the workout slot, the same field the editor uses', () => {
    const app = gym();
    app.setBoFor(0, 0.9);
    assert.equal(slotA(app).bo, 0.9);
    assert.deepEqual(plain(app.planFor(app.S.active.exercises[0], 2)), { w: 90, r: 5 });
  });
  test('it puts the open sets right at once, even ones that took the wave numbers with a tap', () => {
    const app = gym('5436');
    app.applyWave(0);
    assert.equal(ws(app), '100/5 100/5 100/5 100/5', 'the classic wave fills every set');
    app.S.active.exercises[0].sets[3].w = '85'; app.onSetInput(0, 3, 'w', '85');   /* typed by hand */
    app.setBoFor(0, 0.9);
    assert.equal(ws(app), '100/5 / / 85/5', 'sets 2-3 now follow the top set; the hand-typed set stays');
    assert.deepEqual(plain(app.planFor(app.S.active.exercises[0], 1)), { w: 90, r: 5 });
  });
  test('numbers it cannot tell apart from a tap: it asks once, and reset means reset', () => {
    const app = gym('5436');
    app.S.active.exercises[0].sets.forEach(s => { s.w = '100'; s.r = '5'; });   /* filled before the app marked its own */
    app.__asks.length = 0;
    app.__askAnswer = false;
    app.setBoFor(0, 0.9);
    assert.equal(app.__asks.length, 1, 'one question');
    assert.ok(app.__asks[0].includes('2-4'), app.__asks[0]);
    assert.equal(ws(app), '100/5 100/5 100/5 100/5', 'No keeps them');
    app.__askAnswer = true;
    app.setBoFor(0, 0.9);
    assert.equal(ws(app), '100/5 / / /');
  });
  test('the 5-4-3-1 wave plans the top set only - never the top weight on every set', () => {
    const app = gym('5431');
    const ex = app.S.active.exercises[0];
    assert.deepEqual(plain(app.planFor(ex, 0)), { w: 100, r: 5 });
    assert.equal(app.planFor(ex, 1), null);
    app.applyWave(0);
    assert.equal(ws(app), '100/5 / / /');
  });
  test('the plan stands out: planned sets are marked, last time\'s numbers are not', () => {
    const app = gym('5431');
    app.setBoFor(0, 0.9);
    const card = app.htmlWorkout().split('<div class="card')[1];
    assert.match(card, /class="plan"[^>]*id="w-0-0"|id="w-0-0"[^>]*class="plan"/, 'the wave top set');
    assert.match(card, /id="w-0-2" placeholder="90"[^>]*class="plan"|class="plan"[^>]*id="w-0-2"/, 'a back-off');
  });
  test('starting a 5-4-3-1 wave on a lift with several sets offers back-off at 90 %', () => {
    const app = setup();
    delete slotA(app).bo;
    app.startWorkout('tA');
    app.__asks.length = 0;
    app.openWaveFor(0);
    typeBase(app, 100);
    app.saveWave();
    assert.ok(app.__asks.some(q => q.includes('90')), 'asked');
    assert.equal(slotA(app).bo, 0.9, 'yes switches it on');
  });
  test('no question when back-off is already on, or for the classic wave', () => {
    const app = setup();
    app.startWorkout('tA');
    app.__asks.length = 0;
    app.openWaveFor(0);
    typeBase(app, 100);
    app.saveWave();
    assert.equal(app.__asks.length, 0);
  });
});

describe('bigger steps for the wave', () => {
  /* Lower A: deadlift as a top set and three back-offs, the way the lifter runs it */
  const lower = () => {
    const app = setup();
    app.S.templates.push({ id: 'tL', name: 'Lower A', folderId: app.S.templates[0].folderId,
      ex: [{ id: 'sL', k: 'deadlift', s: 4, r: '5', bo: 0.9 }] });
    return app;
  };
  const slotL = app => app.S.templates.find(x => x.id === 'tL').ex[0];
  /* the open wave sheet: the rows the app writes into, and the week-1 field */
  const sheet = app => {
    const els = {};
    for (const id of ['#wave-forms', '#wave-hint', '#wave-steps', '#wave-incs', '#wave-base'])
      els[id] = { innerHTML: '', value: '', style: {}, focus(){} };
    app.document.querySelector = sel => els[sel] || null;
    return els;
  };
  /* a row's chips as the lifter reads them, the lit one in brackets */
  const chips = html => [...html.matchAll(/class="rangetog\s*(acc)?\s*"[^>]*>\+([\d.]+)</g)]
    .map(m => (m[1] ? '[' + m[2] + ']' : m[2]));
  /* a tap on the chip with this label */
  const tap = (app, html, label) => {
    const m = [...html.matchAll(/onclick="([^"]*)">\+([\d.]+)</g)].find(x => x[2] === label);
    assert.ok(m, 'a +' + label + ' chip');
    vm.runInContext(m[1], app);
  };

  test('deadlift from 140, 7.5 a week, 5 for the next round: 140x5, 147.5x4, 155x3, 162.5x1, then 145', () => {
    const app = lower();
    const els = sheet(app);
    app.openWaveModal('deadlift', 'tL', 'sL');
    tap(app, els['#wave-steps'].innerHTML, '7.5');
    tap(app, els['#wave-incs'].innerHTML, '5');
    els['#wave-base'].value = '140';
    app.saveWave();
    assert.deepEqual(plain({ ...slotL(app).wave, started: 0 }),
      { form: '5431', base: 140, step: 7.5, inc: 5, idx: 0, rounds: 0, startBest: 0, started: 0 });
    const tops = [];
    for (let week = 1; week <= 4; week++) {
      app.startWorkout('tL');
      app.__asks.length = 0;
      tickAll(app);   /* after the single the question comes, and the answer is RPE 9 or easier */
      if (week === 4) assert.ok(app.__asks.some(q => q.includes('RPE 9')), 'asked after the single');
      app.finishWorkout(true);
      const top = app.S.history[0].exercises[0].sets[0];
      tops.push(top.weight + ' x ' + top.reps);
    }
    assert.deepEqual(tops, ['140 x 5', '147.5 x 4', '155 x 3', '162.5 x 1']);
    assert.equal(slotL(app).wave.base, 145, 'the next round starts 5 kg heavier');
    assert.equal(slotL(app).wave.idx, 0);
    app.startWorkout('tL');
    assert.deepEqual(plain(app.planFor(app.S.active.exercises[0], 0)), { w: 145, r: 5 });
  });
  test('step and next round both offer 1.25, 2.5, 5, 7.5 and 10 kg - in lb 2.5, 5, 10 and 15', () => {
    const app = lower();
    const els = sheet(app);
    app.openWaveModal('deadlift', 'tL', 'sL');
    assert.deepEqual(chips(els['#wave-steps'].innerHTML), ['1.25', '[2.5]', '5', '7.5', '10']);
    assert.deepEqual(chips(els['#wave-incs'].innerHTML), ['1.25', '[2.5]', '5', '7.5', '10']);
    app.S.unit = 'lb';
    app.openWaveModal('deadlift', 'tL', 'sL');
    assert.deepEqual(chips(els['#wave-steps'].innerHTML), ['2.5', '[5]', '10', '15']);
    assert.deepEqual(chips(els['#wave-incs'].innerHTML), ['2.5', '[5]', '10', '15']);
  });
  test('double progression keeps its own buttons, in the program editor and on the workout card', () => {
    const app = lower();
    app.V.editTpl = 'tL';
    assert.deepEqual(chips(app.htmlTplEdit()), ['1.25', '2.5', '5']);
    app.startWorkout('tL');
    vm.runInContext('openModal = h => { __modal = h; };', app);
    app.openTargetEdit(0);
    assert.deepEqual(chips(app.__modal), ['1.25', '2.5', '5']);
  });
  test('a step that is not on the list shows lit as its own chip, and stays as it is', () => {
    const app = lower();
    slotL(app).wave = { form: '5431', base: 140, step: 3.75, inc: 1, idx: 1, rounds: 0, startBest: 0, started: 1 };
    const els = sheet(app);
    app.openWaveModal('deadlift', 'tL', 'sL');
    assert.deepEqual(chips(els['#wave-steps'].innerHTML), ['1.25', '2.5', '[3.75]', '5', '7.5', '10']);
    assert.deepEqual(chips(els['#wave-incs'].innerHTML), ['[1]', '1.25', '2.5', '5', '7.5', '10']);
    tap(app, els['#wave-steps'].innerHTML, '5');
    assert.deepEqual(chips(els['#wave-steps'].innerHTML), ['1.25', '2.5', '3.75', '[5]', '7.5', '10'], 'still there to go back to');
    tap(app, els['#wave-steps'].innerHTML, '3.75');
    els['#wave-base'].value = '140';
    app.saveWave();
    const w = slotL(app).wave;
    assert.deepEqual([w.step, w.inc, w.idx], [3.75, 1, 1], 'as it was, in the same week');
  });
  test('in lb a step set in kg shows as it is, never rounded onto the list', () => {
    const app = lower();
    app.S.unit = 'lb';
    slotL(app).wave = { form: '5431', base: 140, step: 7.5, inc: 5, idx: 0, rounds: 0, startBest: 0, started: 1 };
    const els = sheet(app);
    app.openWaveModal('deadlift', 'tL', 'sL');
    assert.deepEqual(chips(els['#wave-steps'].innerHTML), ['2.5', '5', '10', '15', '[16.53]']);
    assert.deepEqual(chips(els['#wave-incs'].innerHTML), ['2.5', '5', '10', '[11.02]', '15']);
    els['#wave-base'].value = '308.65';
    app.saveWave();
    assert.deepEqual([slotL(app).wave.step, slotL(app).wave.inc], [7.5, 5]);
  });
  test('a share code carries the step as it is: 7.5 goes out and comes back 7.5', () => {
    const app = lower();
    slotL(app).wave = { form: '5431', base: 140, step: 7.5, inc: 5, idx: 2, rounds: 1, startBest: 0, started: 1 };
    vm.runInContext('openModal = h => { __modal = h; };', app);
    app.shareFolder(app.S.templates[0].folderId);
    const code = app.__modal.match(/DVD1\.[\w-]+/)[0];
    const other = setup();
    other.document.querySelector = sel => (sel === '#import-code' ? { value: code } : null);
    other.doImport();
    const la = other.S.templates.find(x => x.name === 'Lower A');
    assert.ok(la, 'the program arrived');
    assert.deepEqual(plain({ ...la.ex[0].wave, started: 0 }),
      { form: '5431', base: 140, step: 7.5, inc: 5, idx: 0, rounds: 0, startBest: 0, started: 0 });
    const saved = other.hydrate(plain(other.S)).templates.find(x => x.name === 'Lower A');
    assert.equal(saved.ex[0].wave.step, 7.5, 'and the saved data keeps it');
    const top = other.importTplPayload({ name: 'Ten', ex: [{ k: 'deadlift', s: 1, r: '5',
      wave: { form: '5431', base: 140, step: 10, inc: 10 } }] }, null).ex[0].wave;
    assert.deepEqual([top.step, top.inc], [10, 10], 'the top of the list fits too');
  });
});
