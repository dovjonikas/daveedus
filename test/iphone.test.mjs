/* Phone details: a haptic tick under the finger when a set is checked, and a
   first launch that knows the lifter may be moving from another phone.
   iOS has no navigator.vibrate(); since iOS 18 toggling a native switch inside
   a tap gives a system haptic, so the app toggles a hidden one. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { makeApp } from './harness.mjs';

const plain = v => JSON.parse(JSON.stringify(v));
const withBoot = app => {
  app.ACT_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` });
  vm.runInContext(fs.readFileSync(new URL('../js/boot.js', import.meta.url), 'utf8'), app, { filename: 'js/boot.js' });
  vm.runInContext('openModal = h => { __modal = h; };', app);
  return app;
};

describe('haptics', () => {
  test('on by default, and the choice survives a reload and a backup', () => {
    const app = makeApp();
    assert.equal(app.S.haptics, true);
    assert.equal(app.hydrate({ ...plain(app.S), haptics: false }).haptics, false);
    assert.equal(app.hydrate({ ...plain(app.S), haptics: 'yes' }).haptics, true, 'junk falls back to on');
    app.S.haptics = false;
    assert.equal(app.bakPayload().s.haptics, false);
  });
  test('Android and others: vibrate(), and nothing when switched off', () => {
    const app = makeApp();
    const calls = [];
    app.navigator.vibrate = ms => { calls.push(ms); return true; };
    app.haptic();
    assert.equal(calls.length, 1);
    app.S.haptics = false;
    app.haptic();
    assert.equal(calls.length, 1, 'off means off');
  });
  test('iPhone: the real tap lands on a hidden switch - script-made taps no longer tick (iOS 26.5)', () => {
    const app = makeApp();
    app.ACT_ICONS = new Proxy({}, { get: (_, k) => `[${String(k)}]` });
    app.startWorkout(app.S.templates[0].id);
    const html = app.htmlWorkout();
    const btn = html.match(/<button class="checkbtn[^"]*" onclick="([^"]*)">[\s\S]*?<\/button>/);
    assert.ok(btn, 'a check button');
    assert.match(btn[0], /<label class="hap" aria-hidden="true"><input type="checkbox" switch tabindex="-1"[^>]*onchange="toggleSet\(0,0\)"/);
    assert.equal(btn[1], 'if(event.target===this){toggleSet(0,0)}', 'the button itself acts only on a keyboard press');
    app.S.haptics = false;
    const off = app.htmlWorkout();
    assert.ok(!off.includes('class="hap"'), 'haptics off: no switch');
    assert.match(off, /onclick="toggleSet\(0,0\)"/);
  });
  test('no script-made tap: haptic() never clicks anything on iOS', () => {
    const app = makeApp();
    let made = 0;
    app.document.createElement = () => { made++; return { style: {}, setAttribute() {}, appendChild() {}, click() {} }; };
    app.haptic();
    assert.equal(made, 0);
  });
  test('a broken environment never throws', () => {
    const app = makeApp();
    app.document.createElement = () => { throw new Error('nope'); };
    assert.doesNotThrow(() => app.haptic());
  });
});

describe('first launch on a new phone', () => {
  test('the first card offers a way to bring the data back', () => {
    const app = withBoot(makeApp());
    app.openOnboarding();
    assert.ok(app.__modal.includes('obRestore()'));
    app.obRestore();
    assert.ok(app.__modal.includes("openImportModal('bak')"), 'paste a backup code');
    assert.ok(app.__modal.includes('obCloud()'), 'or restore from the GitHub repository');
    assert.ok(app.__modal.includes('renderOb()'), 'and a way back to the tour');
  });
});
