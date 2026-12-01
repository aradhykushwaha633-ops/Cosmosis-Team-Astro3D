/* COSMOSIS: "Continue with Google" + email verification code.
   Add ONE line at the very end of index.html, just before </body>:
       <script src="google-auth.js" defer></script>
   Then paste your Google OAuth Client ID below. */
(function () {
    'use strict';

    var GOOGLE_CLIENT_ID = '787234223831-r4bbrlgfrrj35t6c7qbjb8d00boh71kb.apps.googleusercontent.com';

    var BLOCKED = ['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org',
        'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'throwawaymail.com', 'maildrop.cc',
        'dispostable.com', 'fakeinbox.com', 'mailnesia.com', 'mintemail.com'];

    var $ = function (id) { return document.getElementById(id); };
    var verifiedEmail = '';

    function isBlocked(email) {
        return BLOCKED.indexOf(String(email).split('@')[1] ? String(email).split('@')[1].toLowerCase() : '') >= 0;
    }

    /* ---------- styles for the code popup ---------- */
    var css = document.createElement('style');
    css.textContent =
        '.gv-back{position:fixed;inset:0;z-index:100002;display:grid;place-items:center;padding:16px;background:rgba(2,6,23,.75);backdrop-filter:blur(6px)}' +
        '.gv-box{width:min(26rem,100%);background:#fff;color:#101a33;border-radius:18px;padding:24px;box-shadow:0 30px 80px rgba(0,0,0,.5);font-family:"Plus Jakarta Sans",Inter,system-ui,sans-serif}' +
        '.gv-box h3{font-size:1.2rem;font-weight:800;margin:0 0 6px}' +
        '.gv-box p{font-size:.88rem;color:#5b6478;margin:0 0 14px;line-height:1.5}' +
        '.gv-box input{width:100%;font:700 1.6rem Orbitron,monospace;letter-spacing:.4em;text-align:center;padding:10px;border:1.5px solid #dfe4ee;border-radius:10px;color:#101a33;background:#fff}' +
        '.gv-box input:focus{outline:none;border-color:#2f5bff;box-shadow:0 0 0 4px rgba(47,91,255,.16)}' +
        '.gv-err{min-height:1.2em;color:#c8322f!important;font-size:.8rem!important;margin:8px 0 0!important}' +
        '.gv-ok{display:block;width:100%;margin-top:10px;padding:12px;border:0;border-radius:10px;background:#2f5bff;color:#fff;font:700 .95rem inherit;cursor:pointer}' +
        '.gv-ok:disabled{opacity:.6;cursor:not-allowed}' +
        '.gv-row{display:flex;justify-content:space-between;margin-top:12px}' +
        '.gv-link{border:0;background:none;color:#2f5bff;font:600 .85rem inherit;cursor:pointer;padding:4px 0}';
    document.head.appendChild(css);

    function toast(m, t) { try { showToast(m, t || 'info'); } catch (e) { } }

    /* ---------- email code ---------- */
    async function sendCode(email) {
        var r = await sheetCall({ action: 'send_otp', email: email });
        if (r.ok) return true;
        var msg = {
            bademail: 'That does not look like a valid email address.',
            disposable: 'Temporary or throwaway emails are not allowed. Use your real email.',
            wait: 'Please wait a few seconds before asking for another code.',
            undeliverable: 'We could not send a message to that address. Check it is a real email.',
            quota: 'Too many codes sent today. Please try again tomorrow.'
        }[r.error] || (r.network ? 'No connection. Check your internet and try again.' : 'Could not send the code. Please try again.');
        toast(msg, 'error');
        return false;
    }

    function askCode(email) {
        return new Promise(function (resolve) {
            var m = document.createElement('div');
            m.className = 'gv-back'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
            m.innerHTML = '<div class="gv-box"><h3>Verify your email</h3><p>We sent a 6-digit code to <b id="gvE"></b>. Enter it below. It expires in 10 minutes. Check Spam if you cannot see it.</p>' +
                '<input id="gvCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="000000" aria-label="6-digit code">' +
                '<p class="gv-err" id="gvErr" aria-live="polite"></p>' +
                '<button type="button" class="gv-ok" id="gvOk">Verify and continue</button>' +
                '<div class="gv-row"><button type="button" class="gv-link" id="gvRe">Send a new code</button><button type="button" class="gv-link" id="gvNo">Cancel</button></div></div>';
            document.body.appendChild(m);
            $('gvE').textContent = email;
            var input = $('gvCode'), err = $('gvErr'), ok = $('gvOk');
            input.focus();
            function done(v) { m.remove(); resolve(v); }
            async function check() {
                var code = input.value.replace(/\D/g, '');
                if (code.length !== 6) { err.textContent = 'Enter the 6-digit code.'; return; }
                ok.disabled = true; ok.textContent = 'Checking...'; err.textContent = '';
                var r = await sheetCall({ action: 'verify_otp', email: email, code: code });
                ok.disabled = false; ok.textContent = 'Verify and continue';
                if (r.ok) { done(true); return; }
                err.textContent = r.error === 'expired' ? 'That code has expired. Send a new one.'
                    : r.error === 'toomany' ? 'Too many wrong tries. Send a new code.'
                        : r.network ? 'No connection. Try again.' : 'Wrong code. Please check and try again.';
                input.select();
            }
            ok.onclick = check;
            input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); check(); } });
            $('gvNo').onclick = function () { done(false); };
            $('gvRe').onclick = async function () { if (await sendCode(email)) { err.textContent = ''; toast('New code sent.', 'success'); } };
        });
    }

    /* ---------- wrap the existing form submit: sign-up now needs a verified email ---------- */
    var originalSubmit = window.handleAuthSubmit;
    window.handleAuthSubmit = async function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        var isSignUp = !$('nameFieldContainer').classList.contains('hidden');
        if (!isSignUp) return originalSubmit(ev);

        var email = $('emailInput').value.trim().toLowerCase();
        if (isBlocked(email)) { toast('Temporary or throwaway emails are not allowed. Use your real email.', 'error'); return; }
        if (verifiedEmail !== email) {
            var btn = $('authSubmitBtn'), label = btn.innerText;
            btn.disabled = true; btn.innerText = 'Sending code...';
            var sent = await sendCode(email);
            btn.disabled = false; btn.innerText = label;
            if (!sent) return;
            if (!(await askCode(email))) return;
            verifiedEmail = email;
        }
        return originalSubmit(ev);
    };

    /* ---------- Continue with Google ---------- */
    async function onCredential(resp) {
        var role = window.authRole === 'teacher' ? 'teacher' : 'student';
        var tInput = $('teacherCodeInput'), tCode = tInput ? tInput.value.trim() : '';
        if (role === 'teacher' && !tCode) {
            var f = $('teacherCodeField'); if (f) f.classList.remove('hidden');
            if (tInput) tInput.focus();
            toast('Enter the teacher access code, then press Continue with Google again.', 'error');
            return;
        }
        toast('Checking your Google account...', 'info');
        var r = await sheetCall({ action: 'google_signin', idToken: resp.credential, role: role, teacherCode: tCode });
        if (!r.ok) {
            toast(r.error === 'teachercode' ? 'Wrong teacher access code.'
                : r.error === 'role' ? 'This account is registered as a ' + r.role + '. Choose "' + (r.role === 'teacher' ? 'Teacher' : 'Student') + '" above.'
                    : r.error === 'badtoken' ? 'Google sign-in could not be verified. Please try again.'
                        : r.network ? 'No connection. Check your internet and try again.' : 'Google sign-in failed. Please try again.', 'error');
            return;
        }
        var users = []; try { users = JSON.parse(localStorage.getItem('cosmosis_users')) || []; } catch (e) { }
        var u = users.filter(function (x) { return x.email === r.email; })[0];
        if (u) { u.role = r.role; u.name = r.name; } else users.push({ name: r.name, email: r.email, role: r.role, passHash: null });
        localStorage.setItem('cosmosis_users', JSON.stringify(users));
        var user = { name: r.name, email: r.email, role: r.role };
        localStorage.setItem('cosmosis_current_user', JSON.stringify(user));
        toast('Welcome, ' + r.name + '!', 'success');
        loginSuccess(user);
    }

    function mountGoogle() {
        var anchor = document.querySelector('#authModal .a-or');
        if (!anchor || $('gvGoogle')) return;
        if (/^PASTE_/.test(GOOGLE_CLIENT_ID)) { console.warn('google-auth.js: paste your Google Client ID first.'); return; }
        var wrap = document.createElement('div');
        wrap.id = 'gvGoogle';
        wrap.style.cssText = 'display:flex;justify-content:center;margin-top:14px;min-height:44px';
        anchor.parentNode.insertBefore(wrap, anchor);
        var s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
        s.onload = function () {
            google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onCredential });
            var w = Math.max(200, Math.min(380, ($('aCard') ? $('aCard').clientWidth : 380) - 64));
            google.accounts.id.renderButton(wrap, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width: w });
        };
        document.head.appendChild(s);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountGoogle); else mountGoogle();
})();
