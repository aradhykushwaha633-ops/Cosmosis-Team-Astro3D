/* COSMOSIS auth-fix.js
   Put this file next to index.html and add ONE line just before </body>, after all other scripts:
   <script src="auth-fix.js"></script>
   Fixes: hidden/unreachable teacher-code box, sign-up blocked on non-https pages, teacher accounts
   created without the server check when the network fails, and adds a backend self-test. */
(function () {
  'use strict';

  /* 1. Layout: flex centering clipped the top of the card on short screens and the scrollbar was hidden,
        so the teacher-code box (which makes the card taller) could not be reached. */
  var css = document.createElement('style');
  css.textContent =
    '#authModal .a-form-side{align-items:flex-start;overflow-y:auto;scrollbar-width:thin}' +
    '#authModal .a-form-side::-webkit-scrollbar{display:block;width:8px}' +
    '#authModal .a-form-side::-webkit-scrollbar-thumb{background:#c3cad9;border-radius:8px}' +
    '#authModal .a-card{margin:auto}' +
    '#authModal #teacherCodeField{padding:10px;border:1.5px dashed #2f5bff;border-radius:12px;background:#f4f7ff}';
  document.head.appendChild(css);

  var _sar = window.setAuthRole;
  if (typeof _sar === 'function') {
    window.setAuthRole = function (r) {
      _sar.apply(this, arguments);
      var f = document.getElementById('teacherCodeField');
      if (f && r === 'teacher') setTimeout(function () { f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
    };
  }

  /* 2. Password hash: crypto.subtle only exists on https/localhost. On plain http it returned null and
        sign-up was refused. Fall back to a pure-JS SHA-256 that gives the identical hex string. */
  function sha256hex(s) {
    var K = new Int32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
    var H = new Int32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
    var b = unescape(encodeURIComponent(s)), l = b.length, n = ((l + 9 + 63) >> 6) << 4, w = new Int32Array(n), W = new Int32Array(64), i, j;
    for (i = 0; i < l; i++) w[i >> 2] |= b.charCodeAt(i) << (24 - (i & 3) * 8);
    w[l >> 2] |= 0x80 << (24 - (l & 3) * 8);
    w[n - 1] = l * 8;
    function R(x, k) { return (x >>> k) | (x << (32 - k)); }
    for (i = 0; i < n; i += 16) {
      for (j = 0; j < 16; j++) W[j] = w[i + j];
      for (j = 16; j < 64; j++) {
        var a0 = W[j - 15], a1 = W[j - 2];
        W[j] = (W[j - 16] + (R(a0, 7) ^ R(a0, 18) ^ (a0 >>> 3)) + W[j - 7] + (R(a1, 17) ^ R(a1, 19) ^ (a1 >>> 10))) | 0;
      }
      var A = H[0], B = H[1], C = H[2], D = H[3], E = H[4], F = H[5], G = H[6], X = H[7];
      for (j = 0; j < 64; j++) {
        var t1 = (X + (R(E, 6) ^ R(E, 11) ^ R(E, 25)) + ((E & F) ^ (~E & G)) + K[j] + W[j]) | 0;
        var t2 = ((R(A, 2) ^ R(A, 13) ^ R(A, 22)) + ((A & B) ^ (A & C) ^ (B & C))) | 0;
        X = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
      }
      H[0] += A; H[1] += B; H[2] += C; H[3] += D; H[4] += E; H[5] += F; H[6] += G; H[7] += X;
    }
    return Array.prototype.map.call(H, function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }
  window.__sha256hex = sha256hex;
  window.hashPassword = async function (email, pass) {
    var s = email + ':' + pass + ':cosmosis';
    try {
      if (window.crypto && crypto.subtle) {
        var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
        return Array.from(new Uint8Array(buf)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      }
    } catch (e) { }
    return sha256hex(s);
  };

  /* 3. A teacher sign-up must never be accepted or queued when the server could not be reached:
        the access code is only checked by the server, so the old code let anyone become a teacher offline. */
  var _sc = window.sheetCall;
  if (typeof _sc === 'function') {
    window.sheetCall = async function (p) {
      var r = await _sc.apply(this, arguments);
      if (p && p.action === 'signup' && p.role === 'teacher' && r && !r.ok && (r.network || r.error === 'badresponse')) {
        return { ok: false, error: 'server unreachable, check your internet and the Apps Script deployment' };
      }
      return r;
    };
  }

  /* 4. Self-test: open the browser console on your page and run  cosmosisCheckBackend()  */
  window.cosmosisCheckBackend = async function () {
    var out = {};
    for (var a of ['signin', 'exam_get', 'exam_mine', 'exam_save']) {
      var p = { action: a, email: 'x@x.xx', passHash: 'x', role: 'student', code: 'PING0000', teacherEmail: 'x@x.xx', exam: { code: 'PING0000' } };
      var r = await window.sheetCall(p);
      out[a] = r.network ? 'NO CONNECTION' : r.error === 'badresponse' ? 'NOT JSON (deployment not "Anyone", or old/wrong URL)' : (r.error || (r.ok ? 'ok' : 'unknown'));
    }
    console.table(out);
    return out;
  };
})();
