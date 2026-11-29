/*! COSMOSIS script8.js - launch kit: HTTPS, cookie consent + Google Analytics (once), app install popup + button, alt-text safety net, form spam protection, reviews and contact form.
 * Add <script src="script8.js" defer></script> to a page. Settings go in window.COSMOSIS_CONFIG BEFORE this file loads:
 *   window.COSMOSIS_CONFIG = { gaId: 'G-XXXXXXXXXX', turnstileKey: '0x4AAAA...' }   (both optional; nothing loads until they are set) */
(function () {
  'use strict';
  if (window.CosmosConsent) return;
  var CFG = window.COSMOSIS_CONFIG || {}, GA = CFG.gaId || '', TS = CFG.turnstileKey || '', KEY = 'cosmosis_consent';
  var $ = function (id) { return document.getElementById(id); };
  /* a COSMOSIS page shown inside another COSMOSIS page (the 3D viewers): the outer page already handles analytics, cookie choices and the app popup */
  var EMB = (function () { try { return window.parent !== window && !!window.parent.CosmosConsent; } catch (e) { return false; } })();
  function jget(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function say(m, t) { if (typeof showToast === 'function') showToast(m, t || 'info'); }

  /* 9. HTTPS everywhere (local networks stay on http so development keeps working) */
  try { if (location.protocol === 'http:' && !/^(localhost|127\.|192\.168\.|10\.|\[::1\])/.test(location.hostname)) location.replace('https://' + location.host + location.pathname + location.search + location.hash); } catch (e) { }

  /* 12 + 13. Google Analytics only after the visitor says yes */
  function loadGA() {
    /* once per visit: never inside an embedded COSMOSIS page, never twice, and never if a Google tag is already on the page */
    if (EMB || window.__gaOn || !/^G-[A-Z0-9]{6,}$/.test(GA) || GA === 'G-XXXXXXXXXX') return; window.__gaOn = 1;
    if (document.querySelector('script[src*="googletagmanager.com/gtag/js"]') || window.__gaTag) return; window.__gaTag = 1;
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA; document.head.appendChild(s);
    window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); }; gtag('js', new Date()); gtag('config', GA, { anonymize_ip: true });
  }
  function state() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function choose(v) { try { localStorage.setItem(KEY, v); } catch (e) { } if (v === 'granted') loadGA(); else if (GA) window['ga-disable-' + GA] = true; var b = $('cx-consent'); if (b) b.remove(); }
  function banner() {
    if (EMB || $('cx-consent') || !document.body) return;
    if (!$('cx-consent-css')) { var st = document.createElement('style'); st.id = 'cx-consent-css'; st.textContent = '#cx-consent{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));translate:-50% 0;z-index:2147482000;width:min(560px,calc(100vw - 24px));padding:16px 18px;border-radius:16px;color:#eef2fb;font:13px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:linear-gradient(145deg,rgba(255,255,255,.14),rgba(255,255,255,.05));border:1px solid rgba(255,255,255,.2);-webkit-backdrop-filter:blur(20px) saturate(160%);backdrop-filter:blur(20px) saturate(160%);box-shadow:0 18px 50px rgba(0,0,0,.55)}#cx-consent p{margin:0 0 12px}#cx-consent a{color:#7dd3fc}#cx-consent .r{display:flex;gap:10px;flex-wrap:wrap}#cx-consent button{cursor:pointer;border-radius:10px;padding:8px 16px;font:600 13px system-ui;border:1px solid rgba(255,255,255,.25);background:transparent;color:#eef2fb}#cx-consent button.y{background:#7c3aed;border-color:#7c3aed}#cx-consent button:focus-visible{outline:2px solid #7dd3fc;outline-offset:2px}'; document.head.appendChild(st); }
    var d = document.createElement('div'); d.id = 'cx-consent'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Cookie choices');
    d.innerHTML = '<p>We use Google Analytics to count visits and improve COSMOSIS. It only starts if you accept. Your lessons, scores and login stay in this browser either way. <a href="index20.html">Privacy policy</a></p><div class="r"><button type="button" class="y" data-v="granted">Accept analytics</button><button type="button" data-v="denied">No thanks</button></div>';
    d.addEventListener('click', function (e) { var v = e.target.getAttribute && e.target.getAttribute('data-v'); if (v) choose(v); });
    document.body.appendChild(d);
  }
  window.CosmosConsent = { open: banner, state: state };
  if (state() === 'granted') loadGA();

  /* 5. alt text safety net for any image that arrives without it */
  function fixAlt(img) {
    if (img.hasAttribute('alt')) return;
    var t = img.getAttribute('aria-label') || img.title || (img.closest('figure') ? img.closest('figure').textContent.trim().slice(0, 90) : '') || (img.currentSrc || img.src || '').split('/').pop().split('?')[0].replace(/\.\w+$/, '').replace(/[-_%0-9]+/g, ' ').trim();
    img.setAttribute('alt', t || 'COSMOSIS image');
  }

  /* 10. spam protection: hidden trap field, human-speed check, optional Cloudflare Turnstile */
  function turnstile(slot) {
    var go = function () { try { window.turnstile.render(slot, { sitekey: TS, theme: 'dark' }); } catch (e) { } };
    if (window.turnstile) return go();
    var s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = go; document.head.appendChild(s);
  }
  function token(form) { var t = form.querySelector('[name="cf-turnstile-response"]'); return t ? t.value : ''; }
  function guard(form) {
    if (form._g) return; form._g = 1;
    var hp = document.createElement('input'); hp.type = 'text'; hp.name = 'website'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true'); hp.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0'; form.appendChild(hp);
    var t0 = Date.now(); form.addEventListener('focusin', function () { if (!form._t) form._t = Date.now(); }, true);
    form.addEventListener('submit', function (e) {
      var bad = hp.value || Date.now() - (form._t || t0) < 2500 || (TS && !token(form));
      if (bad) { e.preventDefault(); e.stopImmediatePropagation(); say(TS && !token(form) ? 'Please tick "Verify you are human" first.' : 'Please take a moment and try again.'); }
    }, true);
    var slot = form.querySelector('[data-turnstile]'); if (slot && TS) turnstile(slot);
  }

  /* 15. six review boxes on the home page - text comes from script9.js, so only reviews you wrote are shown */
  function renderReviews() {
    var g = $('reviewGrid'); if (!g) return; var list = Array.isArray(CFG.reviews) ? CFG.reviews : [], h = '';
    for (var i = 0; i < 6; i++) {
      var r = list[i] || {}, text = String(r.text || '').trim(), n = Math.max(1, Math.min(5, Math.round(+r.rating) || 5));
      h += text ? '<article class="rv-box"><div class="rv-st" role="img" aria-label="' + n + ' out of 5 stars">' + '&#9733;'.repeat(n) + '&#9734;'.repeat(5 - n) + '</div><p class="rv-tx">&ldquo;' + esc(text.slice(0, 400)) + '&rdquo;</p><footer><b>' + esc(r.name || 'COSMOSIS learner') + '</b>' + (r.role ? '<span>' + esc(r.role) + '</span>' : '') + '</footer></article>'
        : '<article class="rv-box rv-empty" aria-label="Review placeholder"><div class="rv-st" aria-hidden="true">&#9734;&#9734;&#9734;&#9734;&#9734;</div><p class="rv-tx">Your review goes here.</p></article>';
    }
    g.innerHTML = h;
  }
  function wireForms() { document.querySelectorAll('form[onsubmit*="handlePostDispatch"]').forEach(guard); }

  function reviewCss() {
    if ($('rv-css')) return; var st = document.createElement('style'); st.id = 'rv-css';
    st.textContent = '#reviewGrid .rv-box{border-radius:20px;padding:22px;min-height:190px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.18);-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 16px 36px -16px rgba(0,0,0,.6);transition:transform .25s,border-color .25s}#reviewGrid .rv-box:hover{transform:translateY(-3px);border-color:rgba(125,211,252,.45)}#reviewGrid .rv-st{color:#f5b942;letter-spacing:3px;font-size:18px}#reviewGrid .rv-tx{margin:0;font-size:15px;line-height:1.6;opacity:.92}#reviewGrid .rv-box footer{display:flex;flex-direction:column;gap:2px;font-size:13px}#reviewGrid .rv-box footer span{opacity:.65}#reviewGrid .rv-empty{border-style:dashed;opacity:.7;justify-content:center;align-items:center;text-align:center}#reviewGrid .rv-empty .rv-st{color:rgba(245,185,66,.5)}';
    document.head.appendChild(st);
  }
  /* 16. COSMOSIS app: ONE install popup for brand-new visitors, a "Download our app" button at the bottom of the home page, and a compact layout inside the installed app */
  var APPK = 'cosmosis_app_seen', deferredInstall = null;
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function inApp() { try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true; } catch (e) { return false; } }
  var APP = inApp();
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  if (APP) {
    document.documentElement.classList.add('cx-app');
    /* inside the installed app everything is made smaller so every part fits on the screen */
    var ac = document.createElement('style'); ac.id = 'cx-app-compact';
    ac.textContent = 'html.cx-app{font-size:14px!important;-webkit-text-size-adjust:100%}' +
      'html.cx-app body{overflow-x:hidden;max-width:100vw}' +
      'html.cx-app h1{font-size:clamp(1.55rem,7vw,2.5rem)!important;line-height:1.15!important}' +
      'html.cx-app h2{font-size:clamp(1.25rem,5.4vw,1.9rem)!important;line-height:1.2!important}' +
      'html.cx-app h3{font-size:clamp(1.05rem,4.4vw,1.4rem)!important}' +
      'html.cx-app [class*="py-16"],html.cx-app [class*="py-20"],html.cx-app [class*="py-24"],html.cx-app [class*="py-32"]{padding-top:2.25rem!important;padding-bottom:2.25rem!important}' +
      'html.cx-app img,html.cx-app video,html.cx-app iframe{max-width:100%}html.cx-app pre{overflow-x:auto}' +
      'html.cx-app #cq-dock{transform:translateY(-50%) scale(.82);transform-origin:left center}';
    document.head.appendChild(ac);
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; });
  window.addEventListener('appinstalled', function () { deferredInstall = null; lset(APPK, 'shown'); closeApp(); syncAppBtn(); });
  function syncAppBtn() { document.querySelectorAll('[data-install-app]').forEach(function (b) { b.style.display = APP ? 'none' : ''; }); }
  function closeApp() { var d = $('cx-app-pop'); if (d) d.remove(); document.removeEventListener('keydown', appKey, true); }
  function appKey(e) { if (e.key === 'Escape') closeApp(); }
  function appPopup() {
    if (APP || $('cx-app-pop') || !document.body) return;
    if (!$('cx-app-css')) {
      var st = document.createElement('style'); st.id = 'cx-app-css';
      st.textContent = '#cx-app-pop{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));translate:-50% 0;z-index:2147482100;width:min(460px,calc(100vw - 24px));padding:16px 18px;border-radius:18px;color:#eef2fb;font:13px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:linear-gradient(145deg,rgba(30,24,64,.94),rgba(10,14,34,.94));border:1px solid rgba(255,255,255,.2);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);box-shadow:0 18px 50px rgba(0,0,0,.55)}' +
        '#cx-app-pop .h{display:flex;gap:12px;align-items:center}#cx-app-pop img{width:44px;height:44px;border-radius:11px;flex:none}#cx-app-pop b{display:block;font-size:15px}#cx-app-pop p{margin:2px 0 0;color:#c9d6ee}' +
        '#cx-app-pop .r{display:flex;gap:10px;margin-top:14px}#cx-app-pop button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 14px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer}' +
        '#cx-app-pop button.y{background:linear-gradient(135deg,#7c3aed,#4f46e5);border-color:transparent}#cx-app-pop svg{width:16px;height:16px}#cx-app-pop button:focus-visible{outline:2px solid #7dd3fc;outline-offset:2px}';
      document.head.appendChild(st);
    }
    var can = !!deferredInstall;
    var how = isIOS() ? 'Tap the Share button in Safari, then choose \u201cAdd to Home Screen\u201d.' : 'Open your browser menu, then choose \u201cInstall app\u201d or \u201cAdd to Home screen\u201d.';
    var dl = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M5 21h14"/></svg>';
    var d = document.createElement('div'); d.id = 'cx-app-pop'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Get the COSMOSIS app');
    d.innerHTML = '<div class="h"><img src="icon2.png" alt="COSMOSIS app icon"><div><b>Get the COSMOSIS app</b><p>' + (can ? 'Open COSMOSIS from your home screen, full screen and fast.' : how) + '</p></div></div>' +
      '<div class="r">' + (can ? '<button type="button" class="y" data-a="go">' + dl + 'Install app</button>' : '') + '<button type="button" data-a="no">' + (can ? 'Not now' : 'Got it') + '</button></div>';
    d.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('[data-a]'); if (!a) return; if (a.getAttribute('data-a') === 'go') installApp(); else closeApp(); });
    document.body.appendChild(d); document.addEventListener('keydown', appKey, true);
    var f = d.querySelector('button.y') || d.querySelector('button'); if (f) f.focus({ preventScroll: true });
  }
  function installApp() {
    if (APP) return;
    if (deferredInstall) {
      var p = deferredInstall; deferredInstall = null; closeApp();
      try { p.prompt(); p.userChoice.then(function () { syncAppBtn(); }); } catch (e) { appPopup(); }
      return;
    }
    closeApp(); appPopup();   /* no install prompt on this browser: show the steps for it */
  }
  function appBoot() {
    syncAppBtn();
    document.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-install-app]'); if (t) { e.preventDefault(); installApp(); } });
    if (EMB || APP) return;
    var v = lget(APPK);
    if (v === null) { lset(APPK, state() === null ? 'pending' : 'skip'); v = lget(APPK); }   /* new visitor = no earlier cookie choice and no app popup yet */
    if (v !== 'pending') return;
    var waited = 0;
    setTimeout(function wait() {
      var am = $('authModal'), busy = $('cx-consent') || (am && !am.classList.contains('hidden'));
      if (busy && waited < 400000) { waited += 1500; return setTimeout(wait, 1500); }
      if (busy) return;
      if (!deferredInstall && !isIOS()) { if (waited < 12000) { waited += 1500; return setTimeout(wait, 1500); } return; }   /* nothing to install with on this browser */
      lset(APPK, 'shown'); appPopup();
    }, 2500);   /* after the cookie banner has had time to appear */
  }
  function boot() {
    reviewCss();
    document.querySelectorAll('img').forEach(fixAlt);
    new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (x) { if (x.nodeType !== 1) return; if (x.tagName === 'IMG') fixAlt(x); else if (x.querySelectorAll) x.querySelectorAll('img').forEach(fixAlt); }); }); }).observe(document.body, { childList: true, subtree: true });
    wireForms(); renderReviews();
    if (state() === null && !EMB) setTimeout(banner, 900);
    appBoot();
    document.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-cookie-settings]'); if (t) { e.preventDefault(); banner(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
