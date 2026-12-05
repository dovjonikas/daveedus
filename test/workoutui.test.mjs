/* The workout card stays short: the note field waits behind a note button until
   it is wanted, instead of taking a row on every exercise (six cards, six empty
   fields to scroll past between sets). A note already written - this session's
   or the permanent one being edited - keeps its field open. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { makeApp } from './harness.mjs';

const started = () => {
  const app = makeApp();
  app.ACT_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` });
  app.startWorkout(app.S.templates[0].id);
  return app;
};
/* the html of one exercise card on the workout screen */
const cardOf = (html, xi) => {
  const parts = html.split('<div class="card');
  return parts[xi + 1] || '';
};

describe('the note field on a workout card', () => {
  test('folded away until asked for, with a note button in its place', () => {
    const app = started();
    const html = app.htmlWorkout();
    assert.ok(!html.includes('class="exnote'), 'no empty note fields');
    assert.ok(cardOf(html, 0).includes('openNote(0)'));
  });
  test('the note button opens the field on that card only', () => {
    const app = started();
    app.openNote(0);
    const html = app.htmlWorkout();
    assert.ok(cardOf(html, 0).includes('id="note-0"'));
    assert.ok(!cardOf(html, 1).includes('class="exnote'));
  });
  test('a note already written keeps its field open', () => {
    const app = started();
    app.onNoteInput(1, 'left knee');
    assert.match(cardOf(app.htmlWorkout(), 1), /class="exnote[^"]*"[^>]*value="left knee"/);
  });
  test('the permanent-note mode keeps its field open too', () => {
    const app = started();
    app.S.active.exercises[2].notePerm = true;
    assert.ok(cardOf(app.htmlWorkout(), 2).includes('class="exnote perm'));
  });
  test('the button shows when a card has a note', () => {
    const app = started();
    app.onNoteInput(0, 'belt on');
    assert.match(cardOf(app.htmlWorkout(), 0), /class="notebtn on"/);
  });
});

describe('how far through the workout', () => {
  test('work sets done over work sets planned; warm-ups and suggestions do not count', () => {
    const app = started();
    assert.equal(app.woProgress(), 0);
    const ex = app.S.active.exercises[0];
    const total = app.S.active.exercises.filter(e => !e.ghost).reduce((a, e) => a + e.sets.filter(s => !s.warm).length, 0);
    ex.sets[0].w = '60'; ex.sets[0].r = '5'; app.toggleSet(0, 0);
    assert.equal(Math.round(app.woProgress() * 1000), Math.round(1 / total * 1000));
    ex.sets.unshift({ w: '20', r: '10', warm: true, drop: false, fail: false, done: true, cls: '' });
    assert.equal(Math.round(app.woProgress() * 1000), Math.round(1 / total * 1000), 'a warm-up adds nothing');
  });
  test('the top bar draws it while a workout runs', () => {
    const app = started();
    assert.match(app.woProgressBar(), /class="toprog"/);
    app.S.active = null;
    assert.equal(app.woProgressBar(), '');
  });
});

describe('a done set', () => {
  /* last time 100 x 5 twice; today the first set is lighter */
  const offDay = () => {
    const app = started();
    const ex = app.S.active.exercises[0];
    ex.last = { sameTpl: true, date: new Date().toISOString(),
      sets: [{ weight: 100, reps: 5, warm: false, drop: false }, { weight: 100, reps: 5, warm: false, drop: false }] };
    ex.sets[0].w = '90'; ex.sets[0].r = '5';
    app.toggleSet(0, 0);
    return { app, ex };
  };
  test('turns green every time - an off day is not red', () => {
    const { app } = offDay();
    const card = cardOf(app.htmlWorkout(), 0);
    assert.ok(!card.includes('loss'), 'no red set');
    assert.match(card, /checkbtn done/);
  });
  test('carries no verdict at all', () => {
    const { ex } = offDay();
    assert.equal(ex.sets[0].cls, undefined);
    assert.equal(ex.sets[0].done, true);
  });
});

describe('the finish sheet', () => {
  const finished = () => {
    const app = started();
    app.confirm = () => true;
    vm.runInContext('openModal = h => { __modal = h; };', app);
    const ex = app.S.active.exercises[0];
    ex.sets.forEach((s, si) => { s.w = si ? '90' : '100'; s.r = '5'; app.toggleSet(0, si); });
    app.finishWorkout(true);
    return { app, ex };
  };
  test('looks the same every time: a check, the numbers, and each lift with its top set', () => {
    const { app, ex } = finished();
    const m = app.__modal;
    assert.ok(m.includes('class="sumring"'), 'the check that draws itself');
    assert.ok(m.includes(app.T.sumTitle));
    assert.ok(m.includes(app.T.sumTop));
    assert.ok(m.includes(app.esc(ex.name)));
    assert.ok(m.includes('100×5'), 'the top set, not a back-off');
  });
  test('says what was done, not whether it beat last time', () => {
    const { app } = finished();
    assert.ok(!/better|worse|than last time/i.test(app.__modal));
  });
});
