/* A calmer first start: one question on the first card, a friend's code that
   becomes the program to train, a shorter tour, the ⋯ menu with the everyday
   items first, a Deload button that waits until it can mean something, and
   plain words in the ready programs. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { makeApp, exEntry, set, workout } from './harness.mjs';

const words = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const load = (app, f, fix) => vm.runInContext((fix || (s => s))(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')), app, { filename: f });
/* the app with Home and the tour; the open sheet, toasts and the screen are recorded */
const boot = () => {
  const app = makeApp();
  app.ACT_ICONS = app.TAB_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` });
  load(app, 'js/home.js'); load(app, 'js/boot.js');
  vm.runInContext(`__modal = ''; __shown = false;
    openModal = h => { __modal = h; __shown = true; };
    closeModal = () => { __shown = false; V.pickerCb = null; V.ask = null; V.obCode = 0; };
    __toasts = []; toast = m => { __toasts.push(m); };
    go = s => { V.screen = s; };`, app);
  return app;
};
const buttons = html => [...html.matchAll(/<button[^>]*onclick="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)].map(m => ({ run: m[1], says: words(m[2]) }));
const tap = (app, html, label) => {
  const b = buttons(html).find(x => x.says === label) || buttons(html).find(x => x.says.includes(label));
  assert.ok(b, `a button that says "${label}"`);
  vm.runInContext(b.run, app);
};
const title = html => words((html.match(/<h3>([\s\S]*?)<button/) || [])[1] || '');
/* a friend's program */
const PPL = { t: 'folder', name: 'Push Pull Legs', tpls: [
  { name: 'Push', ex: [{ k: 'bench-press', s: 3, r: '6-8' }, { k: 'lateral-raise', s: 3, r: '12-15' }] },
  { name: 'Pull', ex: [{ k: 'barbell-row', s: 3, r: '6-8' }] },
  { name: 'Legs', ex: [{ k: 'back-squat', s: 3, r: '5' }] }] };
/* type a code into the open code field and tap Import */
const enter = (app, payload) => {
  const code = typeof payload === 'string' ? payload : app.encodeShare(payload);
  app.document.querySelector = s => (s === '#import-code' ? { value: code, focus() {} } : null);
  app.doImport();
};
const ready = app => app.S.folders.filter(f => f.seed);
const ppl = app => app.S.folders.find(f => f.name === 'Push Pull Legs');
const trained = app => { app.S.onboarded = 1; app.S.history = [workout(3, [exEntry('bench-press', [set(100, 5)])])]; return app; };

describe('1. the first card asks how to start', () => {
  test('three ways to start, the way back for a new phone, and kg or lb, nothing more', () => {
    const app = boot();
    app.openOnboarding();
    const w = words(app.__modal);
    assert.equal(title(app.__modal), 'Welcome');
    for (const s of ['I have a program code', 'Use a ready program', 'Build my own', 'New phone? Bring your data back']) assert.ok(w.includes(s), s);
    assert.match(app.__modal, />kg<\/button>/);
    assert.match(app.__modal, />lb<\/button>/);
    assert.ok(!w.includes(app.T.themeDark) && !w.includes('Zaza Enjoyer'), 'theme and style wait for their own card');
  });
  test('theme and style get a card of their own, right after it', () => {
    const app = boot();
    app.openOnboarding();
    tap(app, app.__modal, 'Use a ready program');
    assert.equal(app.V.ob, 1);
    assert.equal(title(app.__modal), 'Style');
    const w = words(app.__modal);
    assert.ok(w.includes(app.T.themeDark) && w.includes(app.T.themeLight) && w.includes('Zaza Enjoyer'));
  });
  test('a ready program leaves the ready programs as they are', () => {
    const app = boot();
    app.openOnboarding();
    tap(app, app.__modal, 'Use a ready program');
    assert.ok(app.S.folders.every(f => !f.arch));
    assert.equal(app.mainFolderId(), app.S.folders.find(f => f.name === 'Upper / Lower').id);
  });
  test('build my own: an empty program, the ready ones in the archive, and its editor when the tour ends', () => {
    const app = boot();
    app.openOnboarding();
    const was = ready(app).map(f => f.id), n = app.S.templates.length;
    tap(app, app.__modal, 'Build my own');
    assert.ok(was.every(id => app.S.folders.find(f => f.id === id).arch), 'archived');
    assert.equal(app.S.templates.length, n, 'and nothing deleted');
    const mine = app.S.folders.find(f => !was.includes(f.id));
    assert.ok(mine && !mine.arch && mine.pinned);
    assert.equal(app.V.ob, 1, 'the tour goes on');
    app.obClose();
    assert.equal(app.V.screen, 'splitview');
    assert.equal(app.V.viewFolder, mine.id);
  });
  test('a program code on the first card: the code goes in, the tour goes on', () => {
    const app = boot();
    app.openOnboarding();
    tap(app, app.__modal, 'I have a program code');
    assert.match(app.__modal, /id="import-code"/);
    enter(app, PPL);
    assert.equal(app.mainFolderId(), ppl(app).id);
    assert.equal(app.V.ob, 1, 'on to the style card');
    assert.ok(app.__shown, 'the tour is still open');
    assert.deepEqual([...app.__toasts], [], 'nothing pops up over the tour');
    app.obClose();
    assert.equal(app.V.screen, 'home');
    assert.deepEqual([...app.__toasts], ['Program “Push Pull Legs” added ✓'], 'it says so on Home, when the tour ends');
    app.obClose();
    assert.equal(app.__toasts.length, 1, 'once');
  });
  test('the code card has a way back, and a wrong code leaves it open', () => {
    const app = boot();
    app.openOnboarding();
    tap(app, app.__modal, 'I have a program code');
    enter(app, 'DVD1.nonsense');
    assert.deepEqual([...app.__toasts], [app.T.codeBad]);
    assert.match(app.__modal, /id="import-code"/);
    tap(app, app.__modal, app.T.askBack);
    assert.equal(app.V.ob, 0);
    assert.ok(words(app.__modal).includes('Build my own'));
  });
  test('leaving the code card some other way ends its part: a later code is an ordinary one', () => {
    const app = boot();
    app.openOnboarding();
    tap(app, app.__modal, 'I have a program code');
    app.closeModal();
    trained(app);
    app.__askAnswer = false;
    enter(app, PPL);
    assert.equal(app.V.screen, 'program', 'no tour card comes back');
  });
});

describe('2. a code on a phone with no workouts', () => {
  test('the program becomes the main one, the ready ones go to the archive, and Home shows its first workout as NEXT', () => {
    const app = boot();
    app.S.onboarded = 1;
    app.V.screen = 'program';
    const was = ready(app);
    assert.equal(was.length, 2, 'both ready programs carry their mark');
    enter(app, PPL);
    assert.equal(app.mainFolderId(), ppl(app).id);
    assert.ok(was.every(f => f.arch), 'archived');
    assert.equal(app.S.templates.filter(tp => was.some(f => f.id === tp.folderId)).length, 7, 'never deleted');
    assert.equal(app.V.screen, 'home');
    const home = app.htmlHome();
    assert.equal(home.split('class="nextchip"').length - 1, 1, 'one NEXT');
    const i = home.indexOf('<span class="spn">Push</span>');
    assert.ok(i > 0 && home.slice(i, home.indexOf('</button>', i)).includes(app.T.nextBadge), 'on Push');
    assert.ok(!home.includes('startDeload()'), 'and no Deload button yet');
  });
  test('a ready program somebody changed stays where it is', () => {
    const app = boot();
    app.S.onboarded = 1;
    const ul = app.S.folders.find(f => f.name === 'Upper / Lower'), abs = app.S.folders.find(f => f.name === 'Abs');
    app.S.templates.find(tp => tp.folderId === ul.id).ex[0].s = 5;
    enter(app, PPL);
    assert.ok(!ul.arch, 'changed: it stays');
    assert.ok(abs.arch, 'untouched: archived');
    const app2 = boot();
    app2.S.folders.find(f => f.name === 'Abs').name = 'Core';
    enter(app2, PPL);
    assert.ok(!app2.S.folders.find(f => f.name === 'Core').arch, 'a new name counts as a change');
  });
  test('ready programs from a save before this release carry no mark, so they stay', () => {
    const app = boot();
    app.S.onboarded = 1;
    app.S.folders.forEach(f => { delete f.seed; });
    enter(app, PPL);
    assert.ok(app.S.folders.every(f => !f.arch));
    assert.equal(app.mainFolderId(), ppl(app).id, 'the code is still the program to train');
  });
  test('a single workout code becomes a program of its own', () => {
    const app = boot();
    app.S.onboarded = 1;
    enter(app, { t: 'tpl', name: 'Full Body', ex: [{ k: 'back-squat', s: 3, r: '5' }, { k: 'bench-press', s: 3, r: '5' }] });
    const f = app.S.folders.find(x => x.name === 'Full Body');
    assert.ok(f && f.pinned && !f.arch);
    assert.deepEqual([...app.S.templates.filter(tp => tp.folderId === f.id).map(tp => tp.name)], ['Full Body']);
    assert.equal(app.mainFolderId(), f.id);
    assert.ok(ready(app).every(g => g.arch));
  });
  test('the mark passes a reload, a bad one is dropped, and share codes never carry it', () => {
    const app = boot();
    const s = JSON.parse(JSON.stringify(app.S));
    assert.equal(app.hydrate(JSON.parse(JSON.stringify(s))).folders[1].seed, app.S.folders[1].seed);
    s.folders[0].seed = '<img src=x onerror=alert(1)>';
    assert.equal(app.hydrate(s).folders[0].seed, undefined);
    app.shareFolder(app.S.folders[0].id);
    const code = app.__modal.match(/DVD1\.[\w-]+/)[0];
    assert.ok(!JSON.stringify(app.decodeShare(code)).includes('seed'));
  });
});

describe('3. a code on a phone with workouts', () => {
  test('one question: make it your main program? Yes makes it the main one and puts it first', () => {
    const app = trained(boot());
    app.V.screen = 'program';
    enter(app, PPL);
    assert.deepEqual([...app.__asks], ['Make it your main program?']);
    assert.equal(app.__askLast.okLabel, 'Yes');
    assert.equal(app.__askLast.opts.no.label, 'Keep the current one');
    assert.equal(app.mainFolderId(), ppl(app).id);
    assert.equal(app.activeFolders()[0].id, ppl(app).id, 'first on Home');
    assert.equal(app.V.screen, 'home');
    assert.ok(app.S.folders.every(f => !f.arch), 'nothing goes to the archive');
  });
  test('Keep the current one: the star stays and the new program waits in Programs', () => {
    const app = trained(boot());
    const ul = app.mainFolderId();
    app.__askAnswer = false;
    enter(app, PPL);
    assert.equal(app.mainFolderId(), ul);
    assert.equal(app.activeFolders().at(-1).id, ppl(app).id);
    assert.equal(app.V.screen, 'program');
    assert.ok(app.S.folders.every(f => !f.arch));
  });
  test('the sheet itself: the question, Yes and Keep the current one, with no Back', () => {
    const app = trained(boot());
    load(app, 'js/ui.js', s => s.replace(/^function (render|renderTopbar|renderTabbar|go)\(/gm, 'function __unused_$1('));
    const ul = app.mainFolderId();
    enter(app, PPL);
    const w = words(app.__modal);
    assert.ok(w.startsWith('Make it your main program?'));
    assert.deepEqual(buttons(app.__modal).map(b => b.says), ['Yes', 'Keep the current one']);
    tap(app, app.__modal, 'Keep the current one');
    assert.equal(app.mainFolderId(), ul);
    assert.equal(app.V.screen, 'program');
  });
  test('a pick-by-place program cannot be the main one, so nothing is asked', () => {
    const app = trained(boot());
    enter(app, { ...PPL, free: 1 });
    assert.deepEqual([...app.__asks], []);
    assert.equal(app.V.screen, 'program');
  });
});

describe('4. a shorter tour', () => {
  const walk = () => {
    const app = boot();
    app.openOnboarding();
    const cards = [app.__modal];
    tap(app, app.__modal, 'Use a ready program');
    for (;;) {
      cards.push(app.__modal);
      if (!buttons(app.__modal).some(b => b.says === app.T.obNext)) break;
      tap(app, app.__modal, app.T.obNext);
    }
    return { app, cards };
  };
  test("five cards: welcome, style, last time's numbers, changing the weight, swapping", () => {
    const { cards } = walk();
    assert.deepEqual(cards.map(title), ['Welcome', 'Style', "Last time's numbers", 'Changing the weight', 'Swapping an exercise']);
    for (const c of cards) assert.equal((c.match(/class="obdot/g) || []).length, 5);
  });
  test('the last card says where How it works lives, and starts the app', () => {
    const { app, cards } = walk();
    const last = cards.at(-1);
    assert.match(app.T.obHowWhere, /Settings/);
    assert.match(app.T.obHowWhere, /How it works/);
    assert.ok(words(last).includes(app.T.obHowWhere));
    tap(app, last, app.T.obDone);
    assert.equal(app.__shown, false);
  });
  test('the cards that left the tour are rows of How it works', () => {
    const app = boot();
    const rows = [...app.htmlHow().matchAll(/toggleHow\('([a-z0-9]+)'\)/g)].map(m => m[1]);
    for (const id of ['warm', 'star', 'bw', 'backup']) assert.ok(rows.includes(id), id);
  });
});

describe('5. the ⋯ menu', () => {
  const started = (slots, tweak) => {
    const app = boot();
    app.S.onboarded = 1;
    const f = app.S.folders.find(x => !x.free);
    app.S.templates.push({ id: 'tM', name: 'Menu', folderId: f.id, ex: slots || [
      { id: 'm1', k: 'bench-press', s: 3, r: '5' }, { id: 'm2', k: 'triceps-pushdown', s: 3, r: '10' }, { id: 'm3', k: 'plank', s: 3, r: '30' }] });
    if (tweak) tweak(app);
    app.startWorkout('tM');
    return app;
  };
  const items = html => [...html.matchAll(/<button class="swapitem ?([^"]*)"[^>]*>[\s\S]*?<span class="sn">([^<]*)(?:<small>([^<]*)<\/small>)?/g)]
    .map(m => ({ cls: m[1].trim(), label: m[2].trim(), sub: m[3] || '' }));
  const labels = html => items(html).map(i => i.label);
  test('everyday items first, then More, and How it works last', () => {
    const app = started();
    app.openExMenu(0);
    assert.deepEqual(labels(app.__modal), ['Swap exercise', 'Plate calculator', 'Superset', 'Remove exercise', 'More', 'How it works']);
  });
  test('More holds drop sets, the wave, back-off sets and a max test, each with one dim line, and a way back', () => {
    const app = started();
    app.openExMenu(0);
    tap(app, app.__modal, 'More');
    const it = items(app.__modal);
    assert.deepEqual(it.map(i => i.label), ['Drop sets', 'Wave', 'Back-off', 'Test a max']);
    for (const i of it) assert.ok(i.sub.length > 20 && i.sub.length < 80, `${i.label}: "${i.sub}"`);
    tap(app, app.__modal, app.T.askBack);
    assert.ok(labels(app.__modal).includes('More'));
    app.openExMenu(0);
    tap(app, app.__modal, 'More');
    tap(app, app.__modal, 'Drop sets');
    assert.equal(app.S.active.exercises[0].dropUi, true, 'a row there does what it says');
  });
  test('what is switched on for this exercise sits at the top, lit, and leaves More', () => {
    const app = started(null, a => {
      a.S.templates.find(tp => tp.id === 'tM').ex[0].bo = 0.9;
    });
    app.S.active.exercises[0].dropUi = true;
    app.openExMenu(0);
    const top = items(app.__modal);
    assert.deepEqual(top.map(i => i.label), ['Swap exercise', 'Plate calculator', 'Superset', 'Remove exercise', 'Drop sets', 'Back-off · 90%', 'More', 'How it works']);
    assert.equal(top.find(i => i.label === 'Drop sets').cls, 'on');
    assert.equal(top.find(i => i.label.startsWith('Back-off')).cls, 'on');
    tap(app, app.__modal, 'More');
    assert.deepEqual(labels(app.__modal), ['Wave', 'Test a max']);
  });
  test('a timed hold: drop sets alone under More, and the last card has no superset', () => {
    const app = started();
    app.openExMenu(2);
    assert.deepEqual(labels(app.__modal), ['Swap exercise', 'Plate calculator', 'Remove exercise', 'More', 'How it works'], 'plates as before, for a weighted hold');
    tap(app, app.__modal, 'More');
    assert.deepEqual(labels(app.__modal), ['Drop sets']);
  });
  test('the max card keeps its short menu', () => {
    const app = started();
    app.addMaxCard(0);
    const xi = app.S.active.exercises.findIndex(e => e.max);
    app.openExMenu(xi);
    assert.deepEqual(labels(app.__modal), ['Plate calculator', 'Remove exercise', 'How it works']);
  });
  test('the drop and back-off loops go through More', () => {
    const app = boot();
    for (const [id, label] of [['drop', 'Drop sets'], ['bo', 'Back-off']]) {
      const f = app.obDemo(id).split('class="obf"').slice(1);
      assert.match(f[0], /More<span class="obtap"/, id + ': the finger on More');
      assert.match(f[1], new RegExp(label + '<small>[^<]+</small><span class="obtap"'), id + ': then on ' + label);
    }
  });
});

describe('6. Deload on Home', () => {
  const home = app => app.htmlHome();
  const mainTpls = app => app.S.templates.filter(tp => tp.folderId === app.mainFolderId());
  test('a phone that has not trained has no Deload button', () => {
    const app = boot();
    app.S.onboarded = 1;
    assert.ok(!home(app).includes('startDeload()'));
  });
  test('one full round of the main program brings it', () => {
    const app = boot();
    const tpls = mainTpls(app);
    app.S.history = tpls.slice(0, 3).map((tp, i) => workout(4 + i, [exEntry('bench-press', [set(100, 5)])], { tplId: tp.id }));
    assert.ok(!home(app).includes('startDeload()'), 'three of four is not a round');
    app.S.history.unshift(workout(1, [exEntry('back-squat', [set(140, 5)])], { tplId: tpls[3].id }));
    assert.ok(home(app).includes('startDeload()'));
  });
  test('so do three weeks of training, round or not', () => {
    const app = boot();
    const tp = mainTpls(app)[0];
    app.S.history = [1, 8, 15, 22].map(d => workout(d, [exEntry('bench-press', [set(100, 5)])], { tplId: tp.id }));
    assert.ok(home(app).includes('startDeload()'));
    app.S.history = [5, 12].map(d => workout(d, [exEntry('bench-press', [set(100, 5)])], { tplId: tp.id }));
    assert.ok(!home(app).includes('startDeload()'), 'two weeks of one workout: not yet');
  });
  test('while a deload runs, its orange card is always there', () => {
    const app = boot();
    app.S.deloads.push({ s: Date.now(), e: 0, tpls: mainTpls(app).map(tp => tp.id), done: [], pct: 0.6, vol: 1 });
    assert.ok(home(app).includes('endDeload()'));
  });
});

describe('7. plain words', () => {
  test('the ready programs say how hard to go in plain words', () => {
    const app = boot();
    for (const tp of app.S.templates) for (const e of tp.ex) assert.ok(!/RIR|failure/i.test(e.pnote || ''), `${tp.name}: ${e.pnote}`);
    const note = k => app.S.templates.flatMap(tp => tp.ex).find(e => e.k === k).pnote;
    assert.equal(note('bench-press'), 'Stop with 1 rep left in you, the last set all out. Rest 3-5 min');
    assert.equal(note('back-squat'), 'Stop with 1-2 reps left in you, never all out. Rest 3-5 min');
  });
  test('a saved program keeps its own words', () => {
    const app = boot();
    const s = JSON.parse(JSON.stringify(app.S));
    s.templates[0].ex[0].pnote = '1 RIR, last set 0 RIR. Rest 3-5 min';
    assert.equal(app.hydrate(s).templates[0].ex[0].pnote, '1 RIR, last set 0 RIR. Rest 3-5 min');
  });
  test('Home calls them My workouts', () => {
    const app = boot();
    assert.ok(home(app).includes('My workouts') && !home(app).includes('My templates'));
    function home(a) { return a.htmlHome(); }
  });
});
