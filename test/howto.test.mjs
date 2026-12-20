/* "How it works": one screen that shows every feature as a short loop, the same
   loops the tour plays, and two one-time tips on the workout card for the two
   things a beginner cannot guess - the dumbbell pair and the machine's own
   weight. Quiet: a tip shows until it is closed or the feature is used. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { makeApp, exEntry, set, workout, readAppSource } from './harness.mjs';

const plain = v => JSON.parse(JSON.stringify(v));
const words = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const css = fs.readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');

const setup = ex => {
  const app = makeApp();
  app.ACT_ICONS = app.TAB_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` }); /* ui.js is not loaded */
  app.showSummary = () => {};
  vm.runInContext('__modal = ""; openModal = h => { __modal = h; }; __toasts = []; toast = m => { __toasts.push(m); }; go = s => { V.screen = s; };', app);
  const f = app.S.folders.find(x => !x.free);
  app.S.templates = [{ id: 'tA', name: 'Upper A', folderId: f.id, ex: ex || [
    { id: 's1', k: 'incline-db-press', s: 3, r: '8-10' },
    { id: 's2', k: 'leg-press', s: 3, r: '10-12' },
    { id: 's3', k: 'db-row', s: 3, r: '8-10' }] }];
  app.S.history = [];
  return app;
};
const started = ex => { const app = setup(ex); app.startWorkout('tA'); return app; };
const slot = (k, extra) => ({ id: 's-' + k, k, s: 3, r: '8', ...extra });
const card = (app, xi) => app.htmlWorkout().split('<div class="card')[xi + 1] || '';
const tips = app => (app.htmlWorkout().match(/class="tipline"/g) || []).length;
/* tap a button by its words - the real onclick runs */
const buttons = html => [...html.matchAll(/<button[^>]*onclick="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)].map(m => ({ run: m[1], says: words(m[2]) }));
const tap = (app, html, label) => {
  const b = buttons(html).find(x => x.says.includes(label));
  assert.ok(b, `a button that says "${label}"`);
  vm.runInContext(b.run, app);
};
const X2 = '×2 counts both dumbbells. Type the weight of one.';
const BASE = 'what the machine weighs empty. You enter it once.';

/* every row of the screen: its id, name, words and loop */
const rowsOf = app => [...app.htmlHow().matchAll(/toggleHow\('([a-z0-9]+)'\)/g)].map(m => m[1]);
const openRow = (app, id) => { app.V.how = null; app.toggleHow(id); const h = app.htmlHow(); return h.slice(h.indexOf(`toggleHow('${id}')`)); };

describe('where it lives', () => {
  test('the first row of Settings opens it', () => {
    const app = setup();
    const h = app.htmlSettings();
    const at = h.indexOf('How it works');
    assert.ok(at > 0 && at < h.indexOf('Units'), 'above everything else');
    tap(app, h, 'How it works');
    assert.equal(app.V.screen, 'how');
  });
  test('the last item in the ⋯ menu of an exercise opens the same screen', () => {
    const app = started();
    app.openExMenu(0);
    assert.equal(buttons(app.__modal).pop().says.replace(/^\[\w+\] /, ''), 'How it works');
    tap(app, app.__modal, 'How it works');
    assert.equal(app.V.screen, 'how');
    app.insertMaxCard('bench-press', 0, null);
    app.openExMenu(0);
    assert.equal(buttons(app.__modal).pop().says.replace(/^\[\w+\] /, ''), 'How it works', 'on a max test too');
  });
  test('back goes to where it was opened from', () => {
    const app = started();
    app.openHow('workout');
    app.closeHow();
    assert.equal(app.V.screen, 'workout');
    app.openHow('settings');
    app.closeHow();
    assert.equal(app.V.screen, 'settings');
    app.openHow('workout');
    app.S.active = null;
    app.closeHow();
    assert.equal(app.V.screen, 'settings', 'the workout is gone meanwhile: never an empty screen');
  });
});

describe('the list', () => {
  test('groups and rows, with plain names', () => {
    const app = setup();
    const txt = words(app.htmlHow());
    const order = ['Logging', "Last time's numbers", 'Changing the weight', 'The rest timer', 'Notes',
      'Weights', 'The machine has its own weight', 'Two dumbbells', 'Warm-up sets', 'Plate calculator', 'Body weight lifts',
      'Changing a workout', 'An extra set', 'Swapping an exercise', 'Removing an exercise', 'Sets and reps', 'Supersets',
      'Programs', 'Programs on Home', 'Program codes', 'A workout for each weekday',
      'For later', 'Drop sets', 'Back-off sets', 'Wave', 'Max test', 'Deload',
      'Your data', 'Body weight', 'Backup'];
    let at = -1;
    for (const w of order) { const i = txt.indexOf(w, at + 1); assert.ok(i > at, `"${w}" after the one before it`); at = i; }
  });
  test('closed at first, one open at a time, a second tap closes it', () => {
    const app = setup();
    app.openHow('settings');
    const open = () => (app.htmlHow().match(/class="obdemo/g) || []).length;
    assert.equal(open(), 0);
    app.toggleHow('x2');
    assert.equal(open(), 1);
    assert.match(app.htmlHow(), /aria-expanded="true"[^>]*toggleHow\('x2'\)/);
    app.toggleHow('base');
    assert.equal(open(), 1, 'the first one closed');
    assert.match(app.htmlHow(), /aria-expanded="false"[^>]*toggleHow\('x2'\)/);
    app.toggleHow('base');
    assert.equal(open(), 0);
    app.toggleHow('x2');
    app.openHow('settings');
    assert.equal(open(), 0, 'opened again: closed at first');
  });
  test('the tapped row stays under the thumb when the open one above it closes', () => {
    const app = setup();
    app.openHow('settings');
    app.toggleHow('last');
    /* the row sat at 500, and at 260 once the one above it closed */
    const tops = [500, 260];
    const moved = [];
    app.document.getElementById = id => (id === 'how-deload' ? { getBoundingClientRect: () => ({ top: tops.shift() }), focus() {} } : null);
    app.scrollBy = (x, y) => moved.push(y);
    app.toggleHow('deload');
    assert.deepEqual(moved, [-240]);
  });
  test('the keyboard keeps its place, and a tap puts no ring around the row', () => {
    /* an iPhone does not focus a button that is tapped, and draws the focus ring
       on whatever a script focuses next */
    const app = setup();
    app.openHow('settings');
    let focused = 0;
    const row = { getBoundingClientRect: () => ({ top: 0 }), focus() { focused++; } };
    app.document.getElementById = () => row;
    app.scrollBy = () => {};
    app.document.activeElement = null;
    app.toggleHow('x2');
    assert.equal(focused, 0, 'a tap');
    app.document.activeElement = row;
    app.toggleHow('x2');
    assert.equal(focused, 1, 'the keyboard');
  });
  test('every row opens to one loop and one to three short sentences', () => {
    const app = setup();
    const ids = rowsOf(app);
    assert.ok(ids.length >= 22);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) {
      const h = openRow(app, id);
      const frames = (h.match(/class="obf"/g) || []).length;
      assert.ok(frames >= 2 && frames <= 4, `${id}: ${frames} frames`);
      const body = words(h.match(/<div class="obbody">([\s\S]*?)<\/div>/)[1]);
      assert.ok(body.length > 30 && body.length < 210, `${id}: ${body.length} letters`);
      assert.match(body, /\.$/, id + ' ends with a full stop');
      assert.doesNotMatch(body, /undefined|NaN|\{\w+\}/, id);
      assert.doesNotMatch(h.slice(0, h.indexOf('obbody')), /undefined|NaN|\{\w+\}/, id + ' demo');
    }
  });
  test('the demos are pictures: nothing in them can be tapped or read out', () => {
    const app = setup();
    for (const id of rowsOf(app)) {
      const demo = app.obDemo(id);
      assert.match(demo, /^<div class="obdemo[^>]*aria-hidden="true"[^>]*inert/, id);
      assert.doesNotMatch(demo, /onclick|oninput|id="/, id + ' runs nothing and repeats no id of the real screen');
    }
  });
  test('kg or lb, the numbers are the right ones', () => {
    const app = setup();
    for (const [u, base, x2] of [['kg', '50 sled + 80 plates = 130 kg', '20 + 20 = 40 kg'], ['lb', '100 sled + 180 plates = 280 lb', '45 + 45 = 90 lb']]) {
      app.S.unit = u;
      assert.ok(words(app.obDemo('base')).includes(base));
      assert.ok(words(app.obDemo('x2')).includes(x2));
      for (const id of rowsOf(app)) {
        const txt = words(app.obDemo(id));
        assert.ok(!txt.includes(u === 'kg' ? ' lb' : ' kg'), `${id} speaks ${u}`);
        for (const [, sum, total] of txt.matchAll(/((?:[\d.]+[a-z ]*\+ ?)+[\d.]+[a-z ]*)= ([\d.]+)/g)) {
          const parts = sum.split('+').map(parseFloat);
          assert.equal(parts.reduce((a, b) => a + b, 0), +total, `${id}: ${sum} = ${total}`);
        }
      }
    }
  });
  test('the dumbbell and machine loops: the tap, the number, the sum', () => {
    const app = setup();
    const frames = id => app.obDemo(id).split('class="obf"').slice(1);
    const x2 = frames('x2');
    assert.match(x2[0], /Incline Dumbbell Press/);
    assert.match(x2[0], /class="x2chip[^>]*>×2<span class="obtap"/, 'the finger lands on ×2');
    assert.match(x2[1], /class="x2chip on"/);
    assert.ok(words(x2.at(-1)).includes('20 + 20 = 40 kg'), 'the last frame adds it up');
    const base = frames('base');
    assert.match(base[0], /Leg Press/);
    assert.match(base[0], /class="x2chip[^>]*>\+[a-z]+<span class="obtap"/, 'the finger lands on the chip');
    assert.match(base[1], /value="50"/, '50 is typed');
    assert.match(base.at(-1), /class="x2chip on"[^>]*>\+50/);
    assert.ok(words(base.at(-1)).includes('50 sled + 80 plates = 130 kg'));
  });
  test('the rows the app has are the rows the demos draw', () => {
    /* the same grid, set number, check and chip classes as the real card, so
       they look alike and change together */
    const app = started();
    const real = app.htmlWorkout();
    for (const cls of ['setgrid nod', 'setnum', 'prev', 'checkbtn', 'exhead', 'exname', 'x2chip', 'extarget', 'setctl', 'setrow-wrap']) {
      assert.ok(real.includes(`class="${cls}`), 'the card uses ' + cls);
      assert.ok(rowsOf(app).some(id => app.obDemo(id).includes(`class="${cls}`)), 'a demo uses ' + cls);
    }
  });
});

describe('the tour plays the same loops', () => {
  const withBoot = () => {
    const app = setup();
    vm.runInContext(fs.readFileSync(new URL('../js/boot.js', import.meta.url), 'utf8'), app, { filename: 'js/boot.js' });
    return app;
  };
  test('a card about a feature is the row of that feature: same name, words and loop', () => {
    const app = withBoot();
    app.openOnboarding();
    tap(app, app.__modal, 'Use a ready program'); /* past the first card, which asks how to start */
    const seen = [];
    for (let i = 0; i < 12 && app.__modal; i++) {
      const demo = app.__modal.match(/<div class="obdemo[\s\S]*?(?=<div class="obbody">)/);
      const id = rowsOf(app).find(x => demo && app.obDemo(x).trim() === demo[0].trim());
      if (id) {
        seen.push(id);
        const row = openRow(app, id);
        const title = words(app.__modal.match(/<h3>([\s\S]*?)<button/)[1]);
        const body = words(app.__modal.match(/<div class="obbody">([\s\S]*?)<\/div>/)[1]);
        assert.ok(words(row).includes(title) && words(row).includes(body), `${id}: "${title}"`);
      }
      const next = buttons(app.__modal).pop();
      app.__modal = '';
      vm.runInContext(next.run, app);
    }
    for (const id of ['last', 'type', 'swap']) assert.ok(seen.includes(id), id + ' is in the tour');
  });
});

describe('a demo is a film of still frames', () => {
  const rule = sel => { const i = css.indexOf('\n' + sel + '{'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  test('the plain style is the last frame, so reduced motion stands still on it', () => {
    /* the quality floor cuts every animation to nothing; what is left is the
       plain style: all frames opaque, the last one on top, no finger dot */
    assert.match(rule('.obf'), /grid-area:1\/1/);
    assert.match(rule('.obf'), /background:var\(--card\)/);
    assert.doesNotMatch(rule('.obf'), /opacity/);
    assert.match(rule('.obtap'), /opacity:0/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)\{\s*\*, \*::before, \*::after\{animation-duration:\.01ms !important; animation-iteration-count:1 !important;/);
  });
  test('only opacity and scale move - no height, so nothing below a demo jumps', () => {
    const frames = [...css.matchAll(/@keyframes (ob-[\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)];
    assert.ok(frames.length >= 4);
    for (const [, name, body] of frames)
      for (const [, prop] of body.matchAll(/[{;]\s*([a-z-]+)\s*:/g)) assert.ok(['opacity', 'transform'].includes(prop), `${name} moves ${prop}`);
  });
});

describe('the dumbbell tip', () => {
  test('one dim line under the column header of the first card that has ×2', () => {
    const app = started();
    assert.equal(tips(app), 1);
    const h = card(app, 0);
    assert.ok(words(h).includes(X2));
    assert.ok(h.indexOf('tipline') > h.indexOf('setgrid nod hdr') && h.indexOf('tipline') < h.indexOf('setrow-wrap'), 'between the header and the first set');
  });
  test('the ✕ closes it for good, through a reload', () => {
    const app = started();
    tap(app, card(app, 0).slice(card(app, 0).indexOf('tipline')), '✕');
    assert.ok(!app.htmlWorkout().includes(X2));
    app.S = app.hydrate(plain(app.S));
    assert.ok(!app.htmlWorkout().includes(X2));
  });
  test('using ×2 ends it, and switching ×2 off again does not bring it back', () => {
    const app = started();
    app.toggleX2(0);
    assert.ok(!app.htmlWorkout().includes(X2));
    app.toggleX2(0);
    assert.ok(!app.htmlWorkout().includes(X2));
  });
  test('someone whose log has a pair in it never sees it', () => {
    const app = setup();
    app.S.history = [workout(90, [exEntry('db-curl', [set(14, 10)], { x2: 1 })])];
    app.startWorkout('tA');
    assert.ok(!app.htmlWorkout().includes(X2));
  });
  test("a friend's program with ×2 already on still says what it is, until one workout is logged", () => {
    const app = started([slot('incline-db-press', { x2: true })]);
    assert.ok(card(app, 0).includes('x2chip on'));
    assert.ok(words(card(app, 0)).includes(X2), 'the pair came with the code, nobody explained it');
    app.S.active.exercises[0].sets.forEach((s, si) => { s.w = '20'; s.r = '8'; app.toggleSet(0, si); });
    app.finishWorkout(true);
    app.startWorkout('tA');
    assert.ok(!app.htmlWorkout().includes(X2));
  });
  test('no ×2 on the card, no tip: a barbell lift, a max test, a suggestion', () => {
    assert.equal(tips(started([slot('bench-press')])), 0);
    const app = started([slot('bench-press')]);
    app.insertMaxCard('db-bench-press', 0, null);
    assert.equal(tips(app), 0, 'a max test is not the moment');
    app.S.active.exercises.push({ id:'g', k:'db-curl', name:'Dumbbell Curl', ghost:true, sets:[], alts:[] });
    assert.equal(tips(app), 0, 'a faded suggestion is not a card yet');
  });
});

describe('the machine tip', () => {
  test('a plate-loaded machine with no starting weight gets its line', () => {
    const app = started([slot('leg-press')]);
    assert.equal(tips(app), 1);
    assert.ok(words(card(app, 0)).includes(BASE));
  });
  test('a pin stack or a cable never does, though it has the same chip', () => {
    for (const k of ['pec-deck', 'leg-extension', 'lying-leg-curl', 'lat-pulldown', 'triceps-pushdown', 'machine-chest-press']) {
      const app = started([slot(k)]);
      assert.ok(card(app, 0).includes('openBaseEdit(0)'), k + ' has the chip');
      assert.equal(tips(app), 0, k);
    }
  });
  test('which machines take plates', () => {
    const app = setup();
    const pl = app.EX_DB.filter(x => x.pl).map(x => x.id);
    for (const k of ['leg-press', 'hack-squat', 'smith-squat', 'smith-bench-press', 'pendulum-squat', 'belt-squat', 'calf-press', 'chest-supported-t-bar-row', 'machine-hip-thrust', 'seated-calf-raise'])
      assert.ok(pl.includes(k), k);
    for (const x of app.EX_DB.filter(x => x.pl)) assert.equal(x.e, 'machine', x.id);
  });
  test('closing it, entering a weight, or switching it off on purpose ends it', () => {
    const closed = started([slot('leg-press')]);
    tap(closed, card(closed, 0).slice(card(closed, 0).indexOf('tipline')), '✕');
    assert.equal(tips(closed), 0);
    for (const v of ['50', '']) {
      const app = started([slot('leg-press'), slot('hack-squat')]);
      app.document.querySelector = s => (s === '#base-in' ? { value: v, focus() {} } : null);
      app.openBaseEdit(0); app.saveBase(0);
      assert.equal(tips(app), 0, `"${v}" was entered by hand: the sheet explained it`);
    }
  });
  test('someone who already uses a starting weight never sees it', () => {
    const a = setup([slot('leg-press')]);
    a.S.mbase = { 'hack-squat': 20 };
    a.startWorkout('tA');
    assert.equal(tips(a), 0);
    const b = setup([slot('leg-press')]);
    b.S.history = [workout(30, [exEntry('pec-deck', [set(40, 10)], { mb: 5 })])];
    b.startWorkout('tA');
    assert.equal(tips(b), 0);
  });
  test('no tip when the machine came with its weight', () => {
    assert.equal(tips(started([slot('leg-press', { base: 50 })])), 0);
  });
});

describe('quiet', () => {
  test('one tip on the screen: the first card that has something to explain', () => {
    const app = started([slot('bench-press'), slot('leg-press'), slot('db-row')]);
    assert.equal(tips(app), 1);
    assert.ok(words(card(app, 1)).includes(BASE));
    app.closeTip('base');
    assert.equal(tips(app), 1);
    assert.ok(words(card(app, 2)).includes(X2), 'the other one has its turn');
    app.closeTip('x2');
    assert.equal(tips(app), 0);
  });
  test('a new phone and an old save start with no tip closed; junk is thrown away', () => {
    const app = setup();
    assert.deepEqual(plain(app.defaultState().tips), {});
    const old = plain(app.S); delete old.tips;
    assert.deepEqual(plain(app.hydrate(old).tips), {});
    for (const junk of ['x', 5, null, [1], { x2: 'yes', base: 0, other: 1 }]) {
      const s = app.hydrate({ ...plain(app.S), tips: junk });
      assert.ok(s, 'the save loads');
      assert.deepEqual(Object.keys(s.tips).filter(k => !['x2', 'base'].includes(k)), []);
    }
    assert.deepEqual(plain(app.hydrate({ ...plain(app.S), tips: { x2: 1 } }).tips), { x2: 1 });
  });
  test('a closed tip stays closed on the next phone', () => {
    const app = started();
    app.closeTip('x2');
    assert.deepEqual(plain(app.bakPayload().s.tips), { x2: 1 });
  });
});

describe('the ×2 chip answers a tap', () => {
  test('it says what is counted now', () => {
    const app = started();
    app.toggleX2(0);
    app.toggleX2(0);
    assert.deepEqual(plain(app.__toasts), ['Both dumbbells are counted', 'One dumbbell is counted']);
  });
});

describe('the starting-weight sheet adds it up', () => {
  const sum = (app, xi, v) => words(app.baseSumTxt(xi, v));
  test('with the weight typed on the card', () => {
    const app = started([slot('leg-press')]);
    app.S.active.exercises[0].sets[0].w = '80';
    assert.equal(sum(app, 0, '50'), '50 sled + 80 plates = 130 kg');
    app.openBaseEdit(0);
    assert.match(app.__modal, /id="base-in"[^>]*oninput="updBaseSum\(0\)"/, 'live, while typing');
    assert.ok(app.__modal.indexOf('id="base-sum"') > app.__modal.indexOf('id="base-in"'), 'under the field');
  });
  test("with last time's number: what was logged as one weight splits in two", () => {
    const app = setup([slot('leg-press')]);
    app.S.history = [workout(4, [exEntry('leg-press', [set(130, 10)])], { tplId: 'tA' })];
    app.startWorkout('tA');
    assert.equal(sum(app, 0, '50'), '50 sled + 80 plates = 130 kg', 'the card will offer 80 once 50 is saved');
  });
  test('with nothing to go by: an example, and it says so', () => {
    const app = started([slot('leg-press')]);
    assert.equal(sum(app, 0, '50'), 'For example, 50 sled + 80 plates = 130 kg');
    app.S.unit = 'lb';
    assert.equal(sum(app, 0, '100'), 'For example, 100 sled + 180 plates = 280 lb');
  });
  test('a machine without a sled is called a machine, and an empty field says nothing', () => {
    const app = started([slot('smith-squat'), slot('lat-pulldown')]);
    app.S.active.exercises[0].sets[0].w = '60';
    app.S.active.exercises[1].sets[0].w = '40';
    assert.equal(sum(app, 0, '15'), '15 machine + 60 plates = 75 kg');
    assert.equal(sum(app, 1, '5'), '5 machine + 40 added = 45 kg', 'a cable stack has no plates');
    for (const v of ['', '0', 'abc', '-5']) assert.equal(sum(app, 0, v), '');
    assert.equal(sum(app, 0, '2,5'), '2.5 machine + 60 plates = 62.5 kg');
  });
});

describe('a message at the bottom can be read', () => {
  const real = fs.readFileSync(new URL('../js/util.js', import.meta.url), 'utf8').match(/\nfunction toast\([\s\S]*?\n\}/)[0];
  const stays = msg => {
    const app = setup();
    const waits = [];
    app.document.querySelector = () => ({ classList: { add() {}, remove() {} } });
    app.clearTimeout = () => {};
    app.setTimeout = (f, ms) => { waits.push(ms); return 1; };
    vm.runInContext('(' + real.trim() + ')', app)(msg);
    return waits[0];
  };
  test('a long one takes a second line instead of being cut', () => {
    const rule = css.match(/\n#toast\{[^}]*\}/)[0];
    assert.doesNotMatch(rule, /nowrap|ellipsis/);
    assert.match(rule, /width:max-content; max-width:calc\(100vw - 32px\)/);
  });
  test('and stays for as long as it takes to read', () => {
    const app = setup();
    assert.equal(stays('Copied ✓'), 2200);
    assert.ok(stays(app.t('waveFlat', { n: 'Bench Press' })) >= 5000);
    assert.ok(stays(app.t('ghAuthToast')) >= 4500);
  });
});

describe('the words', () => {
  const app = setup();
  const T = app.T;
  test("the owner's texts", () => {
    for (const [k, v] of Object.entries({
      obwT: 'Welcome',
      obwB: 'You log your sets and the app keeps the numbers. It works without internet, and everything stays on your phone.',
      ob1T: "Last time's numbers",
      ob1B: 'The grey numbers are what you did last time. If you did the same, tap the check.',
      ob2T: 'Changing the weight',
      ob2B: 'If you lifted more or less, type over the grey number and tap the check.',
      ob4T: 'Swapping an exercise',
      ob4B: 'If the bench is taken, open ⋯ and pick another exercise. Each one keeps its own numbers.',
      ob5T: 'Warm-up sets',
      ob5B: 'W adds a few lighter sets before your first one. They do not count for records.',
      ob6T: 'Programs on Home',
      obBwT: 'Body weight',
      obBwB: 'Tap the third box on Home to write it down. Tap it again later to see the trend.',
      ob3T: 'Backup',
      baseHint: 'What the machine weighs without plates, for example the leg press sled. Enter it once, then type only the plates you add. Records count both. Leave it empty to turn it off.',
      x2Label: 'Two dumbbells. Type one, both are counted.',
      wvHint: 'Work sets per week, without warm-ups. The grey band is 10-20 sets, the range most studies point to. The thin line is the week before.',
      stallSub: '{c} sessions without a new best. A 4-week wave often helps: fewer reps, more weight.',
      protHint: 'Your data is saved twice on this phone. If you lose the phone, only cloud sync or a backup code brings it back.'
    })) assert.equal(T[k], v, k);
  });
  test('no dash punchlines, no shouting, no app that remembers', () => {
    /* capitals that are names of things: units, badges, formats */
    const ok = new Set(['FINISH', 'DURATION', 'NEXT', 'DELOAD', 'MAX', 'DONE', 'TODAY', 'RM', 'RPE', 'CSV', 'BW', 'PR', 'ISO', 'UTF']);
    for (const [k, v] of Object.entries(T)) {
      assert.doesNotMatch(v, /[—–~]| - /, `${k}: "${v}"`);
      for (const w of v.match(/\b[A-Z]{2,}\b/g) || []) assert.ok(ok.has(w), `${k} shouts "${w}"`);
      assert.doesNotMatch(v, /remember|itself|welcome aboard|level up|nothing to type|brings it all back|did its job/i, `${k}: "${v}"`);
    }
  });
  test('the notes of the ready programs read the same way', () => {
    for (const tp of makeApp().S.templates) for (const e of tp.ex) {
      if (!e.pnote) continue;
      assert.doesNotMatch(e.pnote, /[—–~]| - |->|zero swing|bench press for abs|not wide/i, `${tp.name}: "${e.pnote}"`);
      for (const w of e.pnote.match(/\b[A-Z]{2,}\b/g) || []) assert.ok(['RIR'].includes(w), `${tp.name} shouts "${w}"`);
    }
  });
  test('every string is used, and every row and tip of the screen has its text', () => {
    const src = readAppSource().replace(/const T = \{[\s\S]*?\n\};/, '');
    const built = /^(g_|e_|skin_|trend_|wd\d|wv\d|wf54|extraSet|fewerSet|keptSet|rmDone)/; /* keys put together at run time */
    const unused = Object.keys(T).filter(k => !built.test(k) && !src.includes(`'${k}'`));
    assert.deepEqual(unused, []);
  });
});

describe('the starting-weight chip, as it was', () => {
  test('says +kg until a weight is set, and +lb in pounds', () => {
    const app = started();
    assert.match(card(app, 1), /class="x2chip"[^>]*>\+kg<\/button>/);
    app.S.unit = 'lb';
    assert.match(card(app, 1), /class="x2chip"[^>]*>\+lb<\/button>/);
  });
  test('the loop, the screen and the tip call it the same', () => {
    const app = setup();
    assert.match(app.obDemo('base').split('class="obf"')[1], /class="x2chip obon"[^>]*>\+kg<span class="obtap"/);
    assert.ok(app.howText('base').startsWith('Tap +kg '));
    assert.ok(words(app.tipHtml('base')).startsWith('+kg is for '));
  });
  test('the wave hint leaves the size of the next round to its own setting', () => {
    const app = setup();
    assert.ok(!app.t('waveHint').includes('one step heavier. Tap'));
    assert.ok(app.t('waveHint').includes('Then the next round starts heavier.'));
  });
});
