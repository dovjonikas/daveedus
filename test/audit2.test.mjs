/* The v2.31 audit: each bug found, pinned by the sequence that used to go wrong.
   Grouped by where the lifter meets it. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { makeApp, fakeGitHub, set, exEntry, workout, iso } from './harness.mjs';

const plain = v => JSON.parse(JSON.stringify(v));
const icons = app => { app.ACT_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` }); return app; };
const withModal = app => { vm.runInContext('openModal = h => { __modal = h; };', app); return app; };
const finishable = app => {
  icons(app);
  app.confirm = () => true;
  app.showSummary = () => {};
  return app;
};
/* log every set of the running session with these values, then finish */
const logAll = (app, w, r) => {
  for (const ex of app.S.active.exercises) ex.sets.forEach(s => { s.w = String(w); s.r = String(r); s.done = true; });
};

describe('names are shown, never run', () => {
  test('a program name with markup stays text in the deload sheet', () => {
    const app = withModal(icons(makeApp()));
    const main = app.S.folders.find(f => !f.free);
    main.name = '<img src=x onerror=alert(1)>';
    app.startDeload();
    assert.ok(app.__modal, 'the sheet opened');
    assert.ok(!app.__modal.includes('<img src=x'), 'the tag is escaped');
    assert.ok(app.__modal.includes('&lt;img src=x'));
  });
  test('$ in a name is a dollar sign, not a replacement pattern', () => {
    const app = makeApp();
    assert.equal(app.t('mainSet', { n: 'Push $& Pull' }), app.T.mainSet.replace('{n}', () => 'Push $& Pull'));
    assert.ok(app.t('folderArchDone', { n: "Legs $' day" }).includes("Legs $' day"));
  });
});

describe('Continue, then change your mind', () => {
  /* finish a session of the first template, then tap Continue on it */
  const resumed = () => {
    const app = finishable(makeApp());
    const tpl = app.S.templates[0];
    app.startWorkout(tpl.id);
    logAll(app, 50, 8);
    app.finishWorkout(true);
    const saved = plain(app.S.history[0]);
    app.continueWorkout();
    return { app, tpl, saved };
  };
  test('✕ puts the saved workout back exactly as it was', () => {
    const { app, saved } = resumed();
    assert.equal(app.S.history.length, 0, 'Continue took it out');
    app.cancelWorkout();
    assert.equal(app.S.active, null);
    assert.deepEqual(plain(app.S.history[0]), saved, 'the same entry is back');
    assert.equal(app.S.lastActive.id, saved.id, 'and Continue is offered again');
  });
  test('the way back survives an app restart', () => {
    const { app, saved } = resumed();
    app.S = app.hydrate(plain(app.S));
    app.cancelWorkout();
    assert.deepEqual(plain(app.S.history[0]), saved);
  });
  test('starting another workout keeps the saved one', () => {
    const { app, saved } = resumed();
    app.startWorkout(app.S.templates[1].id);
    assert.ok(app.S.history.some(h => h.id === saved.id));
    assert.equal(app.S.active.tplId, app.S.templates[1].id);
  });
  test('finishing again saves one workout, not two', () => {
    const { app, tpl } = resumed();
    app.finishWorkout(true);
    assert.equal(app.S.history.filter(h => h.tplId === tpl.id).length, 1);
    assert.ok(!app.S.lastActive.act.resumed, 'the resume snapshot does not nest the old one');
  });
  test('unticking every set and finishing does not lose the saved workout', () => {
    const { app, saved } = resumed();
    for (const ex of app.S.active.exercises) ex.sets.forEach(s => { s.done = false; });
    app.finishWorkout(true); /* nothing logged: "discard?" - the stub answers yes */
    assert.ok(app.S.history.some(h => h.id === saved.id));
  });
  test('the prompt says the saved workout goes back', () => {
    const { app } = resumed();
    app.__askAnswer = false;
    app.cancelWorkout();
    assert.equal(app.__asks[app.__asks.length - 1], app.T.woCancelResumed);
  });
});

describe('the main program and the deload', () => {
  const withHome = app => {
    icons(app);
    vm.runInContext(fs.readFileSync(new URL('../js/home.js', import.meta.url), 'utf8'), app, { filename: 'js/home.js' });
    return app;
  };
  /* nine weekly Upper A sessions: the calendar backstop has something to say */
  const nineWeeks = app => {
    const tpl = app.S.templates.find(tp => tp.folderId === app.S.folders.find(f => !f.free).id);
    app.S.history = [7, 14, 21, 28, 35, 42, 49, 56, 63].map(d => /* newest first, like the app keeps it */ workout(d, [exEntry('bench-press', [set(100, 5)])], { tplId: tpl.id, name: tpl.name }));
    app.S.dlaSnooze = 0; app.S.dlEvery = 0; app.S.deloads = [];
  };
  test('with every program archived, no deload card or button offers what it cannot do', () => {
    const app = withHome(makeApp());
    nineWeeks(app);
    assert.ok(app.htmlHome().includes(app.T.dlaTitle), 'the advisor speaks while the program is in use');
    app.S.folders.forEach(f => { f.arch = true; });
    const html = app.htmlHome();
    assert.ok(!html.includes(app.T.dlaTitle), 'no advisor card');
    assert.ok(!html.includes("startDeload()"), 'nothing that starts a deload');
  });
  test('the same with a calendar reminder set', () => {
    const app = withHome(makeApp());
    nineWeeks(app);
    app.S.dlEvery = 6;
    app.S.folders.forEach(f => { f.arch = true; });
    assert.ok(!app.htmlHome().includes('startDeload()'));
  });
  test('a program with no workouts in it is never the main one', () => {
    const app = makeApp();
    const ul = app.S.folders.find(f => !f.free);
    app.S.folders.push({ id: 'fP', name: 'PPL', open: true, pinned: true });
    app.S.templates.push({ id: 'tP', name: 'Push', folderId: 'fP', ex: [{ k: 'bench-press', s: 3, r: '5' }] });
    app.S.mainFolder = ul.id;
    app.S.templates = app.S.templates.filter(tp => tp.folderId !== ul.id);
    assert.equal(app.mainFolderId(), 'fP');
  });
  test('restoring or pinning a program never moves the main role', () => {
    const app = makeApp();
    const ul = app.S.folders.find(f => !f.free);
    app.S.folders.unshift({ id: 'fOld', name: 'Old block', open: true, pinned: true, arch: true });
    app.S.templates.push({ id: 'tOld', name: 'Old A', folderId: 'fOld', ex: [{ k: 'bench-press', s: 3, r: '5' }] });
    assert.equal(app.mainFolderId(), ul.id);
    app.restoreFolder('fOld');
    assert.equal(app.mainFolderId(), ul.id, 'the restored program sits first, but the star stays');
    ul.pinned = false; app.S.folders.find(f => f.id === 'fOld').pinned = false;
    app.S.mainFolder = null;
    app.togglePin('fOld');
    const before = app.mainFolderId();
    app.togglePin(ul.id);
    assert.equal(app.mainFolderId(), before, 'pinning another program leaves the star');
  });
  test('new and imported programs start pinned', () => {
    const app = makeApp();
    app.addFolder();
    assert.equal(app.S.folders[app.S.folders.length - 1].pinned, true);
    const code = app.encodeShare({ t: 'folder', name: 'Shared', tpls: [{ name: 'A', ex: [{ k: 'bench-press', s: 3, r: '5' }] }] });
    app.document.querySelector = sel => sel === '#import-code' ? { value: code } : null;
    app.doImport();
    assert.equal(app.S.folders.find(f => f.name === 'Shared').pinned, true);
  });
  test('the deload sheet mentions the star only when Home shows one', () => {
    const app = withModal(icons(makeApp())); /* seed: Upper / Lower + the free Abs split */
    app.startDeload();
    assert.ok(!app.__modal.includes(app.T.dlmScopeStar), 'one rotation program: no star to move');
  });
  test('a deload never waits on a workout with nothing in it', () => {
    const app = makeApp();
    const ul = app.S.folders.find(f => !f.free);
    app.S.templates.push({ id: 'tEmpty', name: 'Empty', folderId: ul.id, ex: [] });
    app.V.dlm = { pct: 0.6, vol: 1 };
    app.confirmDeload();
    assert.ok(!app.S.deloads[0].tpls.includes('tEmpty'));
  });
  test('Undo on deleting the last workout a deload waits on reopens the deload', () => {
    const app = makeApp();
    app.undoToast = (m, r) => { app.__undo = r; };
    const ul = app.S.folders.find(f => !f.free);
    const tpls = app.S.templates.filter(tp => tp.folderId === ul.id);
    app.S.deloads = [{ s: Date.now() - 864e5, e: 0, tpls: tpls.map(t => t.id), done: tpls.slice(1).map(t => t.id), pct: 0.6, vol: 1 }];
    app.delTpl(tpls[0].id);
    assert.equal(app.dlActive(), null, 'nothing left: the cycle closes');
    app.__undo();
    assert.ok(app.dlActive(), 'Undo brings the workout and the open cycle back');
  });
  test('the calendar reminder counts from the end of the last break, not from the first workout ever', () => {
    const app = withHome(makeApp());
    const tpl = app.S.templates.find(tp => tp.folderId === app.S.folders.find(f => !f.free).id);
    /* 20 weeks of training a year ago, a long break, back two days ago */
    app.S.history = [workout(2, [exEntry('bench-press', [set(80, 5)])], { tplId: tpl.id, name: tpl.name }),
      ...Array.from({ length: 20 }, (_, i) => workout(250 + i * 7, [exEntry('bench-press', [set(100, 5)])], { tplId: tpl.id, name: tpl.name }))];
    app.S.dlEvery = 6; app.S.dlSnooze = 0; app.S.deloads = [];
    assert.ok(!app.htmlHome().includes(app.T.dlRemindTitle), 'two days back is not six weeks of hard training');
  });
});

describe('cloud sync between devices', () => {
  const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
  const sessions = (n, from = 1) => Array.from({ length: n }, (_, i) => workout(from + i, [exEntry('bench-press', [set(100, 5)])]));
  const toasts = app => { vm.runInContext('__toasts = []; toast = m => __toasts.push(m);', app); return app; };
  const synced = async (files) => {
    const app = toasts(makeApp());
    const gh = fakeGitHub(app, files ? { files } : undefined);
    return { app, gh };
  };
  test('a phone whose cloud copy was changed by another device asks instead of overwriting it', async () => {
    const { app: phone, gh } = await synced();
    phone.S.history = sessions(3, 10);
    phone.scheduleCloudSync(); await phone.cloudSync(); await settle();
    assert.equal(gh.read('backup.json').s.history.length, 3);
    /* the laptop restores that backup, logs a workout and pushes it */
    const { app: laptop } = await synced(gh.files);
    await laptop.ghRestore(true); await settle();
    laptop.S.history.unshift(workout(1, [exEntry('back-squat', [set(140, 5)])]));
    laptop.scheduleCloudSync(); await laptop.cloudSync(); await settle();
    assert.equal(gh.read('backup.json').s.history.length, 4, 'the laptop workout reached the cloud');
    /* the phone, still on its old picture, logs something and syncs */
    phone.S.weights.unshift({ id: 'w1', date: iso(0), kg: 80 });
    phone.__askAnswer = false; /* not now */
    phone.scheduleCloudSync(); await phone.cloudSync(); await settle();
    assert.equal(gh.read('backup.json').s.history.length, 4, 'the laptop workout is still in the cloud');
    assert.ok(phone.__asks.some(q => q === phone.T.ghChanged), 'the phone asked');
    assert.equal(phone.S.ghDirty, 1, 'and still owes its change');
    /* Restore: the laptop workout comes here, the phone entry stays, and both reach the cloud */
    phone.__askAnswer = true;
    await phone.ghRestore(); await settle();
    assert.equal(phone.S.history.length, 4);
    assert.ok(phone.S.weights.some(w => w.id === 'w1'), 'the phone entry stayed');
    await new Promise(r => setTimeout(r, 4100)); await settle(60);
    assert.ok(gh.read('backup.json').s.weights.some(w => w.id === 'w1'), 'and reached the cloud');
    assert.equal(gh.read('backup.json').s.history.length, 4);
    phone.__stopTimers(); laptop.__stopTimers();
  });
  test('restoring keeps the workouts only this phone has, and says so first', async () => {
    const { app: phone, gh } = await synced();
    phone.S.history = sessions(3, 10);
    phone.scheduleCloudSync(); await phone.cloudSync(); await settle();
    const { app: fresh } = await synced(gh.files);
    fresh.S.history = [workout(0, [exEntry('back-squat', [set(140, 5)])])]; /* logged before connecting */
    await fresh.ghRestore(); await settle();
    const q = fresh.__asks[fresh.__asks.length - 1];
    assert.ok(q.includes(fresh.t('restoreKeeps', { n: 1 })), 'the question names the workout that stays');
    assert.ok(/20\d\d/.test(q), 'dates carry the year');
    assert.equal(fresh.S.history.length, 4, 'three from the cloud, one kept');
    await settle(); fresh.__stopTimers(); phone.__stopTimers();
  });
  test('a refused token is named, not left as "pending"', async () => {
    const { app } = await synced();
    app.S.history = sessions(2);
    app.S.ghLast = Date.now() - 864e5;
    app.S.ghToken = 'expired';
    app.scheduleCloudSync(); await app.cloudSync(); await settle();
    assert.equal(app.V.gh, 'auth');
    assert.ok(app.__toasts.includes(app.T.ghAuthToast));
    assert.ok(app.syncPillHtml().includes(app.T.syncAuth));
    app.__stopTimers();
  });
  test('the backup is compact, and its sha is read in a way that works past 1 MB', async () => {
    const { app, gh } = await synced();
    app.S.history = sessions(2);
    app.scheduleCloudSync(); await app.cloudSync(); await settle();
    assert.ok(!gh.files.get('backup.json').text.includes('\n'), 'one line of JSON, half the size');
    assert.equal(gh.lastGetInit.headers.Accept, 'application/vnd.github.object+json');
    app.__stopTimers();
  });
  test('a restore during a push still leaves the cloud matching the device', async () => {
    const { app: phone, gh } = await synced();
    phone.S.history = sessions(2);
    phone.scheduleCloudSync(); await phone.cloudSync(); await settle();
    const big = { t: 'bak', s: { ...plain(phone.bakPayload().s), history: plain(sessions(5, 20)) } };
    phone.S.history.unshift(workout(0, [exEntry('bench-press', [set(100, 5)])]));
    phone.scheduleCloudSync();
    const release = gh.hold();
    const inflight = phone.cloudSync();
    await settle();
    phone.applyBak(big, true);
    release(); await inflight; await settle(60);
    await new Promise(r => setTimeout(r, 1700)); await settle(60);
    assert.equal(gh.read('backup.json').s.history.length, phone.S.history.length);
    phone.__stopTimers();
  });
});

describe('backup codes', () => {
  test('a code survives a line break or spaces picked up on the way', () => {
    const app = makeApp();
    const code = app.encodeShare({ t: 'tpl', name: 'X', ex: [] });
    const broken = code.slice(0, 20) + '\n  ' + code.slice(20, 40) + ' ' + code.slice(40);
    assert.deepEqual(plain(app.decodeShare(broken)), { t: 'tpl', name: 'X', ex: [] });
  });
  test('a restore never regroups loose workouts into a new program', () => {
    const app = makeApp();
    assert.equal(app.bakPayload().s.mig13, true);
  });
});

describe('every edit reaches the cloud copy', () => {
  const connected = () => {
    const app = makeApp();
    fakeGitHub(app);
    vm.runInContext('renderTopbar = () => {};', app);
    app.S.ghDirty = 0;
    return app;
  };
  const dirtyAfter = (name, fn) => test(name, () => {
    const app = connected();
    fn(app);
    assert.equal(app.S.ghDirty, 1);
    app.__stopTimers();
  });
  dirtyAfter('renaming a program', app => app.renameFolder(app.S.folders[0].id, 'Strength'));
  dirtyAfter('deleting a program', app => { app.undoToast = () => {}; app.delFolder(app.S.folders[0].id); });
  dirtyAfter('turning a program into a free pick', app => app.setFolderFree(app.S.folders[0].id, 1));
  dirtyAfter('starring the main program', app => app.setMainFolder(app.S.folders[0].id));
  dirtyAfter('switching units', app => app.setUnit('lb'));
  dirtyAfter('leaving the workout editor by the tab bar', app => {
    vm.runInContext(fs.readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8').replace(/^function (render|renderTopbar|renderTabbar|ask)\(/gm, 'function __unused_$1('), app);
    const screen = { classList: { remove() {}, add() {} }, offsetWidth: 0 };
    app.document.querySelector = sel => sel === '#screen' ? screen : null;
    app.scrollTo = () => {};
    app.V.screen = 'tpledit';
    app.go('history');
  });
  dirtyAfter('creating an exercise', app => {
    const els = { '#cx-name': { value: 'Pogo Hops' }, '#cx-group': { value: 'quads' }, '#cx-mode .seg.on': null };
    app.document.querySelector = sel => els[sel] || null;
    app.saveCustomEx();
  });
  test('Home says when the cloud backup has not gone through for days', () => {
    const app = connected();
    icons(app);
    vm.runInContext(fs.readFileSync(new URL('../js/home.js', import.meta.url), 'utf8'), app, { filename: 'js/home.js' });
    app.S.ghDirty = 1; app.S.ghLast = Date.now() - 5 * 864e5;
    assert.ok(app.htmlHome().includes(app.t('ghStale', { d: app.fmtDate(new Date(app.S.ghLast).toISOString()) })));
    app.S.ghLast = Date.now() - 3600e3;
    assert.ok(!app.htmlHome().includes('ghStaleFix') && !app.htmlHome().includes(app.T.ghStaleFix));
    app.__stopTimers();
  });
});

describe('the live workout, set by set', () => {
  const fresh = () => finishable(makeApp());
  const tplWith = (app, ex, extra) => {
    const tp = { id: 'tX', name: 'Test day', folderId: app.S.folders.find(f => !f.free).id, ex, ...extra };
    app.S.templates.push(tp);
    return tp;
  };
  test('a lift in two slots ghosts each slot from its own last numbers', () => {
    const app = fresh();
    const tp = tplWith(app, [{ id: 's1', k: 'bench-press', s: 2, r: '5' }, { id: 's2', k: 'bench-press', s: 3, r: '10' }]);
    app.startWorkout(tp.id);
    const [top, back] = app.S.active.exercises;
    top.sets.forEach(s => { s.w = '100'; s.r = '5'; s.done = true; });
    back.sets.forEach(s => { s.w = '80'; s.r = '10'; s.done = true; });
    app.finishWorkout(true);
    app.startWorkout(tp.id, true);
    const [t2, b2] = app.S.active.exercises;
    assert.equal(t2.last.sets[0].weight, 100);
    assert.equal(b2.last.sets[0].weight, 80, 'the back-off slot remembers the back-off');
    assert.equal(b2.last.sets.length, 3);
  });
  test('an old entry without slot ids still finds the second slot by order', () => {
    const app = fresh();
    const tp = tplWith(app, [{ id: 's1', k: 'bench-press', s: 1, r: '5' }, { id: 's2', k: 'bench-press', s: 1, r: '10' }]);
    app.S.history = [workout(2, [exEntry('bench-press', [set(100, 5)]), exEntry('bench-press', [set(80, 10)])], { tplId: tp.id, name: tp.name })];
    app.startWorkout(tp.id);
    assert.equal(app.S.active.exercises[1].last.sets[0].weight, 80);
  });
  test('a deload pass and a comeback scale the whole load: sled and both dumbbells included', () => {
    const app = fresh();
    app.S.deloads = [{ s: Date.now() - 864e5, e: 0, tpls: ['tX'], done: [], pct: 0.6, vol: 1 }];
    const tp = tplWith(app, [{ id: 's1', k: 'leg-press', s: 1, r: '10', base: 50 }, { id: 's2', k: 'incline-db-press', s: 1, r: '10', x2: true }]);
    app.S.history = [workout(3, [exEntry('leg-press', [set(100, 10)], { mb: 50 }), exEntry('incline-db-press', [set(18, 10)], { x2: 1 })], { tplId: tp.id, name: tp.name })];
    app.startWorkout(tp.id);
    const [lp, db] = app.S.active.exercises;
    const sug = ex => app.sugW(ex, false, app.ghostW(ex, app.ghostFor(ex, 0)));
    assert.equal(sug(lp), 40, '60% of 150 is 90: the sled is 50, so 40 goes on');
    assert.ok(sug(db) <= 11 && sug(db) >= 10, 'about 60% of 36 kg in two hands, per hand: ' + sug(db));
  });
  test('a deload pass keeps its chosen weights even when the deload is ended mid-session', () => {
    const app = fresh();
    const tpl = app.S.templates[0];
    app.S.deloads = [{ s: Date.now() - 864e5, e: 0, tpls: [tpl.id], done: [], pct: 1, vol: 0.5 }];
    app.S.history = [workout(3, [exEntry(tpl.ex[0].k, [set(100, 5)])], { tplId: tpl.id, name: tpl.name })];
    app.startWorkout(tpl.id);
    const ex = app.S.active.exercises[0];
    const before = app.sugW(ex, false, 100);
    app.S.deloads[0].e = Date.now(); /* ended early */
    assert.equal(app.sugW(ex, false, 100), before, 'still the same-weight, half-sets pass');
  });
  test('a superset flag left on the last slot never links what is added later', () => {
    const app = fresh();
    const tp = tplWith(app, [{ id: 's1', k: 'preacher-curl', s: 2, r: '10', ss: true }]);
    app.startWorkout(tp.id);
    assert.ok(!app.S.active.exercises[0].ss, 'the lone last slot starts unlinked');
  });
  test('removing the last exercise of a superset unlinks the one before it', () => {
    const app = fresh();
    app.undoToast = (m, r) => { app.__undo = r; };
    const tp = tplWith(app, [{ id: 's1', k: 'bench-press', s: 1, r: '5', ss: true }, { id: 's2', k: 'barbell-row', s: 1, r: '8' }, { id: 's3', k: 'lateral-raise', s: 1, r: '12' }]);
    app.startWorkout(tp.id);
    app.removeWorkoutEx(1);
    assert.ok(!app.S.active.exercises[0].ss, 'bench is not now supersetted with the raises');
    app.__undo();
    assert.ok(app.S.active.exercises[0].ss, 'Undo links it back');
  });
  test('deleting or moving template slots leaves no hidden superset flag on the last slot', () => {
    const app = fresh();
    app.undoToast = () => {};
    const tp = tplWith(app, [{ id: 's1', k: 'bench-press', s: 1, r: '5', ss: true }, { id: 's2', k: 'barbell-row', s: 1, r: '8' }]);
    app.delTplEx(tp.id, 1);
    assert.ok(!tp.ex[tp.ex.length - 1].ss);
    tp.ex.push({ id: 's3', k: 'lateral-raise', s: 1, r: '12' });
    tp.ex[0].ss = true;
    app.moveTplEx(tp.id, 0, 1);
    assert.ok(!tp.ex[tp.ex.length - 1].ss);
  });
  test('the wave base for a dumbbell pair is a per-hand weight', () => {
    const app = fresh();
    app.S.history = [3, 2, 1].map(d => workout(d, [exEntry('incline-db-press', [set(30, 8), set(30, 8)], { x2: 1 })]));
    const base = app.waveRecommend('incline-db-press');
    assert.ok(base > 25 && base < 35, 'about the 30 kg per hand lifted, got ' + base);
  });
  test('after a level-up the old rung does not come back as a suggestion, and a shared-key rung ghosts its own level', () => {
    const app = fresh();
    const lv = (k, s, r, n) => Object.assign({ k, s, r }, n ? { n } : {});
    const tp = tplWith(app, [
      { id: 's1', lvls: [lv('captains-chair-knee-raise', 3, '8-15'), lv('captains-chair-leg-raise', 3, '8-12')], lvl: 1, lvlN: 0, k: 'captains-chair-leg-raise', s: 3, r: '8-12' },
      { id: 's2', lvls: [lv('hollow-hold', 3, '20-30', 'Hollow Hold (tuck)'), lv('hollow-hold', 3, '20-30', 'Hollow Hold (one leg)')], lvl: 1, lvlN: 0, k: 'hollow-hold', s: 3, r: '20-30', n: 'Hollow Hold (one leg)' }
    ]);
    /* the last session was still on the old rungs; the finish moved both slots up */
    app.S.history = [
      workout(2, [exEntry('captains-chair-knee-raise', [set(0, 15)], { name: 'Knee raise' }), exEntry('hollow-hold', [set(0, 30)], { name: 'Hollow Hold (tuck)' })], { tplId: tp.id, name: tp.name }),
      workout(9, [exEntry('hollow-hold', [set(0, 22)], { name: 'Hollow Hold (one leg)' })], { tplId: tp.id, name: tp.name })
    ];
    app.startWorkout(tp.id);
    const exs = app.S.active.exercises;
    assert.ok(!exs.some(e => e.ghost && e.k === 'captains-chair-knee-raise'), 'no knee-raise suggestion card');
    assert.equal(exs[1].last.sets[0].reps, 22, 'the one-leg hold is judged against the one-leg hold');
  });
  test('the plate calculator opens on the weight the set suggests', () => {
    const app = withModal(fresh());
    const tpl = app.S.templates[0];
    app.S.deloads = [{ s: Date.now() - 864e5, e: 0, tpls: [tpl.id], done: [], pct: 0.6, vol: 1 }];
    app.S.history = [workout(3, [exEntry(tpl.ex[0].k, [set(100, 5)])], { tplId: tpl.id, name: tpl.name })];
    app.startWorkout(tpl.id);
    app.openPlates(0);
    assert.match(app.__modal, /id="pl-w"[^>]*value="60"/, 'the deload weight, not the 100 of last time');
  });
  test('an exercise moves up once, on its first set - not again for an extra set on an alternative', () => {
    const app = fresh();
    const tp = tplWith(app, [{ id: 's1', k: 'barbell-row', s: 2, r: '8' }, { id: 's2', k: 'bench-press', s: 2, r: '5', alts: ['db-bench-press'] }]);
    app.startWorkout(tp.id);
    const log = (xi, si) => { const ex = app.S.active.exercises[xi]; ex.sets[si].w = '60'; ex.sets[si].r = '5'; app.toggleSet(xi, si); };
    log(1, 0);
    assert.equal(app.S.active.exercises[0].baseK, 'bench-press', 'the first set floats bench to the top');
    log(1, 0);
    const order = app.S.active.exercises.map(e => e.baseK).join(',');
    app.swapExercise(0, 'db-bench-press');
    log(0, 0);
    assert.equal(app.S.active.exercises.map(e => e.baseK).join(','), order, 'the started slot stays where it is');
  });
  test('wave weights typed in lb come back exactly as typed', () => {
    const app = fresh();
    app.S.unit = 'lb';
    app.document.querySelector = sel => sel === '#wave-base' ? { value: '230' } : null;
    app.V.waveStep = app.waveSteps()[1];
    app.saveWave('bench-press');
    const wv = app.S.waves['bench-press'];
    const shown = [0, 1, 2, 3].map(i => app.fmtW(app.kg2u(app.waveTarget({ ...wv, idx: i }).w)));
    assert.deepEqual(shown, ['230', '235', '240', '230']);
  });
  test('taking undone warm-ups away keeps the rest clock running', () => {
    const app = fresh();
    app.startWorkout(app.S.templates[0].id);
    const ex = app.S.active.exercises[0];
    ex.sets.unshift({ w: '20', r: '10', warm: true, drop: false, fail: false, done: true, cls: '' },
                    { w: '60', r: '5', warm: true, drop: false, fail: false, done: false, cls: '' });
    app.S.active.rest = { at: Date.now(), key: '0-0' };
    app.autoWarmup(0);
    assert.ok(app.S.active.rest, 'the clock that was running still runs');
  });
  test('a lift logged twice in one session lists one PR, the better one', () => {
    const app = fresh();
    let prs = null;
    app.showSummary = (d, v, n, p) => { prs = p; };
    app.S.history = [workout(5, [exEntry('bench-press', [set(100, 5)])])];
    const tp = tplWith(app, [{ id: 's1', k: 'bench-press', s: 1, r: '5' }, { id: 's2', k: 'bench-press', s: 1, r: '5' }]);
    app.startWorkout(tp.id);
    const [a, b] = app.S.active.exercises;
    a.sets[0].w = '105'; a.sets[0].r = '3'; a.sets[0].done = true;
    b.sets[0].w = '102.5'; b.sets[0].r = '5'; b.sets[0].done = true;
    app.finishWorkout(true);
    assert.equal(prs.length, 1);
  });
  test('last session with warm-ups only is no reference for the work sets', () => {
    const app = fresh();
    const tpl = app.S.templates[0];
    const k = tpl.ex[0].k;
    app.S.history = [workout(2, [exEntry(k, [set(20, 10, { warm: true })])], { tplId: tpl.id, name: tpl.name }),
                     workout(9, [exEntry(k, [set(100, 5)])], { tplId: tpl.id, name: tpl.name })];
    app.startWorkout(tpl.id);
    assert.equal(app.S.active.exercises[0].last.sets[0].weight, 100);
  });
  test('the minus on target sets takes a work set, not a drop set', () => {
    const app = fresh();
    app.startWorkout(app.S.templates[0].id);
    const ex = app.S.active.exercises[0];
    const n = ex.sets.length;
    ex.sets.push({ w: '', r: '', warm: false, drop: true, fail: false, done: false, cls: '' });
    app.wtSets(0, -1);
    assert.equal(ex.sets.filter(s => s.drop).length, 1, 'the drop row stays');
    assert.equal(ex.sets.filter(s => !s.drop && !s.warm).length, n - 1);
  });
  test('the progress line ignores max attempts nobody needed', () => {
    const app = fresh();
    app.S.active = { tplId: null, name: 'Max test', startedAt: iso(0), rest: null, dl: 0, exercises: [] };
    const mx = app.buildMaxEx('bench-press', null);
    app.S.active.exercises.push(mx);
    const first = mx.sets.findIndex(x => !x.warm);
    mx.sets[first].w = '100'; mx.sets[first].r = '0'; mx.sets[first].fail = true; mx.sets[first].done = true;
    assert.equal(app.woProgress(), 1, 'one attempt made or missed is a finished test');
  });
});

describe('records, charts and progress numbers', () => {
  /* two programs, each with a workout called Upper A that benches */
  const twoUpperA = () => {
    const app = makeApp();
    app.S.folders = [{ id: 'fO', name: 'Old block', pinned: true, arch: true }, { id: 'fN', name: 'New block', pinned: true }];
    app.S.templates = [
      { id: 'tO', name: 'Upper A', folderId: 'fO', ex: [{ id: 'a', k: 'bench-press', s: 3, r: '5' }] },
      { id: 'tN', name: 'Upper A', folderId: 'fN', ex: [{ id: 'b', k: 'bench-press', s: 3, r: '5' }] }
    ];
    app.S.history = [
      workout(1, [exEntry('bench-press', [set(90, 5)])], { tplId: 'tN', name: 'Upper A' }),
      workout(4, [exEntry('bench-press', [set(92.5, 5)])], { tplId: 'tN', name: 'Upper A' }),
      workout(30, [exEntry('bench-press', [set(110, 5)])], { tplId: 'tO', name: 'Upper A' }),
      workout(37, [exEntry('bench-press', [set(107.5, 5)])], { tplId: 'tO', name: 'Upper A' })
    ];
    return app;
  };
  test('a lift opened from one workout counts only that workout, whatever other workouts are called', () => {
    const app = twoUpperA();
    const st = app.exStats('bench-press', 'Bench Press', 'id:tN');
    assert.equal(st.sessions, 2);
    assert.equal(st.best, 92.5, 'not the archived program record');
    app.S.templates[1].name = 'Push';
    assert.equal(app.exStats('bench-press', 'Bench Press', 'id:tN').sessions, 2, 'a rename does not empty it');
  });
  test('two workouts with one name are told apart by their program on the filter chips', () => {
    const app = twoUpperA();
    const labels = app.exFilterOptions('bench-press', 'Bench Press').map(o => o.label);
    assert.deepEqual([...labels].sort(), ['Upper A · New block', 'Upper A · Old block']);
  });
  test('a session whose workout was deleted belongs to its namesake only when there is one', () => {
    const app = twoUpperA();
    app.S.history.push(workout(60, [exEntry('bench-press', [set(100, 5)])], { tplId: 'gone', name: 'Upper A' }));
    assert.equal(app.tplSessions('tN').length, 2, 'two live Upper As: the orphan is nobody\'s');
    app.S.templates[0].name = 'Upper B';
    assert.equal(app.tplSessions('tN').length, 3, 'one Upper A left: it inherits the orphan');
    assert.equal(app.tplSessions('tO').length, 2, 'and the renamed one keeps its own');
  });
  test('a lift twice in one session is one session - and its first session sets no PR against itself', () => {
    const app = makeApp();
    app.S.history = [workout(1, [exEntry('bench-press', [set(100, 5)]), exEntry('bench-press', [set(80, 10)])])];
    assert.equal(app.exStats('bench-press', 'Bench Press').sessions, 1);
    assert.equal(app.trackSeries('bench-press').length, 1);
    assert.equal(app.trackSeries('bench-press')[0].v, 100, 'the top set, not the back-off');
    assert.equal(app.prEvents().length, 0);
  });
  test('the volume chart adds a lift\'s two slots into one point', () => {
    const app = makeApp();
    app.S.history = [workout(1, [exEntry('bench-press', [set(100, 5)]), exEntry('bench-press', [set(80, 10)])])];
    app.chartSVG('bench-press', 'Bench Press', null, 'vol');
    assert.deepEqual([...app.__chartData.map(p => p.w)], [1300]);
  });
  test('per week counts the gaps between sessions, not the sessions over the gaps', () => {
    const app = makeApp();
    const f = app.S.folders.find(x => !x.free);
    const tp = app.S.templates.find(x => x.folderId === f.id);
    app.S.history = [1, 8, 15, 22].map(d => workout(d, [exEntry('bench-press', [set(100, 5)])], { tplId: tp.id, name: tp.name }));
    const st = app.folderProgStats(f.id);
    assert.equal(st.perWeek, 1);
    assert.equal(st.weeks, 4);
  });
  test('rep records never contradict themselves: a heavier set for more reps covers fewer reps too', () => {
    const app = makeApp();
    app.S.history = [workout(2, [exEntry('bench-press', [set(82.5, 10)])]), workout(9, [exEntry('bench-press', [set(80, 8), set(100, 5)])])];
    const rows = app.repMaxRows('bench-press', 'bench press').map(r => r.r + 'x' + r.w);
    assert.deepEqual([...rows], ['5x100', '10x82.5']);
    app.S.history.unshift(workout(0, [exEntry('bench-press', [set(82.5, 8)])]));
    assert.ok(!app.prEvents().some(e => e.r === 8), '82.5 x 8 after 82.5 x 10 is no 8-rep record');
  });
  test('a heavier body weight alone is no record on a bodyweight lift', () => {
    const app = makeApp();
    app.S.history = [workout(1, [exEntry('chest-dip', [set(50, 8)], { bw: 77 })]), workout(8, [exEntry('chest-dip', [set(50, 8)], { bw: 75 })])];
    assert.equal(app.prEvents().length, 0);
    app.S.history.unshift(workout(0, [exEntry('chest-dip', [set(52.5, 8)], { bw: 75 })]));
    assert.equal(app.prEvents().length, 1, 'more weight on the belt is');
  });
  test('the bodyweight best in the list is the most weight ever added', () => {
    const app = makeApp();
    app.S.history = [workout(1, [exEntry('chest-dip', [set(15, 8)], { bw: 86 })]), workout(8, [exEntry('chest-dip', [set(20, 8)], { bw: 79 })])];
    assert.equal(app.exBestTxt('chest-dip', app.exStats('chest-dip', 'Chest Dip')), '+20 kg');
  });
  test('weighted dips logged before any body weight existed stay off the trend', () => {
    const app = makeApp();
    app.S.history = [1, 4, 7, 10, 13, 16].map((d, i) => workout(d, [exEntry('chest-dip', [set(20, 8)], i < 3 ? { bw: 75 } : {})]));
    assert.equal(app.e1rmSeries('chest-dip').length, 3);
  });
  test('ladder rungs that share an exercise are separate lifts for trends and per-workout progress', () => {
    const app = makeApp();
    const tp = app.S.templates.find(t => t.ex.some(e => e.k === 'ab-wheel'));
    const slot = tp.ex.find(e => e.k === 'ab-wheel');
    app.lvlApply(slot, 2); /* now on the third rung */
    const lab = app.exName('ab-wheel', slot.n);
    const older = app.exName('ab-wheel', slot.lvls[1].n);
    app.S.history = [
      workout(1, [exEntry('ab-wheel', [set(0, 6), set(0, 6)], { name: lab, bw: 75 })], { tplId: tp.id, name: tp.name }),
      ...[4, 8, 12, 16].map(d => workout(d, [exEntry('ab-wheel', [set(0, 10), set(0, 10)], { name: older, bw: 75 })], { tplId: tp.id, name: tp.name }))
    ];
    app.S.trackedLifts = ['ab-wheel'];
    assert.notEqual(app.trendFor('ab-wheel'), 'down', 'moving up a rung is not a fall');
    const row = app.tplExRows(tp.id).find(r => r.k === 'ab-wheel');
    assert.equal(row.n, 1, 'progress inside the workout starts over on the new rung');
  });
  test('goals typed in lb come back as typed', () => {
    const app = makeApp();
    app.S.unit = 'lb';
    app.document.querySelector = sel => sel === '#goal-in' ? { value: '245' } : null;
    app.saveGoal('bench-press');
    assert.equal(app.fmtW(app.kg2u(app.S.goals['bench-press'])), '245');
  });
  test('a deload session still counts as the last time the lift was done', () => {
    const app = makeApp();
    app.S.history = [workout(1, [exEntry('bench-press', [set(60, 5)])], { dl: 1 }), workout(9, [exEntry('bench-press', [set(100, 5)])])];
    const st = app.exStats('bench-press', 'Bench Press');
    assert.equal(st.sessions, 2);
    assert.equal(st.lastDate, app.S.history[0].date);
    assert.equal(st.best, 100, 'but sets no record');
  });
  test('a goal below the data is still drawn inside the chart', () => {
    const app = makeApp();
    const svg = app.lineChartSVG([{ d: iso(9), w: 110 }, { d: iso(5), w: 120 }, { d: iso(1), w: 130 }], 'kg', 'kg', 100);
    const y = +svg.match(/<line x1="[^"]+" y1="([^"]+)"[^>]*stroke-dasharray/)[1];
    assert.ok(y > 0 && y < 210, 'goal line at y=' + y);
  });
  test('assisted sets never make volume negative', () => {
    const app = makeApp();
    assert.equal(app.woVolume([exEntry('pull-up', [set(-30, 8), set(-30, 8)])]), 0);
  });
  test('muscle balance does not count a missed max attempt', () => {
    const app = makeApp();
    app.S.history = [workout(0, [exEntry('bench-press', [set(140, 0), set(130, 1)], { max: 1 })])];
    const html = app.muscleBalanceHtml();
    assert.match(html, /<span class="mb-val">1<\/span>/);
  });
  test('a search with no match says so and still offers to create the exercise', () => {
    const app = makeApp();
    const box = { innerHTML: '' };
    app.document.querySelector = sel => sel === '#ex-list' ? box : null;
    app.S.history = [workout(1, [exEntry('bench-press', [set(100, 5)])])];
    app.V.exG = 'mine'; app.V.exQ = 'zzz';
    app.renderExList();
    assert.ok(box.innerHTML.includes(app.T.exNoMatch));
    assert.ok(box.innerHTML.includes('openCustomExForm()'));
  });
  test('a custom exercise with a made-up muscle group or equipment is repaired on load', () => {
    const app = makeApp();
    const s = plain(app.S);
    s.customEx = [{ id: 'custom-x', n: 'X', g: '<img src=x>', e: 'rocket' }];
    const h = app.hydrate(s);
    assert.equal(h.customEx[0].g, 'other');
    assert.equal(h.customEx[0].e, 'other');
  });
  test('big numbers on the chart axis are whole, so they fit', () => {
    const app = makeApp();
    const svg = app.lineChartSVG([{ d: iso(9), w: 12950.4 }, { d: iso(1), w: 13011.3 }], 'kg', 'kg', 0);
    const ys = [...svg.matchAll(/<text x="38" y="[^"]+" fill="var\(--dim\)" font-size="11" text-anchor="end">([^<]+)</g)].map(m => m[1]);
    assert.ok(ys.length && ys.every(v => !v.includes('.')), ys.join(' '));
  });
});

describe('history, body weight and plates', () => {
  test('the deload divider counts rounds of the program it rested, not a free Abs day', () => {
    const app = makeApp();
    const dS = Date.now() - 10 * 864e5;
    app.S.deloads = [{ s: dS, e: Date.now() - 3 * 864e5, tpls: ['tA', 'tB'], done: [] }];
    app.S.history = [
      ...[12, 16, 20, 24].map(d => workout(d, [exEntry('bench-press', [set(100, 5)])], { tplId: 'tA', name: 'Upper' })),
      ...[13, 17, 21, 25].map(d => workout(d, [exEntry('squat', [set(120, 5)])], { tplId: 'tB', name: 'Lower' })),
      workout(14, [exEntry('cable-crunch', [set(40, 12)])], { tplId: 'tZ', name: 'Abs' })
    ].sort((a, b) => b.date.localeCompare(a.date));
    const html = app.histListHtml(app.S.history.filter(w => !w.arch), 50);
    assert.ok(html.includes(app.t('histDlCycles', { n: 4 })), 'four full rounds');
    assert.ok(!html.includes('× Abs'), 'the free workout is not one of the rounds');
  });
  test('deleting the last set of a workout deletes the workout - and Undo brings it back', () => {
    const app = makeApp();
    vm.runInContext('undoToast = (m, r) => { __undo = r; };', app);
    const w = workout(1, [exEntry('bench-press', [set(100, 5)])]);
    app.S.history = [w];
    app.delHistSet(w.id, 0, 0);
    assert.equal(app.S.history.length, 0);
    assert.equal(typeof app.__undo, 'function', 'an Undo is offered');
    app.__undo();
    assert.equal(app.S.history.length, 1);
    assert.equal(app.S.history[0].exercises[0].sets.length, 1, 'with its set');
  });
  test('the body-weight sheet\'s Undo sits on top of the sheet it came from', () => {
    const app = makeApp();
    vm.runInContext('undoToast = (m, r, over) => { __over = over; };', app);
    app.S.weights = [{ id: 'w1', date: iso(1), kg: 80 }];
    app.delWeightModal('w1');
    assert.equal(app.__over, true);
  });
  test('a body weight typed in lb comes back as typed', () => {
    const app = makeApp();
    app.S.unit = 'lb';
    assert.ok(app.logWeight(180.4));
    assert.equal(app.fmtW(app.kg2u(app.S.weights[0].kg)), '180.4');
  });
  test('the plate maths finds an exact load biggest-first would miss', () => {
    const app = makeApp();
    const r = app.platesFor(30, [20, 15]);
    assert.deepEqual([...r.used], [15, 15]);
    assert.equal(r.rem, 0);
    const s = app.platesFor(41.25, [25, 20, 15, 10, 5, 2.5, 1.25]);
    assert.equal(s.rem, 0);
    assert.equal(s.used.reduce((a, b) => a + b, 0), 41.25);
    assert.deepEqual([...app.platesFor(3, [20]).used], [], 'nothing fits: no plates');
    assert.equal(app.platesFor(3, [20]).rem, 3);
  });
  const plateDom = (app, value) => {
    const out = { innerHTML: '' };
    app.document.querySelector = sel => sel === '#pl-out' ? out : sel === '#pl-w' ? { value } : null;
    return out;
  };
  test('a typo of a billion kilos answers at once, without freezing', () => {
    const app = makeApp();
    const out = plateDom(app, '1000000000');
    const t0 = Date.now();
    app.renderPlates();
    assert.ok(Date.now() - t0 < 200);
    assert.ok(out.innerHTML.includes(app.T.platesBig));
  });
  test('with every plate switched off it says so instead of using plates you do not have', () => {
    const app = makeApp();
    app.S.plates.kg = [];
    const out = plateDom(app, '100');
    app.renderPlates();
    assert.ok(out.innerHTML.includes(app.T.platesNone));
  });
  test('a machine with a base weight loads plates with no bar taken off', () => {
    const app = makeApp();
    app.S.active = { exercises: [{ k: 'leg-press', base: 50, sets: [{ w: '100', r: '10', done: false }] }, { k: 'bench-press', sets: [{ w: '100', r: '5', done: false }] }] };
    app.openPlates(0);
    assert.equal(app.V.plateBar, 0);
    const out = plateDom(app, '100');
    app.renderPlates();
    assert.ok(out.innerHTML.includes('25 + 25'), '50 a side: ' + out.innerHTML);
    app.openPlates(1);
    assert.equal(app.V.plateBar, 20, 'a barbell gets its bar back');
  });
  test('a long archive pages like the list above it', () => {
    const app = makeApp();
    app.S.history = Array.from({ length: 50 }, (_, i) => workout(i + 1, [exEntry('bench-press', [set(100, 5)])], { arch: true }));
    app.V.showArch = true;
    const html = app.histListSection();
    assert.equal(html.split('card histrow').length - 1, 20, 'one page of twenty');
    assert.ok(html.includes(`${app.T.histMore} (30)`), 'and offers the rest');
  });
});

describe('two tabs of the app', () => {
  const boot = () => {
    const app = makeApp();
    app.addEventListener = (type, fn) => { if (type === 'storage') app.__storage = fn; };
    vm.runInContext(fs.readFileSync(new URL('../js/boot.js', import.meta.url), 'utf8'), app, { filename: 'js/boot.js' });
    return app;
  };
  test('a newer save from the other tab replaces this tab\'s copy instead of being overwritten', () => {
    const app = boot();
    assert.equal(typeof app.__storage, 'function', 'the app listens');
    app.S.ts = 1000;
    const other = plain(app.S);
    other.ts = 2000;
    other.history = [workout(0, [exEntry('bench-press', [set(100, 5)])])];
    app.__storage({ key: 'daveedus.v1', newValue: JSON.stringify(other) });
    assert.equal(app.S.history.length, 1);
  });
  test('an older one is ignored', () => {
    const app = boot();
    app.S.ts = 3000;
    const other = plain(app.S);
    other.ts = 2000;
    other.history = [workout(0, [exEntry('bench-press', [set(100, 5)])])];
    app.__storage({ key: 'daveedus.v1', newValue: JSON.stringify(other) });
    assert.equal(app.S.history.length, 0);
    app.__storage({ key: 'dienius.v1', newValue: '{}' });
    assert.equal(app.S.ts, 3000, 'another app on the same site is none of its business');
  });
});

describe('small things that save taps', () => {
  test('a workout done today off-plan reads DONE too, and today\'s plan still stands', () => {
    const app = makeApp();
    app.ACT_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` });
    vm.runInContext(fs.readFileSync(new URL('../js/home.js', import.meta.url), 'utf8'), app, { filename: 'js/home.js' });
    const today = ((new Date().getDay() + 6) % 7) + 1;
    const tpls = app.S.templates.filter(tp => tp.folderId === app.mainFolderId());
    tpls.forEach((tp, i) => { tp.wd = ((today - 1 + i) % 7) + 1; });
    const other = tpls[2];
    app.S.history.unshift(workout(0, [exEntry('bench-press', [set(100, 5)])], { tplId: other.id, name: other.name }));
    const html = app.htmlHome();
    const at = name => { const i = html.indexOf(`<span class="spn">${name}</span>`); return html.slice(i, html.indexOf('</button>', i)); };
    assert.ok(at(other.name).includes(app.T.doneBadge), 'the swapped-in workout is DONE');
    assert.ok(!at(other.name).includes(app.T['wd' + other.wd]), 'with no weekday next to it');
    assert.ok(at(tpls[0].name).includes(app.T.todayBadge), 'the planned one is still TODAY');
  });
  test('the summary offers a way back into a workout finished too early', () => {
    const app = withModal(icons(makeApp()));
    app.confirm = () => true;
    const tpl = app.S.templates[0];
    app.startWorkout(tpl.id);
    logAll(app, 50, 8);
    app.finishWorkout(true);
    assert.ok(app.__modal.includes('continueWorkout()'), 'Continue is on the sheet');
    assert.ok(app.__modal.includes(app.T.homeContinue));
  });
  test('timed holds step by five seconds, reps by one', () => {
    const app = makeApp();
    app.S.active = { exercises: [{ k: 'plank', sets: [] }, { k: 'bench-press', sets: [] }] };
    assert.equal(app.repStep('r-0-0'), 5);
    assert.equal(app.repStep('r-1-0'), 1);
  });
  test('on a new lift the second set takes its cue from the first', () => {
    const app = finishable(makeApp());
    const tpl = app.S.templates[0];
    app.startWorkout(tpl.id);
    const ex = app.S.active.exercises[0];
    assert.equal(ex.last, null, 'never done before');
    ex.sets[0].w = '60'; ex.sets[0].r = '10';
    app.toggleSet(0, 0);
    app.toggleSet(0, 1);
    assert.equal(ex.sets[1].done, true, 'one tap logs it');
    assert.equal(ex.sets[1].w, '60');
    assert.equal(ex.sets[1].r, '10');
    assert.deepEqual(plain(app.carryFor(ex, 2)), { w: 60, r: 10 }, 'and the third offers the same');
  });
  test('a warm-up never borrows a work set\'s weight', () => {
    const app = makeApp();
    const ex = { k: 'bench-press', sets: [{ w: '100', r: '5' }, { w: '', r: '', warm: true }] };
    assert.equal(app.carryFor(ex, 1), null);
  });
  test('swapping to another machine keeps the rest clock running', () => {
    const app = finishable(makeApp());
    const tpl = app.S.templates.find(t => t.ex.some(e => e.alts && e.alts.length));
    app.startWorkout(tpl.id);
    const xi = app.S.active.exercises.findIndex(e => e.alts && e.alts.length);
    const ex = app.S.active.exercises[xi];
    ex.sets[0].w = '40'; ex.sets[0].r = '10';
    app.toggleSet(xi, 0);
    const rest = app.S.active.rest;
    assert.ok(rest, 'resting');
    app.swapExercise(xi, ex.alts[0]);
    assert.equal(app.S.active.rest, rest);
  });
});

describe('a crafted backup code', () => {
  test('cannot smuggle script in through ids or exercise keys', () => {
    const app = makeApp();
    const bad = "x');alert(1);('";
    const s = plain(app.S);
    s.templates[0].id = bad;
    s.templates[0].ex[0].k = bad;
    s.templates[0].ex[1].alts = [bad, 'bench-press'];
    s.folders[0].id = bad;
    s.history = [workout(1, [exEntry(bad, [set(100, 5)]), exEntry('bench-press', [set(100, 5)])], { id: bad, tplId: bad })];
    s.weights = [{ id: bad, date: iso(1), kg: 80 }];
    s.trackedLifts = [bad, 'bench-press'];
    const h = app.hydrate(s);
    /* names may say anything - they are shown as text; ids and keys land in handlers */
    const vals = [...h.trackedLifts];
    const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (['id', 'k', 'tplId', 'baseK'].includes(k) && typeof v === 'string') vals.push(v); else if (k === 'alts' && Array.isArray(v)) vals.push(...v); else walk(v); } };
    walk([h.templates, h.folders, h.history, h.weights]);
    assert.ok(vals.length > 5 && vals.every(v => /^[\w-]*$/.test(v)), vals.join(' '));
    assert.equal(h.history[0].exercises.length, 2, 'the sets themselves are kept');
    assert.equal(h.history[0].exercises[1].k, 'bench-press');
    assert.deepEqual([...h.trackedLifts], ['bench-press']);
    assert.deepEqual([...h.templates[0].ex[0].alts], ['bench-press'], 'the bad slot is gone, its neighbour keeps its good alternative');
  });
  test('while ordinary data passes untouched', () => {
    const app = makeApp();
    app.S.history = [workout(1, [exEntry('bench-press', [set(100, 5)])], { tplId: app.S.templates[0].id })];
    const before = plain(app.S);
    const h = plain(app.hydrate(plain(app.S)));
    assert.deepEqual(h.templates, before.templates);
    assert.deepEqual(h.history, before.history);
    assert.deepEqual(h.folders, before.folders);
  });
});

describe('two devices, one cloud copy (review round)', () => {
  const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
  const sessions = (n, from = 1) => Array.from({ length: n }, (_, i) => workout(from + i, [exEntry('bench-press', [set(100, 5)])]));
  const device = files => { const app = makeApp(); const gh = fakeGitHub(app, files ? { files } : undefined); return { app, gh }; };
  test('a workout deleted on the laptop stays deleted when the phone restores', async () => {
    const { app: phone, gh } = device();
    phone.S.history = sessions(3, 10);
    phone.scheduleCloudSync(); await phone.cloudSync(); await settle();
    const { app: laptop } = device(gh.files);
    await laptop.ghRestore(true); await settle();
    const gone = laptop.S.history[1].id;
    laptop.S.history.splice(1, 1);
    laptop.scheduleCloudSync(); await laptop.cloudSync(); await settle();
    assert.equal(gh.read('backup.json').s.history.length, 2);
    phone.S.history.unshift(workout(0, [exEntry('back-squat', [set(140, 5)])]));
    phone.__askAnswer = true;
    await phone.ghRestore(); await settle();
    const q = phone.__asks[phone.__asks.length - 1];
    assert.ok(q.includes(phone.t('restoreKeeps', { n: 1 })), 'the question counts only the new workout');
    assert.ok(!phone.S.history.some(h => h.id === gone), 'the deleted one did not come back');
    assert.equal(phone.S.history.length, 3, 'two from the cloud, the new one kept');
    phone.__stopTimers(); laptop.__stopTimers();
  });
  test('a push whose reply was lost is still recognised as the phone\'s own', async () => {
    const { app, gh } = device();
    app.S.history = sessions(2);
    app.scheduleCloudSync(); await app.cloudSync(); await settle();
    const real = app.__fetch;
    let dropped = false;
    app.__fetch = async (url, init) => {
      const r = await real(url, init);
      if (!dropped && init && init.method === 'PUT' && String(url).endsWith('/backup.json')) { dropped = true; throw new TypeError('connection lost'); }
      return r;
    };
    app.S.history.unshift(workout(0, [exEntry('bench-press', [set(100, 5)])]));
    app.scheduleCloudSync(); await app.cloudSync(); await settle();
    assert.equal(gh.read('backup.json').s.history.length, 3, 'the commit landed even though the reply did not');
    app.S.weights.unshift({ id: 'w2', date: iso(0), kg: 81 });
    app.scheduleCloudSync(); await app.cloudSync(); await settle();
    assert.ok(!app.__asks.includes(app.T.ghChanged), 'no "another device changed it" about its own push');
    assert.ok(gh.read('backup.json').s.weights.some(w => w.id === 'w2'));
    app.__stopTimers();
  });
  test('reconnecting clears a "token refused" from before', async () => {
    const { app } = device();
    app.V.gh = 'auth';
    app.ghDisconnect();
    assert.notEqual(app.V.gh, 'auth');
  });
});

describe('two tabs of the app (review round)', () => {
  const boot = () => {
    const app = makeApp();
    app.addEventListener = (type, fn) => { if (type === 'storage') app.__storage = fn; };
    vm.runInContext(fs.readFileSync(new URL('../js/boot.js', import.meta.url), 'utf8'), app, { filename: 'js/boot.js' });
    return app;
  };
  test('typing here that is not saved yet wins over the other tab', () => {
    const app = boot();
    app.S.ts = 1000;
    app.S.weights = [{ id: 'mine', date: iso(0), kg: 80 }];
    app.saveSoon();
    const other = plain(app.S); other.ts = Date.now() + 5000; other.weights = [];
    app.__storage({ key: 'daveedus.v1', newValue: JSON.stringify(other) });
    assert.equal(app.S.weights[0].id, 'mine', 'kept here');
    assert.equal(JSON.parse(app.localStorage.getItem('daveedus.v1')).weights[0].id, 'mine', 'and written for the other tab');
    app.__stopTimers();
  });
  test('taking the other tab\'s state turns over the upload checkpoint', () => {
    const app = boot();
    app.S.ts = 1000;
    const before = vm.runInContext('ghSeq', app);
    const other = plain(app.S); other.ts = 2000;
    app.__storage({ key: 'daveedus.v1', newValue: JSON.stringify(other) });
    assert.ok(vm.runInContext('ghSeq', app) > before, 'an upload in flight can no longer mark it synced');
  });
});

describe('the manifest', () => {
  test('keeps the identity the installed app already has, inside its own folder', () => {
    const m = JSON.parse(fs.readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
    /* id resolves against the site ROOT, which another app shares: './' would claim all of it */
    assert.ok(m.id === undefined || m.id === '/daveedus/', 'id: ' + m.id);
  });
});
