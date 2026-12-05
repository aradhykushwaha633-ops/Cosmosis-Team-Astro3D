/*!
 * COSMOSIS shared language engine  (lang.js / script2.js)  -  v2, OFFLINE-SAFE
 * ---------------------------------------------------------------------------
 * One language choice for the whole site. Pick a language in Settings (home)
 * or in the More panel and every page opens in that language. Pages that are
 * already open (other tabs, the 3D-viewer iframe) switch live.
 *
 * WHAT IS NEW IN v2
 *  - Saved translations ("translation memory") live in localStorage. Whenever
 *    Google Translate translates a page while you are online, the result is
 *    saved on this device. With no network the saved text is replayed, so the
 *    page looks exactly the same as it did online. No Google call is made.
 *  - The chosen language is stored in localStorage + a cookie + the URL, so it
 *    never changes when the connection drops or comes back.
 *  - When the connection returns, a page that could not be translated is
 *    translated automatically. Switching languages offline works for every
 *    language that has been saved.
 *  - After you pick a language, the other pages are saved quietly in the
 *    background (hidden frames) so the whole site works offline in that
 *    language. Turn this off with  window.COSMOSIS_CONFIG.langPrefetch = false
 *
 * Optional settings (put them in script9.js, inside window.COSMOSIS_CONFIG):
 *    langPrefetch:     false  -> do not save the other pages in the background
 *    langPreferSaved:  true   -> use saved text first even when online (faster)
 *    langPrefetchSkip: ['index2.html']  -> pages to leave out of the background save
 *
 * Text drawn inside a WebGL canvas cannot be translated.
 *
 * Public API:  window.CosmosLang = { list, get, set(code), onChange(fn), url(href),
 *              syncSelects(), status(), flush(), prepareOffline(code), clearSaved(code) }
 */
(function () {
  'use strict';
  if (window.CosmosLang) return;

  var LANGS = [
    { code: 'en', native: 'English', english: 'English' },
    { code: 'hi', native: 'हिन्दी', english: 'Hindi' },
    { code: 'bn', native: 'বাংলা', english: 'Bengali' },
    { code: 'te', native: 'తెలుగు', english: 'Telugu' },
    { code: 'mr', native: 'मराठी', english: 'Marathi' },
    { code: 'ta', native: 'தமிழ்', english: 'Tamil' },
    { code: 'ur', native: 'اردو', english: 'Urdu' },
    { code: 'gu', native: 'ગુજરાતી', english: 'Gujarati' },
    { code: 'kn', native: 'ಕನ್ನಡ', english: 'Kannada' },
    { code: 'ml', native: 'മലയാളം', english: 'Malayalam' },
    { code: 'or', native: 'ଓଡ଼ିଆ', english: 'Odia' },
    { code: 'pa', native: 'ਪੰਜਾਬੀ', english: 'Punjabi' },
    { code: 'as', native: 'অসমীয়া', english: 'Assamese' },
    { code: 'ne', native: 'नेपाली', english: 'Nepali' },
    { code: 'sd', native: 'سنڌي', english: 'Sindhi' }
  ];
  /* every page of the site (from sitemap.xml) - used by the background "save for offline" */
  var PAGES = ['index.html', 'index2.html', 'index3.html', 'index4.html', 'index5.html', 'index6.html', 'index7.html', 'index8.html', 'index9.html', 'index10.html', 'index11.html', 'index12.html', 'index13.html', 'index14.html', 'index15.html', 'index16.html', 'index17.html', 'index18.html', 'index19.html', 'index20.html', 'index21.html', '404.html'];

  var KEY = 'cosmosis_lang';
  var TMP = 'cosmosis_tm2_', META = 'cosmosis_tm2_meta', LIMIT = 1200000;   // saved text per language: about 1.2 MB max
  var CFG = window.COSMOSIS_CONFIG || {};
  var PREFER = CFG.langPreferSaved === true;
  var PREP = /[?&]cxprep=1/.test(location.search);                          // this page is a hidden "save for offline" frame
  var root = document.documentElement;
  var ORIG_LANG = root.getAttribute('lang') || 'en';
  var listeners = [];

  function find(code) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === code) return LANGS[i]; return null; }
  function valid(code) { return find(code) ? code : null; }
  function offline() { return navigator.onLine === false; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  /* ---------- storage: localStorage + cookie + URL param (file:// safe) ---------- */
  function readParam() {
    try { var m = /[?&]lang=([a-z]{2,3})/i.exec(location.search); return m ? valid(m[1].toLowerCase()) : null; } catch (e) { return null; }
  }
  function readStore() { try { return valid(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function readCookie() {
    try { var m = new RegExp('(?:^|; )' + KEY + '=([a-z]+)').exec(document.cookie); return m ? valid(m[1]) : null; } catch (e) { return null; }
  }
  function writeStore(code) {
    try { localStorage.setItem(KEY, code); } catch (e) { }
    try { document.cookie = KEY + '=' + code + ';path=/;max-age=31536000;SameSite=Lax'; } catch (e) { }
  }

  /* ---------- Google's own cookie, set on every domain variant so it always sticks ---------- */
  function gtCookie(code) {
    var host = location.hostname, parts = [';path=/'];
    var domains = [''];
    if (host && host !== 'localhost' && !/^[\d.]+$/.test(host) && host.indexOf(':') < 0) domains.push(';domain=' + host, ';domain=.' + host);
    domains.forEach(function (d) {
      try {
        document.cookie = 'googtrans=' + (code === 'en' ? ';expires=Thu, 01 Jan 1970 00:00:00 UTC' : '/en/' + code) + parts[0] + d;
      } catch (e) { }
    });
  }

  /* ---------- small UI: progress bar + status pill (works on every page) ---------- */
  var css = document.createElement('style');
  css.id = 'cl-css';
  css.textContent =
    'body{top:0!important}' +
    'body>.skiptranslate,iframe.skiptranslate,.goog-te-banner-frame,.goog-te-balloon-frame,#goog-gt-tt,.goog-tooltip,.goog-te-spinner-pos{display:none!important}' +
    '.goog-text-highlight,font{background:none!important;box-shadow:none!important}' +
    '#google_translate_element{position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none}' +
    'html.cl-hold body{visibility:hidden!important}' +
    '#cl-bar{position:fixed;left:0;right:0;top:0;height:3px;z-index:2147483000;pointer-events:none;opacity:0;transition:opacity .3s;overflow:hidden}' +
    '#cl-bar::after{content:"";position:absolute;top:0;bottom:0;width:40%;border-radius:3px;background:linear-gradient(90deg,transparent,#8b5cf6,#38bdf8,#f472b6,transparent);animation:clSlide 1s ease-in-out infinite}' +
    '@keyframes clSlide{from{left:-40%}to{left:100%}}' +
    '#cl-pill{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:2147483000;pointer-events:none;' +
    'padding:8px 16px;border-radius:999px;font:600 12px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;letter-spacing:.02em;color:#e9e5ff;max-width:calc(100vw - 24px);text-align:center;' +
    'background:rgba(15,23,42,.88);border:1px solid rgba(167,139,250,.5);box-shadow:0 8px 28px rgba(0,0,0,.45);backdrop-filter:blur(8px);' +
    'opacity:0;translate:-50% 14px;transition:opacity .35s,translate .45s cubic-bezier(.16,1,.3,1)}' +
    'html.cl-busy #cl-bar{opacity:1}' +
    '#cl-pill.on{opacity:1;translate:-50% 0}' +
    '#cl-veil{position:fixed;inset:0;z-index:2147482999;pointer-events:none;background:#02030a;opacity:0;transition:opacity .28s}' +
    '#cl-veil.on{opacity:1}';
  (document.head || root).appendChild(css);

  var bar, pill, veil, pillTimer, holdTimer = 0;
  function ensureUI() {
    if (bar || !document.body) return;
    bar = document.createElement('div'); bar.id = 'cl-bar'; bar.setAttribute('translate', 'no'); bar.className = 'notranslate';
    pill = document.createElement('div'); pill.id = 'cl-pill'; pill.setAttribute('translate', 'no'); pill.className = 'notranslate'; pill.setAttribute('role', 'status');
    veil = document.createElement('div'); veil.id = 'cl-veil'; veil.setAttribute('translate', 'no'); veil.className = 'notranslate';
    document.body.appendChild(bar); document.body.appendChild(pill); document.body.appendChild(veil);
  }
  function say(text, ms) {
    if (PREP) return;
    ensureUI(); if (!pill) return;
    pill.textContent = text; pill.classList.add('on');
    clearTimeout(pillTimer); if (ms) pillTimer = setTimeout(function () { pill.classList.remove('on'); }, ms);
  }
  function unhold() { clearTimeout(holdTimer); root.classList.remove('cl-hold'); }
  function busy(on) { root.classList.toggle('cl-busy', !!on); ensureUI(); if (!on) unhold(); }

  /* ======================================================================
   *  OFFLINE TRANSLATION MEMORY  (localStorage)
   *  Saved per language:  { t: { "English text": "translated text" },
   *                         h: { "English inline html": "translated html" } }
   *  A value of '' means "Google left this text as it is" (names, codes ...).
   *  Numbers are stored as {#0} {#1} so "Score: 120" and "Score: 130" share one entry.
   * ====================================================================== */
  var tmCache = {}, tmDirty = {}, tmTimer = 0;
  function emptyTM() { return { v: 1, t: {}, h: {} }; }
  function tmRead(code) {
    try {
      var raw = localStorage.getItem(TMP + code); if (!raw) return emptyTM();
      var o = JSON.parse(raw);
      if (!o || o.v !== 1 || typeof o.t !== 'object' || typeof o.h !== 'object' || !o.t || !o.h) return emptyTM();
      return o;
    } catch (e) { return emptyTM(); }
  }
  function tmGet(code) { return tmCache[code] || (tmCache[code] = tmRead(code)); }
  function tmSize(code) { var m = tmGet(code); return Object.keys(m.t).length + Object.keys(m.h).length; }
  function metaGet() { try { var m = JSON.parse(localStorage.getItem(META)); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
  function metaSet(m) { try { localStorage.setItem(META, JSON.stringify(m)); } catch (e) { } }
  function tmTouch(code) { var m = metaGet(); (m[code] = m[code] || {}).u = Date.now(); metaSet(m); }

  /* when the browser store is full, drop the language that was used longest ago (never the one being saved) */
  function evict(keep) {
    var m = metaGet(), oldest = null;
    Object.keys(m).forEach(function (c) {
      if (c === keep) return;
      var has = false; try { has = !!localStorage.getItem(TMP + c); } catch (e) { }
      if (!has) return;
      if (oldest === null || (m[c].u || 0) < (m[oldest].u || 0)) oldest = c;
    });
    if (oldest === null) return false;
    try { localStorage.removeItem(TMP + oldest); } catch (e) { return false; }
    delete tmCache[oldest]; delete m[oldest]; metaSet(m); return true;
  }
  function put(key, str, keep) {
    for (var i = 0; i < 6; i++) {
      try { localStorage.setItem(key, str); return true; } catch (e) { if (!evict(keep)) return false; }
    }
    return false;
  }
  /* write to disk; merges with what another tab may have saved meanwhile, so nothing is lost */
  function tmFlush() {
    clearTimeout(tmTimer); tmTimer = 0;
    Object.keys(tmDirty).forEach(function (code) {
      var mem = tmCache[code]; if (!mem) { delete tmDirty[code]; return; }
      var disk = tmRead(code), k;
      for (k in mem.t) if (own(mem.t, k)) disk.t[k] = mem.t[k];
      for (k in mem.h) if (own(mem.h, k)) disk.h[k] = mem.h[k];
      var str = JSON.stringify(disk);
      if (str.length > LIMIT) { delete tmDirty[code]; return; }
      if (put(TMP + code, str, code)) {
        tmCache[code] = disk; delete tmDirty[code];
        var m = metaGet(), r = (m[code] = m[code] || {}); r.u = Date.now(); r.n = Object.keys(disk.t).length + Object.keys(disk.h).length; metaSet(m);
      }
    });
  }
  function tmSaveSoon(code) { tmDirty[code] = 1; clearTimeout(tmTimer); tmTimer = setTimeout(tmFlush, 700); }

  /* ---- keys: whitespace-collapsed text, numbers swapped for {#n} ---- */
  var NUM = /\d+(?:[.,]\d+)*/g;
  function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }
  function hk(s) { return norm(s).replace(/ href="[^"]*"/g, ' href=""'); }          // link targets are restored from the live page
  function same(a, b) { return a === b || hk(a) === hk(b); }
  function tpl(s) {
    var nums = [], idx = {};
    var k = s.replace(NUM, function (m) { if (!own(idx, m)) { idx[m] = nums.length; nums.push(m); } return '{#' + idx[m] + '}'; });
    return { k: k, n: nums, i: idx };
  }
  function fill(s, nums) { return s.replace(/\{#(\d+)\}/g, function (m, i) { return nums[i] != null ? nums[i] : m; }); }
  /* store one English -> translated pair; returns true when the memory changed */
  function learn(map, orig, tr) {
    if (!orig || !tr) return false;
    var o = tpl(orig), key = o.k, val = tr;
    var extra = false;
    tr.replace(NUM, function (m) { if (!own(o.i, m)) extra = true; return m; });
    if (extra) return false;                              // the translation has numbers the English never had: the pair is wrong (the page changed the text meanwhile)
    if (o.n.length) {
      var t2 = tr.replace(NUM, function (m) { return own(o.i, m) ? '{#' + o.i[m] + '}' : m; }), ok = true;
      for (var i = 0; i < o.n.length; i++) if (t2.indexOf('{#' + i + '}') < 0) { ok = false; break; }
      if (ok) val = t2; else { key = orig; val = tr; }
    }
    if (val === key) val = '';
    if (own(map, key) && map[key] === val) return false;
    map[key] = val; return true;
  }
  /* look one text up: returns the translation, '' when it should stay as it is, or null when unknown */
  function look(map, s) {
    var t = tpl(s);
    if (own(map, t.k)) { var v = map[t.k]; return v === '' ? '' : fill(v, t.n); }
    if (t.k !== s && own(map, s)) return map[s] === '' ? '' : map[s];
    return null;
  }

  /* ---- what may be translated ---- */
  var LET = /[A-Za-z]/;
  var ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
  var INLINE = { A: 1, B: 1, I: 1, EM: 1, STRONG: 1, SPAN: 1, SMALL: 1, BR: 1, SUB: 1, SUP: 1, U: 1, MARK: 1, CODE: 1, ABBR: 1, S: 1, DEL: 1, INS: 1, CITE: 1, Q: 1, KBD: 1, SAMP: 1, VAR: 1, TIME: 1, WBR: 1, BDI: 1, BDO: 1 };
  var SKIPSEL = '[translate="no"],.notranslate,[contenteditable=""],[contenteditable="true"],#google_translate_element,#cl-bar,#cl-pill,#cl-veil,select[data-cosmos-lang],#languageSelect,script,style,noscript,textarea,canvas,iframe,object,template,font,head,.goog-te-gadget';

  var ORIGT = new WeakMap(), SETT = new WeakMap(), ORIGH = new WeakMap(), SETH = new WeakMap(), ORIGA = new WeakMap();
  var modT = new Set(), modH = new Set(), modA = new Set();
  var origTitle = null;

  function ot(n) { return ORIGT.has(n) && SETT.get(n) === n.nodeValue ? ORIGT.get(n) : n.nodeValue; }   // the English text of a node
  function hasOn(e) { var a = e.attributes; for (var i = 0; i < a.length; i++) { var n = a[i].name; if (n.length > 2 && n.charAt(0) === 'o' && n.charAt(1) === 'n') return true; } return false; }
  function inlineOnly(el) {
    var all = el.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) { var e = all[i]; if (!INLINE[e.tagName] || e.id || hasOn(e)) return false; }
    return true;
  }
  /* climb out of inline tags so a changed <b> is scanned together with its sentence */
  function container(n) {
    var el = n.nodeType === 3 ? n.parentElement : n;
    while (el && el.parentElement && INLINE[el.tagName]) el = el.parentElement;
    return el;
  }
  /* list the translatable pieces below el:  t = one text node,  h = a sentence with inline tags,  a = an attribute */
  function scan(el, out) {
    if (!el || el.nodeType !== 1 || el.matches(SKIPSEL)) return;
    var i, k, kids = el.childNodes, hasText = false, hasEl = false;
    for (i = 0; i < ATTRS.length; i++) if (el.hasAttribute(ATTRS[i])) out.push({ k: 'a', el: el, attr: ATTRS[i] });
    if (ORIGH.has(el) && same(SETH.get(el), el.innerHTML)) { out.push({ k: 'h', el: el }); return; }
    for (i = 0; i < kids.length; i++) {
      k = kids[i];
      if (k.nodeType === 3) { if (!hasText && LET.test(ot(k))) hasText = true; }
      else if (k.nodeType === 1) hasEl = true;
    }
    if (hasText && hasEl && inlineOnly(el)) { out.push({ k: 'h', el: el }); return; }
    for (i = 0; i < kids.length; i++) {
      k = kids[i];
      if (k.nodeType === 3) { if (LET.test(ot(k))) out.push({ k: 't', node: k }); }
      else if (k.nodeType === 1) scan(k, out);
    }
  }
  function scanRoot(el, out) { if (el && el.nodeType === 1 && !el.closest(SKIPSEL)) scan(el, out); }

  /* translated html coming from storage is rebuilt through an inert template: only inline tags, no ids, no on* handlers */
  function safeFrag(html) {
    var t = document.createElement('template'); t.innerHTML = html;
    var all = t.content.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i]; if (!INLINE[e.tagName]) return null;
      for (var j = e.attributes.length - 1; j >= 0; j--) {
        var an = e.attributes[j].name.toLowerCase(), av = e.attributes[j].value;
        if (an.indexOf('on') === 0 || an === 'id' || /^\s*(javascript|data|vbscript):/i.test(av)) e.removeAttribute(an);
      }
    }
    return t.content;
  }
  function unwrap(html) { return html.replace(/<\/?font\b[^>]*>/gi, ''); }                // Google wraps translated text in <font>

  /* ---- replay saved text into the page ---- */
  function forgetT(n) { ORIGT.delete(n); SETT.delete(n); modT.delete(n); }
  function forgetH(el) { ORIGH.delete(el); SETH.delete(el); modH.delete(el); }

  function applyT(node, tm, res) {
    var cur = node.nodeValue, mine = ORIGT.has(node);
    if (mine && SETT.get(node) !== cur) { forgetT(node); mine = false; }                    // the page wrote new text: that is the new English
    var orig = mine ? ORIGT.get(node) : cur;
    var v = look(tm.t, norm(orig));
    if (v === null) { if (mine) { node.nodeValue = orig; forgetT(node); } res.m++; return; }
    res.h++;
    if (v === '') { if (mine) { node.nodeValue = orig; forgetT(node); } return; }
    var nv = /^\s*/.exec(orig)[0] + v + /\s*$/.exec(orig)[0];
    if (!mine) ORIGT.set(node, orig);
    if (node.nodeValue !== nv) node.nodeValue = nv;
    SETT.set(node, nv); modT.add(node);
  }
  function applyH(el, tm, res) {
    var cur = el.innerHTML, mine = ORIGH.has(el);
    if (mine && !same(SETH.get(el), cur)) { forgetH(el); mine = false; }
    var orig = mine ? ORIGH.get(el) : cur;
    var v = look(tm.h, hk(orig));
    if (v === null) { if (mine) { el.innerHTML = orig; forgetH(el); } res.m++; return; }
    res.h++;
    if (v === '') { if (mine) { el.innerHTML = orig; forgetH(el); } return; }
    var frag = safeFrag(v), olds = el.getElementsByTagName('a'), hrefs = [], i;
    if (!frag || frag.querySelectorAll('a').length !== olds.length) { res.m++; res.h--; return; }
    for (i = 0; i < olds.length; i++) hrefs.push(olds[i].getAttribute('href'));
    if (!mine) ORIGH.set(el, orig);
    el.textContent = ''; el.appendChild(frag);
    var news = el.getElementsByTagName('a');
    for (i = 0; i < news.length; i++) { if (hrefs[i] == null) news[i].removeAttribute('href'); else news[i].setAttribute('href', hrefs[i]); }
    SETH.set(el, el.innerHTML); modH.add(el);
  }
  function applyA(el, attr, tm) {
    var cur = el.getAttribute(attr); if (cur == null) return;
    var rec = ORIGA.get(el), o = rec && rec[attr], mine = !!(o && o.s === cur);
    if (o && !mine) { delete rec[attr]; o = null; }
    var orig = mine ? o.o : cur;
    if (!LET.test(orig)) return;
    var v = look(tm.t, norm(orig));
    if (v === null || v === '') { if (mine) { el.setAttribute(attr, orig); delete rec[attr]; } return; }
    if (!rec) { rec = {}; ORIGA.set(el, rec); }
    rec[attr] = { o: orig, s: v }; el.setAttribute(attr, v); modA.add(el);
  }
  function applyTitle(tm) {
    if (origTitle === null) origTitle = document.title;
    var v = LET.test(origTitle) ? look(tm.t, norm(origTitle)) : null;
    document.title = v ? v : origTitle;
  }
  function applySlots(slots, tm, res) {
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      if (s.k === 't') applyT(s.node, tm, res); else if (s.k === 'h') applyH(s.el, tm, res); else applyA(s.el, s.attr, tm);
    }
  }
  function tol(r) { return Math.max(2, Math.round((r.h + r.m) * 0.03)); }              // a few unknown pieces are fine
  function replayAll(code) {
    var tm = tmGet(code), res = { h: 0, m: 0 }, slots = [];
    if (document.body) scan(document.body, slots);
    applySlots(slots, tm, res); applyTitle(tm); decorateLinks();
    if (obs) obs.takeRecords();
    return res;
  }
  /* put every piece back to its English original */
  function restoreAll() {
    stopObs();
    modT.forEach(function (n) { if (ORIGT.has(n)) { if (n.nodeValue === SETT.get(n)) n.nodeValue = ORIGT.get(n); } forgetT(n); });
    modH.forEach(function (el) { if (ORIGH.has(el)) { if (same(el.innerHTML, SETH.get(el))) el.innerHTML = ORIGH.get(el); } forgetH(el); });
    modA.forEach(function (el) {
      var rec = ORIGA.get(el); if (!rec) return;
      Object.keys(rec).forEach(function (a) { if (rec[a].s === el.getAttribute(a)) el.setAttribute(a, rec[a].o); });
      ORIGA.delete(el);
    });
    modT.clear(); modH.clear(); modA.clear();
    if (origTitle !== null) document.title = origTitle;
    root.classList.remove('cl-tm'); root.setAttribute('lang', ORIG_LANG);
    mode = 'off'; decorateLinks();
  }

  /* ---- while showing saved text: translate whatever the page adds later ---- */
  var obs = null, oq = new Set(), otimer = 0;
  function startObs() {
    if (obs || !document.body) return;
    obs = new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        var c;
        if (m.type === 'characterData') { var n = m.target; if (SETT.has(n) && SETT.get(n) === n.nodeValue) return; c = container(n); if (c) oq.add(c); }
        else m.addedNodes.forEach(function (x) { if (x.nodeType === 1 || x.nodeType === 3) { c = container(x); if (c) oq.add(c); } });
      });
      if (oq.size && !otimer) otimer = setTimeout(flushObs, 160);
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  function stopObs() { if (obs) { obs.disconnect(); obs = null; } oq.clear(); clearTimeout(otimer); otimer = 0; }
  function flushObs() {
    otimer = 0; if (mode !== 'tm') { oq.clear(); return; }
    var tm = tmGet(applied), slots = [], res = { h: 0, m: 0 };
    oq.forEach(function (c) { scanRoot(c, slots); }); oq.clear();
    applySlots(slots, tm, res);
    if (obs) obs.takeRecords();                                                          // ignore the changes we just made ourselves
  }

  /* ---- while Google translates: remember the English originals so the result can be saved ---- */
  var snapP = new Map(), snapH = [], snapA = [], snapSeenH = new WeakSet(), snapSeenA = new WeakMap();
  var titleO = null, sobs = null, sq = new Set(), stimer = 0, heat = new WeakMap();
  function snapAdd(slots) {
    if (snapP.size > 5000 || snapH.length > 3000) return;
    slots.forEach(function (s) {
      if (s.k === 't') {
        var p = s.node.parentNode; if (!p) return;
        var known = snapP.get(p);
        if (known) { var seen = false; for (var q = 0; q < known.length; q++) if (known[q].node === s.node) { seen = true; break; } if (seen) return; }
        var all = [], c; for (c = p.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) all.push({ node: c, text: c.nodeValue });
        snapP.set(p, all);
      } else if (s.k === 'h') {
        if (snapSeenH.has(s.el)) return; snapSeenH.add(s.el); snapH.push({ el: s.el, html: s.el.innerHTML });
      } else {
        var v = s.el.getAttribute(s.attr); if (!v || !LET.test(v)) return;
        var rec = snapSeenA.get(s.el); if (!rec) { rec = {}; snapSeenA.set(s.el, rec); }
        if (rec[s.attr]) return; rec[s.attr] = 1; snapA.push({ el: s.el, attr: s.attr, val: v });
      }
    });
  }
  function hot(c) { var now = Date.now(), h = heat.get(c); if (!h || now - h.t > 2000) h = { n: 0, t: now }; h.n++; heat.set(c, h); return h.n > 30; }   // ignore HUD text that changes every frame
  function flushSnap() {
    stimer = 0; var list = [];
    sq.forEach(function (c) { if (!hot(c)) scanRoot(c, list); }); sq.clear(); snapAdd(list);
  }
  function startSnap() {
    if (sobs || !document.body) return;
    titleO = document.title;
    var s = []; scan(document.body, s); snapAdd(s);
    sobs = new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        m.addedNodes.forEach(function (x) {
          if (x.nodeType === 1 && x.tagName === 'FONT') return;
          if (x.nodeType === 3 && x.parentNode && x.parentNode.tagName === 'FONT') return;
          if (x.nodeType !== 1 && x.nodeType !== 3) return;
          var c = container(x); if (c && !c.closest('font')) sq.add(c);
        });
      });
      if (sq.size && !stimer) stimer = setTimeout(flushSnap, 25);
    });
    sobs.observe(document.body, { childList: true, subtree: true });
  }
  /* read what Google produced and save it */
  function capture(code) {
    if (!code || code === 'en' || mode !== 'gt' || applied !== code || !isTranslated()) return 0;
    var tm = tmGet(code), added = 0;
    snapH.forEach(function (s) {
      var el = s.el; if (!el.isConnected || !el.querySelector('font')) return;
      var tr = unwrap(el.innerHTML); if (!safeFrag(tr)) return;
      if (learn(tm.h, hk(s.html), hk(tr))) added++;
    });
    snapP.forEach(function (all, p) {
      if (!p.isConnected) { snapP.delete(p); return; }
      var fonts = [], c, i;
      for (c = p.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.tagName === 'FONT') fonts.push(c);
      if (!all.length || fonts.length !== all.length) return;
      for (i = 0; i < all.length; i++) if (all[i].node.isConnected) return;               // Google has not finished this block yet
      for (i = 0; i < all.length; i++) {
        if (!LET.test(all[i].text)) continue;
        var tr = norm(fonts[i].textContent); if (tr && learn(tm.t, norm(all[i].text), tr)) added++;
      }
    });
    snapA.forEach(function (s) {
      var cur = s.el.getAttribute(s.attr);
      if (s.el.isConnected && cur && cur !== s.val && learn(tm.t, norm(s.val), norm(cur))) added++;
    });
    if (titleO !== null && LET.test(titleO) && document.title && document.title !== titleO && learn(tm.t, norm(titleO), norm(document.title))) added++;
    if (added) tmSaveSoon(code);
    return added;
  }
  var capTimer = 0;
  function scheduleCapture(code) {
    [1400, 4500, 12000].forEach(function (ms) { setTimeout(function () { capture(code); }, ms); });
    if (!capTimer) capTimer = setInterval(function () { if (mode === 'gt' && !document.hidden) capture(applied); }, 20000);
  }
  function saveNow() { if (mode === 'gt') capture(applied); tmFlush(); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) saveNow(); });
  window.addEventListener('pagehide', saveNow);

  /* ---------- Google Translate loader ---------- */
  var gtPromise = null;
  function getHost() {
    var h = document.getElementById('google_translate_element');
    if (!h) { h = document.createElement('div'); h.id = 'google_translate_element'; h.setAttribute('aria-hidden', 'true'); (document.body || root).appendChild(h); }
    return h;
  }
  function loadGT() {
    if (gtPromise) return gtPromise;
    gtPromise = new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; gtPromise = null; reject(new Error('timeout')); } }, 15000);
      window.__cosmosGTInit = function () {
        try {
          getHost();
          new google.translate.TranslateElement({
            pageLanguage: 'en',
            includedLanguages: LANGS.map(function (l) { return l.code; }).join(','),
            autoDisplay: false
          }, 'google_translate_element');
          if (!done) { done = true; clearTimeout(t); resolve(); }
        } catch (e) { if (!done) { done = true; clearTimeout(t); gtPromise = null; reject(e); } }
      };
      var s = document.createElement('script');
      s.src = 'https://translate.google.com/translate_a/element.js?cb=__cosmosGTInit';
      s.async = true;
      s.onerror = function () { if (!done) { done = true; clearTimeout(t); gtPromise = null; reject(new Error('network')); } };
      (document.head || root).appendChild(s);
    });
    return gtPromise;
  }

  function wait(test, timeout, step) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        var v = test();
        if (v) return resolve(v);
        if (Date.now() - t0 > timeout) return resolve(null);
        setTimeout(tick, step || 80);
      })();
    });
  }
  function combo() { return document.querySelector('select.goog-te-combo'); }
  function isTranslated() { return root.classList.contains('translated-ltr') || root.classList.contains('translated-rtl'); }
  function fire(el) {
    var ev;
    try { ev = new Event('change', { bubbles: true }); } catch (e) { ev = document.createEvent('HTMLEvents'); ev.initEvent('change', true, true); }
    el.dispatchEvent(ev);
  }
  function hasOption(c, code) { for (var i = 0; i < c.options.length; i++) if (c.options[i].value === code) return true; return false; }
  /* ask Google to give the original English back (works offline: Google keeps the originals in memory) */
  function restoreGoogle() {
    var c0 = combo();
    if (!c0 || !isTranslated()) return Promise.resolve(!isTranslated());
    if (hasOption(c0, 'en')) { c0.value = 'en'; } else { c0.selectedIndex = 0; }
    fire(c0);
    return wait(function () { return !isTranslated(); }, 1500).then(function (ok) { return !!ok; });
  }

  /* ---------- core: apply a language to THIS page ---------- */
  /* mode: 'off' = English, 'gt' = Google translated the page, 'tm' = page shows saved text from this device */
  var current = 'en', applied = 'en', mode = 'off', state = 'idle', token = 0, running = Promise.resolve();

  function reloadClean() {
    ensureUI(); if (veil) veil.classList.add('on');
    setTimeout(function () {
      var u = location.href.split('#')[0].replace(/([?&])lang=[a-z]+&?/i, '$1').replace(/[?&]$/, '');
      location.replace(u);       // GT cleared -> page comes back in English
    }, 300);
  }

  function apply(code, silent) {
    var my = ++token;
    var lang = find(code) || LANGS[0];
    return running = running.then(function () {
      if (my !== token) return;                         // a newer choice already replaced this one
      if (lang.code === applied && (lang.code === 'en' ? (mode === 'off' && !isTranslated()) : (mode === 'tm' || isTranslated()))) { finish(); return; }
      return lang.code === 'en' ? toEnglish(my, silent) : toLang(lang, my, silent);
    }).catch(function () { busy(false); });
  }

  function toEnglish(my, silent) {
    busy(true);
    if (!silent) say('Restoring English…');
    gtCookie('en');
    if (mode === 'tm') { restoreAll(); applied = 'en'; state = 'idle'; finish(); return; }
    if (!isTranslated()) { applied = 'en'; mode = 'off'; state = 'idle'; finish(); return; }
    if (combo()) {
      return restoreGoogle().then(function (ok) {      // try the in-place restore first
        if (my !== token) return;
        if (ok) { applied = 'en'; mode = 'off'; state = 'idle'; finish(); } else { reloadClean(); }   // guaranteed fallback
      });
    }
    reloadClean();
  }

  /* show the text saved on this device */
  function enterTM(lang, res, notice) {
    mode = 'tm'; applied = lang.code; state = 'ready';
    root.classList.add('cl-tm'); root.setAttribute('lang', lang.code);
    startObs(); tmTouch(lang.code); busy(false); finish();
    if (notice && res && res.m > tol(res)) say('Offline: showing the saved ' + lang.english + ' text. Some new text is not saved yet.', 4200);
  }

  function toLang(lang, my, silent) {
    var code = lang.code, saved = tmSize(code) > 0, off = offline();
    var useSaved = saved && (off || PREFER);

    if (useSaved && isTranslated()) {
      // Google's text is on the page: put English back first, then show the saved text
      return restoreGoogle().then(function (ok) {
        if (my !== token) return;
        if (!ok) { busy(false); say('Could not switch language offline. Reload the page once.', 4200); return; }
        mode = 'off'; applied = 'en';
        return toLang(lang, my, silent);
      });
    }
    if (useSaved) {
      var r = replayAll(code);
      if (off || r.m <= tol(r)) { enterTM(lang, r, off); return; }
      restoreAll();                                       // saved text is incomplete and we are online: let Google fill the gaps
    } else if (off) {
      busy(false); state = 'failed';
      say('You are offline and ' + lang.english + ' is not saved yet. Connect once and it will be saved for offline use.', 5200);
      return;
    }
    return viaGoogle(lang, my, silent);
  }

  function viaGoogle(lang, my, silent) {
    if (mode === 'tm') restoreAll();
    state = 'working';
    busy(true);
    if (!silent) say('Translating to ' + lang.native + ' (' + lang.english + ')…');
    gtCookie(lang.code);
    startSnap();                                          // remember the English text before Google changes it

    return loadGT().then(function () {
      return wait(combo, 9000);
    }).then(function (c) {
      if (my !== token) return;
      if (!c) throw new Error('combo');
      if (c.value !== lang.code) { c.value = lang.code; }
      fire(c);
      return wait(function () { return isTranslated() && combo() && combo().value === lang.code; }, 8000).then(function (ok) {
        if (my !== token) return;
        if (!ok) { c.value = lang.code; fire(c); }       // one gentle retry
        return wait(function () { return isTranslated(); }, 5000);
      });
    }).then(function (ok) {
      if (my !== token) return;
      if (!ok) throw new Error('noeffect');
      applied = lang.code; mode = 'gt'; state = 'ready';
      say(lang.native + ' ✓', 1600);
      finish(); scheduleCapture(lang.code);
    }).catch(function () {
      if (my !== token) return;
      busy(false);
      if (!isTranslated() && tmSize(lang.code) > 0) {      // Google could not be reached: use the saved text
        var r = replayAll(lang.code); enterTM(lang, r, true); return;
      }
      state = 'failed';
      say('Could not translate. Check your internet connection and try again.', 4200);
    });
  }
  function finish() { busy(false); if (pill && pill.textContent.indexOf('…') > -1) pill.classList.remove('on'); }

  /* ---------- public setters ---------- */
  function setLang(code, opts) {
    opts = opts || {};
    code = valid(code) || 'en';
    var changed = code !== current;
    current = code;
    if (!opts.quiet || opts.persist) writeStore(code);   // never echo a change that came from another tab (avoids stale write-backs)
    syncSelects();
    decorateLinks();
    if (!opts.quiet) broadcast(code);
    if (changed || opts.force) {
      var p = apply(code, !!opts.silent);
      listeners.forEach(function (fn) { try { fn(code); } catch (e) { } });
      if (!opts.quiet && !opts.silent && code !== 'en') p.then(function () { autoPrefetch(code); });
    }
    return code;
  }

  /* ---------- tell other tabs / iframes ---------- */
  var bc = null;
  try { if ('BroadcastChannel' in window) { bc = new BroadcastChannel('cosmosis-lang'); bc.onmessage = function (e) { if (e.data && e.data.lang) setLang(e.data.lang, { quiet: true }); }; } } catch (e) { }
  function broadcast(code) {
    try { if (bc) bc.postMessage({ lang: code }); } catch (e) { }
    // child iframes (e.g. the 3D viewer inside project.html)
    try { var fr = document.getElementsByTagName('iframe'); for (var i = 0; i < fr.length; i++) { try { fr[i].contentWindow.postMessage({ cosmosisLang: code }, location.origin === 'null' ? '*' : location.origin); } catch (e) { } } } catch (e) { }
  }
  window.addEventListener('storage', function (e) { if (e.key !== KEY) return; var v = readStore();   // always use the latest stored value, not a stale event
    if (v && v !== current) setLang(v, { quiet: true }); });
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin && e.origin !== 'null') return;
    var d = e.data; if (!d || typeof d !== 'object') return;
    if (d.cosmosisLang && valid(d.cosmosisLang) && d.cosmosisLang !== current) setLang(d.cosmosisLang, { quiet: true, persist: true });
    if (d.cosmosisLangAsk && e.source) { try { e.source.postMessage({ cosmosisLang: current }, '*'); } catch (x) { } }
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) { var s = readStore(); if (s && s !== current) setLang(s, { quiet: true }); } });
  /* the connection came back: translate a page that had to stay in English while offline */
  window.addEventListener('online', function () {
    if (current !== 'en' && applied !== current && state !== 'working') apply(current, true);
  });

  /* ---------- selects & links ---------- */
  function fillSelect(sel) {
    if (!sel.options.length) {
      sel.innerHTML = LANGS.map(function (l) { return '<option value="' + l.code + '">' + (l.native === l.english ? l.english : l.native + ' (' + l.english + ')') + '</option>'; }).join('');
    }
    sel.value = current;
  }
  function syncSelects() {
    var all = document.querySelectorAll('select[data-cosmos-lang],#languageSelect');
    for (var i = 0; i < all.length; i++) { fillSelect(all[i]); }
  }
  function withLang(href) {
    if (!href || /^(#|mailto:|tel:|javascript:|https?:|\/\/|data:|blob:)/i.test(href)) return href;
    if (!/\.html?(?:[?#]|$)/i.test(href)) return href;
    var hash = '', q = '', base = href, i = base.indexOf('#');
    if (i > -1) { hash = base.slice(i); base = base.slice(0, i); }
    i = base.indexOf('?'); if (i > -1) { q = base.slice(i + 1); base = base.slice(0, i); }
    q = q.split('&').filter(function (p) { return p && p.indexOf('lang=') !== 0; });
    if (current !== 'en') q.push('lang=' + current);
    return base + (q.length ? '?' + q.join('&') : '') + hash;
  }
  function decorateLinks() {
    var a = document.querySelectorAll('a[href]');
    for (var i = 0; i < a.length; i++) {
      var raw = a[i].getAttribute('href'), n = withLang(raw);
      if (n !== raw) a[i].setAttribute('href', n);
    }
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return; var raw = a.getAttribute('href'), n = withLang(raw); if (n !== raw) a.setAttribute('href', n);
  }, true);

  /* ======================================================================
   *  SAVE THE WHOLE SITE FOR OFFLINE  (hidden frames, one page at a time)
   *  Each hidden page loads in the chosen language, Google translates it, and the
   *  result is saved by that page. Nothing is shown on screen.
   * ====================================================================== */
  var prepBusy = false, prepToken = 0;
  function loadHidden(page, code, limit) {
    return new Promise(function (resolve) {
      var f = document.createElement('iframe'), fin = false, poll = 0, t0 = Date.now(), readyAt = 0;
      f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.title = 'saving language for offline use';
      f.style.cssText = 'position:fixed;left:-9999px;top:0;width:1100px;height:800px;border:0;opacity:0;pointer-events:none';
      function end() {
        if (fin) return; fin = true; clearInterval(poll);
        try { var L = f.contentWindow.CosmosLang; if (L && L.flush) L.flush(); } catch (e) { }
        setTimeout(function () { try { f.remove(); } catch (e) { } resolve(); }, 80);
      }
      f.src = page + (page.indexOf('?') < 0 ? '?' : '&') + 'lang=' + code + '&cxprep=1';
      document.body.appendChild(f);
      poll = setInterval(function () {
        if (Date.now() - t0 > limit) return end();
        try {
          var L = f.contentWindow && f.contentWindow.CosmosLang; if (!L) return;
          var s = L.status();
          if (s.state === 'failed') return end();
          if (s.state === 'ready') { if (!readyAt) readyAt = Date.now(); if (Date.now() - readyAt > 2200) end(); }
        } catch (e) { }
      }, 400);
    });
  }
  function prepareOffline(code, opts) {
    code = valid(code || current) || 'en'; opts = opts || {};
    if (code === 'en' || prepBusy || PREP || !document.body) return Promise.resolve(0);
    if (offline()) return Promise.resolve(0);
    var skip = Array.isArray(CFG.langPrefetchSkip) ? CFG.langPrefetchSkip : [];
    var here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    var pages = (opts.pages || PAGES).filter(function (p) { return p.toLowerCase() !== here && skip.indexOf(p) < 0 && !(here === '' && p === 'index.html'); });
    var my = ++prepToken, done = 0; prepBusy = true;
    saveNow();
    return pages.reduce(function (chain, pg) {
      return chain.then(function () {
        if (my !== prepToken || current !== code || offline()) return;
        return loadHidden(pg, code, 28000).then(function () { done++; if (opts.onProgress) { try { opts.onProgress(done, pages.length); } catch (e) { } } });
      });
    }, Promise.resolve()).then(function () {
      prepBusy = false;
      delete tmCache[code];                                // other pages added entries: read them fresh next time
      if (my === prepToken && current === code) {
        var m = metaGet(); (m[code] = m[code] || {}).p = Date.now(); metaSet(m);
        say((find(code).native) + ' saved for offline use ✓', 3000);
      }
      return done;
    }, function () { prepBusy = false; return done; });
  }
  function autoPrefetch(code) {
    if (CFG.langPrefetch === false || PREP || code === 'en') return;
    var conn = navigator.connection || {};
    if (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '')) return;
    var m = metaGet(), at = (m[code] && m[code].p) || 0;
    if (Date.now() - at < 14 * 86400000) return;           // saved in the last 14 days
    setTimeout(function () {
      if (current !== code || applied !== code || offline() || document.hidden) return;
      prepareOffline(code);
    }, 6000);
  }

  function status() {
    var m = metaGet(), saved = {};
    Object.keys(m).forEach(function (c) { saved[c] = { items: m[c].n || 0, used: m[c].u || 0, pagesSaved: m[c].p || 0 }; });
    return { state: state, mode: mode, applied: applied, current: current, online: !offline(), saved: saved };
  }
  function clearSaved(code) {
    var codes = code ? [code] : LANGS.map(function (l) { return l.code; }), m = metaGet();
    codes.forEach(function (c) { try { localStorage.removeItem(TMP + c); } catch (e) { } delete tmCache[c]; delete tmDirty[c]; delete m[c]; });
    metaSet(m);
  }

  /* ---------- boot ---------- */
  current = readParam() || readStore() || readCookie() || 'en';
  writeStore(current);
  if (current !== 'en') gtCookie(current);            // so Google translates the page the moment its script runs
  if (current !== 'en' && offline() && !PREP) {        // offline: keep the page hidden for a moment so English never flashes
    try { if (tmSize(current) > 0) { root.classList.add('cl-hold'); holdTimer = setTimeout(unhold, 2500); } } catch (e) { }
  }

  function boot() {
    ensureUI(); syncSelects(); decorateLinks();
    if (current !== 'en') { startSnapIfOnline(); apply(current, true); } else unhold();
    // inside an iframe? ask the parent page what language it is in right now
    if (window.parent && window.parent !== window) { try { window.parent.postMessage({ cosmosisLangAsk: 1 }, '*'); } catch (e) { } }
  }
  function startSnapIfOnline() { if (!offline() && !(PREFER && tmSize(current) > 0)) startSnap(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.CosmosLang = {
    list: LANGS,
    get: function () { return current; },
    set: function (c, o) { return setLang(c, o); },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    url: withLang,
    syncSelects: syncSelects,
    status: status,
    flush: saveNow,
    prepareOffline: prepareOffline,
    clearSaved: clearSaved
  };
})();
