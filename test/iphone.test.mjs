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

describe('the bottom bar stays on the edge', () => {
  /* iOS 26 home-screen app (WebKit bug 301108): edge to edge under the
     translucent status bar, a launch can size the viewport short by the status
     bar's height, and everything fixed to the bottom floats that much above
     the edge - until a page taller than the screen (Exercises) makes iOS give
     the full height back. So the page is never shorter than the screen. */
  const css = fs.readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ruleOf = sel => { const i = css.indexOf(sel); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  test('the installed app\'s page is at least as tall as the screen', () => {
    const m = css.match(/@media \(display-mode: standalone\)\{([\s\S]*?)\n\}/);
    assert.ok(m, 'a rule for the home-screen app only');
    /* min(): exactly the screen when the viewport is right (no extra scroll),
       and nothing added under an opaque status bar (top inset 0) */
    assert.match(m[1], /html\{min-height:min\(100lvh, calc\(100% \+ env\(safe-area-inset-top\)\)\);\}/);
  });
  test('the case the rule is for: edge to edge under a translucent status bar', () => {
    assert.match(page, /viewport-fit=cover/);
    assert.match(page, /name="apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  });
  test('the bars hang from the real bottom edge, never moved by script', () => {
    /* WebKit draws nothing fixed below the short edge, so moving the bars
       down cannot help - the viewport itself has to be right */
    assert.match(ruleOf('#tabbar{'), /bottom:max\(10px, calc\(env\(safe-area-inset-bottom\) - 10px\)\);/);
    assert.match(ruleOf('#modal{'), /position:fixed; inset:0; z-index/);
    for (const sel of ['#tabbar{', '#toast{', '#undo{', '#modal{']) assert.doesNotMatch(ruleOf(sel), /bottom:[^;]*var\(/, sel + ' has no script-set offset');
  });
});
