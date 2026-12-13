/* COSMOSIS bot guard + real-email check.
   Add to index.html, inside <head>, after the other scripts:
       <script src="script12.js" defer></script>
   Needs code1.gs in your Apps Script. */
(function () {
    'use strict';
    if (window.__cosmosBotGuard) return;
    window.__cosmosBotGuard = true;

    var CFG = {
        TURNSTILE_SITE_KEY: '0x4AAAAAAGtV-_wfzYZKUiF2', /* public site key (safe to show) */
        MIN_FORM_MS: 1500,        /* a form sent faster than this is a bot */
        MAX_FAILS: 5,             /* wrong passwords before a 5 minute lock on this device */
        LOCK_MS: 5 * 60 * 1000,
        RESEND_SEC: 60,
        DNS_TIMEOUT: 4000
    };
    var BAD = 'Use a correct email address.';

    var $ = function (id) { return document.getElementById(id); };
    function toast(m, t) { try { if (window.showToast) window.showToast(m, t || 'info'); } catch (e) { } }
    function sheetOn() { try { return typeof window.sheetsEnabled === 'function' && window.sheetsEnabled(); } catch (e) { return false; } }

    /* ---------- lists ---------- */
    var DISPOSABLE = ('mailinator.com guerrillamail.com guerrillamail.net guerrillamail.org sharklasers.com grr.la 10minutemail.com 10minutemail.net tempmail.com temp-mail.org temp-mail.io tempmail.net throwawaymail.com yopmail.com yopmail.net yopmail.fr trashmail.com trashmail.net getnada.com nada.email maildrop.cc dispostable.com fakeinbox.com mailnesia.com mintemail.com mohmal.com emailondeck.com spamgourmet.com discard.email burnermail.io tmail.ws tmpmail.org tmpmail.net moakt.com mytemp.email inboxkitten.com mail.tm 1secmail.com 1secmail.net 1secmail.org dropmail.me luxusmail.org linshiyouxiang.net minuteinbox.com anonaddy.me getairmail.com fakemail.net emailfake.com spambox.us mailcatch.com mvrht.net tempinbox.com tempr.email').split(' ');
    var DIS = {}; DISPOSABLE.forEach(function (d) { DIS[d] = 1; });
    var FAKE = { 'example.com': 1, 'example.org': 1, 'example.net': 1, 'test.com': 1, 'domain.com': 1, 'email.com': 1, 'mail.com': 0, 'abc.com': 1, 'xyz.com': 1, 'asdf.com': 1, 'sample.com': 1, 'noemail.com': 1, 'none.com': 1 };
    var TYPOS = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmal.com': 'gmail.com', 'gmeil.com': 'gmail.com', 'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yhoo.com': 'yahoo.com', 'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'outloo.com': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.con': 'icloud.com', 'protonmail.con': 'protonmail.com' };
    var SYNTAX = /^[A-Za-z0-9._%+\-]{1,64}@([A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;

    /* ---------- state ---------- */
    var shownAt = Date.now(), humanSeen = false, verified = null, pendingEmail = '', wid = null, tok = '', timer = 0;
    var dnsCache = {};
    var _sheetCall = window.sheetCall, _runAuth = window.runAuth, _guest = window.continueAsGuest, _switch = window.switchAuthTab;
    if (typeof _sheetCall !== 'function' || typeof _runAuth !== 'function') { console.warn('[bot guard] main login code not found, guard not installed'); return; }

    /* ---------- device lock after repeated wrong passwords ---------- */
    function lockInfo() { try { return JSON.parse(localStorage.getItem('cosmosis_bot_lock')) || { n: 0, until: 0 }; } catch (e) { return { n: 0, until: 0 }; } }
    function lockSave(o) { try { localStorage.setItem('cosmosis_bot_lock', JSON.stringify(o)); } catch (e) { } }
    function lockedFor() { var l = lockInfo(); return l.until > Date.now() ? Math.ceil((l.until - Date.now()) / 60000) : 0; }
    function lockFail() { var l = lockInfo(); if (l.until && l.until <= Date.now()) l = { n: 0, until: 0 }; l.n++; if (l.n >= CFG.MAX_FAILS) { l.until = Date.now() + CFG.LOCK_MS; l.n = 0; } lockSave(l); }
    function lockClear() { lockSave({ n: 0, until: 0 }); }

    /* ---------- injected UI ---------- */
    function injectUi() {
        var st = document.createElement('style'); st.id = 'bot-guard-css';
        st.textContent =
            '#authModal #otpPanel{display:none}' +
            '#authModal #aCard.otp-mode > :not(#otpPanel){display:none!important}' +
            '#authModal #aCard.otp-mode #otpPanel{display:block}' +
            '#authModal .bot-hp{position:absolute!important;left:-9999px!important;top:auto!important;width:1px!important;height:1px!important;overflow:hidden!important}' +
            '#authModal #botWidget{min-height:65px;margin:2px 0 10px}' +
            '#authModal #otpInput{letter-spacing:.45em;text-align:center;font-size:1.4rem;font-family:Orbitron,monospace;font-weight:700}' +
            '#authModal .a-note{font-size:.8rem;color:var(--a-soft);margin-top:12px;line-height:1.45}' +
            '#authModal .a-row2{display:flex;justify-content:space-between;gap:10px;margin-top:14px;flex-wrap:wrap}';
        document.head.appendChild(st);

        var form = $('authForm'), btn = $('authSubmitBtn'), card = $('aCard');
        if (!form || !btn || !card) return false;

        var hp = document.createElement('div'); hp.className = 'bot-hp'; hp.setAttribute('aria-hidden', 'true');
        hp.innerHTML = '<label>Leave this empty<input type="text" id="botHp" name="bot_field_x" tabindex="-1" autocomplete="off"></label>';
        form.appendChild(hp);

        var w = document.createElement('div'); w.id = 'botWidget'; form.insertBefore(w, btn);

        var p = document.createElement('div'); p.id = 'otpPanel'; p.setAttribute('role', 'group'); p.setAttribute('aria-labelledby', 'otpH');
        p.innerHTML =
            '<h1 class="a-h" id="otpH">Check your email</h1>' +
            '<p class="a-sub">We sent a 6-digit code to <b id="otpTo" translate="no"></b>.</p>' +
            '<div class="a-field" id="otpField"><label for="otpInput">Verification code</label>' +
            '<input type="text" id="otpInput" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="000000">' +
            '<p class="a-err" id="otpErr" aria-live="polite"></p></div>' +
            '<button type="button" class="a-submit" id="otpGo">Verify and create account</button>' +
            '<div class="a-row2"><button type="button" class="a-link" id="otpResend">Resend code</button>' +
            '<button type="button" class="a-link" id="otpBack">Use a different email</button></div>' +
            '<p class="a-note">No code after a minute? Check spam. If it still does not arrive, the email is probably not correct. Go back and use a correct email.</p>';
        card.appendChild(p);

        $('otpGo').addEventListener('click', verifyCode);
        $('otpInput').addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 6); setOtpErr(''); if (this.value.length === 6) verifyCode(); });
        $('otpInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); verifyCode(); } });
        $('otpResend').addEventListener('click', resend);
        $('otpBack').addEventListener('click', function () { hideOtp(); var e = $('emailInput'); if (e) { e.focus(); e.select(); } });

        ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
            $('authModal').addEventListener(ev, function (e) { if (e.isTrusted) humanSeen = true; }, true);
        });
        return true;
    }
    function setOtpErr(m) { var e = $('otpErr'); if (e) e.textContent = m || ''; var f = $('otpField'); if (f) f.classList.toggle('err', !!m); }
    function shake() { var c = $('aCard'); if (!c) return; c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); }
    function emailErr(m) { if (typeof window.authSetErr === 'function') window.authSetErr('emailInput', m); if (m) shake(); }

    /* ---------- Cloudflare Turnstile ---------- */
    function renderWidget() {
        var host = $('botWidget'); if (!host || wid !== null || !window.turnstile) return;
        wid = window.turnstile.render(host, {
            sitekey: CFG.TURNSTILE_SITE_KEY, theme: 'light', size: 'flexible', 'refresh-expired': 'auto',
            callback: function (t) { tok = t; },
            'expired-callback': function () { tok = ''; },
            'error-callback': function () { tok = ''; }
        });
    }
    function loadTurnstile() {
        if (window.turnstile) { renderWidget(); return; }
        var s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.defer = true;
        s.onload = renderWidget; s.onerror = function () { toast('The security check could not load. Turn off ad blockers for this site and reload.', 'error'); };
        document.head.appendChild(s);
    }
    function takeToken() {
        return new Promise(function (res, rej) {
            var t0 = Date.now(), told = false;
            (function wait() {
                if (tok) { var t = tok; tok = ''; try { window.turnstile.reset(wid); } catch (e) { } return res(t); }
                var ms = Date.now() - t0;
                if (ms > 2500 && !told) { told = true; toast('Finishing the security check. If a box appears, tick it.', 'info'); }
                if (ms > 25000) return rej(new Error('timeout'));
                if (!window.turnstile && ms > 9000) return rej(new Error('blocked'));
                setTimeout(wait, 150);
            })();
        });
    }

    /* ---------- email checks ---------- */
    function dns(name, type) {
        var c = new AbortController(), t = setTimeout(function () { c.abort(); }, CFG.DNS_TIMEOUT);
        return fetch('https://dns.google/resolve?name=' + encodeURIComponent(name) + '&type=' + type, { signal: c.signal, headers: { accept: 'application/dns-json' } })
            .then(function (r) { return r.json(); }).then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
    }
    /* true = can receive mail, false = cannot, null = could not check (network) */
    function domainCanReceive(domain) {
        if (domain in dnsCache) return Promise.resolve(dnsCache[domain]);
        return dns(domain, 'MX').then(function (j) {
            if (j.Status === 3) return false;
            var mx = (j.Answer || []).filter(function (a) { return a.type === 15; });
            if (mx.length) return !mx.every(function (a) { return /^0\s+\.?$/.test(String(a.data).trim()); });
            return dns(domain, 'A').then(function (k) { return k.Status === 0 && !!(k.Answer && k.Answer.length); });
        }).then(function (v) { dnsCache[domain] = v; return v; }, function () { return null; });
    }
    function emailProblem(email) {
        var m = /^([^@\s]+)@([^@\s]+)$/.exec(email);
        if (!m || !SYNTAX.test(email) || /\.\./.test(email) || m[1][0] === '.' || m[1].slice(-1) === '.') return Promise.resolve(BAD);
        var domain = m[2].toLowerCase();
        if (FAKE[domain]) return Promise.resolve(BAD);
        if (TYPOS[domain]) return Promise.resolve(BAD + ' Did you mean ' + m[1] + '@' + TYPOS[domain] + '?');
        if (DIS[domain]) return Promise.resolve('Temporary email addresses are not allowed. ' + BAD);
        return domainCanReceive(domain).then(function (ok) { return ok === false ? BAD + ' The domain "' + domain + '" cannot receive email.' : ''; });
    }

    /* ---------- server calls ---------- */
    function botInfo() { var h = $('botHp'); return { hp: h ? h.value : '', ms: Date.now() - shownAt, human: humanSeen ? 1 : 0 }; }

    /* adds the bot fields to every login-related request and counts wrong passwords */
    window.sheetCall = function (payload) {
        if (!payload || !/^(signin|signup|experience)$/.test(payload.action)) return _sheetCall(payload);
        var b = botInfo(), em = String(payload.email || '').toLowerCase();
        if (payload.action === 'signup' && verified && verified.email === em) b.vt = verified.vt;
        payload.bot = b; /* set on the original object so a queued retry keeps it */
        return _sheetCall(payload).then(function (r) {
            if (payload.action === 'signin') { if (r && r.ok) lockClear(); else if (r && (r.error === 'badpass' || r.error === 'notfound')) lockFail(); }
            if (r && r.error === 'ratelimit') toast('Too many tries. Please wait a few minutes.', 'error');
            if (r && r.error === 'bademail') emailErr(BAD);
            if (r && r.error === 'verify') toast('Please verify your email with the code again.', 'error');
            return r;
        });
    };

    function humanCheck(email, purpose) {
        return takeToken().then(function (ts) {
            if (!sheetOn()) return true; /* no server to ask: the page can only check that the widget produced a token */
            return _sheetCall({ action: 'bot_check', email: email || '', purpose: purpose || '', ts: ts, bot: botInfo() }).then(function (r) {
                if (r && r.ok) return true;
                if (r && r.error === 'bademail') { emailErr(BAD); return false; }
                toast(r && r.network ? 'Could not reach the verification server. Check your connection.' : 'Bot check failed. Please try again.', 'error');
                return false;
            });
        }, function () {
            toast('Could not run the security check. Reload the page and try again.', 'error'); return false;
        });
    }
    function basicHuman() {
        var h = $('botHp');
        if (h && h.value) return false;                                  /* honeypot filled: silent stop */
        if (Date.now() - shownAt < CFG.MIN_FORM_MS || !humanSeen) { toast('Please wait a moment, then try again.', 'info'); return false; }
        return true;
    }

    /* ---------- email code step ---------- */
    function showOtp(email) {
        pendingEmail = email; $('otpTo').textContent = email; $('otpInput').value = ''; setOtpErr('');
        $('aCard').classList.add('otp-mode'); startTimer(); setTimeout(function () { $('otpInput').focus(); }, 50);
    }
    function hideOtp() { var c = $('aCard'); if (c) c.classList.remove('otp-mode'); clearInterval(timer); }
    function startTimer() {
        var left = CFG.RESEND_SEC, b = $('otpResend'); clearInterval(timer); b.disabled = true;
        (function tick() { b.textContent = left > 0 ? 'Resend code in ' + left + 's' : 'Resend code'; })();
        timer = setInterval(function () { left--; if (left <= 0) { clearInterval(timer); b.disabled = false; b.textContent = 'Resend code'; } else b.textContent = 'Resend code in ' + left + 's'; }, 1000);
    }
    function sendCode(email) {
        if (!sheetOn()) { toast('Email verification needs the server connected. Please try again later.', 'error'); return Promise.resolve(false); }
        return _sheetCall({ action: 'bot_send_code', email: email, bot: botInfo() }).then(function (r) {
            if (r && r.ok) return true;
            var e = r && r.error;
            if (e === 'bademail') emailErr(BAD);
            else if (e === 'exists') toast('This email is already registered. Please sign in.', 'info');
            else if (e === 'ratelimit') toast('Too many codes requested. Wait 15 minutes, then try again.', 'error');
            else if (e === 'quota' || e === 'busy') toast('The email service is busy right now. Please try again later.', 'error');
            else if (e === 'bot') toast('Security check expired. Press the button again.', 'error');
            else toast(r && r.network ? 'Could not reach the server. Check your connection.' : 'Could not send the code. Please try again.', 'error');
            return false;
        });
    }
    function resend() {
        var b = $('otpResend'); b.disabled = true;
        sendCode(pendingEmail).then(function (ok) { if (ok) { toast('A new code was sent.', 'success'); startTimer(); setOtpErr(''); } else { hideOtp(); } });
    }
    function verifyCode() {
        var code = ($('otpInput').value || '').replace(/\D/g, ''), go = $('otpGo');
        if (code.length !== 6) { setOtpErr('Enter the 6-digit code from your email.'); return; }
        if (go.disabled) return; go.disabled = true; go.textContent = 'Checking...';
        _sheetCall({ action: 'bot_verify_code', email: pendingEmail, code: code, bot: botInfo() }).then(function (r) {
            go.disabled = false; go.textContent = 'Verify and create account';
            if (r && r.ok && r.vt) {
                verified = { email: pendingEmail, vt: r.vt, at: Date.now() };
                hideOtp(); toast('Email verified.', 'success');
                return _runAuth();
            }
            var e = r && r.error;
            if (e === 'wrong') setOtpErr('That code is not correct.' + (r.left != null ? ' ' + r.left + ' tries left.' : '') + ' Check the code, or go back and use a correct email.');
            else if (e === 'expired') setOtpErr('The code expired. Press Resend code.');
            else if (e === 'locked') setOtpErr('Too many wrong codes. Go back, use a correct email and request a new code.');
            else setOtpErr(r && r.network ? 'Could not reach the server. Check your connection.' : 'Could not check the code. Please try again.');
        });
    }

    /* ---------- the guarded login flow ---------- */
    window.runAuth = function () {
        var mins = lockedFor();
        if (mins) { toast('Too many wrong passwords. Try again in ' + mins + ' minute' + (mins > 1 ? 's' : '') + '.', 'error'); return Promise.resolve(); }
        if (!basicHuman()) return Promise.resolve();
        var up = !$('nameFieldContainer').classList.contains('hidden'), email = $('emailInput').value.trim().toLowerCase();

        if (!up) return humanCheck(email, 'signin').then(function (ok) { return ok ? _runAuth() : undefined; });

        return emailProblem(email).then(function (bad) {
            if (bad) { emailErr(bad); return; }
            if (verified && verified.email === email && Date.now() - verified.at < 14 * 60000) return _runAuth();
            return humanCheck(email, 'signup').then(function (ok) {
                if (!ok) return;
                return sendCode(email).then(function (sent) { if (sent) { showOtp(email); toast('We sent a code to ' + email + '.', 'success'); } });
            });
        });
    };
    window.continueAsGuest = function () {
        if (!basicHuman()) return;
        humanCheck('', 'guest').then(function (ok) { if (ok) _guest(); });
    };
    window.switchAuthTab = function (tab) { hideOtp(); shownAt = Date.now(); return _switch.apply(this, arguments); };

    function init() { if (injectUi()) loadTurnstile(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();