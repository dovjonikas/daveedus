/* A release reaches installed phones only through the service worker: a new
   cache name makes the phone download every file again. The version shown in
   Settings, the cache name and package.json must therefore move together, and
   every file the app loads must be in the offline list. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

describe('release bookkeeping', () => {
  test('APP_VER, the service-worker cache and package.json carry one version', () => {
    const ver = read('js/i18n.js').match(/const APP_VER = '([^']+)'/)[1];
    assert.equal(read('sw.js').match(/const CACHE = '([^']+)'/)[1], 'daveedus-v' + ver);
    assert.equal(JSON.parse(read('package.json')).version, ver);
  });
  test('every script, style and icon the page loads is cached for offline use', () => {
    const html = read('index.html');
    const sw = read('sw.js');
    /* launch screens are fetched by iOS itself at install, never by the page */
    const used = [...html.replace(/<link rel="apple-touch-startup-image"[^>]*>/g, '').matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(u => !/^https?:/.test(u));
    for (const u of used) assert.ok(sw.includes(`'./${u}'`), `${u} is missing from the service worker's list`);
  });
  test('every file in the offline list exists - one missing file fails the whole install', () => {
    const list = read('sw.js').match(/const ASSETS = \[([\s\S]*?)\];/)[1];
    const files = [...list.matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean);
    assert.ok(files.length > 10);
    for (const f of files) assert.ok(fs.existsSync(new URL('../' + f, import.meta.url)), f);
  });
});

/* the real sw.js in a sandbox with a small fake CacheStorage */
const ORIGIN = 'https://dovjonikas.github.io';
function sandboxSW({ net, pre }) {
  const stores = new Map(Object.entries(pre || {}).map(([n, e]) => [n, new Map(e)]));
  const norm = u => new URL(typeof u === 'string' ? u : u.url, ORIGIN + '/daveedus/').href;
  const reloads = [];
  const caches = {
    open: async n => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n);
      return { put: async (q, r) => { m.set(norm(q), r); }, match: async q => m.get(norm(q)),
        addAll: async list => { for (const u of list) { reloads.push(u.cache); m.set(norm(u), await net(norm(u))); } } }; },
    keys: async () => [...stores.keys()], delete: async n => stores.delete(n),
    match: async q => { for (const m of stores.values()) { const r = m.get(norm(q)); if (r) return r; } }
  };
  const L = {};
  const self = { location: { origin: ORIGIN }, addEventListener: (t, f) => { L[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  vm.runInContext(read('sw.js'), vm.createContext({ self, caches, URL, Promise,
    Request: function (u, o) { this.url = u; this.cache = o && o.cache; },
    fetch: q => net(norm(q)), Response: { error: () => ({ type: 'error', ok: false, status: 0 }) } }));
  /* the answer (respondWith) is returned; every waitUntil is awaited too */
  const fire = async (type, ev) => { let p; const all = []; L[type](Object.assign({ waitUntil: x => { all.push(x); if (!p) p = x; }, respondWith: x => { p = x; all.push(x); } }, ev)); const r = p && await p; await Promise.all(all); return r; };
  return { fire, stores, reloads };
}
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, body, type: 'basic', clone() { return this; } });
const shell = res(200, 'APP SHELL');
const cacheName = () => read('sw.js').match(/const CACHE = '([^']+)'/)[1];
const nav = { request: { method: 'GET', mode: 'navigate', url: ORIGIN + '/daveedus/' } };

describe('the service worker', () => {
  test('a 404 or an outage opens the cached app, not the error page', async () => {
    for (const status of [404, 503]) {
      const sw = sandboxSW({ net: async () => res(status, 'error page'), pre: { [cacheName()]: [[ORIGIN + '/daveedus/', shell]] } });
      assert.equal((await sw.fire('fetch', nav)).body, 'APP SHELL', `status ${status}`);
    }
  });
  test('installing a release goes past the HTTP cache', async () => {
    const sw = sandboxSW({ net: async () => res(200, 'x') });
    await sw.fire('install', {});
    assert.ok(sw.reloads.length > 10 && sw.reloads.every(c => c === 'reload'));
  });
  test("a release clears its own old caches and leaves the other app's alone", async () => {
    const sw = sandboxSW({ net: async () => res(200, 'x'), pre: { 'dienius-v1.4.0': [], 'daveedus-v0.0.1': [] } });
    await sw.fire('install', {}); await sw.fire('activate', {});
    assert.deepEqual([...sw.stores.keys()].sort(), ['daveedus-v' + cacheName().slice(10), 'dienius-v1.4.0'].sort());
  });
  test("an online open does not write the page into this release's cache", async () => {
    /* it may already be the NEXT release's page - offline it would run this release's scripts */
    const sw = sandboxSW({ net: async () => res(200, 'NEXT RELEASE PAGE'), pre: { [cacheName()]: [[ORIGIN + '/daveedus/', shell], [ORIGIN + '/daveedus/js/boot.js', res(200, 'js')]] } });
    assert.equal((await sw.fire('fetch', nav)).body, 'NEXT RELEASE PAGE', 'online: the network page');
    assert.equal(sw.stores.get(cacheName()).get(ORIGIN + '/daveedus/').body, 'APP SHELL', "the cached shell stays this release's");
  });
  test('a cache another app emptied is refilled on the next online open', async () => {
    const sw = sandboxSW({ net: async () => res(200, 'x') });
    await sw.fire('fetch', nav);
    const c = sw.stores.get(cacheName());
    assert.ok(c && c.has(ORIGIN + '/daveedus/js/boot.js') && c.has(ORIGIN + '/daveedus/index.html'), 'the whole release is back');
  });
  test('offline with nothing cached answers with an error, never with nothing', async () => {
    const sw = sandboxSW({ net: async () => { throw new TypeError('offline'); } });
    assert.equal((await sw.fire('fetch', nav)).type, 'error');
  });
});

describe('iPhone launch screens', () => {
  test('every launch screen exists, and the iPhone 17 Pro has one', () => {
    const links = [...read('index.html').matchAll(/<link rel="apple-touch-startup-image" href="([^"]+)" media="([^"]+)">/g)];
    assert.ok(links.length >= 6);
    for (const [, href] of links) assert.ok(fs.existsSync(new URL('../' + href, import.meta.url)), href);
    assert.ok(links.some(([, , m]) => m.includes('device-width: 402px') && m.includes('device-height: 874px')));
  });
});
