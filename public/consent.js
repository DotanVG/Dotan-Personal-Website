/*! dv-consent v2.0.0 — core, no UI. Copy this file verbatim. Skins are per site.
 * sha256: 865629c33e36088b35246fdb157d76e7d1c57db6693b4fe32219ff205481db7c
 * Hash is SHA-256 of this file with the hex above replaced by 64 x characters.
 * Storage version 2, key "dv-consent". API: public/consent.md
 */
(function () {
  'use strict';
  var VERSION = '2.0.0';
  var STORAGE_VERSION = 2;
  var KEY = 'dv-consent';
  var OWN = [
    'dotanv.vercel.app',
    'beat-em-pie.vercel.app',
    'count-dawn.vercel.app',
    'orbital-breach.vercel.app',
    'dotkemon.vercel.app',
    'localhost',
    '127.0.0.1',
    '[::1]',
  ];
  var w = window;
  var d = document;
  if (w.dvConsent) return;

  var script = d.currentScript;
  var data = (script && script.dataset) || {};
  var cfg = w.dvConsentConfig || {};

  function list(value) {
    if (!value) return [];
    var raw = Array.isArray(value) ? value : String(value).split(',');
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var item = String(raw[i]).trim();
      if (item) out.push(item);
    }
    return out;
  }

  var gaId = cfg.gaId || data.gaId || '';
  var hosts = list(cfg.hosts != null ? cfg.hosts : data.gaHosts);
  var ownHosts = OWN.concat(list(cfg.ownHosts != null ? cfg.ownHosts : data.ownHosts));
  var manageConfig = cfg.manageConfig !== undefined ? cfg.manageConfig !== false && cfg.manageConfig !== 'false' : data.manageConfig !== 'false';
  var proveKey = cfg.proveSourceKey || data.proveSourceKey || '';
  var proveVer = cfg.proveSourceVersion || data.proveSourceVersion || '';
  var gaAllowedHere = !!gaId && hosts.indexOf(location.hostname) !== -1;
  // ProveSource follows consent on the production host and on local dev.
  // Staging and preview hosts show the prompt but must not load it.
  var proveAllowedHere = !!proveKey && (gaAllowedHere || location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname === '[::1]');

  function embedded() {
    try { return w.top !== w.self; } catch { return true; }
  }
  function hostListed(host, patterns) {
    for (var i = 0; i < patterns.length; i++) {
      var pattern = patterns[i];
      var star = pattern.indexOf('*');
      if (star === -1) {
        if (pattern === host) return true;
        continue;
      }
      if (pattern.indexOf('*', star + 1) !== -1) continue;
      var prefix = pattern.slice(0, star);
      var suffix = pattern.slice(star + 1);
      if (host.length <= prefix.length + suffix.length) continue;
      if (host.slice(0, prefix.length) !== prefix || host.slice(host.length - suffix.length) !== suffix) continue;
      var mid = host.slice(prefix.length, host.length - suffix.length);
      if (mid && mid.indexOf('.') === -1) return true;
    }
    return false;
  }
  var suppressed = embedded() || !hostListed(location.hostname, ownHosts);

  w.dataLayer = w.dataLayer || [];
  function gtag() { w.dataLayer.push(arguments); }
  if (!w.__dvConsentDefault) {
    w.__dvConsentDefault = true;
    gtag('consent', 'default', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
  }

  function read() {
    try {
      var v = JSON.parse(w.localStorage.getItem(KEY) || 'null');
      if (!v || v.v !== STORAGE_VERSION) return null;
      return v.analytics === 'granted' || v.analytics === 'denied' ? v.analytics : null;
    } catch { return null; }
  }
  function write(choice) {
    try {
      w.localStorage.setItem(KEY, JSON.stringify({ v: STORAGE_VERSION, analytics: choice, at: new Date().toISOString() }));
    } catch { /* private mode: choice lasts for this page only */ }
  }

  var state = null;
  var configured = false;
  var gaRequested = false;
  var proveRequested = false;
  var listeners = [];
  var api = {
    version: VERSION,
    get: function () { return suppressed ? null : state; },
    open: open,
    accept: function () { choose('granted'); },
    reject: function () { choose('denied'); },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    prompting: false,
  };
  w.dvConsent = api;

  function setPrompt(on) {
    api.prompting = on;
  }
  function emit(type) {
    var ev = typeof w.CustomEvent === 'function' ? new w.CustomEvent(type) : { type: type };
    if (d.dispatchEvent) d.dispatchEvent(ev);
  }
  function whenIdle(fn) {
    var run = function () {
      if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 4000 });
      else w.setTimeout(fn, 1);
    };
    if (d.readyState === 'complete') run();
    else w.addEventListener('load', run, { once: true });
  }
  function proveBootstrap(apiKey, version) {
    var key = JSON.stringify(apiKey).replace(/</g, '\\u003c');
    var ver = JSON.stringify(version).replace(/</g, '\\u003c');
    return 'if (!window.provesrc || window.provesrc.nodeType) {' +
      '!function(o,i){provesrc=window.provesrc={dq:[],display:function(){this.dq.push(arguments)}},o._provesrcAsyncInit=function(){provesrc.init({apiKey:' + key + ',v:' + ver + '})};var r=i.createElement("script");r.type="text/javascript",r.async=!0,r["ch"+"ar"+"set"]="UTF-8",r.src="https://cdn.provesrc.com/provesrc.js";var e=i.getElementsByTagName("script")[0];e.parentNode.insertBefore(r,e)}(window,document);' +
      '}';
  }
  function startGa() {
    if (!gaAllowedHere || gaRequested) return;
    gaRequested = true;
    w['ga-disable-' + gaId] = false;
    if (manageConfig && !configured) {
      configured = true;
      gtag('js', new Date());
      gtag('config', gaId, { allow_google_signals: false, allow_ad_personalization_signals: false });
    }
    whenIdle(function () {
      var s = d.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(gaId);
      (d.head || d.documentElement).appendChild(s);
    });
  }
  function startProve() {
    if (!proveAllowedHere || proveRequested) return;
    proveRequested = true;
    var s = d.createElement('script');
    s.id = 'dv-provesrc';
    s.textContent = proveBootstrap(proveKey, proveVer);
    (d.head || d.documentElement).appendChild(s);
  }
  // Removes the tags we inserted. A script that already ran stays in memory until reload.
  function stopProve() {
    proveRequested = false;
    var nodes = d.querySelectorAll ? d.querySelectorAll('#dv-provesrc, script[src*="cdn.provesrc.com/provesrc.js"]') : [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].remove) nodes[i].remove();
      else if (nodes[i].parentNode) nodes[i].parentNode.removeChild(nodes[i]);
    }
    try {
      if (w.provesrc && !w.provesrc.nodeType) w.provesrc = undefined;
    } catch { /* ignore */ }
  }
  function clearGaCookies() {
    var parts = location.hostname.split('.');
    var domains = [''];
    for (var i = 0; i < parts.length - 1; i++) domains.push('; domain=.' + parts.slice(i).join('.'));
    d.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (!/^_ga(_|$)|^_gid$|^_gat/.test(name)) return;
      domains.forEach(function (dom) {
        d.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + dom;
      });
    });
  }
  function notify() {
    listeners.forEach(function (fn) { try { fn(state); } catch { /* ignore */ } });
  }
  function apply(next) {
    state = next;
    if (next === 'granted') {
      gtag('consent', 'update', { analytics_storage: 'granted' });
      startGa();
      startProve();
    } else {
      gtag('consent', 'update', { analytics_storage: 'denied' });
      if (gaId) w['ga-disable-' + gaId] = true;
      clearGaCookies();
      stopProve();
    }
    notify();
  }
  function choose(next) {
    if (suppressed) return;
    write(next);
    apply(next);
    setPrompt(false);
    emit('dv-consent-close');
  }
  function open() {
    if (suppressed) return;
    setPrompt(true);
    emit('dv-consent-open');
  }

  d.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-dv-consent-open]') : null;
    if (!t) return;
    if (e.preventDefault) e.preventDefault();
    open();
  });

  if (!suppressed) {
    state = read();
    if (state) apply(state);
    else open();
  }
}());
