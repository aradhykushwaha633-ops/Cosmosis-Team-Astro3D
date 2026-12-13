/* ===== COSMOSIS bot guard + email verification (server side) =====
   1) Add this as a NEW file in Apps Script (keep your old code).
   2) In doPost, right after the request body is parsed into `p`, add:
          var g = bgGuard_(p); if (g) return g;
   3) Run bgAuthorize_() once in the editor and accept the permissions.
   4) Deploy > Manage deployments > edit > New version > Deploy.
   Keep this file private: the secret below must never go in index.html or script12.js. */

var BG_TURNSTILE_SECRET = '0x4AAAAAAGtV-30dXb-KTkTwc632qFWn038';

var BG_ = {
  CODE_TTL: 600,        // email code valid for 10 minutes
  TOKEN_TTL: 900,       // proof of verified email valid for 15 minutes
  OTPOK_TTL: 600,       // "passed the bot check, may request a code" valid for 10 minutes
  HUMAN_TTL: 180,       // "passed the bot check, may sign in" valid for 3 minutes
  MAX_SENDS: 3, SEND_WINDOW: 900,     // 3 codes per email per 15 minutes
  MAX_SENDS_ALL: 20,                  // 20 codes in total per 10 minutes, so a flood cannot burn the daily email quota
  MAX_TRIES: 5,                       // 5 wrong codes, then the code is destroyed
  MAX_SIGNIN: 10, SIGNIN_WINDOW: 900, // 10 sign-in attempts per email per 15 minutes
  MAX_POSTS: 5, POST_WINDOW: 600,     // 5 community posts per person per 10 minutes
  MIN_FORM_MS: 800,
  DISPOSABLE: ('mailinator.com guerrillamail.com guerrillamail.net guerrillamail.org sharklasers.com grr.la 10minutemail.com 10minutemail.net tempmail.com temp-mail.org temp-mail.io tempmail.net throwawaymail.com yopmail.com yopmail.net yopmail.fr trashmail.com trashmail.net getnada.com nada.email maildrop.cc dispostable.com fakeinbox.com mailnesia.com mintemail.com mohmal.com emailondeck.com spamgourmet.com discard.email burnermail.io tmail.ws tmpmail.org tmpmail.net moakt.com mytemp.email inboxkitten.com mail.tm 1secmail.com 1secmail.net 1secmail.org dropmail.me luxusmail.org linshiyouxiang.net minuteinbox.com anonaddy.me getairmail.com fakemail.net emailfake.com spambox.us mailcatch.com mvrht.net tempinbox.com tempr.email example.com example.org example.net test.com domain.com email.com').split(' ')
};

function bgJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function bgFail_(code, extra) { var o = { ok: false, error: code }; if (extra) for (var k in extra) o[k] = extra[k]; return bgJson_(o); }
function bgSecret_() { return PropertiesService.getScriptProperties().getProperty('TURNSTILE_SECRET') || BG_TURNSTILE_SECRET; }

function bgHash_(s) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bgSecret_() + ':' + s, Utilities.Charset.UTF_8);
  return raw.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function bgKey_(prefix, email) { return prefix + bgHash_(email).slice(0, 40); }
function bgNorm_(v) { return String(v || '').trim().toLowerCase(); }

// strict = also refuse temporary / placeholder domains (used when an account is created)
function bgEmailOk_(email, strict) {
  if (!email || email.length > 254) return false;
  if (!/^[a-z0-9._%+\-]{1,64}@([a-z0-9](?:[a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(email)) return false;
  if (/\.\./.test(email) || email.charAt(0) === '.' || email.split('@')[0].slice(-1) === '.') return false;
  if (strict && BG_.DISPOSABLE.indexOf(email.split('@')[1]) >= 0) return false;
  return true;
}

function bgWithLock_(fn) {
  var lock = LockService.getScriptLock(), got = false;
  try { got = lock.tryLock(4000); } catch (e) { }
  try { return fn(); } finally { if (got) { try { lock.releaseLock(); } catch (e) { } } }
}
function bgCount_(key, windowSec) {
  return bgWithLock_(function () {
    var cache = CacheService.getScriptCache(), n = (parseInt(cache.get(key), 10) || 0) + 1;
    cache.put(key, String(n), windowSec);
    return n;
  });
}

// Cloudflare Turnstile: the token is single use and checked with your SECRET key (fails closed)
function bgTurnstile_(token) {
  token = String(token || '');
  var secret = bgSecret_();
  if (!token || token.length > 2048 || !secret) return false;
  try {
    var res = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'post', payload: { secret: secret, response: token }, muteHttpExceptions: true
    });
    return JSON.parse(res.getContentText()).success === true;
  } catch (e) { return false; }
}

function bgBotFields_(p) {
  var b = (p && p.bot) || {};
  return !(b.hp) && (Number(b.ms) || 0) >= BG_.MIN_FORM_MS;   // honeypot empty and the form was not filled instantly
}

/* ---- entry point: call from doPost. Returns an output to stop, or null to let your own code continue ---- */
function bgGuard_(p) {
  if (!p || typeof p !== 'object') return null;
  var a = String(p.action || ''), cache = CacheService.getScriptCache(), email, bot = p.bot || {};

  if (a === 'bot_check') {
    if (!bgBotFields_(p) || !bgTurnstile_(p.ts)) return bgFail_('bot');
    email = bgNorm_(p.email);
    if (!email) return bgJson_({ ok: true });                      // guest entry: nothing to remember
    if (!bgEmailOk_(email, false)) return bgFail_('bademail');
    if (p.purpose === 'signup') {
      if (!bgEmailOk_(email, true)) return bgFail_('bademail');
      cache.put(bgKey_('otpok:', email), '1', BG_.OTPOK_TTL);
    } else {
      cache.put(bgKey_('human:', email), '1', BG_.HUMAN_TTL);
    }
    return bgJson_({ ok: true });
  }

  if (a === 'bot_send_code') return bgSendCode_(p);
  if (a === 'bot_verify_code') return bgVerifyCode_(p);

  if (a === 'signin') {
    email = bgNorm_(p.email);
    if (!cache.get(bgKey_('human:', email))) return bgFail_('bot');
    if (bgCount_(bgKey_('signin:', email), BG_.SIGNIN_WINDOW) > BG_.MAX_SIGNIN) return bgFail_('ratelimit');
    return null;
  }

  if (a === 'signup') {
    email = bgNorm_(p.email);
    if (!bgBotFields_(p) || !bgEmailOk_(email, true)) return bgFail_('bademail');
    var want = cache.get(bgKey_('vt:', email));
    if (!want || want !== bgHash_(String(bot.vt || ''))) return bgFail_('verify');
    return null;
  }

  if (a === 'experience') {
    if (bot.hp) return bgFail_('bot');
    var who = bgNorm_(p.email) || bgNorm_(p.name) || 'anon';
    if (bgCount_(bgKey_('post:', who), BG_.POST_WINDOW) > BG_.MAX_POSTS) return bgFail_('ratelimit');
    return null;
  }
  return null;
}

function bgSendCode_(p) {
  var email = bgNorm_(p.email), cache = CacheService.getScriptCache();
  if (!bgBotFields_(p)) return bgFail_('bot');
  if (!bgEmailOk_(email, true)) return bgFail_('bademail');
  if (!cache.get(bgKey_('otpok:', email))) return bgFail_('bot');          // must have passed the Turnstile check first
  if (bgCount_(bgKey_('sends:', email), BG_.SEND_WINDOW) > BG_.MAX_SENDS) return bgFail_('ratelimit');
  if (bgCount_('sendsall:' + Math.floor(Date.now() / 600000), 600) > BG_.MAX_SENDS_ALL) return bgFail_('busy');
  try { if (MailApp.getRemainingDailyQuota() < 2) return bgFail_('quota'); } catch (e) { }

  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + ':' + Date.now());
  var code = String((((d[0] & 0xff) << 16) | ((d[1] & 0xff) << 8) | (d[2] & 0xff)) % 900000 + 100000);
  cache.put(bgKey_('otp:', email), JSON.stringify({ h: bgHash_(email + ':' + code), t: 0 }), BG_.CODE_TTL);
  try {
    MailApp.sendEmail({
      to: email, name: 'COSMOSIS', subject: 'Your COSMOSIS verification code: ' + code,
      body: 'Your COSMOSIS verification code is ' + code + '.\nIt expires in 10 minutes.\nIf you did not ask for it, ignore this email.',
      htmlBody: '<div style="font-family:Arial,sans-serif;max-width:420px"><h2 style="margin:0 0 8px">COSMOSIS</h2><p>Your verification code is</p>' +
        '<p style="font-size:30px;letter-spacing:8px;font-weight:bold;margin:8px 0">' + code + '</p>' +
        '<p style="color:#555">It expires in 10 minutes. If you did not ask for it, ignore this email.</p></div>'
    });
  } catch (e) {
    cache.remove(bgKey_('otp:', email));
    return bgFail_('bademail');   // Google refused the address
  }
  return bgJson_({ ok: true });
}

function bgVerifyCode_(p) {
  var email = bgNorm_(p.email), code = String(p.code || '').replace(/\D/g, '');
  if (!bgEmailOk_(email, true) || code.length !== 6) return bgFail_('wrong');
  return bgWithLock_(function () {
    var cache = CacheService.getScriptCache(), key = bgKey_('otp:', email), raw = cache.get(key);
    if (!raw) return bgFail_('expired');
    var rec = JSON.parse(raw); rec.t++;
    if (rec.t > BG_.MAX_TRIES) { cache.remove(key); return bgFail_('locked'); }
    if (rec.h !== bgHash_(email + ':' + code)) {
      cache.put(key, JSON.stringify(rec), BG_.CODE_TTL);
      return bgFail_('wrong', { left: BG_.MAX_TRIES - rec.t });
    }
    cache.remove(key);
    var vt = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    cache.put(bgKey_('vt:', email), bgHash_(vt), BG_.TOKEN_TTL);
    return bgJson_({ ok: true, vt: vt });
  });
}

// run once from the editor so Google asks for the mail + external-request permissions
function bgAuthorize_() {
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://challenges.cloudflare.com/', { muteHttpExceptions: true });
  CacheService.getScriptCache().put('bg_test', '1', 5);
  Logger.log('Authorized. Mail quota left today: ' + MailApp.getRemainingDailyQuota());
}
