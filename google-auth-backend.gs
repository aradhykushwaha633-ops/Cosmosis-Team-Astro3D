/* COSMOSIS Apps Script additions: Google sign-in + email verification code.
   Paste this whole file into your Apps Script project as a new file, then make the 2 small edits
   described in the comments marked "EDIT 1" and "EDIT 2" below, and redeploy a NEW VERSION. */

var GOOGLE_CLIENT_ID = '787234223831-r4bbrlgfrrj35t6c7qbjb8d00boh71kb.apps.googleusercontent.com'; // same ID as in google-auth.js
var USERS_SHEET = 'Users'; // name of the tab where your accounts are stored

var DISPOSABLE = ['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org',
  'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'throwawaymail.com', 'maildrop.cc',
  'dispostable.com', 'fakeinbox.com', 'mailnesia.com', 'mintemail.com'];

/* EDIT 1: at the TOP of your existing doPost(e), right after you parse the request body into `data`, add:

     var extra = handleAuthExtras_(data);
     if (extra) return ContentService.createTextOutput(JSON.stringify(extra)).setMimeType(ContentService.MimeType.JSON);
*/
function handleAuthExtras_(d) {
  if (!d) return null;
  switch (d.action) {
    case 'send_otp': return sendOtp_(d.email);
    case 'verify_otp': return verifyOtp_(d.email, d.code);
    case 'google_signin': return googleSignin_(d);
  }
  return null;
}

/* EDIT 2: inside your existing 'signup' handler, before it creates the account, add:

     if (!isEmailVerified_(data.email)) return ContentService.createTextOutput(JSON.stringify({ok:false,error:'unverified'})).setMimeType(ContentService.MimeType.JSON);

   and after the account row is saved successfully, add:  clearVerified_(data.email);
*/
function isEmailVerified_(email) {
  return CacheService.getScriptCache().get('verified:' + String(email || '').trim().toLowerCase()) === '1';
}
function clearVerified_(email) {
  CacheService.getScriptCache().remove('verified:' + String(email || '').trim().toLowerCase());
}

/* ---------- email codes ---------- */
function sendOtp_(email) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: 'bademail' };
  if (DISPOSABLE.indexOf(email.split('@')[1]) >= 0) return { ok: false, error: 'disposable' };
  var cache = CacheService.getScriptCache();
  if (cache.get('otpcool:' + email)) return { ok: false, error: 'wait' };
  if (MailApp.getRemainingDailyQuota() < 1) return { ok: false, error: 'quota' };
  var code = String(parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 900000 + 100000);
  try {
    MailApp.sendEmail({
      to: email,
      subject: 'Your COSMOSIS verification code: ' + code,
      body: 'Your COSMOSIS verification code is ' + code + '.\n\nIt expires in 10 minutes. If you did not ask for it, you can ignore this email.'
    });
  } catch (err) {
    return { ok: false, error: 'undeliverable' };
  }
  cache.put('otp:' + email, code, 600);
  cache.put('otpcool:' + email, '1', 45);
  cache.remove('otptries:' + email);
  return { ok: true };
}

function verifyOtp_(email, code) {
  email = String(email || '').trim().toLowerCase();
  code = String(code || '').replace(/\D/g, '');
  var cache = CacheService.getScriptCache();
  var real = cache.get('otp:' + email);
  if (!real) return { ok: false, error: 'expired' };
  var tries = Number(cache.get('otptries:' + email) || 0) + 1;
  if (tries > 5) { cache.remove('otp:' + email); return { ok: false, error: 'toomany' }; }
  cache.put('otptries:' + email, String(tries), 600);
  if (code !== real) return { ok: false, error: 'badcode' };
  cache.remove('otp:' + email);
  cache.put('verified:' + email, '1', 1800); // signup must happen within 30 minutes
  return { ok: true };
}

/* ---------- Google sign-in ---------- */
function verifyGoogleToken_(idToken) {
  if (!idToken) return null;
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  var p = JSON.parse(res.getContentText());
  if (p.aud !== GOOGLE_CLIENT_ID) return null;
  if (p.iss !== 'accounts.google.com' && p.iss !== 'https://accounts.google.com') return null;
  if (String(p.email_verified) !== 'true') return null;
  if (Number(p.exp) * 1000 < Date.now()) return null;
  return { email: String(p.email).toLowerCase(), name: p.name || String(p.email).split('@')[0] };
}

/* Replace the body with the same teacher-code check your existing signup/signin code already uses. */
function teacherCodeOk_(code) {
  var real = PropertiesService.getScriptProperties().getProperty('TEACHER_CODE'); // adjust to your setup
  return !!real && String(code || '') === real;
}

function googleSignin_(d) {
  var g = verifyGoogleToken_(d.idToken);
  if (!g) return { ok: false, error: 'badtoken' };
  var want = d.role === 'teacher' ? 'teacher' : 'student';
  var sh = SpreadsheetApp.getActive().getSheetByName(USERS_SHEET);
  var rows = sh.getDataRange().getValues(), found = null, i;
  // Column order assumed: name | email | passHash | role | created  (change to match your sheet)
  for (i = 1; i < rows.length; i++) {
    if (String(rows[i][1]).toLowerCase() === g.email) { found = rows[i]; break; }
  }
  var role = found ? String(found[3] || 'student') : want;
  if (found && role !== want) return { ok: false, error: 'role', role: role };
  if (role === 'teacher' && !teacherCodeOk_(d.teacherCode)) return { ok: false, error: 'teachercode' };
  if (!found) sh.appendRow([g.name, g.email, 'GOOGLE', role, new Date()]); // 'GOOGLE' can never match a password hash
  return { ok: true, name: (found && found[0]) || g.name, email: g.email, role: role };
}
