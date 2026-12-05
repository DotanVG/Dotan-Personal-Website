// Tests for the shared consent core (public/consent.js). Runs it in a tiny fake DOM.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import process from 'node:process';
import { setTimeout } from 'node:timers';
import { URL } from 'node:url';
import { consentCopy } from '../lib/consentCopy.ts';

const SOURCE = readFileSync(new URL(process.env.CONSENT_JS || '../public/consent.js', import.meta.url), 'utf8');
const DENIED = {
  analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
};

function makeEl(tag, doc) {
  const el = {
    tagName: tag.toUpperCase(), children: [], attrs: {}, listeners: {}, parent: null, isConnected: false,
    className: '', textContent: '', dir: '', type: '', href: '', src: '', id: '', async: false,
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
    appendChild(c) { c.parent = this; c.isConnected = true; this.children.push(c); return c; },
    remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; this.isConnected = false; },
    contains(o) { for (let n = o; n; n = n.parent) if (n === this) return true; return false; },
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); },
    closest(sel) {
      if (sel === '[data-dv-consent-open]' && Object.prototype.hasOwnProperty.call(this.attrs, 'data-dv-consent-open')) return this;
      return null;
    },
    click() { for (const fn of this.listeners.click || []) fn({ target: this, stopPropagation() {}, preventDefault() {} }); },
    focus() { doc.activeElement = this; }, blur() { doc.activeElement = doc.body; },
  };
  return el;
}
function all(root, pred, out = []) {
  if (!root) return out;
  for (const c of root.children || []) { if (pred(c)) out.push(c); all(c, pred, out); }
  return out;
}

function load({
  host = 'dotanv.vercel.app',
  stored = null,
  config = { gaId: 'G-TEST123456', hosts: ['dotanv.vercel.app'], proveSourceKey: 'ps-test', proveSourceVersion: '0.0.4' },
  cookies = '',
  embedded = false,
  topThrows = false,
} = {}) {
  const store = new Map(stored ? [['dv-consent', JSON.stringify(stored)]] : []);
  const jar = new Map(cookies.split(';').filter(Boolean).map((c) => c.trim().split('=')));
  const events = [];
  const doc = {
    readyState: 'complete', currentScript: null, listeners: {},
    documentElement: { lang: 'en', appendChild() {} },
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); },
    dispatchEvent(ev) { events.push(ev.type); for (const fn of this.listeners[ev.type] || []) fn(ev); },
    createElement(tag) { return makeEl(tag, doc); },
    getElementById(id) {
      return all(doc.head, (n) => n.id === id)[0] || all(doc.body, (n) => n.id === id)[0] || null;
    },
    querySelectorAll(sel) {
      const nodes = all(doc.head, () => true).concat(all(doc.body, () => true));
      if (sel !== '#dv-provesrc, script[src*="cdn.provesrc.com/provesrc.js"]') return [];
      return nodes.filter((n) => n.id === 'dv-provesrc' || /cdn\.provesrc\.com/.test(n.src || ''));
    },
    get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); },
    set cookie(v) {
      const [pair] = v.split(';');
      const [k, val] = pair.split('=');
      if (/expires=Thu, 01 Jan 1970/.test(v)) jar.delete(k.trim());
      else jar.set(k.trim(), val);
    },
  };
  doc.head = makeEl('head', doc);
  doc.body = makeEl('body', doc);
  doc.activeElement = doc.body;
  const self = {};
  const win = {
    document: doc, dataLayer: undefined, dvConsentConfig: config,
    location: { hostname: host, origin: `https://${host}` }, navigator: { language: 'en' },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    requestIdleCallback: (fn) => fn(), addEventListener() {},
    CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
    setTimeout,
  };
  win.window = win;
  win.self = self;
  if (topThrows) {
    Object.defineProperty(win, 'top', { get() { throw new Error('cross-origin'); } });
  } else {
    win.top = embedded ? {} : self;
  }
  vm.runInNewContext(SOURCE, {
    window: win, document: doc, navigator: win.navigator, location: win.location,
    setTimeout, JSON, Date, Object, String, encodeURIComponent, Array,
  });
  const cmds = () => JSON.parse(JSON.stringify(win.dataLayer.map((a) => Array.from(a))));
  const scripts = () => all(doc.head, (n) => n.tagName === 'SCRIPT').concat(all(doc.body, (n) => n.tagName === 'SCRIPT'));
  const gaScripts = () => scripts().filter((n) => /googletagmanager|google-analytics|doubleclick/.test(n.src || ''));
  const proveScripts = () => scripts().filter((n) => n.id === 'dv-provesrc' || /provesrc/.test(n.src || '') || /provesrc/.test(n.textContent || ''));
  return { win, doc, store, jar, cmds, gaScripts, proveScripts, events };
}

test('consent defaults to denied for all four signals before any tag', () => {
  const t = load();
  assert.deepEqual(t.cmds()[0], ['consent', 'default', DENIED]);
  assert.equal(t.cmds().filter(([c]) => c === 'config' || c === 'js').length, 0);
  assert.equal(t.gaScripts().length, 0);
  assert.equal(t.proveScripts().length, 0);
  assert.equal(typeof t.win.gtag, 'undefined');
  assert.equal(t.win.dvConsent.version, '2.0.0');
  assert.equal(t.win.dvConsent.prompting, true);
});

test('Accept updates consent to granted, then loads gtag.js once and ProveSource once', () => {
  const t = load();
  t.win.dvConsent.accept();
  const cmds = t.cmds();
  const update = cmds.findIndex(([c, a]) => c === 'consent' && a === 'update');
  assert.deepEqual(cmds[update][2], { analytics_storage: 'granted' });
  assert.equal(cmds.filter(([c]) => c === 'config').length, 1, 'manageConfig queues config after the update');
  assert.ok(cmds.findIndex(([c]) => c === 'config') > update);
  assert.equal(t.gaScripts().length, 1);
  assert.match(t.gaScripts()[0].src, /id=G-TEST123456$/);
  assert.equal(t.proveScripts().length, 1);
  assert.doesNotMatch(t.proveScripts()[0].textContent, /</);
  assert.equal(JSON.parse(t.store.get('dv-consent')).analytics, 'granted');
  assert.equal(JSON.parse(t.store.get('dv-consent')).v, 2);
  assert.equal(t.win.dvConsent.prompting, false);
  t.win.dvConsent.accept();
  assert.equal(t.gaScripts().length, 1, 'never loads gtag.js twice');
  assert.equal(t.proveScripts().length, 1, 'never loads ProveSource twice');
});

test('Reject and the API used by X insert no gtag or ProveSource tag', () => {
  const rejected = load({ cookies: '_ga=1; _ga_TEST=2; keep=3' });
  rejected.win.dvConsent.reject();
  assert.equal(rejected.gaScripts().length, 0);
  assert.equal(rejected.proveScripts().length, 0);
  assert.equal(rejected.cmds().filter(([c]) => c === 'config').length, 0);
  assert.equal(JSON.parse(rejected.store.get('dv-consent')).analytics, 'denied');
  assert.equal(rejected.win['ga-disable-G-TEST123456'], true);
  assert.equal(rejected.doc.cookie, 'keep=3');

  const closed = load();
  closed.win.dvConsent.reject();
  assert.equal(closed.gaScripts().length, 0);
  assert.equal(closed.proveScripts().length, 0);
});

test('a stored choice is kept and a storage version bump re-prompts without loading GA', () => {
  const granted = load({ stored: { v: 2, analytics: 'granted' } });
  assert.equal(granted.win.dvConsent.prompting, false);
  assert.equal(granted.win.dvConsent.get(), 'granted');
  assert.equal(granted.gaScripts().length, 1);

  const denied = load({ stored: { v: 2, analytics: 'denied' } });
  assert.equal(denied.win.dvConsent.prompting, false);
  assert.equal(denied.gaScripts().length, 0);
  assert.equal(denied.proveScripts().length, 0);

  const stale = load({ stored: { v: 1, analytics: 'granted' } });
  assert.equal(stale.win.dvConsent.get(), null);
  assert.equal(stale.win.dvConsent.prompting, true, 'old storage version asks again');
  assert.equal(stale.gaScripts().length, 0);
  assert.equal(stale.proveScripts().length, 0);
});

test('open() shows the prompt again and can change a stored choice', () => {
  const t = load({ stored: { v: 2, analytics: 'denied' } });
  assert.equal(t.win.dvConsent.prompting, false);
  t.win.dvConsent.open();
  assert.equal(t.win.dvConsent.prompting, true);
  assert.ok(t.events.includes('dv-consent-open'));
  t.win.dvConsent.accept();
  assert.equal(t.win.dvConsent.get(), 'granted');
  assert.equal(t.win.dvConsent.prompting, false);
  assert.equal(t.gaScripts().length, 1);
});

test('GA never loads on hosts other than the configured production host', () => {
  const t = load({ host: 'localhost', config: { gaId: 'G-TEST123456', hosts: ['dotanv.vercel.app'], proveSourceKey: 'ps-test', proveSourceVersion: '0.0.4' } });
  assert.equal(t.win.dvConsent.prompting, true, 'localhost is an own host, so the prompt still shows');
  t.win.dvConsent.accept();
  assert.equal(t.gaScripts().length, 0);
  assert.equal(t.proveScripts().length, 1, 'ProveSource follows consent, not the GA host gate');
});

test('a staging or preview host shows the prompt and loads neither GA nor ProveSource', () => {
  const patterns = [
    'dotanv.vercel.app', 'localhost', '127.0.0.1',
    'dotanv-dotanvgs-projects.vercel.app',
    'dotanv-git-main-dotanvgs-projects.vercel.app',
    'dotanv-git-staging-dotanvgs-projects.vercel.app',
    'dotanv-*-dotanvgs-projects.vercel.app',
  ];
  const hosts = [
    'dotanv-git-staging-dotanvgs-projects.vercel.app',
    'dotanv-bsb4osvqd-dotanvgs-projects.vercel.app',
    'dotanv-gl36y6afj-dotanvgs-projects.vercel.app',
  ];
  for (const host of hosts) {
    const t = load({
      host,
      config: { gaId: 'G-TEST123456', hosts: ['dotanv.vercel.app'], ownHosts: patterns, proveSourceKey: 'ps-test', proveSourceVersion: '0.0.4' },
    });
    assert.equal(t.win.dvConsent.prompting, true, host);
    t.win.dvConsent.accept();
    assert.equal(t.gaScripts().length, 0, host);
    assert.equal(t.proveScripts().length, 0, host);
  }
  const foreign = load({
    host: 'evil-preview-dotanvgs-projects.vercel.app',
    config: { gaId: 'G-TEST123456', hosts: ['dotanv.vercel.app'], ownHosts: patterns, proveSourceKey: 'ps-test', proveSourceVersion: '0.0.4' },
  });
  assert.equal(foreign.win.dvConsent.prompting, false);
});

test('reject removes a ProveSource tag that Accept already inserted', () => {
  const t = load();
  t.win.dvConsent.accept();
  assert.equal(t.proveScripts().length, 1);
  t.win.dvConsent.reject();
  assert.equal(t.proveScripts().length, 0);
  assert.equal(t.gaScripts().length, 1, 'a GA tag already sent is not deleted here');
  t.win.dvConsent.accept();
  assert.equal(t.proveScripts().length, 1, 'Accept after revoke may load ProveSource again');
});

test('an iframe or a foreign host shows no prompt and loads no GA', () => {
  for (const opts of [{ embedded: true }, { topThrows: true }, { host: 'evil.example' }]) {
    const t = load({ ...opts, stored: { v: 2, analytics: 'granted' } });
    assert.equal(t.win.dvConsent.prompting, false, JSON.stringify(opts));
    assert.equal(t.win.dvConsent.get(), null);
    assert.equal(t.gaScripts().length, 0);
    assert.equal(t.proveScripts().length, 0);
    t.win.dvConsent.open();
    t.win.dvConsent.accept();
    assert.equal(t.gaScripts().length, 0);
    assert.equal(t.proveScripts().length, 0);
    assert.equal(t.win.dvConsent.prompting, false);
  }
});

test('a footer control with data-dv-consent-open reopens the prompt', () => {
  const t = load({ stored: { v: 2, analytics: 'denied' } });
  const button = makeButton(t.doc);
  t.doc.body.appendChild(button);
  for (const fn of t.doc.listeners.click) fn({ target: button, preventDefault() {}, stopPropagation() {} });
  assert.equal(t.win.dvConsent.prompting, true);
});

test('a hostile ProveSource key cannot close the script element', () => {
  const t = load({
    config: {
      gaId: 'G-TEST123456',
      hosts: ['dotanv.vercel.app'],
      proveSourceKey: '</script><script>throw 1</script>',
      proveSourceVersion: '1<2',
    },
  });
  t.win.dvConsent.accept();
  assert.equal(t.proveScripts().length, 1);
  assert.doesNotMatch(t.proveScripts()[0].textContent, /</);
});

test('the header hash matches the file bytes', () => {
  const match = SOURCE.match(/sha256: ([0-9a-f]{64})/);
  assert.ok(match, 'header has a sha256');
  const normalized = SOURCE.replace(match[1], 'x'.repeat(64));
  assert.equal(createHash('sha256').update(normalized).digest('hex'), match[1]);
});

test('skin copy matches the spec, in both languages', () => {
  assert.equal(consentCopy.he.text, 'היי! אפשר להשתמש בעוגיות של Google Analytics כדי לראות מה עובד באתר? 🍪');
  assert.equal(consentCopy.he.accept, 'אישור');
  assert.equal(consentCopy.he.reject, 'לא תודה');
  assert.equal(consentCopy.he.settings, 'הגדרות פרטיות');
  assert.equal(consentCopy.en.text, 'Hi! Can I use Google Analytics cookies to see what works on the site? 🍪');
  assert.equal(consentCopy.en.accept, 'Accept');
  assert.equal(consentCopy.en.reject, 'No thanks');
  assert.equal(consentCopy.en.settings, 'Privacy settings');
  const css = readFileSync(new URL('../components/clean/ConsentSkin.module.css', import.meta.url), 'utf8');
  assert.match(css, /animation: dv-skin-in 200ms ease-out/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.skin \{\s*animation: none;\s*\}/);
  assert.match(css, /spritesheet\.webp/);
  assert.match(css, /calc\(var\(--face\) \* 768px \/ 44\)/);
  assert.doesNotMatch(css, /768px \* var\(--face\)/);
  const globalCss = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(globalCss, /@media \(max-height: 700px\) \{[^}]*html:has\(\[data-dv-consent-skin\]\) \[data-mini-dotan\] \{\s*opacity: 0;/);
  assert.match(globalCss, /\[data-mini-dotan\] \{\s*transition: opacity 200ms ease;/);
  assert.match(globalCss, /@media \(prefers-reduced-motion: reduce\) \{\s*\[data-mini-dotan\] \{\s*transition: none;/);
});

function makeButton(doc) {
  const el = doc.createElement('button');
  el.setAttribute('data-dv-consent-open', '');
  return el;
}
