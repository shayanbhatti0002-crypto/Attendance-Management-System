/* ClassTrack – Student Management System
   Vanilla JS app on Supabase (Postgres + Auth + Realtime), Chart.js and jsPDF. */
(() => {
'use strict';

/* ------------------------------------------------------------------ helpers */
const cfg = window.APP_CONFIG || {};
const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !/YOUR_/.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY));
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => fmt(new Date());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
const startOfWeek = s => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return fmt(d); };
const startOfMonth = s => s.slice(0, 8) + '01';
const pretty = s => parse(s).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
const short = s => parse(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const dayName = s => parse(s).toLocaleDateString(undefined, { weekday: 'short' });
const monthName = k => parse(k + '-01').toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const initials = n => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const hue = s => [...s].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
const avatar = n => `<span class="avatar" style="--h:${hue(n)}">${esc(initials(n))}</span>`;
/* What the number on a student means is a setting: GR number (default), roll number or serial number.
   It is always stored in the roll_no column, so whatever number you give is exactly what is saved. */
const ID_TYPES = { gr: { label: 'GR No.', short: 'GR', ph: 'e.g. 1045' }, roll: { label: 'Roll No.', short: 'Roll', ph: 'e.g. 12' }, serial: { label: 'Serial No.', short: 'Serial', ph: 'e.g. 1' } };
const idOf = st => ID_TYPES[st && st.id_field] || ID_TYPES.gr;
const idt = () => idOf(S.settings);
const ID_KEY = 'ct_id_field';
const idLocal = () => { try { const v = localStorage.getItem(ID_KEY); return ID_TYPES[v] ? v : null; } catch (e) { return null; } };
const idSave = v => { try { localStorage.setItem(ID_KEY, v); } catch (e) { /* private mode */ } };
/* Students are listed alphabetically by name (A, B, C...). GR/Roll number is only the tie-breaker for same names. */
const byRoll = (a, b) => (a.name || '').trim().localeCompare((b.name || '').trim(), undefined, { sensitivity: 'base' }) || a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true });
const empty = (m, ic = 'students') => `<div class="empty"><div class="empty-ic">${icon(ic)}</div><div>${m}</div></div>`;
const errMsg = e => (e && /failed to fetch|networkerror|load failed/i.test(e.message || '')) ? 'No internet connection.' : (e && e.code === '23505') ? `That ${idt().label} is already used by another active student.` : ((e && e.message) || 'Something went wrong.');
const safeName = s => String(s).replace(/[^\w\-]+/g, '_');

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  students: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  attendance: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  history: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  reports: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  analytics: '<path d="M12 20V10M18 20V4M6 20v-4"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  printer: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  chevL: '<path d="M15 18l-6-6 6-6"/>',
  chevR: '<path d="M9 18l6-6-6-6"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/>',
  master: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2 20 3M16 7l3 3M14 9l2 2"/>',
};
const icon = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

const VIEWS = ['dashboard', 'students', 'attendance', 'history', 'reports', 'analytics', 'settings'];
const TITLES = { dashboard: 'Dashboard', students: 'Students', attendance: 'Attendance', history: 'Attendance History', reports: 'Reports', analytics: 'Analytics & Graphs', settings: 'Settings', master: 'Admin Control Panel' };
const COL = { p: '#2fd69a', a: '#fb5f82', l: '#f59a3c', brand: '#8b7bff', v: '#5aa9ff' };

/* -------------------------------------------------------------------- state */
let sb = null;
const S = {
  user: null, students: [], att: [], byDate: new Map(),
  settings: { institution_name: 'My Institution', default_class: '', leave_counts_present: true, id_field: 'gr', off_days: null },
  view: 'dashboard', dirty: {}, charts: [], post: [], channel: null, loaded: false, refreshTimer: null, frozen: false, fzTimer: null, statusCh: null, viewAs: null, stashOps: [],
};
const F = {
  stSearch: '', stClass: '',
  attDate: today(), attClass: '', attSearch: '', autoRest: (() => { try { return localStorage.getItem('autoRest') !== '0'; } catch { return true; } })(),
  mSearch: '',
  hist: { preset: 'month', from: '', to: '' },
  rep: { preset: 'month', from: '', to: '', student: '', roll: '', cls: '' },
  ana: { preset: 'month', from: '', to: '', cls: '' },
};

/* ------------------------------------------------- phone storage mode + database-down safety */
const MODE_KEY = 'ct_mode', LOCAL_USER = { id: 'local-device', email: 'Guest account', local: true };
const isLocal = () => !!(S.user && S.user.local);
const modeIsLocal = () => { try { return localStorage.getItem(MODE_KEY) === 'local'; } catch (e) { return false; } };
const setMode = v => { try { if (v) localStorage.setItem(MODE_KEY, v); else localStorage.removeItem(MODE_KEY); } catch (e) { /* ignore */ } };
const isDataErr = e => /^(22|23)/.test(String((e && e.code) || ''));
/* true only when this account has a real database session (otherwise the server would answer with empty data) */
async function live() {
  if (!sb || !S.user || S.user.local) return false;
  try { const { data } = await tmo(sb.auth.getSession(), 4000); return !!(data.session && data.session.user.id === S.user.id); } catch (e) { return false; }
}
async function dbUp() {
  if (!sb || !navigator.onLine) return false;
  try { const r = await tmo(fetch(cfg.SUPABASE_URL + '/auth/v1/health', { headers: { apikey: cfg.SUPABASE_ANON_KEY }, cache: 'no-store' }), 4000); return r.status < 500 && r.status !== 402; } catch (e) { return false; }
}
const startLocal = () => { setMode('local'); onSignedIn({ ...LOCAL_USER }); };
/* offline sign-in: only a salted hash of the password is kept on the phone, never the password */
async function hashPw(pw, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, key, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}
async function saveCred(email, pw, id) {
  try { const salt = uuid(); await Offline.set('cred:' + email.toLowerCase(), { id, salt, hash: await hashPw(pw, salt) }); } catch (e) { /* needs https */ }
}
async function offlineLogin(email, pw) {
  try {
    const c = await Offline.get('cred:' + email.toLowerCase());
    if (!c || await hashPw(pw, c.salt) !== c.hash) return false;
    setMode(''); await onSignedIn({ id: c.id, email, offline: true }); return true;
  } catch (e) { return false; }
}
/* a change the database rejects as invalid is set aside (and included in backups), never thrown away */
async function keepRejected(item) {
  const k = 'failed:' + S.user.id;
  const list = (await Offline.get(k)) || [];
  list.push(item); await Offline.set(k, list);
}
function userSignOut() {
  const done = () => { try { const ref = new URL(cfg.SUPABASE_URL).hostname.split('.')[0]; localStorage.removeItem('sb-' + ref + '-auth-token'); } catch (e) { /* ignore */ } if (S.user) onSignedOut(); };
  if (!sb || isLocal()) return onSignedOut();
  S.signingOut = true;
  return tmo(sb.auth.signOut(), 5000).catch(() => {}).then(() => { done(); S.signingOut = false; });
}

/* ------------------------------------------------------------ accounts created while the database is down
   They live on this phone (email + salted password hash). The password is never stored, so it is asked once more
   when the database is back, to register the account there. Until the emailed code is entered it is "not verified". */
const credKey = email => 'cred:' + email.toLowerCase();
const enterPhone = async (c, email) => { setMode('local'); S.user = null; await onSignedIn({ id: c.id, email, local: true, pending: true }); };
async function resumeLocal() {
  const last = await Offline.get('lastUser');
  setMode('local'); onSignedIn(last && last.local ? last : { ...LOCAL_USER });
}
/* true = handled here; false = carry on with the normal online sign-in / sign-up */
async function offlineAccount(email, pw, up, err) {
  const c = await Offline.get(credKey(email));
  const say = m => { err.style.color = ''; err.textContent = m; return true; };
  if (c && c.pending) {
    if (await hashPw(pw, c.salt) !== c.hash) return say(up ? 'This email already has an account on this phone.' : 'Wrong password.');
    await keepSecret(email, pw); await enterPhone(c, email); autoRegister(true);
    return true;
  }
  if (!up || await dbUp()) return false;          // database working: accounts are only created online
  if (c) return say('This email already has an account on this phone. Sign in instead.');
  const salt = uuid(), acc = { id: 'off-' + uuid(), salt, hash: await hashPw(pw, salt), pending: true };
  await Offline.set(credKey(email), acc);
  await keepSecret(email, pw);
  await enterPhone(acc, email);
  toast('Account created on this phone. Email is not verified yet.');
  return true;
}
/* the phone account becomes a database account: its data is queued under the new id and uploads once signed in */
async function moveToAccount(c, email, uid, verified) {
  const raw = await Offline.get('snap:' + c.id);
  const d = raw ? JSON.parse(raw) : { students: [], att: [], settings: null };
  d.students = d.students.map(x => ({ ...x, user_id: uid })); d.att = d.att.map(x => ({ ...x, user_id: uid }));
  const ops = [];
  if (d.students.length) ops.push({ t: 'students_add', rows: d.students.map(x => ({ id: x.id, user_id: uid, name: x.name, father_name: x.father_name || '', roll_no: x.roll_no, class_name: x.class_name || '', active: x.active !== false, removed_at: x.removed_at || null })) });
  groupBy(d.att, r => r.date).forEach((list, date) => ops.push({ t: 'att_save', date, del: [], up: list.map(r => ({ user_id: uid, student_id: r.student_id, date, status: r.status, updated_at: new Date().toISOString() })) }));
  if (d.settings) {
    const row = { user_id: uid };
    ['institution_name', 'default_class', 'leave_counts_present', 'id_field', 'off_days'].forEach(k => { if (d.settings[k] != null) row[k] = d.settings[k]; });
    ops.push({ t: 'settings', row });
  }
  ops.forEach(o => { o.ts = Date.now(); o.qid = uuid(); });
  const waiting = JSON.parse((await Offline.get('queue:' + uid)) || '[]');
  await Offline.set('queue:' + uid, JSON.stringify([...waiting, ...ops]));
  if (!(await Offline.get('snap:' + uid))) await Offline.set('snap:' + uid, JSON.stringify(d));
  await Offline.set(credKey(email), { id: uid, salt: c.salt, hash: c.hash, unverified: !verified });
  if (raw) await Offline.set('moved:' + c.id, raw);
  await Offline.del('snap:' + c.id);
}
/* Until it is registered, the password is kept ENCRYPTED on the phone (the key cannot be exported) so the account
   can be registered by itself when the database returns. It is erased right after registration. */
const secKey = email => 'sec:' + email.toLowerCase();
async function keepSecret(email, pw) {
  try {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    await Offline.set(secKey(email), { key, iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(pw)) });
    const list = (await Offline.get('pendingList')) || [];
    if (!list.includes(email.toLowerCase())) await Offline.set('pendingList', [...list, email.toLowerCase()]);
  } catch (e) { console.warn('Password not kept; it will be asked again', e); }
}
async function readSecret(email) {
  try { const x = await Offline.get(secKey(email)); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.iv }, x.key, x.data)); } catch (e) { return null; }
}
async function forgetSecret(email) {
  await Offline.del(secKey(email));
  await Offline.set('pendingList', ((await Offline.get('pendingList')) || []).filter(x => x !== email.toLowerCase()));
}
/* registers through a separate client, so whoever is signed in right now is not touched */
async function registerPending(email, pw, c) {
  if (S.registering) return false;
  S.registering = true;
  try {
    const tmp = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { global: { fetch: safeFetch }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ct-register' } });
    let { data, error } = await tmp.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin + location.pathname } });
    const exists = error ? /already|registered/i.test(error.message || '') : !!(data.user && data.user.identities && !data.user.identities.length);
    if (exists) {
      ({ data, error } = await tmp.auth.signInWithPassword({ email, password: pw }));
      if (error) {
        if (isNetErr(error)) return false;
        await forgetSecret(email);
        toast(`${email} already has an account in the database. Sign in with that password or verify it. Data stays on this phone.`, 'err');
        return false;
      }
    } else if (error) { if (!isNetErr(error)) toast('Account not registered yet: ' + errMsg(error), 'err'); return false; }
    const uid = data.user.id, session = data.session, current = !!(S.user && S.user.id === c.id);
    await moveToAccount(c, email, uid, !!session);
    await forgetSecret(email);
    if (current) {
      if (session) await sb.auth.setSession(session);
      setMode(''); S.user = null;
      await onSignedIn(session ? data.user : { id: uid, email, offline: true });
    }
    toast(session ? 'Account registered in the database.' : `${email} registered. Email not verified yet – tap the sync button to verify.`);
    return true;
  } catch (e) { console.warn('Registration will be tried again', e); return false; }
  finally { S.registering = false; }
}
/* every account made offline on this phone, signed in or not */
async function autoRegister(force) {
  if (!sb || S.registering || (!force && Date.now() < (S.nextTry || 0))) return;
  const list = (await Offline.get('pendingList')) || [];
  if (!list.length || !(await dbUp())) return;
  S.nextTry = Date.now() + 5 * 60000;          // a refused try (e.g. email limit) waits 5 minutes
  for (const email of list) {
    const c = await Offline.get(credKey(email)), pw = await readSecret(email);
    if (!c || !c.pending || pw === null) { await forgetSecret(email); continue; }
    if (S.user && S.user.id === c.id && (Object.keys(S.dirty).length || $('#modal-root').innerHTML)) { S.nextTry = 0; continue; }   // do not interrupt
    await registerPending(email, pw, c);
  }
}
/* database is back while a phone account is open: ask for the password once and register it */
async function promptRegister(manual) {
  if (!S.user || !S.user.pending || S.registering || $('#modal-root').innerHTML || (!manual && S.asked)) return;
  if (!(await dbUp())) { if (manual) toast('Database is not responding yet.', 'err'); return; }
  if (await readSecret(S.user.email) !== null) return autoRegister(manual);
  S.asked = true;
  const email = S.user.email;
  openModal(`<h3>Database is back</h3><p class="muted">Enter the password of <b>${esc(email)}</b> to register this account in the database.</p>
    <form id="reg-form" novalidate><label>Password<input type="password" name="pw" autocomplete="current-password" required></label><p class="err" id="reg-err"></p>
    <div class="row end"><button type="button" class="btn ghost" data-m="x">Later</button><button class="btn primary" type="submit">Register</button></div></form>`);
  $('#modal-root').onclick = e => { if (e.target.closest('[data-m]')) closeModal(); };
  $('#reg-form').onsubmit = async e => {
    e.preventDefault();
    const pw = e.target.pw.value, c = await Offline.get(credKey(email));
    if (!c || await hashPw(pw, c.salt) !== c.hash) return $('#reg-err').textContent = 'Wrong password.';
    closeModal(); await registerPending(email, pw, c);
  };
}

/* ------------------------------------------------------------ "verify your email" popup
   Shown to a registered but not yet verified account while the database is reachable. Closing it snoozes 10 seconds.
   It does not block the screen, so attendance can still be taken. */
const VERIFY_EVERY = 10000;
const hideVerifyPop = () => { const el = document.getElementById('verify-pop'); if (el) el.remove(); };
async function verifyPop() {
  const u = S.user;
  const busyNow = () => !S.user || S.user !== u || !u.offline || S.frozen || $('#app').classList.contains('hidden') || $('#modal-root').innerHTML;
  if (busyNow()) return hideVerifyPop();
  if (document.getElementById('verify-pop') || document.visibilityState !== 'visible' || Date.now() < (S.verifyAfter || 0) || S.verifyChecking) return;
  S.verifyChecking = true;
  try {
    const c = await Offline.get(credKey(u.email));
    if (!c || !c.unverified) return;
    if (!(await dbUp())) { S.verifyAfter = Date.now() + VERIFY_EVERY; return; }
    if (busyNow() || document.getElementById('verify-pop')) return;
    const el = document.createElement('div');
    el.id = 'verify-pop'; el.className = 'card no-print'; el.setAttribute('role', 'alert');
    el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(92px + env(safe-area-inset-bottom));max-width:420px;margin:0 auto;z-index:60;cursor:pointer;box-shadow:0 18px 50px rgba(0,0,0,.45)';
    el.innerHTML = `<h3 style="margin:0 0 6px">📧 Verify your email</h3><p class="muted" style="margin:0 0 12px">Your data is safe on this phone. Verify <b>${esc(u.email)}</b> to upload it to the database.</p>
      <div class="row"><button class="btn primary" type="button">Verify now</button><button class="btn ghost" type="button" data-later>Later</button></div>`;
    el.onclick = e => {
      if (e.target.closest('[data-later]')) { S.verifyAfter = Date.now() + VERIFY_EVERY; return hideVerifyPop(); }
      openVerify();
    };
    document.body.appendChild(el);
  } finally { S.verifyChecking = false; }
}
function openVerify() {
  if (Object.keys(S.dirty).length) return toast('Save your attendance first, then verify.', 'err');
  const u = S.user; hideVerifyPop();
  S.verifyBack = () => { S.verifyAfter = Date.now() + VERIFY_EVERY; S.user = null; onSignedIn(u); };
  showAuth('in'); showOtp(u.email);
}

/* ------------------------------------------------------------ backup / restore */
async function backupFile(ext, type) {
  const d = { app: 'classtrack', owner: S.user.id, at: new Date().toISOString(), students: S.students, att: S.att, settings: S.settings, rejected: (await Offline.get('failed:' + S.user.id)) || [] };
  return new File([JSON.stringify(d)], `attendance-backup-${today()}.${ext}`, { type });
}
function saveFile(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const downloadBackup = async () => saveFile(await backupFile('json', 'application/json'));
/* erases every student and attendance record of this account: database and this phone */
async function deleteAllRecords() {
  if (S.viewAs || S.frozen) return;
  const local = isLocal(), uid = S.user.id;
  if (!local && !(navigator.onLine && await live() && await dbUp())) return toast('Database is not reachable. Delete again when it is back, so nothing is left behind.', 'err');
  if (!(await askTyped('Delete ALL records?', `Every student and all attendance ${local ? 'saved on this phone' : 'of this account will be erased from the database and from this phone'}. A backup file is downloaded first. <b>This cannot be undone without that file.</b>`, 'Delete everything', 'delete all records'))) return;
  S.wiping = true;
  try {
    if (S.students.length) await downloadBackup();
    if (!local) {
      for (const table of ['attendance', 'students']) { const { error } = await sb.from(table).delete().eq('user_id', uid); if (error) throw error; }
    }
    Q.ops = []; S.students = []; S.att = []; S.byDate = new Map(); S.dirty = {}; S.autoCopy = null;
    await persistQ(); await saveSnap();
    await Offline.del('backup:' + uid); await Offline.del('failed:' + uid);
    if (!local && S.phoneData && await ask('Phone-storage data too?', `This phone also has <b>${S.phoneData.students.length}</b> students saved in no-database mode. Delete them as well?`, 'Delete', true)) {
      await Offline.del('snap:' + LOCAL_USER.id); await Offline.del('backup:' + LOCAL_USER.id); await Offline.del('failed:' + LOCAL_USER.id); S.phoneData = null;
    }
    toast('All records deleted');
  } catch (e) { console.error(e); toast('Delete did not finish: ' + errMsg(e), 'err'); }
  finally { S.wiping = false; }
  if (!local) await refresh(); else render();
}
async function importData(d) {
  if (!d || !Array.isArray(d.students) || !Array.isArray(d.att)) return toast('This is not a backup file.', 'err');
  if (!(await ask('Add this data?', `<b>${d.students.length}</b> students and <b>${d.att.length}</b> attendance records will be added here. Nothing is deleted. For the same student and date, the backup's mark is used.`, 'Add data'))) return;
  const uid = S.user.id, fresh = !S.students.length, ids = new Map(), rows = [];
  const key = s => String(s.roll_no).trim().toLowerCase() + '|' + String(s.name).trim().toLowerCase();
  const byId = new Set(S.students.map(s => s.id)), byKey = new Map(S.students.map(s => [key(s), s.id]));
  const rolls = new Set(activeStudents().map(s => String(s.roll_no).trim().toLowerCase()));
  d.students.forEach(s => {
    if (d.owner === uid && byId.has(s.id)) return ids.set(s.id, s.id);
    if (byKey.has(key(s))) return ids.set(s.id, byKey.get(key(s)));
    const id = d.owner === uid ? s.id : uuid(); ids.set(s.id, id);
    let roll = String(s.roll_no);
    if (s.active !== false) { for (let i = 2; rolls.has(roll.trim().toLowerCase()); i++) roll = `${String(s.roll_no).slice(0, 16)}-${i}`; rolls.add(roll.trim().toLowerCase()); }
    rows.push({ id, user_id: uid, name: s.name, father_name: s.father_name || '', roll_no: roll, class_name: s.class_name || '', active: s.active !== false, removed_at: s.removed_at || null });
  });
  const ops = [];
  if (rows.length) ops.push({ t: 'students_add', rows });
  groupBy(d.att.filter(r => ids.has(r.student_id)), r => r.date).forEach((list, date) => ops.push({ t: 'att_save', date, del: [], up: list.map(r => ({ user_id: uid, student_id: ids.get(r.student_id), date, status: r.status, updated_at: new Date().toISOString() })) }));
  if (fresh && d.settings) {
    const row = { user_id: uid };
    ['institution_name', 'default_class', 'leave_counts_present', 'id_field', 'off_days'].forEach(k => { if (d.settings[k] != null) row[k] = d.settings[k]; });
    ops.push({ t: 'settings', row });
  }
  ops.forEach(op => { op.ts = Date.now(); op.qid = uuid(); applyLocal(op); if (!isLocal()) Q.ops.push(op); });
  await persistQ(); await saveSnap(); render();
  toast('Backup added');
  if (!isLocal()) flush();
}
function pickBackup() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.txt,application/json,text/plain';
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return;
    const name = esc(f.name);
    const fail = why => ask('This file could not be restored', `<b>${name}</b><br><br>${why}`, 'OK');
    let d, text;
    try { text = (await f.text()).replace(/^\uFEFF/, '').trim(); }
    catch (e) { console.error(e); return fail('The phone could not open the file. Save it to your Downloads folder first, then choose it from there.'); }
    try { d = JSON.parse(text); }
    catch (e) {
      return fail(/\.(pdf|xlsx?|csv|docx?|jpe?g|png)$/i.test(f.name)
        ? 'This is not a backup file. To add names from a PDF, Excel or CSV list, use <b>Upload student data</b> on the Students page.'
        : 'This is not a backup file, or it is incomplete. Choose the file named <b>attendance-backup-…</b> made by <b>Download backup</b>.');
    }
    if (!d || !Array.isArray(d.students) || !Array.isArray(d.att)) return fail('This is not an attendance backup file.');
    try { await importData(d); } catch (e) { console.error(e); fail('Adding the data stopped: ' + esc(e.message || String(e))); }
  };
  i.click();
}
async function savedCopy(key) { try { const d = JSON.parse((await Offline.get(key)) || 'null'); return d && d.students && d.students.length ? d : null; } catch (e) { return null; } }
async function findCopies() {
  S.phoneData = isLocal() ? null : await savedCopy('snap:' + LOCAL_USER.id);
  S.autoCopy = await savedCopy('backup:' + S.user.id);
}
function backupCard() {
  if (S.viewAs) return '';   // inside another account: these buttons would mix up two accounts
  return `<div class="card"><h3 style="margin-bottom:8px">Backup</h3>
    <p class="muted" style="margin:0 0 12px">${isLocal() ? 'Everything is saved only on this phone. Download a backup often: clearing browser data or losing the phone removes it.' : 'Keep a copy of your data as a file. It can be restored even if the database is gone.'}</p>
    <div class="row"><button class="btn primary" data-global="backup-save">${icon('download')}Download backup</button><button class="btn" data-global="backup-load">${icon('upload')}Restore from file</button>
    ${S.phoneData ? `<button class="btn" data-global="phone-upload">${icon('upload')}Add phone-storage data (${S.phoneData.students.length})</button>` : ''}
    ${S.autoCopy ? `<button class="btn" data-global="copy-recover">${icon('restore')}Recover last saved copy (${S.autoCopy.students.length})</button>` : ''}</div>
    <p class="muted" style="margin:14px 0 8px">To give your data to someone: send them the downloaded backup file, then they use <b>Restore from file</b> in their own account.</p>
    ${S.user.pending ? `<p class="muted" style="margin:0 0 8px"><b>${esc(S.user.email)}</b>: account on this phone only, email not verified.</p><button class="btn" data-global="register">${icon('upload')}Register in database</button>` : ''}
    <button class="btn danger" data-global="wipe">${icon('trash')}Delete all records</button></div>`;
}

/* ------------------------------------------------- offline outbox ("sends itself when the net is back") */
const Q = { ops: [], flushing: false, offline: false };
const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const isNetErr = e => {
  if (!navigator.onLine) return true;
  const m = String((e && (e.message || e.details)) || e || '');
  return e instanceof TypeError || /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|jwt expired|invalid jwt/i.test(m) || !!(e && e.status >= 500);
};
// Database paused / restoring / gateway down counts as "no connection": keep the login and the saved data
const safeFetch = (url, opt) => fetch(url, opt).then(r => { if (r.status === 402 || r.status >= 500) throw new TypeError('Failed to fetch'); return r; });
// A waiting change is dropped only when the database says the data itself is invalid
const keepQueued = e => isNetErr(e) || !isDataErr(e);
const saveSnap = () => (S.user && S.loaded && !S.viewAs) ? Offline.set('snap:' + S.user.id, JSON.stringify({ students: S.students, att: S.att, settings: S.settings, at: Date.now() })) : Promise.resolve();
const tmo = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
const sortAtt = () => S.att.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
function applyLocal(op) {
  switch (op.t) {
    case 'students_add':
      op.rows.forEach(r => { if (!S.students.some(s => s.id === r.id)) S.students.push({ active: true, removed_at: null, created_at: new Date(op.ts || Date.now()).toISOString(), ...r }); });
      S.students.sort(byRoll); break;
    case 'students_patch_many': { const set = new Set(op.ids); S.students.forEach(s => { if (set.has(s.id)) Object.assign(s, op.patch); }); S.students.sort(byRoll); break; }
    case 'students_update_many': { op.items.forEach(it => { const s = studentById(it.id); if (s) Object.assign(s, it.patch); }); S.students.sort(byRoll); break; }
    case 'student_patch': { const s = studentById(op.id); if (s) Object.assign(s, op.patch); S.students.sort(byRoll); break; }
    case 'students_delete_many': { const set = new Set(op.ids); S.students = S.students.filter(s => !set.has(s.id)); S.att = S.att.filter(r => !set.has(r.student_id)); break; }   // permanent: student + all of their attendance
    case 'att_save': {
      const gone = new Set([...op.up.map(r => r.student_id), ...op.del]);
      S.att = S.att.filter(r => !(r.date === op.date && gone.has(r.student_id)));
      op.up.forEach(r => S.att.push({ id: 'loc-' + r.student_id + r.date, user_id: r.user_id, student_id: r.student_id, date: r.date, status: r.status }));
      sortAtt(); break;
    }
    case 'att_del_day': S.att = S.att.filter(r => r.date !== op.date); break;
    case 'settings': S.settings = { ...S.settings, ...op.row }; break;
  }
  S.byDate = groupBy(S.att, r => r.date);
}
const persistQ = () => S.user && !S.viewAs ? Offline.set('queue:' + S.user.id, JSON.stringify(Q.ops)) : Promise.resolve();
async function loadCache() {
  const raw = S.user && await Offline.get('snap:' + S.user.id);
  if (!raw) return false;
  const d = JSON.parse(raw);
  S.students = d.students.sort(byRoll); S.att = d.att; S.settings = { ...S.settings, ...d.settings };
  return true;
}
async function send(op) {
  const ok = r => { if (r.error) throw r.error; };
  switch (op.t) {
    case 'students_add': {
      const failed = [];
      for (let i = 0; i < op.rows.length; i += 50) {
        const chunk = op.rows.slice(i, i + 50);
        const r = await sb.from('students').upsert(chunk, { onConflict: 'id', ignoreDuplicates: true });
        if (!r.error) continue;
        if (!isDataErr(r.error)) throw r.error;
        for (const row of chunk) {
          const r2 = await sb.from('students').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
          if (r2.error) { if (!isDataErr(r2.error)) throw r2.error; await keepRejected({ student: row }); failed.push(`${row.name}: ${errMsg(r2.error)}`); }
        }
      }
      return { failed };
    }
    case 'students_update_many': {
      const failed = [];
      for (const it of op.items) {
        const r = await sb.from('students').update(it.patch).eq('id', it.id);
        if (r.error) { if (!isDataErr(r.error)) throw r.error; await keepRejected({ edit: it }); failed.push(`${it.patch.name || 'Student'}: ${errMsg(r.error)}`); }
      }
      return { failed };
    }
    case 'student_patch': ok(await sb.from('students').update(op.patch).eq('id', op.id)); break;
    case 'students_patch_many': ok(await sb.from('students').update(op.patch).in('id', op.ids)); break;
    case 'students_delete_many':   // attendance rows go with the student (ON DELETE CASCADE): nothing is left in the database
      for (let i = 0; i < op.ids.length; i += 100) ok(await sb.from('students').delete().in('id', op.ids.slice(i, i + 100)));
      break;
    case 'att_save':
      if (op.up.length) ok(await sb.from('attendance').upsert(op.up, { onConflict: 'student_id,date' }));
      if (op.del.length) ok(await sb.from('attendance').delete().eq('date', op.date).in('student_id', op.del));
      break;
    case 'att_del_day': ok(await sb.from('attendance').delete().eq('date', op.date)); break;
    case 'settings': {
      let r = await sb.from('settings').upsert(op.row);
      if (r.error && /id_field|off_days/.test(r.error.message || '')) { const { id_field, off_days, ...rest } = op.row; r = await sb.from('settings').upsert(rest); }   // column not added yet: keep the rest
      ok(r); break;
    }
  }
  return {};
}
async function flush() {
  if (S.viewAs || S.frozen) return;
  if (Q.flushing || !sb || !S.user || !Q.ops.length || !navigator.onLine) { updateSync(); return; }
  Q.flushing = true; updateSync();
  if (!(await live())) { Q.flushing = false; updateSync(); return; }   // no database session: keep everything on the phone
  if (await checkFrozen()) { Q.flushing = false; showFrozen(); return; }   // frozen while offline: queued changes are dropped, never uploaded
  let did = 0;
  try {
    while (Q.ops.length) {
      let res;
      try { res = await tmo(send(Q.ops[0]), 25000); }
      catch (e) {
        if (keepQueued(e)) { if (/jwt/i.test(String(e.message))) sb.auth.refreshSession().catch(() => {}); break; }
        await keepRejected(Q.ops[0]); Q.ops.shift(); did++; await persistQ();
        toast('One change could not be uploaded: ' + errMsg(e), 'err');
        continue;
      }
      Q.ops.shift(); did++; await persistQ();
      (res.failed || []).slice(0, 3).forEach(m => toast(m, 'err'));
    }
  } finally { Q.flushing = false; }
  if (did) { await refresh(); if (!Q.ops.length) showSynced(); }
  updateSync();
}
async function commit(op, msg) {
  if (S.viewAs) return commitAs(op, msg);
  if (S.frozen) return;
  if (isLocal()) {   // phone storage mode: saved on the phone, no database involved
    op.ts = Date.now(); applyLocal(op); await saveSnap(); render(); toast(msg + ' · saved on this phone'); return;
  }
  if (navigator.onLine && await checkFrozen(1200)) { showFrozen(); return; }   // frozen a moment ago: nothing is changed on screen or saved
  op.ts = Date.now(); op.qid = uuid();
  applyLocal(op); Q.ops.push(op); await persistQ(); await saveSnap();
  render();
  if (navigator.onLine && !Q.offline) { toast(msg); flush(); }
  else { toast(msg + ' · saved on this phone, uploads when the database is back'); flush(); }
  updateSync();
}
let syncTimer = null;
function updateSync() {   // one light: green = online, red = offline (or phone-storage mode)
  const el = $('#sync'); if (!el) return;
  const off = isLocal() || !navigator.onLine || Q.offline;
  const label = isLocal() ? 'Offline: phone storage mode' : off ? 'Offline' : 'Online';
  el.className = 'sync light ' + (off ? 'off' : 'on') + (!off && Q.flushing ? ' busy' : '');
  el.title = label; el.setAttribute('aria-label', label);
}
function showSynced() { updateSync(); }
function streak() {
  const ids = new Set(activeStudents().map(s => s.id));
  const has = x => (S.byDate.get(x) || []).some(r => ids.has(r.student_id));
  let d = today(); if (!has(d)) d = addDays(d, -1);
  let n = 0;
  for (let i = 0; i < 400; i++) {
    if (!has(d) && offInfo(d)) { d = addDays(d, -1); continue; }   // off days (Sunday, holidays, Saturdays you marked) never break the streak
    if (has(d)) { n++; d = addDays(d, -1); } else break;
  }
  return n;
}
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });

/* -------------------------------------------------------------- date ranges */
function range(f) {
  const t = today();
  let r;
  switch (f.preset) {
    case 'today': r = [t, t]; break;
    case 'week': r = [startOfWeek(t), t]; break;
    case 'month': r = [startOfMonth(t), t]; break;
    case 'all': r = S.att.length ? [S.att[0].date, S.att[S.att.length - 1].date] : [t, t]; break;
    default: r = [f.from || startOfMonth(t), f.to || t];
  }
  if (r[0] > r[1]) r = [r[1], r[0]];
  return r;
}
function rangeBar(key, f) {
  const [a, b] = range(f);
  const presets = [['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['all', 'All Time'], ['custom', 'Custom']];
  return `<div class="seg" data-range="${key}">${presets.map(([v, l]) => `<button data-preset="${v}" class="${f.preset === v ? 'on' : ''}">${l}</button>`).join('')}</div>` +
    (f.preset === 'custom'
      ? `<input type="date" id="${key}-from" data-rf="${key}" data-k="from" value="${f.from || a}"><span class="muted">to</span><input type="date" id="${key}-to" data-rf="${key}" data-k="to" value="${f.to || b}">`
      : `<span class="muted">${pretty(a)} – ${pretty(b)}</span>`);
}

/* -------------------------------------------------------------------- stats */
const tally = rows => { const t = { present: 0, absent: 0, leave: 0, total: 0 }; rows.forEach(r => { t[r.status]++; t.total++; }); return t; };
const pctOf = t => t.total ? Math.round((t.present / t.total) * 1000) / 10 : 0;
const pillCls = (t) => !t.total ? 'none' : pctOf(t) >= 85 ? 'good' : pctOf(t) >= 75 ? 'mid' : 'bad';
const pill = t => `<span class="pill ${pillCls(t)}">${t.total ? pctOf(t) + '%' : '—'}</span>`;
/* Star-student rule, used by every "top" list and graph: ranked by PRESENT days; leave is neither counted as present nor held against anyone.
   Ties: higher present % (leave ignored), then fewer absents, then name. */
const starPc = t => (t.present + t.absent) ? Math.round(t.present / (t.present + t.absent) * 1000) / 10 : 0;
const starCmp = (x, y) => y.t.present - x.t.present || starPc(y.t) - starPc(x.t) || x.t.absent - y.t.absent || String(x.s.name).localeCompare(String(y.s.name));
const starPill = t => `<span class="pill ${starPc(t) >= 85 ? 'good' : starPc(t) >= 75 ? 'mid' : 'bad'}">${starPc(t)}%</span>`;
function groupBy(rows, fn) { const m = new Map(); rows.forEach(r => { const k = fn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return m; }
const seriesBy = (rows, fn) => { const m = groupBy(rows, fn); return [...m.keys()].sort().map(k => ({ key: k, ...tally(m.get(k)) })); };
const inRange = (rows, a, b) => rows.filter(r => r.date >= a && r.date <= b);
const activeStudents = () => S.students.filter(s => s.active);
/* Graphs and totals only ever use students who are still enrolled: records of removed students are left out. */
const activeAtt = (rows = S.att) => { const ids = new Set(S.students.filter(s => s.active).map(s => s.id)); return rows.filter(r => ids.has(r.student_id)); };
const studentById = id => S.students.find(s => s.id === id);

/* -------------------------------------------------------------------- toasts */
function toast(msg, type = 'ok') {
  const box = $('#toasts');
  // same message already on screen: restart its timer instead of stacking another one
  const dup = [...box.children].find(t => t.textContent === msg && !t.classList.contains('out'));
  if (dup) { clearTimeout(dup._t1); clearTimeout(dup._t2); dup.classList.remove('out'); }
  const el = dup || document.createElement('div');
  if (!dup) { el.className = 'toast ' + (type === 'err' ? 'err' : ''); el.textContent = msg; box.append(el); }
  while (box.children.length > 3) box.firstElementChild.remove();   // never more than 3 at once
  el._t1 = setTimeout(() => el.classList.add('out'), type === 'err' ? 5000 : 3000);
  el._t2 = setTimeout(() => el.remove(), type === 'err' ? 5400 : 3400);
}
async function busy(btn, fn) {
  if (btn) { btn.disabled = true; btn.dataset.html = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span>'; }
  try { return await fn(); }
  catch (e) { console.error(e); toast(errMsg(e), 'err'); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = btn.dataset.html; } }
}

/* -------------------------------------------------------------------- modals */
function openModal(html, cls = '') {
  const r = $('#modal-root');
  r.innerHTML = `<div class="overlay"><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;
  r.onclick = e => { if (e.target.classList.contains('overlay')) closeModal(); };
  const first = r.querySelector('input,button.primary'); if (first) setTimeout(() => first.focus(), 30);
}
function closeModal() { const r = $('#modal-root'); r.innerHTML = ''; r.onclick = null; }
function ask(title, msg, okLabel = 'Confirm', danger = false) {
  return new Promise(res => {
    openModal(`<h3>${title}</h3><p class="muted">${msg}</p><div class="row end"><button class="btn ghost" data-m="no">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-m="yes">${okLabel}</button></div>`);
    $('#modal-root').onclick = e => {
      const b = e.target.closest('[data-m]');
      if (b) { closeModal(); res(b.dataset.m === 'yes'); }
      else if (e.target.classList.contains('overlay')) { closeModal(); res(false); }
    };
  });
}

const DEL_PHRASE = 'delete this class';
function askTyped(title, msg, okLabel, phrase = DEL_PHRASE) {
  return new Promise(res => {
    openModal(`<h3>${title}</h3><p class="muted">${msg}</p><p class="muted">Type <b>${phrase}</b> below to confirm:</p><input id="typed-ok" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${phrase}"><div class="row end" style="margin-top:12px"><button class="btn ghost" data-m="no">Cancel</button><button class="btn danger" id="typed-go" data-m="yes" disabled>${okLabel}</button></div>`);
    const inp = $('#typed-ok'), go = $('#typed-go');
    const okNow = () => inp.value.trim().toLowerCase() === phrase;
    inp.oninput = () => { go.disabled = !okNow(); };
    inp.onkeydown = e => { if (e.key === 'Enter' && okNow()) { closeModal(); res(true); } };
    $('#modal-root').onclick = e => {
      const b = e.target.closest('[data-m]');
      if (b) { if (b.dataset.m === 'yes' && !okNow()) return; closeModal(); res(b.dataset.m === 'yes'); }
      else if (e.target.classList.contains('overlay')) { closeModal(); res(false); }
    };
  });
}

/* -------------------------------------------------------------- data loading */
async function fetchAll(table, build) {
  const out = []; const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await build(sb.from(table).select('*')).range(from, from + size - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < size) break;
  }
  return out;
}
async function loadAll() {
  if (isLocal()) { await loadCache(); S.byDate = groupBy(S.att, r => r.date); S.loaded = true; await findCopies(); updateSync(); return; }
  try {
    if (!(await live())) throw new TypeError('Failed to fetch');
    const [st, at, se] = await tmo(Promise.all([
      fetchAll('students', q => q.eq('user_id', S.user.id).order('created_at').order('id')),
      fetchAll('attendance', q => q.eq('user_id', S.user.id).order('date').order('id')),
      sb.from('settings').select('*').eq('user_id', S.user.id).maybeSingle(),
    ]), 10000);
    if (se.error) throw se.error;
    if (S.frozen) return;   // frozen while this load was running: keep nothing
    S.students = st.sort(byRoll);
    S.att = at;
    if (se.data) { S.settings = { ...S.settings, ...se.data }; if (!ID_TYPES[se.data.id_field]) S.settings.id_field = idLocal() || 'gr'; }
    else {
      const { error } = await sb.from('settings').upsert({ user_id: S.user.id });
      if (error) throw error;
    }
    if (!S.students.length && !Q.ops.length) {   // database came back empty: keep the last copy the phone had
      const old = await Offline.get('snap:' + S.user.id);
      if (old && JSON.parse(old).students.length) await Offline.set('backup:' + S.user.id, old);
    }
    Offline.set('snap:' + S.user.id, JSON.stringify({ students: S.students, att: S.att, settings: S.settings, at: Date.now() }));
    Q.offline = false;
  } catch (e) {
    if (S.frozen) return;
    if (!(await loadCache())) throw e;
    console.warn('Database unavailable, using the copy on this phone', e);
    Q.offline = true;
  }
  if (S.frozen) return;
  Q.ops.forEach(applyLocal);          // keep changes that are still waiting to upload
  S.byDate = groupBy(S.att, r => r.date);
  S.loaded = true;
  await findCopies();
  updateSync();
}
async function refresh() {
  if (S.frozen || S.viewAs || S.wiping || isLocal()) return;
  if (!navigator.onLine) { render(); return; }
  if (await checkFrozen()) { showFrozen(); return; }
  try { await loadAll(); render(); } catch (e) { console.error(e); toast(errMsg(e), 'err'); }
}
function scheduleRefresh() {
  clearTimeout(S.refreshTimer);
  S.refreshTimer = setTimeout(refresh, 250);
}
function setLive(state) {
  const el = $('#live'); if (!el) return;
  el.className = 'live ' + (state === 'SUBSCRIBED' ? 'on' : (state === 'CLOSED' || state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') ? 'off' : '');
  el.querySelector('span').textContent = state === 'SUBSCRIBED' ? 'Live' : (el.classList.contains('off') ? 'Offline' : 'Connecting');
}
function subscribe() {
  if (!sb || isLocal()) return;
  if (S.channel) sb.removeChannel(S.channel);
  let ch = sb.channel('classtrack-live');
  ['students', 'attendance', 'settings'].forEach(table => {
    ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefresh);
  });
  S.channel = ch.subscribe(setLive);
  // freeze / unfreeze from Admin Control Panel reaches this device at once (own channel so it can never break the main one)
  if (S.statusCh) sb.removeChannel(S.statusCh);
  S.statusCh = sb.channel('classtrack-status').on('postgres_changes', { event: '*', schema: 'public', table: 'account_status' }, scheduleRefresh).subscribe();
}

/* -------------------------------------------------------------------- charts */
function chartDefaults() {
  const cs = getComputedStyle(document.documentElement);
  Chart.defaults.color = cs.getPropertyValue('--muted').trim() || '#64748b';
  Chart.defaults.borderColor = cs.getPropertyValue('--line').trim() || '#e6eaf3';
  Chart.defaults.font.family = 'Plus Jakarta Sans, system-ui, sans-serif';
  Chart.defaults.animation.duration = 450;
  if (Chart.defaults.plugins) {
    Chart.defaults.plugins.legend.labels.color = cs.getPropertyValue('--text').trim() || '#10122b';
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
    Object.assign(Chart.defaults.plugins.tooltip, { backgroundColor: '#0f1038', titleColor: '#c4baff', bodyColor: '#eceefd', borderColor: 'rgba(139,123,255,.5)', borderWidth: 1, padding: 11, cornerRadius: 10 });
  }
}
const destroyCharts = () => { S.charts.forEach(c => c.destroy()); S.charts = []; };
function mkChart(id, config) {
  const el = document.getElementById(id); if (!el) return;
  S.charts.push(new Chart(el, config));
}
const chartBox = (id, title, sub, hasData, h = 280) =>
  `<div class="card chart-card"><h3>${title}</h3><p>${sub || ''}</p>${hasData ? `<div class="chart-box" style="height:${h}px"><canvas id="${id}"></canvas></div>` : empty('No attendance data for this period yet.', 'analytics')}</div>`;
const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
/* gradient fill that follows the chart area (vertical for columns, left-to-right for horizontal bars) */
const gradFill = (hex, horiz) => ctx => {
  const ch = ctx.chart, ca = ch.chartArea; if (!ca) return hex;
  const g = horiz ? ch.ctx.createLinearGradient(ca.left, 0, ca.right, 0) : ch.ctx.createLinearGradient(0, ca.bottom, 0, ca.top);
  g.addColorStop(0, hexA(hex, horiz ? .45 : .5)); g.addColorStop(1, hex); return g;
};
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const centerText = (big, sub) => ({ id: 'ctr', afterDraw(ch) {
  const a = ch.chartArea; if (!a) return; const c = ch.ctx, x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2;
  c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = css('--text') || '#111'; c.font = '700 30px Sora, Plus Jakarta Sans, sans-serif'; c.fillText(big, x, y - 7);
  c.fillStyle = css('--muted') || '#667'; c.font = '600 12px Plus Jakarta Sans, sans-serif'; c.fillText(sub, x, y + 19); c.restore();
} });
const stackCfg = (labels, series, fancy) => {
  const f = (hex) => fancy ? gradFill(hex) : hex;
  return {
    type: 'bar',
    data: { labels, datasets: [
      { label: 'Present', data: series.map(x => x.present), backgroundColor: f(COL.p), borderRadius: fancy ? 7 : 4, borderSkipped: false },
      { label: 'Leave', data: series.map(x => x.leave), backgroundColor: f(COL.v), borderRadius: fancy ? 7 : 4, borderSkipped: false },
      { label: 'Absent', data: series.map(x => x.absent), backgroundColor: f(COL.a), borderRadius: fancy ? 7 : 4, borderSkipped: false }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } },
      scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } },
  };
};
const doughnutCfg = (labels, data, colors, center) => ({
  type: 'doughnut',
  data: { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 0, hoverOffset: 8, ...(center ? { spacing: 3, borderRadius: 9 } : {}) }] },
  options: { responsive: true, maintainAspectRatio: false, cutout: center ? '72%' : '66%', plugins: { legend: { position: 'bottom' } } },
  plugins: center ? [centerText(center[0], center[1])] : [],
});
const bandOf = p => p >= 95 ? 0 : p >= 85 ? 1 : p >= 75 ? 2 : p >= 50 ? 3 : 4;
const BANDS = [['95–100%', '#2fd69a'], ['85–94%', '#38d5f5'], ['75–84%', '#f5c451'], ['50–74%', '#f59a3c'], ['Below 50%', '#fb5f82']];
const polarCfg = counts => ({
  type: 'polarArea',
  data: { labels: BANDS.map((b, i) => `${b[0]} · ${counts[i]}`), datasets: [{ data: counts, backgroundColor: BANDS.map(b => hexA(b[1], .72)), borderColor: BANDS.map(b => b[1]), borderWidth: 1.5 }] },
  options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } },
    scales: { r: { beginAtZero: true, ticks: { display: false, precision: 0 }, grid: { color: css('--line') }, angleLines: { color: css('--line') } } } },
});
const radarCfg = (labels, attend, absent) => ({
  type: 'radar',
  data: { labels, datasets: [
    { label: 'Attendance %', data: attend, borderColor: COL.brand, backgroundColor: hexA(COL.brand, .28), pointBackgroundColor: COL.brand, borderWidth: 2.5, pointRadius: 4 },
    { label: 'Absent %', data: absent, borderColor: COL.a, backgroundColor: hexA(COL.a, .18), pointBackgroundColor: COL.a, borderWidth: 2, pointRadius: 3 }] },
  options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } },
    scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, backdropColor: 'transparent', callback: v => v + '%' }, grid: { color: css('--line') }, angleLines: { color: css('--line') }, pointLabels: { font: { weight: '700' } } } } },
});
const classCfg = list => ({
  type: 'bar',
  data: { labels: list.map(x => x.name), datasets: [{ label: 'Attendance %', data: list.map(x => pctOf(x.t)), backgroundColor: gradFill(COL.brand), borderRadius: 10, borderSkipped: false, maxBarThickness: 56 }] },
  options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: c => `${list[c.dataIndex].n} students · ${list[c.dataIndex].t.total} records` } } },
    scales: { y: { min: 0, max: 100, ticks: { callback: v => v + '%' } }, x: { grid: { display: false } } } },
});
let sparkN = 0;
const spark = (vals, color) => {
  if (vals.length < 2) return '';
  const mx = Math.max(...vals, 1), mn = Math.min(...vals, 0), W = 100, H = 30, id = 'sp' + (++sparkN);
  const pts = vals.map((v, i) => [i / (vals.length - 1) * W, H - 3 - (v - mn) / ((mx - mn) || 1) * (H - 8)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${line} L${W} ${H} L0 ${H} Z" fill="url(#${id})"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
};
/* band of one day tile, same rule as the heat-map */
function dayBand(dt, tt) {
  if (tt.total) { const p = pctOf(tt); return 'l' + (p >= 70 ? 4 : p >= 50 ? 3 : p >= 30 ? 2 : 1); }
  const og = offInfo(dt);
  return og ? ((!og.hol || [0, 6].includes(parse(dt).getDay())) ? 'off' : 'gov') : 'none';
}
/* calendar heat-map: one square per day, colour = attendance % of the students enrolled now */
function heatmapCard(A, weeks = 18) {
  const t = today(), byD = groupBy(A, r => r.date);
  const first = startOfWeek(addDays(t, -7 * (weeks - 1)));
  let cols = '', months = '', lastM = '', tracked = 0, best = null, sum = 0;
  for (let w = 0; w < weeks; w++) {
    const mon = addDays(first, w * 7), m = mon.slice(0, 7);
    months += `<span style="grid-column:${w + 1}">${m !== lastM ? parse(mon).toLocaleDateString(undefined, { month: 'short' }) : ''}</span>`; lastM = m;
    for (let d = 0; d < 7; d++) {
      const dt = addDays(mon, d);
      if (dt > t) { cols += `<span class="hm fut" style="--c:${w}"></span>`; continue; }
      const tt = tally(byD.get(dt) || []);
      const og = !tt.total && offInfo(dt);
      if (og) { const wkend = !og.hol || [0, 6].includes(parse(dt).getDay()); cols += `<button class="hm ${wkend ? 'off' : 'gov'}" style="--c:${w}" data-action="edit-day" data-date="${dt}" title="${dayName(dt)}, ${pretty(dt)} · ${wkend ? 'Weekend off' : 'Government off'}: ${esc(og.why)}"></button>`; continue; }
      if (!tt.total) { cols += `<button class="hm l0" style="--c:${w}" data-action="edit-day" data-date="${dt}" title="${dayName(dt)}, ${pretty(dt)} · no attendance"></button>`; continue; }
      const p = pctOf(tt); tracked++; sum += p; if (!best || p > best.p) best = { p, dt };
      const lv = p >= 70 ? 4 : p >= 50 ? 3 : p >= 30 ? 2 : 1; // 0-30 red · 30-50 yellow · 50-70 dark green · 70-100 light green
      cols += `<button class="hm l${lv}" style="--c:${w}" data-action="edit-day" data-date="${dt}" title="${dayName(dt)}, ${pretty(dt)} · ${p}% (${tt.present} present, ${tt.leave} leave, ${tt.absent} absent)"></button>`;
    }
  }
  const body = tracked ? `<div class="hm-scroll"><div class="hm-wrap" style="--w:${weeks}"><div class="hm-days"><span>Mon</span><span>Wed</span><span>Fri</span></div><div><div class="hm-months" style="grid-template-columns:repeat(${weeks},minmax(var(--hm),1fr))">${months}</div><div class="hm-grid" style="grid-template-columns:repeat(${weeks},minmax(var(--hm),1fr))">${cols}</div></div></div></div>
    <div class="hm-foot"><span class="muted">${tracked} day${tracked > 1 ? 's' : ''} tracked · average ${Math.round(sum / tracked)}%${best ? ` · best ${best.p}% on ${short(best.dt)}` : ''}</span>
    <span class="hm-legend"><small>Low</small><i class="hm l1"></i><i class="hm l2"></i><i class="hm l3"></i><i class="hm l4"></i><small>High</small><i class="hm off" style="margin-left:8px"></i><small>Sat / Sun</small><i class="hm gov" style="margin-left:6px"></i><small>Govt off</small></span></div>`
    : empty('Take attendance to see your heat-map fill up.', 'attendance');
  return `<div class="card heat"><h3>Attendance heat-map</h3><p class="muted" style="margin:0 0 14px;font-size:12.5px">Last ${weeks} weeks · tap a day to open it</p>${body}</div>`;
}
function podiumCard(studs, clsName) {
  /* Star students: ranked by PRESENT days only. Leave is not counted as present and is not held against anyone:
     students with leave are ranked too. Most present days = 1st, then 2nd, 3rd. */
  const pc = starPc;
  const top = studs.filter(x => x.t.present > 0).sort(starCmp).slice(0, 3);
  const body = top.length ? `<div class="podium">${[1, 0, 2].filter(i => top[i]).map(i => { const { s, t } = top[i]; return `<div class="pod r${i + 1}"><div class="pod-av">${avatar(s.name)}</div><b>${esc(s.name)}</b><small>${idt().short} ${esc(s.roll_no)} · ${t.present} present${t.leave ? ` · ${t.leave} leave` : ''}</small><div class="pod-bar" style="--h:${[100, 78, 60][i]}"><strong>${pc(t)}%</strong><span>${i + 1}</span></div></div>`; }).join('')}</div>`
    : empty('Star students appear after attendance is taken.', 'students');
  return `<div class="card"><h3>Star students${clsName ? ' · ' + esc(clsName) : ''}</h3><p class="muted" style="margin:0 0 6px;font-size:12.5px">Ranked by present days${clsName ? ' in this class' : ''} · leave is not counted as present</p>${body}</div>`;
}

function chartImage(config, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const bg = { id: 'bg', beforeDraw(ch) { const x = ch.ctx; x.save(); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, ch.width, ch.height); x.restore(); } };
  config.options = { ...config.options, responsive: false, animation: false, devicePixelRatio: 2 };
  config.plugins = [bg].concat(config.plugins || []);
  const ch = new Chart(c, config);
  const url = c.toDataURL('image/png');
  ch.destroy();
  return url;
}
const lightScales = (extra = {}) => ({ x: { ticks: { color: '#334155' }, grid: { color: '#e2e8f0' }, ...(extra.x || {}) }, y: { ticks: { color: '#334155' }, grid: { color: '#e2e8f0' }, ...(extra.y || {}) } });

/* ------------------------------------------------------------------ views */
function vDash() {
  const t = today(); const act = activeStudents(); const ids = new Set(act.map(s => s.id));
  const todayRows = (S.byDate.get(t) || []).filter(r => ids.has(r.student_id));
  const A = activeAtt(); const T = tally(todayRows); const all = tally(A);
  const unmarked = act.length - todayRows.length; const sk = streak();
  const hr = new Date().getHours(); const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const marked = todayRows.length; const rate = marked ? pctOf(T) : 0; const RC = 2 * Math.PI * 44;
  const heroMsg = !act.length ? 'Start by adding your students.' : marked === 0 ? `Attendance for today has not been taken yet (${act.length} students).` : unmarked > 0 ? `${marked} of ${act.length} students marked — ${unmarked} remaining.` : `All ${act.length} students are marked for today. Great job!`;
  const share = n => act.length ? Math.min(100, Math.round(n / act.length * 100)) : 0;
  const stat = (cls, ic, val, lab, frac, sp) => `<div class="card stat ${cls}"><div class="stat-top"><span class="ico">${icon(ic)}</span><span>${lab}</span></div><b>${val}</b>${sp || ''}${frac == null ? '' : `<div class="meter"><i style="width:${frac}%"></i></div>`}</div>`;
  const per = act.map(s => ({ s, t: tally(S.att.filter(r => r.student_id === s.id)) })).filter(x => x.t.total > 0 && pctOf(x.t) < 75).sort((x, y) => pctOf(x.t) - pctOf(y.t)).slice(0, 6);
  const top = act.map(s => ({ s, t: tally(S.att.filter(r => r.student_id === s.id)) })).filter(x => x.t.present > 0).sort(starCmp).slice(0, 5);
  const wk = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6)).map(dt => ({ dt, tt: tally((S.byDate.get(dt) || []).filter(r => ids.has(r.student_id))) }));
  const weekCard = `<div class="card week"><div class="week-head"><h3>Last 7 days</h3><span class="muted">Tap a day to view or edit it</span></div><div class="week-strip">${wk.map(({ dt, tt }) => `<button class="day ${dayBand(dt, tt)} ${dt === t ? 'today' : ''}" data-action="edit-day" data-date="${dt}" title="${pretty(dt)}"><small>${dayName(dt)}</small><b>${parse(dt).getDate()}</b><span>${tt.total ? pctOf(tt) + '%' : '—'}</span></button>`).join('')}</div></div>`;
  const topCard = `<div class="card flush"><div class="toolbar"><h3>Top attendance</h3><span class="muted">All time · by present days</span></div>${top.length ? `<div class="table-wrap"><table class="toprank"><tbody>${top.map(({ s, t: tt }, i) => `<tr><td style="width:56px"><span class="rank r${i + 1}">${i + 1}</span></td><td><div class="who">${avatar(s.name)}<div><b>${esc(s.name)}</b><small>${idt().short} ${esc(s.roll_no)} · ${tt.present} present${tt.leave ? ` · ${tt.leave} leave` : ''}</small></div></div></td><td class="num">${starPill(tt)}</td></tr>`).join('')}</tbody></table></div>` : empty('Rankings appear once you mark attendance.', 'analytics')}</div>`;
  const last14 = inRange(A, addDays(t, -13), t);
  const ser = seriesBy(last14, r => r.date);
  S.post.push(() => {
    const gl = document.getElementById('dial-gl');
    if (gl && window.Scene3D && Scene3D.dial.attach(gl, { rate, present: T.present, leave: T.leave, absent: T.absent, unmarked: Math.max(unmarked, 0) })) document.getElementById('ring-wrap').classList.add('has3d');
  });
  S.post.push(() => {
    if (ser.length) mkChart('c-14', stackCfg(ser.map(x => short(x.key)), ser, true));
    if (todayRows.length) mkChart('c-today', doughnutCfg(['Present', 'Leave', 'Absent', 'Not marked'], [T.present, T.leave, T.absent, Math.max(unmarked, 0)], [COL.p, COL.v, COL.a, '#94a3b8'], [marked ? rate + '%' : '—', 'present today']));
  });
  return `<section class="hero"><div class="hero-main"><span class="eyebrow">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
    <h2>${greet}</h2><p>${heroMsg}</p>
    <div class="row"><a class="btn light" href="#/attendance" data-today="1">${icon('attendance')}Take today's attendance</a><a class="btn glass" href="#/students">${icon('students')}Manage students</a></div></div>
    <div class="ring-wrap" id="ring-wrap" title="Share of students present or leave today. Each bead is one student."><div class="dial-gl" id="dial-gl"></div><svg viewBox="0 0 100 100" class="ring"><defs><linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38d5f5"/><stop offset="1" stop-color="#8b7bff"/></linearGradient></defs><circle cx="50" cy="50" r="44" class="ring-bg"/><circle cx="50" cy="50" r="44" class="ring-fg" style="--full:${RC};stroke-dasharray:${RC} ${RC};stroke-dashoffset:${RC * (1 - rate / 100)}"/></svg><div class="ring-txt"><b>${marked ? rate + '%' : '—'}</b><small>attended</small></div></div></section>
  <div class="grid stats">
    ${stat('', 'students', act.length, 'Total students')}
    ${stat('p', 'check', T.present, 'Present today', share(T.present))}
    ${stat('a', 'x', T.absent, 'Absent today', share(T.absent))}
    ${stat('l', 'calendar', T.leave, 'Leave today', share(T.leave))}
    ${stat('', 'reports', all.total, 'Attendance records', null, spark(ser.map(x => x.total), COL.brand))}
    ${stat('p', 'analytics', all.total ? pctOf(all) + '%' : '—', 'Overall attendance', all.total ? pctOf(all) : 0, spark(ser.map(x => pctOf(x)), COL.p))}
  </div>
  ${(sk > 1 || (act.length && unmarked > 0)) ? `<div class="row" style="margin-bottom:16px">${sk > 1 ? `<span class="chip p">🔥 ${sk}-day attendance streak</span>` : ''}${act.length && unmarked > 0 ? `<span class="chip warn">${unmarked} student${unmarked > 1 ? 's' : ''} not marked yet today</span>` : ''}</div>` : ''}
  ${weekCard}
  <div style="margin-top:16px">${heatmapCard(A)}</div>
  <div class="grid two" style="margin-top:16px">
    ${chartBox('c-14', 'Last 14 days', 'Daily attendance from the database', ser.length)}
    ${chartBox('c-today', 'Today at a glance', 'Live status of every active student', todayRows.length)}
  </div>
  <div class="grid two" style="margin-top:16px">${topCard}
  <div class="card flush"><div class="toolbar"><h3>Needs attention</h3><span class="muted">Students below 75% attendance</span></div>
    ${per.length ? `<div class="table-wrap"><table><tbody>${per.map(({ s, t: tt }) => `<tr><td><div class="who">${avatar(s.name)}<div><b>${esc(s.name)}</b><small>${idt().short} ${esc(s.roll_no)}</small><span class="pla"><i class="p">${tt.present} present</i><i class="l">${tt.leave} leave</i><i class="a">${tt.absent} absent</i></span></div></div></td><td class="num">${pill(tt)}</td></tr>`).join('')}</tbody></table></div>` : empty(A.length ? 'Everyone is above 75% attendance.' : 'Attendance statistics will appear once you start marking attendance.')}</div></div>`;
}

/* students */
function studentRows() {
  const q = F.stSearch.trim().toLowerCase();
  const list = activeStudents().filter(s => (!F.stClass || s.class_name === F.stClass) && (!q || s.name.toLowerCase().includes(q) || (s.father_name || '').toLowerCase().includes(q) || s.roll_no.toLowerCase().includes(q)));
  if (!list.length) return `<tr class="solo-row"><td colspan="5">${empty(activeStudents().length ? 'No students match your search.' : 'No students yet. Add one by one, or use “Upload student data” (PDF, Excel, Google Sheet or CSV) to add all names at once.')}</td></tr>`;
  const by = groupBy(S.att, r => r.student_id);
  return list.map(s => {
    const t = tally(by.get(s.id) || []);
    return `<tr><td><b>${esc(s.roll_no)}</b></td><td><div class="who">${avatar(s.name)}<div><b>${esc(s.name)}</b>${s.father_name ? `<small>S/O ${esc(s.father_name)}</small>` : ''}</div></div></td><td>${esc(s.class_name) || '<span class="muted">—</span>'}</td>
      <td style="min-width:150px">${pill(t)} <small>${t.present + t.leave}/${t.total} days</small><div class="bar"><i style="width:${t.total ? pctOf(t) : 0}%"></i></div></td>
      <td class="actions"><button class="btn sm" data-action="edit-student" data-id="${s.id}">${icon('edit')}Edit</button> <button class="btn sm warn" data-action="del-student" data-id="${s.id}">${icon('trash')}Remove</button></td></tr>`;
  }).join('');
}
function classOptions(sel) {
  const classes = [...new Set(activeStudents().map(s => s.class_name).filter(Boolean))].sort();
  return `<option value="">All classes</option>` + classes.map(c => `<option ${c === sel ? 'selected' : ''} value="${esc(c)}">${esc(c)}</option>`).join('');
}
function vStudents() {
  return `<div class="page-head"><div><h2>Students</h2><p class="muted">${activeStudents().length} registered</p></div><div class="row"><button class="btn" data-action="import-students">${icon('upload')}Upload student data</button><button class="btn warn" data-action="del-class">${icon('trash')}Remove class</button><button class="btn primary" data-action="add-student">${icon('plus')}Add student</button></div></div>
  <div class="card flush"><div class="toolbar"><div class="search">${icon('search')}<input id="st-search" placeholder="Search by name or ${idt().label}" value="${esc(F.stSearch)}" autocomplete="off"></div><select id="st-class">${classOptions(F.stClass)}</select></div>
  <div class="table-wrap"><table class="stack"><thead><tr><th>${idt().short}</th><th>Student</th><th>Class</th><th>Attendance</th><th></th></tr></thead><tbody>${studentRows()}</tbody></table></div></div>`;
}
function studentModal(st) {
  const classes = [...new Set(activeStudents().map(s => s.class_name).filter(Boolean))];
  openModal(`<h3>${st ? 'Edit student' : 'Add student'}</h3><p class="muted">${st ? 'Update this student’s details.' : 'The student will appear in attendance immediately.'}</p>
  <form id="sf" novalidate>
    <label>Full name<input name="name" maxlength="80" required value="${esc(st?.name)}" placeholder="e.g. Ayesha Khan" autocomplete="off"></label>
    <label>Father name<input name="father" maxlength="80" value="${esc(st?.father_name)}" placeholder="e.g. Imran Khan" autocomplete="off"></label>
    <label>${idt().label}<input name="roll" maxlength="20" required value="${esc(st?.roll_no)}" placeholder="${idt().ph}" autocomplete="off"></label>
    <label>Class / Section<input name="cls" list="cls-list" maxlength="100" value="${esc(st ? st.class_name : S.settings.default_class)}" placeholder="e.g. 2nd Year – A" autocomplete="off"><datalist id="cls-list">${classes.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <p class="err" id="sf-err"></p>
    <div class="row end"><button type="button" class="btn ghost" data-m="x">Cancel</button><button class="btn primary" type="submit">${st ? 'Save changes' : 'Add student'}</button></div>
  </form>`);
  $('#modal-root').onclick = e => { if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal(); };
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target); const name = String(f.get('name')).trim().replace(/\s+/g, ' '); const roll = String(f.get('roll')).trim(); const cls = String(f.get('cls')).trim(); const father = String(f.get('father')).trim().replace(/\s+/g, ' ');
    const err = $('#sf-err');
    if (name.length < 2 || name.length > 80) return err.textContent = 'Name must be 2–80 characters.';
    if (!roll || roll.length > 20) return err.textContent = `${idt().label} is required (max 20 characters).`;
    if (cls.length > 100) return err.textContent = 'Class name is too long.';
    if (father.length > 80) return err.textContent = 'Father name is too long (max 80 characters).';
    if (activeStudents().some(s => s.id !== st?.id && s.roll_no.trim().toLowerCase() === roll.toLowerCase())) return err.textContent = `This ${idt().label} already exists.`;
    const btn = e.target.querySelector('[type=submit]');
    await busy(btn, async () => {
      closeModal();
      await commit(st
        ? { t: 'student_patch', id: st.id, patch: { name, father_name: father, roll_no: roll, class_name: cls } }
        : { t: 'students_add', rows: [{ id: uuid(), user_id: S.user.id, name, father_name: father, roll_no: roll, class_name: cls }] },
        st ? 'Student updated' : 'Student added');
    });
  };
}
async function removeClass(cls) {
  const ids = activeStudents().filter(s => s.class_name === cls).map(s => s.id); if (!ids.length) return;
  const ok = await askTyped('Remove whole class?', `All <b>${ids.length}</b> students of <b>${esc(cls)}</b> will be removed at once from the class list and future attendance. Their past attendance stays in reports and history. You can restore them from Settings.`, `Remove ${ids.length} students`);
  if (!ok) return;
  ids.forEach(i => { delete S.dirty[i]; });
  if (F.stClass === cls) F.stClass = '';
  if (F.attClass === cls) F.attClass = '';
  await commit({ t: 'students_patch_many', ids, patch: { active: false, removed_at: new Date().toISOString() } }, `Class removed (${ids.length} students)`);
}
async function removeAllClasses() {
  const ids = activeStudents().map(s => s.id); if (!ids.length) { toast('No students to remove.', 'err'); return; }
  const ok = await askTyped('Remove ALL classes?', `All <b>${ids.length}</b> students of <b>every class</b> will be removed at once from the class lists and future attendance. Past attendance stays in reports and history. You can restore them from Settings.`, `Remove all ${ids.length} students`);
  if (!ok) return;
  ids.forEach(i => { delete S.dirty[i]; });
  F.stClass = ''; F.attClass = '';
  await commit({ t: 'students_patch_many', ids, patch: { active: false, removed_at: new Date().toISOString() } }, `All classes removed (${ids.length} students)`);
}
function pickClassToRemove() {
  const all = activeStudents();
  const by = groupBy(all.filter(s => s.class_name), s => s.class_name);
  if (!all.length) { toast('No students to remove.', 'err'); return; }
  const list = [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([c, l]) => `<button class="btn" data-m="${esc(c)}">${esc(c)} <small>· ${l.length} students</small></button>`).join('');
  openModal(`<h3>Remove a class</h3><p class="muted">${by.size ? 'Choose the class to remove with all its students, or remove everything at once.' : 'No class is assigned to any student yet. You can still remove everyone at once.'}</p><div class="cls-pick">${list}<button class="btn danger" data-m="__all__">Remove ALL classes <small>· ${all.length} students</small></button></div><div class="row end"><button class="btn ghost" data-m="">Cancel</button></div>`);
  $('#modal-root').onclick = e => {
    const b = e.target.closest('[data-m]');
    if (b) { closeModal(); const v = b.dataset.m; if (v === '__all__') removeAllClasses(); else if (v) removeClass(v); }
    else if (e.target.classList.contains('overlay')) closeModal();
  };
}
/* permanent delete: removes the student rows AND all their attendance from the database (cannot be undone) */
async function purgeStudents(ids) {
  ids = ids.filter(id => { const s = studentById(id); return s && !s.active; });   // only students already in "Removed"
  if (!ids.length) return;
  const one = ids.length === 1 ? studentById(ids[0]) : null;
  const ok = await askTyped('Delete forever?', one
    ? `<b>${esc(one.name)}</b> (${idt().short} ${esc(one.roll_no)}) and <b>all of their attendance</b> will be erased from the database. They will disappear from reports, history and analytics. <b>This cannot be undone.</b>`
    : `All <b>${ids.length}</b> removed students and <b>all of their attendance</b> will be erased from the database. They will disappear from reports, history and analytics. <b>This cannot be undone.</b>`,
    one ? 'Delete forever' : `Delete ${ids.length} forever`, 'delete forever');
  if (!ok) return;
  await commit({ t: 'students_delete_many', ids }, one ? 'Student deleted forever' : `${ids.length} students deleted forever`);
}
async function removeStudent(id) {
  const s = studentById(id); if (!s) return;
  const ok = await ask('Remove student?', `<b>${esc(s.name)}</b> (${idt().short} ${esc(s.roll_no)}) will be removed from the class list and future attendance. Their past attendance records are kept in reports and history. You can restore them from Settings.`, 'Remove', true);
  if (!ok) return;
  delete S.dirty[id];
  await commit({ t: 'student_patch', id, patch: { active: false, removed_at: new Date().toISOString() } }, 'Student removed');
}


/* bulk import: read student names from old attendance files */
const IMP = { rows: [], files: [], busy: false };
function importModal() {
  IMP.rows = []; IMP.files = []; IMP.busy = false;
  openModal(`<h3>Upload student data</h3>
  <p class="muted">Upload PDFs, photos, <b>Excel</b> or <b>CSV</b> files, or paste a <b>Google Sheet</b> link. Names and ${idt().label} (as set in Settings) are read automatically. You review the list before anything is saved. If a student is already saved (same ${idt().label} or same name), the new file <b>replaces the old, wrong details</b>.</p>
  <div class="drop" id="imp-drop" tabindex="0" role="button"><div class="empty-ic">${icon('upload')}</div><b>Choose files or drop them here</b><small>PDF, Excel (.xlsx, .xls), CSV, TXT or a JPG/PNG photo. Pick as many as you like.</small><input type="file" id="imp-file" multiple accept=".pdf,.csv,.txt,.tsv,.xlsx,.xlsm,.xls,.ods,image/*" hidden></div>
  <label>Or paste a Google Sheet link<input type="url" id="imp-link" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off"></label>
  <div class="row end" style="margin:6px 0 4px"><button class="btn" id="imp-link-go" type="button">Load Google Sheet</button></div>
  <small class="muted">Excel / Google Sheet / CSV need a “Name” column. Father name, ${idt().label} and Class columns are read too. Share the Google Sheet as “Anyone with the link → Viewer”.</small>
  <div id="imp-log" class="imp-log"></div><div id="imp-body"></div>
  <div class="row end" id="imp-foot"><button class="btn ghost" data-m="x">Close</button></div>`, 'wide');
  const root = $('#modal-root');
  root.onclick = e => { if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal(); };
  const drop = $('#imp-drop'), input = $('#imp-file');
  drop.onclick = () => input.click();
  drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); importFiles([...e.dataTransfer.files]); };
  input.onchange = () => { importFiles([...input.files]); input.value = ''; };
  $('#imp-link-go').onclick = () => { const v = $('#imp-link').value.trim(); if (v) importFiles([], v); else toast('Paste a Google Sheet link first.'); };
  const body = $('#imp-body');
  body.addEventListener('input', e => {
    const t = e.target; if (t.dataset.i == null || t.type === 'checkbox') return;
    const r = IMP.rows[+t.dataset.i]; r[t.dataset.k] = t.value;
    const d = r.mode === 'update' && body.querySelector(`[data-diff="${t.dataset.i}"]`);
    if (d) d.innerHTML = `<b>Replaces old record</b> · ${esc(impDiff(r).join(' · ') || 'no change')}`;
  });
  body.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'imp-all') { IMP.rows.forEach((r, i) => { if (!r.exists) { r.on = t.checked; const c = body.querySelector(`input[data-i="${i}"][data-k="on"]`); if (c) c.checked = t.checked; } }); impCount(); }
    else if (t.dataset.k === 'on') { IMP.rows[+t.dataset.i].on = t.checked; impCount(); }
  });
  body.addEventListener('click', e => {
    if (!e.target.closest('[data-apply]')) return;
    const v = $('#imp-cls').value.trim().slice(0, 100);
    IMP.rows.forEach((r, i) => { r.className = v; const c = body.querySelector(`input[data-i="${i}"][data-k="className"]`); if (c) c.value = v; });
    toast(v ? `Class set to “${v}” for every row` : 'Class cleared for every row');
  });
  $('#imp-foot').addEventListener('click', e => { const b = e.target.closest('[data-run]'); if (b) runImport(b); });
}
/* Excel / ODS: every tab is turned into CSV text and read like a CSV file */
async function impReadExcel(f) {
  await loadXlsx();
  const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), out = []; let first = null;
  wb.SheetNames.forEach(n => {
    const r = Importer.parseText(XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false }), { idField: S.settings.id_field || 'gr' });
    r.file = f.name + (wb.SheetNames.length > 1 ? ' · ' + n : ''); first = first || r;
    if (r.rows.length) out.push(r);
  });
  return out.length ? out : (first ? [first] : []);
}
/* Google Sheet link (shared "Anyone with the link"): read as CSV */
async function impReadSheet(url) {
  const m = String(url).match(/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  if (!m) throw new Error('This is not a Google Sheets link.');
  const g = String(url).match(/[#&?]gid=(\d+)/), q = g ? `&gid=${g[1]}` : '';
  for (const u of [`https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${q}`, `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${q}`]) {
    try {
      const r = await fetch(u); if (!r.ok) continue;
      const t = await r.text(); if (/^\s*<(!doctype|html)/i.test(t)) continue;
      const res = Importer.parseText(t, { idField: S.settings.id_field || 'gr' }); res.file = 'Google Sheet'; return [res];
    } catch (e) { /* try the next address */ }
  }
  throw new Error('Could not read this Google Sheet. Share it as “Anyone with the link → Viewer”, or download it as Excel / CSV and upload the file.');
}
async function importFiles(files, link) {
  files = (files || []).filter(Boolean);
  if ((!files.length && !link) || IMP.busy) return;
  IMP.busy = true;
  const log = $('#imp-log');
  const jobs = link ? [{ name: 'Google Sheet', run: () => impReadSheet(link) }]
    : files.map(f => ({ name: f.name, run: async say => SCAN_EXCEL.test(f.name) ? impReadExcel(f) : [await Importer.readFile(f, say, { idField: S.settings.id_field || 'gr' })] }));
  for (const jb of jobs) {
    const line = document.createElement('div'); line.className = 'imp-file';
    line.innerHTML = `<span class="imp-ic"><span class="spinner"></span></span><span><b>${esc(jb.name)}</b><small class="st">Starting…</small></span>`;
    log.append(line);
    const st = line.querySelector('.st'), ic = line.querySelector('.imp-ic');
    try {
      const res = await jb.run(t => { st.textContent = t; });
      res.forEach(r => IMP.files.push(r));
      const n = res.reduce((a, r) => a + r.rows.length, 0), cn = (res.find(r => r.className) || {}).className;
      ic.innerHTML = icon(n ? 'check' : 'x'); ic.classList.add(n ? 'ok' : 'bad');
      st.textContent = n ? `${n} name${n === 1 ? '' : 's'} found${cn ? ' · class ' + cn : ''}${res.some(r => r.usedOcr) ? ' · read with OCR, please check spelling' : ''}` : 'No student names found. Make sure there is a “Name” column, or try another file.';
    } catch (e) {
      console.error(e); ic.innerHTML = icon('x'); ic.classList.add('bad'); st.textContent = errMsg(e);
    }
  }
  IMP.busy = false;
  buildImportRows(); renderImportPreview();
}
function buildImportRows() {
  const merged = Importer.merge(IMP.files);
  const act = activeStudents();
  const byName = new Map(act.map(s => [Importer.norm(s.name), s]));
  const byRoll = new Map(act.map(s => [s.roll_no.trim().toLowerCase(), s]));
  const seen = new Set();   // a saved student can be replaced by only one row
  IMP.rows = merged.map(m => {
    /* match the student already saved: by number first (GR / roll), then by name */
    const rm = m.roll ? byRoll.get(m.roll.toLowerCase()) : null, nm = byName.get(Importer.norm(m.name));
    const old = rm || nm;
    if (!old) return { mode: 'new', name: m.name, father: m.father || '', roll: m.roll, className: m.className || S.settings.default_class || '', files: m.files, exists: false, on: true,
      note: m.rollClash ? `${idt().label} repeated in the files, a new number is assigned` : '' };
    const base = { sid: old.id, old: { name: old.name, father: old.father_name || '', roll: old.roll_no, className: old.class_name || '' }, files: m.files };
    if ((rm && nm && rm.id !== nm.id) || seen.has(old.id))
      return { ...base, mode: 'conflict', name: m.name, father: m.father || '', roll: m.roll, className: m.className || '', exists: true, on: false, note: `Matches more than one saved student. Edit it by hand in Students.` };
    seen.add(old.id);
    /* a blank value in the new file never wipes what is saved */
    const row = { ...base, name: m.name || old.name, father: m.father || base.old.father, roll: m.roll || old.roll_no, className: m.className || base.old.className };
    const changed = impDiff(row).length > 0;
    return { ...row, mode: changed ? 'update' : 'same', exists: !changed, on: changed, note: changed ? '' : 'Already in your class, nothing to change' };
  });
}
/* what an "update" row will change on the saved student (compares the current table values with the saved record) */
function impDiff(r) {
  if (!r.old) return [];
  const out = [], q = v => `“${String(v || '').trim() || '—'}”`;
  const cmp = (lab, a, b) => { if (String(a || '').trim() !== String(b || '').trim()) out.push(`${lab}: ${q(b)} → ${q(a)}`); };
  cmp('Name', r.name, r.old.name); cmp('Father', r.father, r.old.father); cmp(idt().short, r.roll, r.old.roll); cmp('Class', r.className, r.old.className);
  return out;
}
function impCount() {
  const sel = IMP.rows.filter(r => r.on && !r.exists), n = sel.length, up = sel.filter(r => r.mode === 'update').length;
  const b = $('#imp-go'); if (b) { b.disabled = !n; b.querySelector('span').textContent = n ? `Save ${n} student${n === 1 ? '' : 's'}${up ? ` (${n - up} new, ${up} replaced)` : ''}` : 'Select students to import'; }
  const all = $('#imp-all'); if (all) { const sel = IMP.rows.filter(r => !r.exists); all.checked = sel.length > 0 && sel.every(r => r.on); }
}
function renderImportPreview() {
  const body = $('#imp-body'), foot = $('#imp-foot');
  if (!IMP.rows.length) {
    body.innerHTML = IMP.files.length ? `<div class="empty">${icon('students')}<div>No names could be read. Make sure the file lists student names, or upload a CSV with a “Name” column.</div></div>` : '';
    foot.innerHTML = '<button class="btn ghost" data-m="x">Close</button>'; return;
  }
  const fresh = IMP.rows.filter(r => r.mode === 'new').length, upd = IMP.rows.filter(r => r.mode === 'update').length, had = IMP.rows.length - fresh - upd;
  const cls = (() => { const c = {}; IMP.rows.forEach(r => { if (r.className) c[r.className] = (c[r.className] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || ''; })();
  body.innerHTML = `<div class="att-summary" style="margin-top:14px"><span class="chip p">${fresh} new</span>${upd ? `<span class="chip l">${upd} will replace old record</span>` : ''}${had ? `<span class="chip">${had} no change</span>` : ''}<span class="chip">${IMP.files.length} file${IMP.files.length === 1 ? '' : 's'} read</span></div>
  <div class="row imp-cls"><label style="margin:0;flex:1;min-width:200px">Class for every student<input id="imp-cls" maxlength="100" value="${esc(cls)}" placeholder="e.g. 2nd Year A"></label><button class="btn" data-apply="1">Apply to all</button></div>
  <div class="table-wrap imp-table"><table><thead><tr><th style="width:40px"><input type="checkbox" id="imp-all" checked aria-label="Select all"></th><th>Name</th><th>Father name</th><th style="width:110px">${idt().label}</th><th style="width:150px">Class</th></tr></thead><tbody>
  ${IMP.rows.map((r, i) => `<tr class="${r.exists ? 'dim' : ''}"><td><input type="checkbox" data-i="${i}" data-k="on" ${r.on ? 'checked' : ''} ${r.exists ? 'disabled' : ''} aria-label="Import ${esc(r.name)}"></td>
    <td><input data-i="${i}" data-k="name" maxlength="80" value="${esc(r.name)}" ${r.exists ? 'disabled' : ''}>${r.mode === 'update' ? `<small class="imp-note" data-diff="${i}"><b>Replaces old record</b> · ${esc(impDiff(r).join(' · '))}</small>` : ''}${r.note ? `<small class="imp-note">${esc(r.note)}</small>` : ''}</td>
    <td><input data-i="${i}" data-k="father" maxlength="80" value="${esc(r.father)}" placeholder="optional" ${r.exists ? 'disabled' : ''}></td>
    <td><input data-i="${i}" data-k="roll" maxlength="20" value="${esc(r.roll)}" placeholder="auto" ${r.exists ? 'disabled' : ''}></td>
    <td><input data-i="${i}" data-k="className" maxlength="100" value="${esc(r.className)}" ${r.exists ? 'disabled' : ''}></td></tr>`).join('')}</tbody></table></div>
  <p class="muted" style="margin:10px 0 0;font-size:12.5px">Empty ${idt().label} fields are numbered automatically. Fix any spelling directly in the table.</p>`;
  foot.innerHTML = `<button class="btn ghost" data-m="x">Cancel</button><button class="btn primary" id="imp-go" data-run="1">${icon('check')}<span></span></button>`;
  impCount();
}
async function runImport(btn) {
  const sel = IMP.rows.filter(r => r.on && !r.exists);
  if (!sel.length) return;
  for (const r of sel) {
    r.name = r.name.trim().replace(/\s+/g, ' '); r.roll = r.roll.trim(); r.className = r.className.trim(); r.father = (r.father || '').trim().replace(/\s+/g, ' ');
    if (r.name.length < 2 || r.name.length > 80) return toast(`Fix the name “${r.name || '(empty)'}”: use 2 to 80 characters.`, 'err');
    if (r.roll.length > 20) return toast(`${idt().label} “${r.roll}” is too long (max 20 characters).`, 'err');
    if (r.father.length > 80) return toast(`Father name “${r.father}” is too long (max 80 characters).`, 'err');
    if (r.className.length > 100) return toast(`Class “${r.className}” is too long (max 100 characters).`, 'err');
  }
  /* rows that replace a saved student: checked again against what is saved right now */
  const ups = sel.filter(r => r.mode === 'update'), news = sel.filter(r => r.mode !== 'update');
  const upIds = new Set(ups.map(r => r.sid));
  const others = new Map(); activeStudents().forEach(s => { if (!upIds.has(s.id)) others.set(s.roll_no.trim().toLowerCase(), s.name); });
  const patches = [];
  for (const r of ups) {
    const s = studentById(r.sid);
    if (!s || !s.active) return toast(`“${r.old.name}” is no longer in your class. Close and import again.`, 'err');
    if (!r.name || !r.roll) return toast(`Name and ${idt().label} cannot be empty for “${r.old.name}”.`, 'err');
    const rk = r.roll.toLowerCase();
    if (others.has(rk)) return toast(`${idt().label} “${r.roll}” already belongs to ${others.get(rk)}. Change it in the table.`, 'err');
    others.set(rk, r.name);
    patches.push({ id: s.id, patch: { name: r.name, father_name: r.father, roll_no: r.roll, class_name: r.className } });
  }
  await busy(btn, async () => {
    const used = new Set([...others.keys()]);
    const names = new Set(activeStudents().filter(s => !upIds.has(s.id)).map(s => Importer.norm(s.name)));
    ups.forEach(r => names.add(Importer.norm(r.name)));
    let skipped = 0; const todo = [];
    news.forEach(r => {
      const k = Importer.norm(r.name);
      if (names.has(k)) { skipped++; return; }
      names.add(k);
      if (r.roll) { const rk = r.roll.toLowerCase(); if (used.has(rk)) r.roll = ''; else used.add(rk); }
      todo.push(r);
    });
    let n = Math.max(0, ...[...used].map(x => /^\d+$/.test(x) ? parseInt(x, 10) : 0)) + 1;
    const rows = todo.map(r => {
      if (!r.roll) { while (used.has(String(n))) n++; r.roll = String(n); used.add(String(n)); n++; }
      return { id: uuid(), user_id: S.user.id, name: r.name, father_name: r.father, roll_no: r.roll, class_name: r.className };
    });
    closeModal();
    if (!rows.length && !patches.length) { toast(`Nothing to add${skipped ? ` – ${skipped} already in class` : ''}`); return; }
    const upMsg = patches.length ? `${patches.length} old record${patches.length === 1 ? '' : 's'} replaced` : '';
    if (patches.length) await commit({ t: 'students_update_many', items: patches }, rows.length ? upMsg : upMsg + (skipped ? `, ${skipped} skipped` : ''));
    if (rows.length) await commit({ t: 'students_add', rows }, `${upMsg ? upMsg + ', ' : ''}${rows.length} student${rows.length === 1 ? '' : 's'} added${skipped ? `, ${skipped} skipped (already in class)` : ''}`);
  });
}

/* attendance */
const dayMap = date => { const m = new Map(); (S.byDate.get(date) || []).forEach(r => m.set(r.student_id, r.status)); return m; };
const attClassList = () => activeStudents().filter(s => !F.attClass || s.class_name === F.attClass);
/* Multi-name search. One word ("shayan") finds every student whose name contains it.
   Several names can be typed one after another or separated by commas. Words are grouped
   greedily: a group keeps growing while at least one student contains ALL its words (any order),
   so "muhammad ali" finds "Muhammad Ebad Ali", and "shayan noman" finds both people. */
const normSearch = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim();
function attVisible() {
  const pool = attClassList();
  const q = F.attSearch.trim();
  if (!q) return pool;
  const hay = pool.map(s => ({ s, h: ' ' + normSearch(s.name) + ' ' + normSearch(s.roll_no) + ' ' }));
  const has = (h, ws) => ws.every(w => h.includes(' ' + w));
  const any = ws => hay.some(x => has(x.h, ws));
  const groups = [];
  q.split(/[,;\n|]+/).forEach(part => {
    let cur = [];
    normSearch(part).split(' ').filter(Boolean).forEach(w => {
      if (any(cur.concat(w))) cur.push(w);
      else { if (cur.length) groups.push(cur); cur = any([w]) ? [w] : []; }
    });
    if (cur.length) groups.push(cur);
  });
  if (!groups.length) return [];
  return hay.filter(x => groups.some(g => has(x.h, g))).map(x => x.s);
}
const effStatus = (id, map) => Object.prototype.hasOwnProperty.call(S.dirty, id) ? S.dirty[id] : (map.get(id) || null);
function setMark(id, status, map) {
  const base = map.get(id) || null;
  if (status === base) delete S.dirty[id]; else S.dirty[id] = status;
}
function vAttendance() {
  const map = dayMap(F.attDate); const all = attClassList(); const vis = attVisible();
  const c = { present: 0, leave: 0, absent: 0, none: 0 };
  all.forEach(s => { const e = effStatus(s.id, map); c[e || 'none']++; });
  const dirtyN = Object.keys(S.dirty).length;
  const rows = vis.length ? vis.map(s => {
    const cur = effStatus(s.id, map);
    return `<div class="att-row st-${cur || 'none'} ${Object.prototype.hasOwnProperty.call(S.dirty, s.id) ? 'changed' : ''}"><div class="who">${avatar(s.name)}<div><b>${esc(s.name)}</b><small>${s.father_name ? 'S/O ' + esc(s.father_name) + ' · ' : ''}${idt().short} ${esc(s.roll_no)}${s.class_name ? ' · ' + esc(s.class_name) : ''}</small></div></div>
      <div class="seg status">${['present', 'leave', 'absent'].map(k => `<button data-action="mark" data-id="${s.id}" data-status="${k}" class="${k} ${cur === k ? 'on' : ''}">${icon({ present: 'check', leave: 'calendar', absent: 'x' }[k])}<span>${cap(k)}</span></button>`).join('')}</div></div>`;
  }).join('') : empty(activeStudents().length ? 'No students match.' : 'Add students first — they will show up here automatically.');
  return `<div class="page-head"><div><h2>Mark Attendance</h2><p class="muted">${dayName(F.attDate)}, ${pretty(F.attDate)}</p></div>
    <div class="row">
      <button class="btn" data-action="scan-register">${icon('upload')}<span>Import attendance file</span></button>
      <button class="btn good" data-action="mark-all" data-status="present">${icon('check')}Mark All Present</button>
      <button class="btn danger" data-action="mark-all" data-status="absent">${icon('x')}Mark All Absent</button>
      <button class="btn" data-action="reset-att">${icon('undo')}Reset Attendance</button>
      <button class="btn primary ${dirtyN ? 'pulse' : ''}" data-action="save-att">${icon('check')}Save Attendance${dirtyN ? ` (${dirtyN})` : ''}</button>
    </div></div>
  ${offDaysCard()}
  <div class="card flush"><div class="toolbar">
    <div class="date-nav"><button class="icon-btn" data-action="date-prev" aria-label="Previous day">${icon('chevL')}</button><input type="date" id="att-date" value="${F.attDate}"><button class="icon-btn" data-action="date-next" aria-label="Next day">${icon('chevR')}</button><button class="btn sm" data-action="date-today">Today</button></div>
    <select id="att-class">${classOptions(F.attClass)}</select>
    <div class="search">${icon('search')}<input id="att-search" placeholder="Search" value="${esc(F.attSearch)}" autocomplete="off"></div>
    <label class="check" title="Mark one student Present and everyone not yet marked becomes Absent — mark one Absent and the rest become Present."><input type="checkbox" id="auto-rest" ${F.autoRest ? 'checked' : ''}> <span>Auto-fill rest</span></label></div>
    <div style="padding:14px 16px 0"><div class="att-summary"><span class="chip p">Present ${c.present}</span><span class="chip l">Leave ${c.leave}</span><span class="chip a">Absent ${c.absent}</span><span class="chip">Unmarked ${c.none}</span>
    ${dirtyN ? `<span class="chip warn">${dirtyN} unsaved change${dirtyN > 1 ? 's' : ''}</span><button class="btn sm" data-action="undo-att">${icon('undo')}Discard changes</button>` : '<span class="chip">All changes saved</span>'}</div></div>
    <div class="progress" title="Marked students"><i style="width:${all.length ? Math.round((all.length - c.none) / all.length * 100) : 0}%"></i></div>
    <div id="att-list">${rows}</div></div>
  ${dirtyN ? `<div class="savebar no-print"><span><b>${dirtyN}</b> unsaved change${dirtyN > 1 ? 's' : ''}</span><button class="btn sm ghost-light" data-action="undo-att">Discard</button><button class="btn good" data-action="save-att">${icon('check')}Save</button></div>` : ''}`;
}
async function saveAttendance(btn) {
  const ids = Object.keys(S.dirty);
  if (!ids.length) return toast('Nothing to save – no changes made.');
  const map = dayMap(F.attDate);
  const up = ids.filter(id => S.dirty[id]).map(id => ({ user_id: S.user.id, student_id: id, date: F.attDate, status: S.dirty[id], updated_at: new Date().toISOString() }));
  const del = ids.filter(id => S.dirty[id] === null && map.has(id));
  S.dirty = {};
  await commit({ t: 'att_save', date: F.attDate, up, del }, `Attendance saved for ${pretty(F.attDate)}`);
}

/* ------------------------------------------------------------ off days (Saturday / Sunday / government holidays)
   Stored on this device. Off days are skipped by the attendance import and shown with their name in the review table. */
const OFF_KEY = 'ct_off_v1';
const OFF_DEF = { wk: [0], hol: { '02-05': 'Kashmir Day', '03-23': 'Pakistan Day', '05-01': 'Labour Day', '08-14': 'Independence Day', '11-09': 'Iqbal Day', '12-25': 'Quaid-e-Azam Day' } };
const WKN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const offOk = v => v && Array.isArray(v.wk) && v.hol && typeof v.hol === 'object';
function offCfg() {
  /* 1) saved in the database (settings.off_days), 2) older copy kept on this phone (holidays only), 3) defaults */
  if (offOk(S.settings.off_days)) return JSON.parse(JSON.stringify(S.settings.off_days));
  const c = JSON.parse(JSON.stringify(OFF_DEF));
  try { const v = JSON.parse(localStorage.getItem(OFF_KEY)); if (v && v.hol && typeof v.hol === 'object') c.hol = v.hol; } catch (e) { /* use defaults */ }
  return c;
}
/* off days are saved to the database like attendance (offline too: they wait in the outbox and upload later) */
function offSave(c, msg) {
  S.settings.off_days = c;
  try { localStorage.setItem(OFF_KEY, JSON.stringify(c)); } catch (e) { /* ignore */ }
  return commit({ t: 'settings', row: { user_id: S.user && S.user.id, off_days: c } }, msg || 'Off days saved');
}
/* -> null for a normal day, otherwise { why: 'Sunday' | 'Iqbal Day', hol: true for a government holiday } */
function offInfo(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const c = offCfg(), h = c.hol[date] || c.hol[date.slice(5)];
  if (h) return { why: h, hol: true };
  const w = parse(date).getDay();
  return c.wk.includes(w) ? { why: WKN[w], hol: false } : null;
}
const BIG_DAY = /iqbal|pakistan day|independence|quaid|kashmir|labou?r|eid|ashura|muharram|rabi|christmas|youm|azadi|republic|national/i;
const dayEmoji = n => /iqbal/i.test(n) ? '🌙' : /independence|azadi|pakistan day/i.test(n) ? '🇵🇰' : /quaid/i.test(n) ? '🎖️' : /eid/i.test(n) ? '🌙' : /ashura|muharram/i.test(n) ? '🕌' : /rain|flood|weather/i.test(n) ? '🌧️' : /labou?r/i.test(n) ? '🛠️' : /kashmir/i.test(n) ? '🕊️' : /strike|protest/i.test(n) ? '📢' : '';
function offDaysCard() {
  /* normally only the "Add off day" button; the banner shows only on a day that really is off */
  const c = offCfg(), d = F.attDate, cur = offInfo(d);
  if (!cur) return `<div class="off-bar"><button class="btn sm" data-action="off-add">📅 + Add off day</button></div>`;
  const key = c.hol[d] ? d : c.hol[d.slice(5)] ? d.slice(5) : null;
  const w = parse(d).getDay(), gov = cur.hol && w !== 0 && w !== 6;     // Saturday / Sunday never say "Government off"
  const em = dayEmoji(cur.why), mon = parse(d).toLocaleString('en', { month: 'short' }).toUpperCase();
  const ic = em || `<span class="dt"><i>${mon}</i><b>${+d.slice(8)}</b></span>`;
  const kind = BIG_DAY.test(cur.why) ? 'big' : cur.hol ? '' : 'week';
  return `<div class="card off-card"><div class="off-banner ${kind}"><div class="off-ic ${em ? '' : 'date'}">${ic}</div><div style="flex:1;min-width:0"><b>${esc(cur.why)}</b><small>${gov ? 'Government off' : 'Holiday'} · ${dayName(d)}, ${pretty(d)} · no attendance needed</small></div>${key ? `<button type="button" class="off-x" data-action="off-del" data-k="${esc(key)}" aria-label="Remove off day" title="Remove this off day">✕</button>` : ''}</div></div>`;
}
const OFFN_KEY = 'ct_offnames_v1';
const offNames = () => { try { const v = JSON.parse(localStorage.getItem(OFFN_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const offNamesSave = v => { try { localStorage.setItem(OFFN_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ } };
function offModal(date) {
  const base = ['Iqbal Day', 'Pakistan Day', 'Independence Day', 'Quaid-e-Azam Day', 'Eid Holiday', 'Ashura', 'Rain / Weather', 'Strike'];
  const mine = offNames().filter(n => !base.some(b => b.toLowerCase() === n.toLowerCase()));   // names you typed yourself earlier
  const quick = base;
  openModal(`<h3>Add government off day</h3><p class="muted">Pick the date and write why it is off. This day will show in blue in the attendance heat-map.</p>
    <label>Date<input type="date" id="of-date" value="${esc(date)}"></label>
    <label>Reason<input id="of-name" placeholder="Off day name" maxlength="40" autocomplete="off"></label>
    <div class="off-quick">${quick.map(q => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}${mine.map(q => `<span class="chip mine"><button type="button" data-q="${esc(q)}">${esc(q)}</button><button type="button" data-qdel="${esc(q)}" aria-label="Remove ${esc(q)}">✕</button></span>`).join('')}</div>
    <label class="check" style="margin:10px 0"><input type="checkbox" id="of-yr"> <span>Repeat every year (fixed national days)</span></label>
    <div class="row end"><button class="btn ghost" data-m="x">Cancel</button><button class="btn primary" id="of-save" type="button">Save off day</button></div>`);
  $('#modal-root').onclick = e => {
    const qd = e.target.closest('[data-qdel]');
    if (qd) { offNamesSave(offNames().filter(n => n !== qd.dataset.qdel)); qd.closest('.chip').remove(); return; }
    const q = e.target.closest('[data-q]');
    if (q) { $('#of-name').value = q.dataset.q; $('#of-yr').checked = /iqbal|pakistan day|independence|quaid/i.test(q.dataset.q); return; }
    if (e.target.closest('#of-save')) {
      const dt = $('#of-date').value, nm = $('#of-name').value.trim();
      if (!dt) return toast('Pick the date first.', 'err');
      if (!nm) return toast('Write the reason (for example Iqbal Day).', 'err');
      const c = offCfg(); c.hol[$('#of-yr').checked ? dt.slice(5) : dt] = nm; closeModal(); offSave(c, `${nm} saved as a government off day`);
      const all = offNames(); if (!base.concat(all).some(x => x.toLowerCase() === nm.toLowerCase())) offNamesSave([...all, nm]);   // remember a new name for next time
      return;
    }
    if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal();
  };
}
const scanOn = (B, d) => d.force != null ? d.force : (d.n <= scanDim(B.month) && !offInfo(`${B.month}-${pad(d.n)}`));
function scanOffUi() {
  const el = $('#scan-off'); if (!el) return;
  const c = offCfg(), was = el.querySelector('details'), open = was ? was.open : false;
  el.innerHTML = `<details ${open ? 'open' : ''}><summary><b>Off days</b> <small class="muted">· Saturday, Sunday and government holidays are skipped automatically</small></summary>
    <div class="row" style="gap:14px;flex-wrap:wrap;margin:10px 0">${[6, 0, 1, 2, 3, 4, 5].map(w => `<label class="check"><input type="checkbox" data-ow="${w}" ${c.wk.includes(w) ? 'checked' : ''}> <span>${WKN[w]}</span></label>`).join('')}</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${Object.entries(c.hol).sort().map(([k, n]) => `<span class="chip">${esc(k.length === 5 ? k + ' every year' : k)} · ${esc(n)} <button type="button" data-ohd="${esc(k)}" aria-label="Remove ${esc(n)}" style="border:0;background:none;color:inherit;cursor:pointer;padding:0 0 0 4px">✕</button></span>`).join('') || '<small class="muted">No holidays added.</small>'}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><input type="date" id="oh-date"><input id="oh-name" placeholder="Off day name" maxlength="40" autocomplete="off"><label class="check"><input type="checkbox" id="oh-yr"> <span>every year</span></label><button class="btn sm" type="button" data-ohadd>Add holiday</button></div>
    <small class="muted">Government off day? Add its date here once. Saturdays are working days for some classes: untick Saturday if yours is.</small></details>`;
}
function scanOffChanged() { scanOffUi(); if (SCAN.batches.length) { const m = $('#modal-root .modal'), y = m ? m.scrollTop : 0; scanRender(); if (m) m.scrollTop = y; } }

/* import attendance from a CSV file: students + dates + P/A/L are filled in automatically, user reviews, then it is saved */
const SCAN_BUILD = 'import v31 (CSV / Excel / Google Sheet, off days)';
const SCAN = { batches: [], busy: false };
const SCAN_ST = { P: 'present', A: 'absent', L: 'leave' };
const SCAN_WORD = { present: 'P', absent: 'A', leave: 'L', p: 'P', a: 'A', l: 'L', pr: 'P', ab: 'A', lv: 'L' };
function scanModal() {
  SCAN.batches = []; SCAN.busy = false; SCAN.clear = false;
  openModal(`<h3>Import attendance file</h3>
  <p class="muted">Upload a <b>CSV</b> or <b>Excel</b> file, or paste a <b>Google Sheet</b> link. All three work the same: students, dates and P / A / L marks are filled in automatically and matched to your students. Only students already in ClassTrack are filled in; nobody new is ever added. You review everything before it is saved. Wrong attendance? Fix the file and import it again: the new marks replace the saved ones.</p>
  <label>Month / year (used only if the file does not give them)<input type="month" id="scan-month" value="${F.attDate.slice(0, 7)}"></label>
  <div class="drop" id="scan-drop" tabindex="0" role="button"><div class="empty-ic">${icon('upload')}</div><b>Choose CSV or Excel file</b><small>.csv, .xlsx, .xls or .ods — one or many files.</small><small class="muted">App version: ${SCAN_BUILD}</small><input type="file" id="scan-file" accept=".csv,.xlsx,.xlsm,.xls,.ods,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" multiple hidden></div>
  <label>Or paste a Google Sheet link<input type="url" id="scan-link" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off"></label>
  <div class="row end" style="margin:6px 0 4px"><button class="btn" id="scan-link-go" type="button">Load Google Sheet</button></div>
  <small class="muted">Share the sheet as “Anyone with the link → Viewer”. Open the tab you want first, so the link ends with #gid=…. Excel files with several tabs read every tab.</small>
  <div id="scan-off" style="margin:10px 0"></div>
  <div id="scan-log" class="imp-log"></div><div id="scan-body"></div>
  <div class="row end" id="scan-foot"><button class="btn ghost" data-m="x">Close</button></div>`, 'wide');
  const inp = $('#scan-file');
  $('#scan-drop').onclick = () => inp.click();
  inp.onchange = () => { const fs = [...inp.files]; inp.value = ''; if (fs.length) scanFiles(fs); };
  $('#scan-link-go').onclick = () => { const v = $('#scan-link').value.trim(); if (v) scanFiles([], v); else toast('Paste a Google Sheet link first.'); };
  $('#modal-root').onclick = e => { if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal(); };
  const off = $('#scan-off'); scanOffUi();
  off.onchange = e => {
    const w = e.target.dataset.ow; if (w == null) return;
    const c = offCfg(), n = +w; c.wk = e.target.checked ? [...new Set([...c.wk, n])] : c.wk.filter(x => x !== n); offSave(c, 'Off days saved'); scanOffChanged();
  };
  off.onclick = e => {
    const del = e.target.closest('[data-ohd]'), add = e.target.closest('[data-ohadd]');
    if (del) { const c = offCfg(); delete c.hol[del.dataset.ohd]; offSave(c, 'Off day removed'); scanOffChanged(); }
    else if (add) {
      const dt = $('#oh-date').value, nm = $('#oh-name').value.trim() || 'Govt off';
      if (!dt) return toast('Pick the holiday date first.', 'err');
      const c = offCfg(); c.hol[$('#oh-yr').checked ? dt.slice(5) : dt] = nm; offSave(c, `${nm} saved as a government off day`); scanOffChanged();
    }
  };
}
/* accepts {sheets:[...]}, a single sheet {month,days,students}, or a flat {records:[{no,name,father,class,date,status}]} */
function scanNormalize(d) {
  if (Array.isArray(d)) d = d.some(x => x && x.students) ? { sheets: d } : { records: d };
  if (d.sheets) return d.sheets;
  if (d.students) return [d];
  const by = {};
  (d.records || []).forEach(r => {
    const dt = String(r.date || ''), m = dt.slice(0, 7), day = +dt.slice(8, 10), v = SCAN_WORD[String(r.status || '').toLowerCase()];
    if (!/^\d{4}-\d{2}$/.test(m) || !day || !v) return;
    const sh = by[m] = by[m] || { month: m, days: new Set(), students: new Map(), class: d.class || r.class || '' };
    const key = (r.no || '') + '|' + (r.name || ''), st = sh.students.get(key) || { no: r.no || '', name: r.name || '', father: r.father || '', marks: {} };
    st.marks[day] = v; sh.days.add(day); sh.students.set(key, st);
  });
  return Object.values(by).map(sh => ({ month: sh.month, class: sh.class, days: [...sh.days].sort((x, y) => x - y), students: [...sh.students.values()] }));
}
/* CSV reader (quotes, BOM, comma / semicolon / tab) */
function csvRows(text) {
  text = String(text).replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0], dl = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === dl) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}
const CSV_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
/* day column header -> {m:'YYYY-MM', d}. Accepts 2026-11-02, 02/11/2026, "2 Nov", "2 Nov 2026", or just "2" (month taken from the picker) */
function csvDayHead(h, def) {
  h = String(h || '').trim(); let m;
  if ((m = h.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return { m: `${m[1]}-${m[2].padStart(2, '0')}`, d: +m[3] };
  if ((m = h.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))) return { m: `${m[3]}-${m[2].padStart(2, '0')}`, d: +m[1] };
  if ((m = h.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-]+([A-Za-z]{3,9})\.?(?:[\s\-,]+(\d{4}))?$/)) && CSV_MON[m[2].slice(0, 3).toLowerCase()]) {
    return { m: `${m[3] || def.slice(0, 4)}-${String(CSV_MON[m[2].slice(0, 3).toLowerCase()]).padStart(2, '0')}`, d: +m[1] };
  }
  if (/^\d{5}$/.test(h) && +h > 30000 && +h < 80000) { const dt = new Date(Math.round((+h - 25569) * 86400000)); return { m: `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`, d: dt.getUTCDate() }; }   // Excel date number
  if (/^\d{1,2}$/.test(h) && +h >= 1 && +h <= 31) return { m: def, d: +h };
  return null;
}
const scanDateIso = (s, def) => { s = String(s == null ? '' : s).trim(); const k = csvDayHead(s, def); return k ? `${k.m}-${String(k.d).padStart(2, '0')}` : s; };
/* wide CSV: S.No, Name, Father, <one column per day> ...   long CSV: no, name, father, date, status */
function scanFromCsv(text, def) { return scanFromRows(csvRows(text), def); }
/* rows = array of arrays (from a CSV, an Excel tab or a Google Sheet). Title rows above the header are skipped. */
function scanFromRows(rows, def) {
  const tx = x => String(x == null ? '' : x).trim();
  rows = rows.filter(r => r.some(x => tx(x)));
  const hi = rows.findIndex((r, i) => i < 10 && r.some(x => /^(student\s*)?name$/i.test(tx(x))));
  const above = hi > 0 ? [rows[hi - 1], hi > 1 ? rows[hi - 2] : null].filter(Boolean).map(r => r.map(tx)) : [];   // dates written above the Name row
  rows = rows.slice(Math.max(hi, 0));
  if (rows.length < 2) return [];
  const H = rows[0].map(tx), L = H.map(x => x.toLowerCase());
  const find = rx => L.findIndex(x => rx.test(x));
  const iName = find(/^(student\s*)?name$/), iFa = find(/father|guardian/), iNo = find(/^(s\.?\s*no\.?|sr\.?(\s*no\.?)?|serial|roll(\s*no\.?)?|gr(\s*no\.?)?|no\.?|#)$/), iCls = find(/^class/);
  if (iName < 0) throw new Error('The file needs a "Name" column.');
  const iDate = find(/^date$/), iSt = find(/^status$/);
  if (iDate >= 0 && iSt >= 0) {
    const records = rows.slice(1).map(r => ({ no: iNo >= 0 ? r[iNo] : '', name: r[iName], father: iFa >= 0 ? r[iFa] : '', class: iCls >= 0 ? r[iCls] : '', date: scanDateIso(r[iDate], def), status: r[iSt] }));
    return scanNormalize({ records });
  }
  const heads = [H, ...above];
  let cols = [], HD = H;
  for (const cand of heads) {
    cols = cand.map((h, i) => ({ i, k: i === iName || i === iFa || i === iNo || i === iCls ? null : csvDayHead(h, def) })).filter(c => c.k);
    if (cols.length) { HD = cand; break; }
  }
  { /* plain day numbers 28 29 30 1 2 ... : a smaller number after a bigger one means the next month started */
    let cm = def, prev = 0;
    cols.forEach(c => { if (/^\d{1,2}$/.test(HD[c.i])) { if (c.k.d < prev) { const y = +cm.slice(0, 4), mo = +cm.slice(5, 7); cm = mo === 12 ? `${y + 1}-01` : `${y}-${pad(mo + 1)}`; } prev = c.k.d; c.k = { m: cm, d: c.k.d }; } });
  }
  if (!cols.length) throw new Error('No date columns found in the CSV header (use e.g. "2 Nov" or 2026-11-02).');
  const by = {};
  cols.forEach(c => { const sh = by[c.k.m] = by[c.k.m] || { month: c.k.m, days: [], students: [] }; if (!sh.days.includes(c.k.d)) sh.days.push(c.k.d); });
  Object.values(by).forEach(sh => { sh.days.sort((a, b) => a - b); });
  rows.slice(1).forEach(r => {
    const name = String(r[iName] || '').trim(); if (!name) return;
    Object.values(by).forEach(sh => {
      const marks = {};
      cols.filter(c => c.k.m === sh.month).forEach(c => { const v = SCAN_WORD[String(r[c.i] || '').trim().toLowerCase()]; if (v) marks[c.k.d] = v; });
      sh.students.push({ no: iNo >= 0 ? String(r[iNo] || '').trim() : '', name, father: iFa >= 0 ? String(r[iFa] || '').trim() : '', marks });
    });
  });
  return Object.values(by);
}
/* Excel / ODS reader: SheetJS is loaded only when an Excel file is chosen */
const SCAN_EXCEL = /\.(xlsx|xlsm|xls|ods)$/i;
let XLSX_P = null;
function loadXlsx() {
  if (window.XLSX) return Promise.resolve();
  return XLSX_P || (XLSX_P = new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    sc.onload = res; sc.onerror = () => { XLSX_P = null; rej(new Error('The Excel reader could not load. Check your internet, or save the file as CSV and upload that.')); };
    document.head.append(sc);
  }));
}
const scanCell = v => { if (v instanceof Date) { const d = new Date(v.getTime() + 43200000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; } return v == null ? '' : String(v); };
/* returns [{label, sheets}] */
async function scanRead(f, def) {
  if (!SCAN_EXCEL.test(f.name)) return [{ label: f.name, sheets: scanFromCsv(await f.text(), def) }];
  await loadXlsx();
  const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
  const out = []; let err = null;
  wb.SheetNames.forEach(n => {
    try {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }).map(r => r.map(scanCell));
      const sheets = scanFromRows(rows, def);
      if (sheets.some(x => x.students.length)) out.push({ label: f.name + (wb.SheetNames.length > 1 ? ' · ' + n : ''), sheets });
    } catch (e) { err = err || e; }
  });
  if (!out.length && err) throw err;
  return out;
}
/* Google Sheet link (must be shared "Anyone with the link"): read as CSV from Google */
async function scanSheetLink(url, def) {
  const m = String(url).match(/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  if (!m) throw new Error('This is not a Google Sheets link.');
  const g = String(url).match(/[#&?]gid=(\d+)/), q = g ? `&gid=${g[1]}` : '';
  const tries = [`https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${q}`, `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${q}`];
  let perr = null;
  for (const u of tries) {
    try {
      const r = await fetch(u); if (!r.ok) continue;
      const t = await r.text(); if (/^\s*<(!doctype|html)/i.test(t)) continue;
      const sheets = scanFromCsv(t, def);
      if (sheets.some(x => x.students.length)) return [{ label: 'Google Sheet', sheets }];
    } catch (e) { if (/Name|date column/i.test(e.message || '')) perr = e; }
  }
  throw perr || new Error('Could not read this Google Sheet. Share it as “Anyone with the link → Viewer”, or download it as Excel / CSV and upload the file.');
}
async function scanFiles(files, link) {
  if (SCAN.busy) return;
  SCAN.busy = true;
  const def = $('#scan-month').value || F.attDate.slice(0, 7), log = $('#scan-log');
  const jobs = link ? [{ name: 'Google Sheet', run: () => scanSheetLink(link, def) }] : files.map(f => ({ name: f.name, run: () => scanRead(f, def) }));
  for (const jb of jobs) {
    const line = document.createElement('div'); line.className = 'imp-file';
    line.innerHTML = `<span class="imp-ic"><span class="spinner"></span></span><span><b>${esc(jb.name)}</b><small class="st">Reading…</small></span>`;
    log.append(line);
    const st = line.querySelector('.st'), ic = line.querySelector('.imp-ic');
    try {
      const parts = await jb.run(); let n = 0;
      parts.forEach(pt => {
        const sheets = pt.sheets.filter(x => x && (x.students || []).length);
        sheets.forEach((sh, k) => { SCAN.batches.push(scanBuild(sh, pt.label + (sheets.length > 1 ? ` · ${sh.month || 'sheet ' + (k + 1)}` : ''), def)); n += sh.students.length; });
      });
      if (!n) throw new Error('No students or records found in this file.');
      ic.innerHTML = icon('check'); ic.classList.add('ok'); st.textContent = `${n} students found`;
    } catch (e) { console.error(e); ic.innerHTML = icon('x'); ic.classList.add('bad'); st.textContent = errMsg(e); }
  }
  SCAN.busy = false;
  if (SCAN.batches.length) scanRender();
}
/* fuzzy name matching: spelling variants, "M." / "Muhammad", joined or split words, father name as a helper */
const scanLev = (a, b) => { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; };
const scanSim = (a, b) => a === b ? 1 : 1 - scanLev(a, b) / Math.max(a.length, b.length);
/* "M." / "Md" / "Mohd" / "Muhammad" / "Mohammed" ... are all the same word. Glued forms such as "Muhammadali" are split. */
const SCAN_MUH = /^(m|md|mohd|muhd|mohmd|muhmd|mohammad|mohammed|mohamed|mohamad|mohamud|muhammed|muhammad|muhamad|muhamed|mahomed|mahammad|mahmad|muhamd|mohmmad|mohamd)$/;
const scanToks = s => {
  let t = Importer.norm(s || '').split(' ').filter(Boolean);
  t = t.flatMap(x => { const m = x.length > 8 && x.match(/^(muhammad|mohammad|mohammed|muhammed|mohamed)(.{3,})$/); return m ? [m[1], m[2]] : [x]; });
  t = t.map(x => SCAN_MUH.test(x) ? 'muhammad' : x.replace(/(.)\1+/g, '$1'));
  const k = t.filter(x => x !== 'muhammad');
  return k.length ? k : t;   // "M.Ali" and "Muhammad Ali" both become [ali]; a lone "Muhammad" stays
};
function scanTxt(A, B) {
  if (!A.length || !B.length) return 0;
  const half = (X, Y) => X.reduce((a, x) => a + Math.max(...Y.map(y => scanSim(x, y))), 0);
  return Math.max((half(A, B) + half(B, A)) / (A.length + B.length), scanSim(A.join(''), B.join('')));
}
/* loose score: only used to suggest students in the dropdown */
function scanScore(r, s) {
  const ns = scanTxt(scanToks(r.name), scanToks(s.name)), fa = scanToks(r.father), fb = scanToks(s.father_name), both = fa.length && fb.length;
  const fs = both ? scanTxt(fa, fb) : 0;
  let sc = both ? 0.65 * ns + 0.35 * fs : ns;
  if (both && fs < 0.4 && ns > 0.6) sc = Math.min(sc, 0.55);
  const a = String(r.no || '').trim(), b = String(s.roll_no || '').trim();
  if (ns > 0.5 && a && b && (/^\d+$/.test(a) && /^\d+$/.test(b) ? +a === +b : Importer.norm(a) === Importer.norm(b))) sc += 0.05;
  return Math.min(1, sc);
}
/* AUTOMATIC match: only the name matters first, and a partial name is enough ("Shayan" = "Shayan Sami").
   - only ONE student has that name  -> matched, father name is not needed
   - TWO OR MORE students share it   -> father name decides who it is
     (father missing: roll no. breaks the tie, otherwise matched by order and flagged "check"; never ignored) */
const SCAN_NAME_MIN = 0.8, SCAN_FATHER_MIN = 0.7;
function scanPart(A, B) {   // how well the shorter name fits inside the longer one
  if (!A.length || !B.length) return 0;
  const [S, L] = A.length <= B.length ? [A, B] : [B, A];
  return S.reduce((t, x) => t + Math.max(...L.map(y => scanSim(x, y))), 0) / S.length;
}
function scanStrict(r, studs) {
  const rt = scanToks(r.name), ft = scanToks(r.father);
  const cand = studs.map((s, k) => ({ k, ns: scanPart(rt, scanToks(s.name)) })).filter(c => c.ns >= SCAN_NAME_MIN);
  const out = studs.map(() => 0);
  if (cand.length === 1) { out[cand[0].k] = cand[0].ns; return out; }
  cand.forEach(c => {
    const st = studs[c.k], fb = scanToks(st.father_name);
    if (ft.length && fb.length) { const fs = scanTxt(ft, fb); if (fs >= SCAN_FATHER_MIN) out[c.k] = 0.65 * c.ns + 0.35 * fs; }
    else {
      const x = String(r.no || '').trim(), y = String(st.roll_no || '').trim(), rollOk = x && y && (/^\d+$/.test(x) && /^\d+$/.test(y) ? +x === +y : Importer.norm(x) === Importer.norm(y));
      out[c.k] = Math.min(0.84, c.ns * 0.82 + (rollOk ? 0.02 : 0));
    }
  });
  return out;
}
function scanAssign(cost) {   // Hungarian algorithm: best overall one-to-one pairing (rows <= columns)
  const n = cost.length, m = cost[0].length, INF = 1e9, u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const minv = Array(m + 1).fill(INF), used = Array(m + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
      for (let j = 1; j <= m; j++) if (!used[j]) { const cur = cost[i0 - 1][j - 1] - u[i0] - v[j]; if (cur < minv[j]) { minv[j] = cur; way[j] = j0; } if (minv[j] < delta) { delta = minv[j]; j1 = j; } }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const ans = Array(n).fill(-1); for (let j = 1; j <= m; j++) if (p[j]) ans[p[j] - 1] = j - 1; return ans;
}
function scanBuild(sh, name, def) {
  const studs = activeStudents(), list = sh.students || [];
  const sc = list.map(r => scanStrict(r, studs)), loose = list.map(r => studs.map(s => scanScore(r, s)));
  const cols = Math.max(studs.length, list.length);
  const cost = sc.map(row => Array.from({ length: cols }, (_, j) => 1 - (row[j] || 0)));
  const asg = list.length && studs.length ? scanAssign(cost) : list.map(() => -1);
  const days = (sh.days || []).map(Number).filter(n => n >= 1 && n <= 31).map(n => ({ n }));
  const rows = list.map((r, i) => {
    const j = asg[i], ok = j >= 0 && j < studs.length && sc[i][j] > 0;
    const sug = studs.map((s, k) => ({ id: s.id, v: loose[i][k] })).filter(x => x.v >= 0.35).sort((a, b) => b.v - a.v).slice(0, 3).map(x => x.id);
    const marks = {}; days.forEach(({ n }) => { marks[n] = SCAN_WORD[String((r.marks || {})[n] || '').toLowerCase()] || ''; });
    return { label: `${r.no ? r.no + ' · ' : ''}${r.name || ''}${r.father ? ' / ' + r.father : ''}`, sid: ok ? studs[j].id : '', conf: ok ? sc[i][j] : 0, sug, marks, no: String(r.no || ''), nm: r.name || '', fa: r.father || '' };
  });
  return { name, month: /^\d{4}-\d{2}$/.test(sh.month || '') ? sh.month : def, days, rows };
}
const scanDim = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
function scanRender() {
  const studs = activeStudents().slice().sort(byRoll);
  const opts = (sel, sug) => `<option value="">— skip —</option>` + ((!sel && sug && sug.length) ? `<optgroup label="Suggested">` + sug.map(id => { const s = studs.find(x => x.id === id); return s ? `<option value="${s.id}">${esc(s.roll_no)} · ${esc(s.name)}</option>` : ''; }).join('') + `</optgroup><optgroup label="All students">` : '') + studs.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.roll_no)} · ${esc(s.name)}</option>`).join('') + ((!sel && sug && sug.length) ? '</optgroup>' : '');
  const unm = SCAN.batches.reduce((a, B) => a + B.rows.filter(r => !r.sid && r.nm).length, 0), tot = SCAN.batches.reduce((a, B) => a + B.rows.length, 0), act = activeStudents();
  const sumTxt = `<p class="chip ${tot - unm ? 'p' : 'warn'}" style="white-space:normal">Matched ${tot - unm} of ${tot} students.${tot - unm ? '' : ` ClassTrack has ${act.length} student${act.length === 1 ? '' : 's'}${act.length ? ' (for example ' + act.slice(0, 3).map(x => esc(x.name)).join(', ') + ')' : ''}. Add these students first, then import again.`}</p>`;
  $('#scan-body').innerHTML = sumTxt + `<p class="muted">Tap a mark to change it (P → A → L → empty). Untick a date to skip it. <b>Saturday, Sunday and government off days are skipped</b> and show their name; tick one only if school really ran that day. Students not matched are skipped unless you pick them. <b>Orange outline</b> = a mark already saved in ClassTrack that this file will correct.</p><label class="check"><input type="checkbox" data-sclr ${SCAN.clear ? 'checked' : ''}> <span>Blank cell removes the saved mark (use this to fix wrong attendance)</span></label>` +
  (unm ? `<p class="chip warn" style="white-space:normal">${unm} name${unm > 1 ? 's' : ''} in the file ${unm > 1 ? 'are' : 'is'} not in ClassTrack and will be skipped. If a name is only spelled differently, pick the student from its dropdown.</p>` : '') + SCAN.batches.map((B, bi) => {
    const ex = B.days.map(d => dayMap(`${B.month}-${String(d.n).padStart(2, '0')}`));
    const head = B.days.map((d, j) => { const dt = `${B.month}-${pad(d.n)}`, off = offInfo(dt), on = scanOn(B, d); return `<th style="text-align:center;min-width:48px${off ? ';color:#fb923c' : ''}"><label class="check" style="justify-content:center"><input type="checkbox" data-sd="${bi}:${j}" ${on ? 'checked' : ''}></label>${d.n}<small style="display:block;font-weight:500;font-size:10.5px">${d.n <= scanDim(B.month) ? dayName(dt) : '—'}</small></th>`; }).join('');
    const body = B.rows.map((r, i) => `<tr><td><small class="muted">${esc(r.label)}${r.sid && r.conf < 0.85 ? ' · ⚠ same name as another student, check father name' : ''}${!r.sid ? ' · ❓ not matched (name, or father name if the name is shared)' : ''}</small><select data-ss="${bi}:${i}">${opts(r.sid, r.sug)}</select></td>${B.days.map((d, j) => {
      const v = r.marks[d.n], cur = r.sid ? ex[j].get(r.sid) : '', chg = cur && (v ? SCAN_ST[v] !== cur : SCAN.clear);
      const dt = `${B.month}-${pad(d.n)}`, off = offInfo(dt), on = scanOn(B, d);
      if (!on && off && !v) return `<td style="text-align:center"><small class="muted" title="${esc(off.why)}" style="font-size:10.5px;white-space:nowrap">${off.hol ? 'Govt off' : off.why.slice(0, 3)}</small></td>`;
      return `<td style="text-align:center${on ? '' : ';opacity:.45'}"><button class="chip ${v ? SCAN_ST[v][0] : ''}" data-sc="${bi}:${i}:${d.n}" style="min-width:30px;cursor:pointer${chg ? ';outline:2px solid #fb923c;outline-offset:1px' : ''}" ${chg ? `title="Saved now: ${cap(cur)}"` : ''}>${v || '–'}</button></td>`; }).join('')}</tr>`).join('');
    return `<div class="row" style="margin:14px 0 6px"><b style="flex:1">${esc(B.name)}</b><input type="month" data-sm="${bi}" value="${B.month}" style="max-width:170px"></div>
    <div class="table-wrap imp-table"><table><thead><tr><th>Student in file → ClassTrack</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }).join('');
  $('#scan-foot').innerHTML = `<button class="btn ghost" data-m="x">Cancel</button><button class="btn primary" id="scan-go">${icon('check')}<span></span></button>`;
  const b = $('#scan-body');
  b.onchange = e => {
    const t = e.target, D = t.dataset;
    if (D.ss) { const [bi, i] = D.ss.split(':'); SCAN.batches[+bi].rows[+i].sid = t.value; }
    else if (D.sd) { const [bi, j] = D.sd.split(':'); SCAN.batches[+bi].days[+j].force = t.checked; const y = $('#modal-root .modal').scrollTop; scanRender(); $('#modal-root .modal').scrollTop = y; return; }
    else if (D.sm && t.value) { SCAN.batches[+D.sm].month = t.value; const y = $('#modal-root .modal').scrollTop; scanRender(); $('#modal-root .modal').scrollTop = y; return; }
    else if ('sclr' in D) { SCAN.clear = t.checked; const y = $('#modal-root .modal').scrollTop; scanRender(); $('#modal-root .modal').scrollTop = y; return; }
    scanCount();
  };
  b.onclick = e => { const c = e.target.closest('[data-sc]'); if (!c) return; const [bi, i, n] = c.dataset.sc.split(':'), r = SCAN.batches[+bi].rows[+i], q = ['P', 'A', 'L', '']; r.marks[n] = q[(q.indexOf(r.marks[n]) + 1) % 4]; const y = $('#modal-root .modal').scrollTop; scanRender(); $('#modal-root .modal').scrollTop = y; };
  $('#scan-go').onclick = scanSave;
  scanCount();
}
function scanPlan() {
  const out = [];
  SCAN.batches.forEach(B => B.days.filter(d => scanOn(B, d) && d.n <= scanDim(B.month)).forEach(d => {
    const date = `${B.month}-${String(d.n).padStart(2, '0')}`, ex = dayMap(date), upm = new Map(), del = []; let over = 0;
    const any = B.rows.some(r => r.sid && r.marks[d.n]);   // a day column that is completely blank never clears anything
    B.rows.forEach(r => {
      if (!r.sid) return;
      const v = r.marks[d.n];
      if (v) { upm.set(r.sid, { user_id: S.user.id, student_id: r.sid, date, status: SCAN_ST[v], updated_at: new Date().toISOString() }); }
      else if (SCAN.clear && any && ex.has(r.sid) && !del.includes(r.sid)) del.push(r.sid);
    });
    upm.forEach((u, sid) => { if (ex.has(sid) && ex.get(sid) !== u.status) over++; });
    over += del.filter(sid => !upm.has(sid)).length;
    const up = [...upm.values()], del2 = del.filter(sid => !upm.has(sid));
    if (up.length || del2.length) out.push({ date, up, del: del2, over });
  }));
  return out;
}
function scanCount() {
  const p = scanPlan(), n = p.reduce((a, x) => a + x.up.length + x.del.length, 0), o = p.reduce((a, x) => a + x.over, 0), go = $('#scan-go'); if (!go) return;
  go.disabled = !n; go.querySelector('span').textContent = n ? `Save ${n} records for ${p.length} day${p.length > 1 ? 's' : ''}${o ? ` (${o} saved mark${o > 1 ? 's' : ''} will be corrected)` : ''}` : 'Nothing to save';
}
async function scanSave() {
  const plan = scanPlan(); if (!plan.length) return;
  closeModal();
  for (const p of plan) await commit({ t: 'att_save', date: p.date, up: p.up, del: p.del }, `Attendance saved for ${pretty(p.date)}`);
  toast(`Attendance imported for ${plan.length} day${plan.length > 1 ? 's' : ''}.`);
}

/* history */
function vHistory() {
  const [a, b] = range(F.hist);
  const rows = inRange(S.att, a, b);
  const days = seriesBy(rows, r => r.date).reverse();
  const byD = groupBy(rows, r => r.date);
  const cards = days.map(d => {
    const recs = (byD.get(d.key) || []).map(r => ({ r, s: studentById(r.student_id) })).filter(x => x.s).sort((x, y) => byRoll(x.s, y.s));
    return `<div class="card day-card"><div class="head"><div><h3>${dayName(d.key)}, ${pretty(d.key)}</h3><small>${d.total} record${d.total > 1 ? 's' : ''}</small></div>
      <div class="row"><span class="chip p">P ${d.present}</span><span class="chip l">L ${d.leave}</span><span class="chip a">A ${d.absent}</span>${pill(d)}
      <button class="btn sm" data-action="edit-day" data-date="${d.key}">${icon('edit')}Edit</button><button class="btn sm warn" data-action="del-day" data-date="${d.key}">${icon('trash')}Delete day</button></div></div>
      <details><summary>View students</summary><div class="day-list">${recs.map(({ r, s }) => `<div><span>${esc(s.roll_no)} · ${esc(s.name)}${s.active ? '' : ' <span class="pill removed">removed</span>'}</span><span class="chip ${r.status[0]}">${cap(r.status)}</span></div>`).join('')}</div></details></div>`;
  }).join('');
  return `<div class="page-head"><div><h2>Attendance History</h2><p class="muted">${days.length} day${days.length === 1 ? '' : 's'} recorded in this period</p></div></div>
  <div class="filters">${rangeBar('hist', F.hist)}</div>${cards || `<div class="card">${empty('No attendance saved in this period.')}</div>`}`;
}

/* reports */
/* Student-wise bar: ONE line per student with two parts.
   Present part = colour by present %  (0-40 red, 40-50 orange, 50-70 yellow, 70-100 green)
   Leave part   = always blue, as wide as the leave %.   The empty rest of the line = absent. */
const presPct = t => t.total ? Math.round(t.present / t.total * 1000) / 10 : 0;
const leavePct = t => t.total ? Math.round(t.leave / t.total * 1000) / 10 : 0;
const presClr = p => p >= 70 ? '#2fd69a' : p >= 50 ? '#facc15' : p >= 40 ? '#fb923c' : '#fb5f82';
const STUD_LEGEND = [['Present 70–100%', '#2fd69a'], ['Present 50–70%', '#facc15'], ['Present 40–50%', '#fb923c'], ['Present 0–40%', '#fb5f82'], ['Leave', COL.v]];
const studBarCfg = (studs, pdf) => {
  const P = studs.map(x => presPct(x.t)), L = studs.map(x => leavePct(x.t));
  const R = 8, rad = (i, side) => { // round only the outer ends of the joined line
    if (side === 'p') return { topLeft: R, bottomLeft: R, topRight: L[i] ? 0 : R, bottomRight: L[i] ? 0 : R };
    return { topLeft: P[i] ? 0 : R, bottomLeft: P[i] ? 0 : R, topRight: R, bottomRight: R };
  };
  const txt = pdf ? '#334155' : undefined;
  const count = (ctx) => { const t = studs[ctx.dataIndex].t; return [t.present, t.leave, t.absent][ctx.datasetIndex]; };
  return {
    type: 'bar',
    data: { labels: studs.map(x => `${x.s.roll_no} · ${x.s.name}`), datasets: [
      { label: 'Present', data: P, stack: 's', backgroundColor: P.map(presClr), borderRadius: ctx => rad(ctx.dataIndex, 'p'), borderSkipped: false },
      { label: 'Leave', data: L, stack: 's', backgroundColor: COL.v, borderRadius: ctx => rad(ctx.dataIndex, 'l'), borderSkipped: false },
      { label: 'Absent', data: studs.map((x, i) => Math.max(0, Math.round((100 - P[i] - L[i]) * 10) / 10)), stack: 's', backgroundColor: 'rgba(148,163,184,.16)', borderSkipped: false, borderRadius: 0 }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', onClick: null, labels: { color: txt || css('--text') || '#eceefd', generateLabels: () => STUD_LEGEND.map(([text, c]) => ({ text, fontColor: txt || css('--text') || '#eceefd', fillStyle: c, strokeStyle: c, lineWidth: 0, pointStyle: 'circle', hidden: false })) } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.parsed.x}% (${count(ctx)} day${count(ctx) === 1 ? '' : 's'})` } },
      },
      scales: pdf ? lightScales({ x: { min: 0, max: 100, stacked: true }, y: { stacked: true, grid: { display: false }, ticks: { color: '#334155', autoSkip: false, maxRotation: 0, font: { size: studs.length > 45 ? 8 : studs.length > 32 ? 9 : 11 } } } })
        : { x: { stacked: true, min: 0, max: 100, ticks: { callback: v => v + '%' } }, y: { stacked: true, grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0 } } } },
  };
};
function repData() {
  const f = F.rep; const [a, b] = range(f);
  const picked = f.student && studentById(f.student);
  const keepRemoved = !!(picked && !picked.active); // a removed student is only shown when chosen on purpose
  const rows = inRange(keepRemoved ? S.att : activeAtt(), a, b); const by = groupBy(rows, r => r.student_id);
  const roll = f.roll.trim().toLowerCase();
  const list = S.students.filter(s => (s.active || (keepRemoved && s.id === f.student)) && (!f.student || s.id === f.student) && (!roll || s.roll_no.toLowerCase().includes(roll)) && (!f.cls || s.class_name === f.cls))
    .sort(byRoll).map(s => ({ s, t: tally(by.get(s.id) || []), recs: (by.get(s.id) || []) }));
  const overall = tally(list.flatMap(x => x.recs));
  return { a, b, list, overall, rows: list.flatMap(x => x.recs) };
}
function repLabel() {
  const f = F.rep; const parts = [];
  if (f.cls) parts.push('Class: ' + f.cls);
  if (f.student) parts.push('Student: ' + (studentById(f.student)?.name || ''));
  if (f.roll.trim()) parts.push(idt().short + ' contains: ' + f.roll.trim());
  return parts.join(' · ');
}
function vReports() {
  const d = repData(); const f = F.rep;
  const opts = S.students.slice().sort(byRoll).map(s => `<option value="${s.id}" ${f.student === s.id ? 'selected' : ''}>${esc(s.roll_no)} – ${esc(s.name)}${s.active ? '' : ' (removed)'}</option>`).join('');
  const studs = d.list.filter(x => x.t.total).map(x => ({ s: x.s, t: x.t })).sort(starCmp);
  const daily = seriesBy(d.rows, r => r.date);
  S.post.push(() => {
    if (d.overall.total) mkChart('r-pva', doughnutCfg(['Present', 'Leave', 'Absent'], [d.overall.present, d.overall.leave, d.overall.absent], [COL.p, COL.v, COL.a], [pctOf(d.overall) + '%', 'attendance']));
    if (daily.length) mkChart('r-daily', stackCfg(daily.map(x => short(x.key)), daily, true));
    if (studs.length) mkChart('r-stud', studBarCfg(studs));
  });
  return `<div class="page-head no-print"><div><h2>Reports</h2><p class="muted">Live from your database</p></div>
    <div class="row"><button class="btn primary" data-action="pdf-summary">${icon('download')}Download PDF</button><button class="btn" data-action="pdf-complete">${icon('download')}Complete Class Report</button><button class="btn" data-action="print">${icon('printer')}Print Report</button></div></div>
  <div class="print-only"><h2>${esc(S.settings.institution_name)} – Attendance Report</h2><p>${pretty(d.a)} – ${pretty(d.b)} ${esc(repLabel())}</p></div>
  <div class="filters no-print">${rangeBar('rep', f)}</div>
  <div class="toolbar pad no-print"><select id="rep-student"><option value="">All students</option>${opts}</select><input type="text" id="rep-roll" placeholder="${idt().label}" value="${esc(f.roll)}" autocomplete="off"><select id="rep-class">${classOptions(f.cls)}</select></div>
  <div class="att-summary"><span class="chip">${d.list.length} student${d.list.length === 1 ? '' : 's'}</span><span class="chip p">Present ${d.overall.present}</span><span class="chip l">Leave ${d.overall.leave}</span><span class="chip a">Absent ${d.overall.absent}</span><span class="chip">Class attendance ${d.overall.total ? pctOf(d.overall) + '%' : '—'}</span></div>
  <div class="grid two" style="margin-bottom:16px">
    ${chartBox('r-pva', 'Present vs absent', 'Share of records for these students and dates', d.overall.total)}
    ${chartBox('r-daily', 'Day by day', 'Attendance per day in this report', daily.length)}
  </div>
  <div style="margin-bottom:16px">${chartBox('r-stud', 'Student-wise attendance', 'One line per student: blue = leave %, colour = present % (red 0–40, orange 40–50, yellow 50–70, green 70–100). Empty part = absent', studs.length, Math.max(300, studs.length * 28 + 40))}</div>
  <div class="card flush"><div class="table-wrap"><table class="wide"><thead><tr><th>Student</th><th>${idt().short}</th><th>Class</th><th class="num">Days</th><th class="num">Present</th><th class="num">Absent</th><th class="num">Leave</th><th class="num">%</th><th class="no-print"></th></tr></thead>
  <tbody>${d.list.length ? d.list.map(({ s, t }) => `<tr><td><div class="who">${avatar(s.name)}<b>${esc(s.name)}${s.active ? '' : '<span class="pill removed">removed</span>'}</b></div></td><td>${esc(s.roll_no)}</td><td>${esc(s.class_name) || '—'}</td><td class="num">${t.total}</td><td class="num">${t.present}</td><td class="num">${t.absent}</td><td class="num">${t.leave}</td><td class="num">${pill(t)}</td><td class="actions no-print"><button class="btn sm" data-action="pdf-student" data-id="${s.id}">${icon('download')}PDF</button></td></tr>`).join('') : `<tr><td colspan="9">${empty('No students or records match these filters.')}</td></tr>`}</tbody></table></div></div>`;
}

/* analytics */
function vAnalytics() {
  const [a, b] = range(F.ana);
  if (F.ana.cls && !activeStudents().some(s => s.class_name === F.ana.cls)) F.ana.cls = '';   // class no longer exists
  const anaIds = new Set(activeStudents().filter(s => !F.ana.cls || s.class_name === F.ana.cls).map(s => s.id));
  const rows = inRange(activeAtt(), a, b).filter(r => anaIds.has(r.student_id)); const T = tally(rows);
  const daily = seriesBy(rows, r => r.date);
  const weekly = seriesBy(rows, r => startOfWeek(r.date));
  const monthly = seriesBy(rows, r => r.date.slice(0, 7));
  const by = groupBy(rows, r => r.student_id);
  const studs = activeStudents().filter(s => anaIds.has(s.id) && by.has(s.id)).map(s => ({ s, t: tally(by.get(s.id)) })).sort(starCmp);
  const trend = daily.map(d => pctOf(d));
  const avg = trend.map((_, i) => { const sl = trend.slice(Math.max(0, i - 6), i + 1); return Math.round(sl.reduce((x, y) => x + y, 0) / sl.length * 10) / 10; });
  /* weekday pattern (Mon..Sat, Sunday only if it has data) */
  const wd = groupBy(rows, r => (parse(r.date).getDay() + 6) % 7);
  const wdKeys = [0, 1, 2, 3, 4, 5, 6].filter(k => wd.has(k) && (k < 6 || wd.get(k).length));
  const wdNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const wdT = wdKeys.map(k => tally(wd.get(k)));
  /* student bands + class comparison */
  const bands = [0, 0, 0, 0, 0]; studs.forEach(x => bands[bandOf(pctOf(x.t))]++);
  const cls = groupBy(studs, x => x.s.class_name || 'No class');
  const clsList = [...cls.entries()].map(([name, xs]) => ({ name, n: xs.length, t: tally(rows.filter(r => xs.some(x => x.s.id === r.student_id))) })).sort((x, y) => pctOf(y.t) - pctOf(x.t));
  S.post.push(() => {
    if (T.total) mkChart('a-pva', doughnutCfg(['Present', 'Leave', 'Absent'], [T.present, T.leave, T.absent], [COL.p, COL.v, COL.a], [pctOf(T) + '%', 'attendance']));
    if (daily.length) mkChart('a-daily', stackCfg(daily.map(x => short(x.key)), daily, true));
    if (weekly.length) mkChart('a-week', stackCfg(weekly.map(x => 'Wk ' + short(x.key)), weekly, true));
    if (monthly.length) mkChart('a-month', stackCfg(monthly.map(x => monthName(x.key)), monthly, true));
    if (wdKeys.length > 2) mkChart('a-radar', radarCfg(wdKeys.map(k => wdNames[k]), wdT.map(x => pctOf(x)), wdT.map(x => x.total ? Math.round(x.absent / x.total * 1000) / 10 : 0)));
    if (studs.length) mkChart('a-band', polarCfg(bands));
    if (clsList.length > 1) mkChart('a-class', classCfg(clsList));
    if (studs.length) mkChart('a-stud', studBarCfg(studs));
    if (daily.length) mkChart('a-trend', {
      type: 'line',
      data: { labels: daily.map(x => short(x.key)), datasets: [
        { label: 'Daily %', data: trend, borderColor: COL.brand, borderWidth: 3, backgroundColor: ctx => { const ca = ctx.chart.chartArea; if (!ca) return hexA(COL.brand, .2); const g = ctx.chart.ctx.createLinearGradient(0, ca.top, 0, ca.bottom); g.addColorStop(0, hexA(COL.brand, .5)); g.addColorStop(1, hexA(COL.brand, 0)); return g; }, fill: true, tension: .38, pointRadius: daily.length > 40 ? 0 : 3, pointHoverRadius: 6, pointBackgroundColor: COL.brand },
        { label: '7-day average', data: avg, borderColor: COL.l, borderDash: [6, 4], tension: .38, pointRadius: 0, fill: false }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom' } }, scales: { y: { min: 0, max: 100, ticks: { callback: v => v + '%' } }, x: { grid: { display: false } } } },
    });
  });
  return `<div class="page-head"><div><h2>Analytics & Graphs</h2><p class="muted">${T.total} records · ${T.total ? pctOf(T) + '% attendance' : 'no data'} · ${anaIds.size} active student${anaIds.size === 1 ? '' : 's'}${F.ana.cls ? ' in ' + esc(F.ana.cls) : ''} (removed students are not counted)</p></div></div>
  <div class="filters">${rangeBar('ana', F.ana)}<select id="ana-class" aria-label="Class">${classOptions(F.ana.cls)}</select></div>
  <div class="grid two">
    ${chartBox('a-pva', 'Present vs Absent', 'Share of all records in the period', T.total)}
    ${chartBox('a-trend', 'Attendance trend', 'Daily attendance % with 7-day average', daily.length)}
    ${podiumCard(studs, F.ana.cls)}
    ${wdKeys.length > 2 ? chartBox('a-radar', 'Weekday pattern', 'Attendance % and absent % for each weekday', true, 300) : ''}
    ${chartBox('a-band', 'Student attendance bands', 'How many students fall in each attendance range', studs.length, 300)}
    ${clsList.length > 1 ? chartBox('a-class', 'Class comparison', 'Attendance % of each class', true, 300) : ''}
    ${chartBox('a-daily', 'Daily attendance', 'Students per status each day', daily.length)}
    ${chartBox('a-week', 'Weekly attendance', 'Grouped by week (Mon–Sun)', weekly.length)}
    ${chartBox('a-month', 'Monthly attendance', 'Grouped by calendar month', monthly.length)}
  </div>
  <div style="margin-top:16px">${chartBox('a-stud', 'Student-wise attendance %', 'One line per student: blue = leave %, colour = present % (red 0–40, orange 40–50, yellow 50–70, green 70–100). Empty part = absent', studs.length, Math.max(300, studs.length * 28 + 40))}</div>`;
}

/* settings */
const idSelect = cur => `<label>Student number type<select name="idf">${Object.entries(ID_TYPES).map(([k, v]) => `<option value="${k}" ${(ID_TYPES[cur] ? cur : 'gr') === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <p class="muted" style="margin:-6px 0 14px;font-size:12.5px">The number shown for every student and read from uploaded PDFs / CSV files. Whatever number the file has is saved exactly as it is.</p>`;
function vSettings() {
  const removed = S.students.filter(s => !s.active).sort(byRoll);
  const dark = document.documentElement.dataset.theme === 'dark';
  return `<div class="page-head"><div><h2>Settings</h2><p class="muted">Institution, account and appearance</p></div></div>
  <div class="grid two">
    <div class="card"><h3 style="margin-bottom:14px">Institution</h3><form id="set-form">
      <label>Institution / class name (shown on PDF reports)<input name="inst" maxlength="120" value="${esc(S.settings.institution_name)}" required></label>
      <label>Default class for new students<input name="cls" maxlength="40" value="${esc(S.settings.default_class)}" placeholder="optional"></label>
      ${idSelect(S.settings.id_field)}
      <button class="btn primary" type="submit">Save settings</button></form></div>
    <div class="card"><h3 style="margin-bottom:14px">Appearance & account</h3>
      <div class="row" style="margin-bottom:18px"><span>Theme</span><div class="seg"><button data-action="theme-set" data-t="light" class="${dark ? '' : 'on'}">Light</button><button data-action="theme-set" data-t="dark" class="${dark ? 'on' : ''}">Dark</button></div></div>
      <p class="muted" style="margin:0 0 12px">${S.viewAs ? `Viewing <b>${esc(S.viewAs.email)}</b> from Admin Control Panel` : `Signed in as <b>${esc(S.user.email)}</b>`}</p>
      ${S.viewAs ? '' : `<form id="pw-form"><label>New password (min 8 characters)<input type="password" name="pw" minlength="8" autocomplete="new-password" required></label><button class="btn" type="submit">Change password</button></form>
      <div style="margin-top:16px"><button class="btn warn" data-global="logout" id="logout2">${icon('logout')}Sign out</button></div>`}</div>
    ${backupCard()}
    <div class="card"><h3 style="margin-bottom:8px">Mobile app & offline</h3>
      <p class="muted" style="margin:0 0 12px">Install Attendance Management System on your phone. Students and attendance are saved on the phone first, so the app keeps working without internet or database.</p>
      <p style="margin:0 0 14px"><span class="chip ${Q.ops.length ? 'warn' : 'p'}">${isLocal() || Q.ops.length ? '✓ Saved on this phone' : '✓ Everything is uploaded'}</span></p>
      <div class="row"><button class="btn primary" data-global="install">${icon('download')}Install app</button><button class="btn" data-global="sync">${icon('restore')}Sync now</button></div></div>
  </div>
  <div class="card flush" style="margin-top:16px"><div class="toolbar"><h3>Removed students</h3><span class="muted">Their history stays in reports until you delete them forever.</span>${removed.length > 1 ? `<button class="btn sm" data-action="restore-all">${icon('restore')}Restore all</button>` : ''}${removed.length ? `<button class="btn sm danger" data-action="purge-all">${icon('trash')}Delete all forever</button>` : ''}</div>
  ${removed.length ? `<div class="table-wrap"><table><tbody>${removed.map(s => `<tr><td><div class="who">${avatar(s.name)}<div><b>${esc(s.name)}</b><small>${idt().short} ${esc(s.roll_no)}</small></div></div></td><td class="actions"><button class="btn sm" data-action="restore" data-id="${s.id}">${icon('restore')}Restore</button> <button class="btn sm danger" data-action="purge" data-id="${s.id}">${icon('trash')}Delete forever</button></td></tr>`).join('')}</tbody></table></div>` : empty('No removed students.')}</div>`;
}

/* ------------------------------------------------------------ master control
   Everything here talks to the master_* functions from migration_master.sql. The password is checked by the
   database (never in this file) and, once correct, the database hands back a short-lived token kept only in memory. */
const M = { token: null, tab: 'accounts', uid: null, sub: 'students', accounts: null, log: null, logUid: '', acct: null, att: null, attDate: today(), loading: false };
const MACT = {
  students_added: 'Students added', students_removed: 'Students removed', students_restored: 'Students restored', students_edited: 'Students edited', students_deleted: 'Students deleted',
  attendance_saved: 'Attendance saved', attendance_changed: 'Attendance changed', attendance_deleted: 'Attendance deleted', settings_changed: 'Settings changed',
  session_access_granted: 'Added to session panel', session_access_revoked: 'Removed from session panel',
  account_frozen: 'Account frozen', account_unfrozen: 'Account unfrozen', account_email_changed: 'Email changed', account_email_verified: 'Email verified', account_password_changed: 'Password changed', account_logged_out: 'Logged out of all devices',
};
const dt = iso => iso ? new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const masterErr = e => (e && (e.code === 'PGRST202' || /could not find the function/i.test(e.message || ''))) ? 'Admin Control Panel is not set up yet. Run migration_master.sql once in Supabase → SQL Editor.' : errMsg(e);
function masterReset() { Object.assign(M, { token: null, tab: 'accounts', uid: null, sub: 'students', accounts: null, log: null, logUid: '', acct: null, att: null, loading: false }); }
function masterLockNow(msg) {
  const t = M.token;
  if (S.viewAs) { S.viewAs = null; S.dirty = {}; Q.ops = S.stashOps || []; S.stashOps = []; S.loaded = false; loadAll().then(render, () => { S.loaded = true; render(); }); }
  if (t && sb) sb.rpc('master_lock', { p_token: t }).then(() => {}, () => {});
  masterReset();
  if (msg) toast(msg);
  render();   // on the Admin page this shows the password box again
}
async function mrpc(fn, args = {}) {
  if (!M.token) throw new Error('Admin Control Panel is locked.');
  const { data, error } = await sb.rpc(fn, { p_token: M.token, ...args });
  if (error) {
    if (/master_locked/.test(error.message || '')) { masterLockNow(); throw new Error('Admin Control Panel was locked. Unlock it again.'); }
    throw error;
  }
  return data;
}
async function masterUnlock(pw, btn) {
  if (!navigator.onLine) return toast('Connect to the internet to use Admin Control Panel.', 'err');
  await busy(btn, async () => {
    let r;
    try { const { data, error } = await sb.rpc('master_unlock', { p_password: pw }); if (error) throw error; r = data; }
    catch (e) { return toast(masterErr(e), 'err'); }
    if (r && r.ok) { M.token = r.token; M.tab = 'accounts'; M.uid = null; toast('Admin Control Panel unlocked'); if (location.hash === '#/master') masterLoad(); else location.hash = '#/master'; }
    else if (r && r.error === 'too_many') toast(`Too many wrong attempts. Try again in ${Math.max(1, Math.ceil(r.retry_after / 60))} min.`, 'err');
    else toast('Wrong admin password.', 'err');
  });
}
async function masterLoad() {
  if (!M.token) return;
  const uid = M.uid;
  M.loading = true; render();
  try {
    if (!uid) {
      const [acc, log] = await Promise.all([mrpc('master_accounts'), M.tab === 'activity' ? mrpc('master_activity', { p_uid: M.logUid || null, p_limit: 200 }) : null]);
      M.accounts = acc; if (log) M.log = log;
    } else {
      const acct = await mrpc('master_account', { p_uid: uid });
      let att = null, log = null;
      if (M.sub === 'attendance') att = await mrpc('master_attendance', { p_uid: uid, p_date: M.attDate });
      if (M.sub === 'activity') log = await mrpc('master_activity', { p_uid: uid, p_limit: 200 });
      if (uid === M.uid) { M.acct = acct; if (att) M.att = att; if (log) M.log = log; }
    }
  } catch (e) { console.error(e); if (M.token) toast(masterErr(e), 'err'); }
  finally { M.loading = false; if (S.view === 'master') render(); }
}
async function masterFreeze(uid, frozen) {
  const a = (M.accounts || []).find(x => x.id === uid) || (M.acct && M.acct.user && M.acct.user.id === uid ? M.acct.user : null);
  const who = a ? `<b>${esc(a.email)}</b>` : 'This account';
  const ok = await ask(frozen ? 'Freeze this account?' : 'Unfreeze this account?',
    frozen ? `${who} will be locked out right away. It cannot sign in or see or change any data until you unfreeze it. Nothing is deleted.` : `${who} will get full access to its data again.`,
    frozen ? 'Freeze' : 'Unfreeze', frozen);
  if (!ok) return;
  try { await mrpc('master_set_frozen', { p_uid: uid, p_frozen: frozen }); toast(frozen ? 'Account frozen' : 'Account unfrozen'); await masterLoad(); }
  catch (e) { toast(masterErr(e), 'err'); }
}
/* Session Control Panel: choose which accounts this email may see in its Session Control Panel (without-admin app) */
function masterSessionModal(uid) {
  const a = (M.accounts || []).find(x => x.id === uid) || (M.acct && M.acct.user && M.acct.user.id === uid ? M.acct.user : null);
  const cur = ((M.accounts || []).find(x => x.id === uid) || {}).session_emails || [];
  const others = (M.accounts || []).filter(x => x.id !== uid).map(x => x.email);
  const rowHtml = (v = '') => `<div class="sg-row"><span class="sg-n"></span><input type="text" inputmode="email" value="${esc(v)}" placeholder="name@gmail.com" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"><i class="sg-st"></i><button type="button" class="sg-x" data-rm aria-label="Remove">${icon('x')}</button></div>`;
  openModal(`<div class="sg-head"><span class="sg-ic">${icon('students')}</span><div><h3>Session panel access</h3><small>${esc(a ? a.email : 'This account')}</small></div></div>
  <p class="muted sg-note">It will see <b>only</b> the accounts you add here in its Session Control Panel. Type or paste an email and a new box opens by itself. Leave empty to give no access.</p>
  <form id="sgf" novalidate>
    <div class="sg-list" id="sg-list">${cur.concat('').map(rowHtml).join('')}</div>
    <div class="sg-count" id="sg-count"></div>
    ${others.length ? `<div class="sg-quick"><small>Existing accounts · tap to add</small><div class="sg-chips">${others.map(x => `<button type="button" class="sg-chip" data-addem="${esc(x)}">${icon('plus')}<span>${esc(x)}</span></button>`).join('')}</div></div>` : ''}
    <p class="err" id="sg-err"></p>
    <div class="row end sg-act"><button type="button" class="btn ghost" data-m="x">Cancel</button><button class="btn primary" type="submit">${icon('check')}Save access</button></div></form>`);
  const list = $('#sg-list'), okEm = x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);
  const rows = () => [...list.querySelectorAll('.sg-row')], inp = r => r.querySelector('input'), val = r => inp(r).value.trim().toLowerCase();
  const addRow = (v, after) => { const t = document.createElement('div'); t.innerHTML = rowHtml(v); const r = t.firstChild; after ? after.after(r) : list.append(r); return r; };
  function sync() {
    let rs = rows();
    while (rs.length > 1 && !val(rs[rs.length - 1]) && !val(rs[rs.length - 2]) && document.activeElement !== inp(rs[rs.length - 1])) { rs.pop().remove(); }
    rs = rows(); if (val(rs[rs.length - 1])) rs = (addRow(''), rows());
    const seen = new Set(); let n = 0;
    rs.forEach((r, i) => {
      const v = val(r), st = r.querySelector('.sg-st'); r.querySelector('.sg-n').textContent = i + 1;
      let c = '', t = '';
      if (v) { if (!okEm(v)) { c = 'bad'; t = '!'; } else if (seen.has(v)) { c = 'dup'; t = '2×'; } else { c = 'ok'; t = '✓'; seen.add(v); n++; } }
      r.className = 'sg-row ' + c; st.textContent = t;
    });
    $('#sg-count').innerHTML = n ? `<b>${n}</b> account${n === 1 ? '' : 's'} will be visible` : 'No accounts added yet';
    document.querySelectorAll('.sg-chip').forEach(c => c.classList.toggle('used', seen.has(c.dataset.addem.toLowerCase())));
  }
  function fill(row, parts) {
    inp(row).value = parts[0]; let at = row;
    parts.slice(1).forEach(x => { const nx = at.nextElementSibling; at = nx && !val(nx) ? (inp(nx).value = x, nx) : addRow(x, at); });
    sync(); const last = rows().pop(); inp(last).focus();
  }
  list.addEventListener('input', e => {
    const parts = e.target.value.trim().split(/[\s,;]+/).filter(Boolean);
    if (parts.length > 1) return fill(e.target.closest('.sg-row'), parts);
    sync();
  });
  list.addEventListener('paste', e => {
    const parts = ((e.clipboardData || window.clipboardData).getData('text') || '').split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) return;
    e.preventDefault(); fill(e.target.closest('.sg-row'), parts);
  });
  list.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const nx = e.target.closest('.sg-row').nextElementSibling; if (nx) inp(nx).focus();
  });
  $('#modal-root').onclick = e => {
    const b = e.target.closest('[data-addem]');
    if (b) { const em = b.dataset.addem.toLowerCase(); if (!rows().some(r => val(r) === em)) { const r = rows().find(x => !val(x)) || addRow(''); inp(r).value = em; sync(); } return; }
    const rm = e.target.closest('[data-rm]');
    if (rm) { const r = rm.closest('.sg-row'); if (rows().length > 1) r.remove(); else inp(r).value = ''; sync(); return; }
    if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal();
  };
  sync();
  $('#sgf').onsubmit = async e => {
    e.preventDefault();
    const emails = [...new Set(rows().map(val).filter(Boolean))];
    const bad = emails.filter(x => !okEm(x));
    if (bad.length) return $('#sg-err').textContent = 'Not a valid email: ' + bad[0];
    const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const r = await mrpc('master_set_session_grants', { p_viewer: uid, p_emails: emails });
      const row = (M.accounts || []).find(x => x.id === uid);
      if (row) { const miss = new Set((r && r.missing) || []); row.session_emails = emails.filter(x => !miss.has(x)); row.session_access = row.session_emails.length > 0; }
      closeModal();
      if (r && r.missing && r.missing.length) toast('No account found for: ' + r.missing.join(', '), 'err');
      else toast(emails.length ? 'Session panel access saved' : 'Session panel access removed');
      await masterLoad();
    } catch (x) {
      btn.disabled = false;
      $('#sg-err').textContent = /master_set_session_grants/.test(x && x.message || '') && /could not find|schema cache/i.test(x && x.message || '') ? 'Run migration_session_v2.sql in Supabase first.' : masterErr(x);
    }
  };
}
/* the number of accounts lives ON the button (no separate green chip) and only appears once an account is added */
const mSessBtn = (id, n) => `<button class="mb sess ${n ? 'on' : ''}" data-action="m-session" data-id="${id}" title="${n ? `${n} account${n === 1 ? '' : 's'} added. ` : ''}Choose which accounts this email sees in its Session Control Panel">${icon('students')}<span>Session panel</span>${n ? `<em class="mb-n">${n}</em>` : ''}</button>`;
async function masterDeleteAccount(uid) {
  const a = (M.accounts || []).find(x => x.id === uid) || (M.acct && M.acct.user && M.acct.user.id === uid ? M.acct.user : null);
  const email = a ? String(a.email || '') : '';
  openModal(`<h3>Delete account permanently?</h3>
  <p class="muted">${email ? `<b>${esc(email)}</b>` : 'This account'} and <b>all of its data</b> (students, attendance, settings, activity) will be erased from the database. The login will stop working at once. <b>This cannot be undone.</b></p>
  <form id="df" novalidate><label>Type <b>delete this account</b> to confirm<input name="c" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="delete this account"></label><p class="err" id="df-err"></p>
  <div class="row end"><button type="button" class="btn ghost" data-m="x">Cancel</button><button class="btn danger" type="submit" disabled>${icon('trash')}Delete forever</button></div></form>`);
  $('#modal-root').onclick = e => { if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal(); };
  const f = $('#df'), go = f.querySelector('[type=submit]');
  f.c.addEventListener('input', () => { go.disabled = f.c.value.trim().toLowerCase().replace(/\s+/g, ' ') !== 'delete this account'; });
  f.onsubmit = async e => {
    e.preventDefault(); if (f.c.value.trim().toLowerCase().replace(/\s+/g, ' ') !== 'delete this account') return;
    go.disabled = true; const err = $('#df-err');
    try {
      await mrpc('master_delete_account', { p_uid: uid });
      closeModal(); toast('Account deleted permanently');
      if (M.uid === uid) { M.uid = null; M.acct = null; M.att = null; }
      await masterLoad();
    } catch (x) { err.textContent = /master_delete_account/.test(x && x.message || '') ? 'Run migration_delete.sql in Supabase first.' : masterErr(x); go.disabled = false; }
  };
}
async function masterLogoutUser(uid) {
  const a = (M.accounts || []).find(x => x.id === uid) || (M.acct && M.acct.user);
  if (!(await ask('Logout of all devices?', `${a ? `<b>${esc(a.email)}</b> will` : 'This account will'} be signed out on every phone and computer and must sign in again.`, 'Logout of all devices', true))) return;
  try { await mrpc('master_logout_user', { p_uid: uid }); toast('Signed out on all devices'); await masterLoad(); }
  catch (e) { toast(masterErr(e), 'err'); }
}
async function masterVerifyEmail(uid) {
  if (!(await ask('Mark email as verified?', 'Only do this if the OTP email cannot be delivered. The account will be able to sign in without entering a code.', 'Mark verified'))) return;
  try { await mrpc('master_confirm_email', { p_uid: uid }); toast('Email marked verified'); await masterLoad(); }
  catch (e) { toast(masterErr(e), 'err'); }
}
async function masterSignOut() {
  if (!(await ask('Logout of all devices?', 'Your account will be signed out on every phone and computer.', 'Logout of all devices', true))) return;
  if (Object.keys(S.dirty).length && !(await ask('Unsaved changes', 'You have unsaved attendance changes that will be lost.', 'Logout anyway', true))) return;
  if (!navigator.onLine) return toast('Connect to the internet to log out of all devices.', 'err');
  const t = M.token; if (t) { try { await sb.rpc('master_lock', { p_token: t }); } catch (e) { /* ignore */ } }
  const { error } = await sb.auth.signOut({ scope: 'global' });
  if (error) { toast(errMsg(error), 'err'); return; }
  if (!S.user) return;   // onAuthStateChange already cleaned up
  onSignedOut();
}
function masterCredsModal(u) {
  openModal(`<h3>Change email / password</h3><p class="muted">${esc(u.email)}</p>
  <form id="mf" novalidate>
    <label>Email<input name="email" type="email" maxlength="120" required value="${esc(u.email)}" autocomplete="off"></label>
    <label>New password<input name="pw" type="text" maxlength="72" placeholder="Leave empty to keep the current password" autocomplete="new-password"></label>
    <p class="muted" style="margin:0 0 8px">Works even while the account is frozen. A new email must be verified with a 6-digit code sent to it, and the account is signed out until then. A new password signs the account out on all devices.</p>
    <p class="err" id="mf-err"></p>
    <div class="row end"><button type="button" class="btn ghost" data-m="x">Cancel</button><button class="btn primary" type="submit">Save</button></div>
  </form>`);
  $('#modal-root').onclick = e => { if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal(); };
  $('#mf').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target); const err = $('#mf-err');
    const email = String(f.get('email')).trim().toLowerCase(), pw = String(f.get('pw'));
    const newEmail = email && email !== String(u.email || '').toLowerCase() ? email : '';
    if (newEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) return err.textContent = 'Enter a valid email address.';
    if (pw && pw.length < 6) return err.textContent = 'Password must be at least 6 characters.';
    if (!newEmail && !pw) return err.textContent = 'Change the email or type a new password.';
    const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    try { await mrpc('master_set_credentials', { p_uid: u.id, p_email: newEmail, p_password: pw }); closeModal(); toast('Login details updated'); await masterLoad(); }
    catch (x) { err.textContent = masterErr(x); btn.disabled = false; }
  };
}
function masterStudentModal(st) {
  openModal(`<h3>${st ? 'Edit student' : 'Add student'}</h3><p class="muted">${esc(M.acct.user.email)}</p>
  <form id="mf" novalidate>
    <label>Full name<input name="name" maxlength="80" required value="${esc(st?.name)}" autocomplete="off"></label>
    <label>Father name<input name="father" maxlength="80" value="${esc(st?.father_name)}" autocomplete="off"></label>
    <label>${idOf(M.acct.settings).label}<input name="roll" maxlength="20" required value="${esc(st?.roll_no)}" placeholder="${idOf(M.acct.settings).ph}" autocomplete="off"></label>
    <label>Class / Section<input name="cls" maxlength="100" value="${esc(st?.class_name)}" autocomplete="off"></label>
    <p class="err" id="mf-err"></p>
    <div class="row end"><button type="button" class="btn ghost" data-m="x">Cancel</button><button class="btn primary" type="submit">${st ? 'Save changes' : 'Add student'}</button></div>
  </form>`);
  $('#modal-root').onclick = e => { if (e.target.closest('[data-m]') || e.target.classList.contains('overlay')) closeModal(); };
  $('#mf').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target); const err = $('#mf-err');
    const name = String(f.get('name')).trim().replace(/\s+/g, ' '), roll = String(f.get('roll')).trim(), father = String(f.get('father')).trim().replace(/\s+/g, ' '), cls = String(f.get('cls')).trim();
    if (name.length < 2 || name.length > 80) return err.textContent = 'Name must be 2–80 characters.';
    if (!roll || roll.length > 20) return err.textContent = `${idOf(M.acct.settings).label} is required (max 20 characters).`;
    const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    try {
      await mrpc('master_save_student', { p_uid: M.uid, p_id: st ? st.id : null, p_name: name, p_father: father, p_roll: roll, p_class: cls, p_active: st ? st.active : true });
      closeModal(); toast(st ? 'Student updated' : 'Student added'); await masterLoad();
    } catch (ex) { btn.disabled = false; err.textContent = masterErr(ex); }
  };
}
async function masterToggleStudent(id) {
  const st = M.acct.students.find(x => x.id === id); if (!st) return;
  const ok = await ask(st.active ? 'Remove student?' : 'Restore student?', `<b>${esc(st.name)}</b> (${idOf(M.acct.settings).short} ${esc(st.roll_no)}) will be ${st.active ? 'removed from the class list. Past attendance is kept.' : 'added back to the class list.'}`, st.active ? 'Remove' : 'Restore', st.active);
  if (!ok) return;
  try {
    await mrpc('master_save_student', { p_uid: M.uid, p_id: id, p_name: st.name, p_father: st.father_name, p_roll: st.roll_no, p_class: st.class_name, p_active: !st.active });
    toast(st.active ? 'Student removed' : 'Student restored'); await masterLoad();
  } catch (e) { toast(masterErr(e), 'err'); }
}
async function masterPurgeStudents(ids) {
  const list = ids.map(id => M.acct.students.find(x => x.id === id)).filter(s => s && !s.active);
  if (!list.length) return;
  const ok = await askTyped('Delete forever?', list.length === 1
    ? `<b>${esc(list[0].name)}</b> (${idOf(M.acct.settings).short} ${esc(list[0].roll_no)}) and <b>all of their attendance</b> will be erased from the database. <b>This cannot be undone.</b>`
    : `<b>${list.length}</b> removed students and <b>all of their attendance</b> will be erased from the database. <b>This cannot be undone.</b>`,
    list.length === 1 ? 'Delete forever' : `Delete ${list.length} forever`, 'delete forever');
  if (!ok) return;
  try { await mrpc('master_delete_students', { p_uid: M.uid, p_ids: list.map(s => s.id) }); toast(list.length === 1 ? 'Student deleted forever' : `${list.length} students deleted forever`); await masterLoad(); }
  catch (e) { toast(/master_delete_students/.test(e && e.message || '') ? 'Run migration_purge.sql in Supabase first.' : masterErr(e), 'err'); }
}
async function masterMark(sid, status) {
  if (!M.att) return;
  const cur = M.att.rows.find(r => r.student_id === sid); const next = cur && cur.status === status ? null : status;
  try {
    await mrpc('master_set_attendance', { p_uid: M.uid, p_student: sid, p_date: M.attDate, p_status: next });
    M.att.rows = M.att.rows.filter(r => r.student_id !== sid); if (next) M.att.rows.push({ student_id: sid, status: next });
    render();
  } catch (e) { toast(masterErr(e), 'err'); }
}
/* enter an account: the normal app, loaded with that account's data; every change goes through the master functions */
const emptySettings = () => ({ institution_name: 'My Institution', default_class: '', leave_counts_present: true, id_field: 'gr', off_days: null });
function loadViewAs(d) {
  S.students = (d.students || []).sort(byRoll); S.att = d.attendance || []; sortAtt();
  S.settings = { ...emptySettings(), ...(d.settings || {}) }; S.byDate = groupBy(S.att, r => r.date); S.loaded = true;
}
async function enterAccount(uid, email) {
  if (!navigator.onLine) return toast('Connect to the internet to enter an account.', 'err');
  try {
    const d = await mrpc('master_account_full', { p_uid: uid });
    if (!S.viewAs) S.stashOps = Q.ops;
    Q.ops = []; S.viewAs = { id: uid, email }; S.dirty = {}; F.stClass = ''; F.attClass = ''; F.attDate = today();
    loadViewAs(d); updateSync();
    toast('Inside ' + email);
    if (location.hash === '#/dashboard') render(); else location.hash = '#/dashboard';
  } catch (e) { toast(masterErr(e), 'err'); }
}
async function reloadAs() { if (S.viewAs) { loadViewAs(await mrpc('master_account_full', { p_uid: S.viewAs.id })); render(); } }
async function exitAccount(toMaster) {
  if (!S.viewAs) return;
  if (Object.keys(S.dirty).length && !(await ask('Leave this account?', 'You have unsaved attendance changes that will be lost.', 'Leave', true))) return;
  S.viewAs = null; S.dirty = {}; Q.ops = S.stashOps || []; S.stashOps = []; S.loaded = false; render();
  try { await loadAll(); } catch (e) { console.error(e); toast(errMsg(e), 'err'); S.loaded = true; }
  if (toMaster && M.token) { if (location.hash === '#/master') render(); else location.hash = '#/master'; } else if (location.hash === '#/dashboard') render(); else location.hash = '#/dashboard';
}
function viewBanner() {
  if (!S.viewAs) return '';
  return `<div class="card" style="margin-bottom:16px;border-color:var(--amber);display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between"><div>${icon('shield')} <b>Inside account:</b> ${esc(S.viewAs.email)}<br><small>Everything you change here is saved to this account and logged as Master.</small></div><div class="row"><button class="btn sm" data-action="exit-account" data-to="master">${icon('chevL')}Back to Admin Control Panel</button><button class="btn sm primary" data-action="exit-account">Exit to my account</button></div></div>`;
}
async function sendAs(op) {
  const uid = S.viewAs.id, save = (s, patch) => mrpc('master_save_student', { p_uid: uid, p_id: s.id, p_name: patch.name ?? s.name, p_father: patch.father_name ?? s.father_name, p_roll: patch.roll_no ?? s.roll_no, p_class: patch.class_name ?? s.class_name, p_active: patch.active ?? s.active });
  switch (op.t) {
    case 'students_add': for (const r of op.rows) await mrpc('master_save_student', { p_uid: uid, p_id: null, p_name: r.name, p_father: r.father_name || '', p_roll: r.roll_no, p_class: r.class_name || '' }); break;
    case 'student_patch': { const s = studentById(op.id); if (s) await save(s, op.patch); break; }
    case 'students_update_many': for (const it of op.items) { const s = studentById(it.id); if (s) await save(s, it.patch); } break;
    case 'students_patch_many': for (const id of op.ids) { const s = studentById(id); if (s) await save(s, op.patch); } break;
    case 'students_delete_many': await mrpc('master_delete_students', { p_uid: uid, p_ids: op.ids }); break;
    case 'att_save': await mrpc('master_save_attendance_day', { p_uid: uid, p_date: op.date, p_rows: op.up.map(r => ({ student_id: r.student_id, status: r.status })), p_del: op.del }); break;
    case 'att_del_day': await mrpc('master_delete_day', { p_uid: uid, p_date: op.date }); break;
    case 'settings': { const r = { ...S.settings, ...op.row }; await mrpc('master_save_settings', { p_uid: uid, p_inst: r.institution_name, p_class: r.default_class || '', p_leave: r.leave_counts_present !== false, p_id_field: r.id_field || 'gr', p_off: r.off_days || null }); break; }
  }
}
async function commitAs(op, msg) {
  if (!navigator.onLine) return toast('Connect to the internet to change another account.', 'err');
  try { await sendAs(op); toast(msg); }
  catch (e) { toast(masterErr(e), 'err'); }
  try { await reloadAs(); } catch (e) { console.error(e); }
}
function masterSetDate(d) { if (!d) return; M.attDate = d; M.att = null; masterLoad(); }

const mSkel = () => '<div class="card skel tall"></div>';
const mChip = a => (a.frozen ? `<span class="chip a">${icon('snow')}Frozen</span>` : '<span class="chip p">Active</span>') + (a.email_confirmed_at === null ? ' <span class="chip l">Email not verified</span>' : '');
const mFreezeBtn = (a, me) => me ? '' : `<button class="mb tool ${a.frozen ? 'ok' : 'ice'}" data-action="m-freeze" data-id="${a.id}" data-f="${a.frozen ? '0' : '1'}" title="${a.frozen ? 'Unfreeze this account' : 'Freeze this account'}">${icon(a.frozen ? 'unlock' : 'snow')}<span>${a.frozen ? 'Unfreeze' : 'Freeze'}</span></button>`;
const dtd = iso => iso ? new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const dts = iso => iso ? new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never';
const mHead = (a, me) => `<div class="m-top"><div class="m-av ${a.frozen ? 'off' : 'on'}">${avatar(a.email || '?')}<i></i></div><div class="m-id"><b>${esc(a.email)}</b><small>${esc(a.institution || 'No institution yet')}</small><div class="m-chips">${mChip(a)}${me ? ' <span class="pill removed">You</span>' : ''}</div></div></div>`;
/* one action block for every account: 2 main buttons, then small tool buttons (rarely used) and an icon-only delete */
const mActions = (a, me, n, detail) => `<div class="m-act">
  <div class="m-main">${me ? '' : `<button class="mb pri" data-action="m-enter" data-id="${a.id}" data-email="${esc(a.email)}">${icon('unlock')}<span>Enter account</span>${icon('chevR')}</button>`}${mSessBtn(a.id, n)}</div>
  ${me ? '' : `<div class="m-tools"><div class="m-grp">
    <button class="mb tool" data-action="m-creds" data-id="${a.id}" title="Change email / password">${icon('key')}<span>Login</span></button>
    <button class="mb tool" data-action="m-logout" data-id="${a.id}" title="Logout of all devices">${icon('logout')}<span>Sign out</span></button>
    ${detail && a.email_confirmed_at === null ? `<button class="mb tool ok" data-action="m-verify" data-id="${a.id}" title="Mark email verified">${icon('check')}<span>Verify</span></button>` : ''}
    ${mFreezeBtn(a, me)}</div>
    <button class="mb tool del" data-action="m-delete" data-id="${a.id}" title="Delete account" aria-label="Delete account">${icon('trash')}</button></div>`}</div>`;
function mLogTable(rows, withWho) {
  if (!rows) return M.loading ? mSkel() : empty('Could not load activity.', 'history');
  if (!rows.length) return empty('No activity recorded yet.', 'history');
  return `<div class="table-wrap"><table class="mt"><thead><tr><th>When</th>${withWho ? '<th>Account</th>' : ''}<th>Action</th><th>Details</th></tr></thead><tbody>${rows.map(r => `<tr>
    <td style="white-space:nowrap"><small>${dt(r.created_at)}</small></td>
    ${withWho ? `<td class="full">${r.email ? esc(r.email) : '<small>(deleted account)</small>'}</td>` : ''}
    <td style="white-space:nowrap"><span class="chip ${r.action === 'account_frozen' ? 'a' : r.action === 'account_unfrozen' ? 'p' : ''}">${esc(MACT[r.action] || r.action)}</span>${r.by_master ? ' <span class="pill removed">Master</span>' : ''}</td>
    <td class="full">${esc(r.detail)}</td></tr>`).join('')}</tbody></table></div>`;
}
function vMasterLock() {
  return `<div class="m-lock"><div class="m-lock-ic">${icon('lock')}</div><h2>Admin Control Panel</h2>
    <p class="muted">Locked. Enter the admin password to manage all accounts.</p>
    <form id="mc-form"><label>Admin password<input type="password" name="mpw" autocomplete="off" required placeholder="••••••••"></label>
    <button class="btn primary block" type="submit">${icon('unlock')}Unlock</button></form></div>`;
}
function vMaster() {
  if (!M.token) return vMasterLock();
  const head = `<div class="m-hero"><div class="m-hero-ic">${icon('master')}</div><div class="m-hero-t"><h2>Admin Control Panel</h2><p>Every account in one place: freeze, monitor and change anything.</p></div>
    <div class="m-hero-tools"><button class="mb icon" data-action="m-refresh" title="Refresh" aria-label="Refresh">${icon('restore')}</button><button class="mb icon" data-action="master-logout-all" title="Logout of all devices (your own account)" aria-label="Logout of all devices">${icon('logout')}</button><button class="mb tool lockb" data-action="master-lock" title="Lock the panel">${icon('lock')}<span>Lock</span></button></div></div>`;
  return head + (M.uid ? vMasterAccount() : vMasterHome());
}
function vMasterHome() {
  const tabs = `<div class="seg" style="margin-bottom:16px"><button data-action="m-tab" data-t="accounts" class="${M.tab === 'accounts' ? 'on' : ''}">Accounts</button><button data-action="m-tab" data-t="activity" class="${M.tab === 'activity' ? 'on' : ''}">All activity</button></div>`;
  if (!M.accounts) return tabs + (M.loading ? mSkel() : empty('Could not load accounts. Press Refresh.', 'students'));
  const acc = M.accounts, frozenN = acc.filter(a => a.frozen).length;
  const sum = `<div class="m-stats"><div class="m-stat"><span class="si">${icon('students')}</span><div><b>${acc.length}</b><small>Account${acc.length === 1 ? '' : 's'}</small></div></div><div class="m-stat p"><span class="si">${icon('check')}</span><div><b>${acc.length - frozenN}</b><small>Active</small></div></div><div class="m-stat a"><span class="si">${icon('snow')}</span><div><b>${frozenN}</b><small>Frozen</small></div></div></div>`;
  if (M.tab === 'activity') {
    return tabs + sum + `<div class="card flush"><div class="toolbar"><select id="m-log-acct"><option value="">All accounts</option>${acc.map(a => `<option value="${a.id}" ${a.id === M.logUid ? 'selected' : ''}>${esc(a.email)}</option>`).join('')}</select><span class="muted">Latest 200 events, newest first.</span></div>${mLogTable(M.log, true)}</div>`;
  }
  const q = F.mSearch.trim().toLowerCase();
  const list = acc.filter(a => !q || String(a.email || '').toLowerCase().includes(q) || String(a.institution || '').toLowerCase().includes(q));
  const cards = list.map(a => {
    const me = S.user && a.id === S.user.id, n = a.session_access ? (a.session_emails || []).length : 0;
    return `<article class="m-card ${a.frozen ? 'frozen' : ''}">
      ${mHead(a, me)}
      <div class="m-meta">
        <div><i>${icon('students')}</i><span><small>Students</small><b>${a.students}</b></span></div>
        <div><i>${icon('reports')}</i><span><small>Records</small><b>${a.records}</b></span></div>
        <div><i>${icon('calendar')}</i><span><small>Joined</small><b>${dtd(a.created_at)}</b></span></div>
        <div><i>${icon('history')}</i><span><small>Last sign-in</small><b>${dts(a.last_sign_in_at)}</b></span></div></div>
      ${mActions(a, me, n)}</article>`;
  }).join('');
  return tabs + sum + `<div class="m-search">${icon('search')}<input id="m-search" placeholder="Search by email or institution" value="${esc(F.mSearch)}" autocomplete="off"></div>
    ${list.length ? `<div class="m-grid">${cards}</div>` : empty('No accounts match.', 'students')}`;
}
function vMasterAccount() {
  const back = `<p style="margin:0 0 14px"><button class="btn sm" data-action="m-back">${icon('chevL')}All accounts</button></p>`;
  if (!M.acct) return back + (M.loading ? mSkel() : empty('Could not load this account.', 'students'));
  const u = M.acct.user, me = S.user && u.id === S.user.id;
  const sessRow = (M.accounts || []).find(x => x.id === u.id) || {}, sessOn = !!sessRow.session_access, sessN = (sessRow.session_emails || []).length;
  const head = `<div class="m-card" style="margin-bottom:16px">${mHead(u, me)}${mActions(u, me, sessOn ? sessN : 0, true)}</div>`;
  const tabs = `<div class="seg" style="margin-bottom:16px">${[['students', 'Students'], ['attendance', 'Attendance'], ['settings', 'Settings'], ['activity', 'Activity']].map(([k, l]) => `<button data-action="m-sub" data-t="${k}" class="${M.sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  let body = '';
  if (M.sub === 'students') {
    const sts = [...M.acct.students].sort((a, b) => (b.active - a.active) || byRoll(a, b));
    body = `<div class="card flush"><div class="toolbar"><h3>${sts.filter(s => s.active).length} active · ${sts.filter(s => !s.active).length} removed</h3><div class="spacer" style="flex:1"></div>${sts.some(s => !s.active) ? `<button class="btn sm danger" data-action="m-purge-removed">${icon('trash')}Delete all removed forever</button>` : ''}<button class="btn primary sm" data-action="m-add-student">${icon('plus')}Add student</button></div>
      ${sts.length ? `<div class="table-wrap"><table class="mt"><thead><tr><th>${idOf(M.acct.settings).short}</th><th>Student</th><th>Class</th><th>Status</th><th></th></tr></thead><tbody>${sts.map(s => `<tr><td data-l="${idOf(M.acct.settings).short}">${esc(s.roll_no)}</td>
        <td class="full"><div class="who">${avatar(s.name)}<div><b>${esc(s.name)}</b><small>${s.father_name ? 'S/O ' + esc(s.father_name) : '—'}</small></div></div></td><td data-l="Class">${esc(s.class_name) || '—'}</td>
        <td>${s.active ? '<span class="chip p">Active</span>' : '<span class="chip">Removed</span>'}</td>
        <td class="actions full"><button class="btn sm" data-action="m-edit-student" data-id="${s.id}">${icon('edit')}Edit</button> <button class="btn sm ${s.active ? 'warn' : ''}" data-action="m-toggle-student" data-id="${s.id}">${icon(s.active ? 'trash' : 'restore')}${s.active ? 'Remove' : 'Restore'}</button>${s.active ? '' : ` <button class="btn sm danger" data-action="m-purge-student" data-id="${s.id}">${icon('trash')}Delete forever</button>`}</td></tr>`).join('')}</tbody></table></div>` : empty('This account has no students yet.')}</div>`;
  } else if (M.sub === 'attendance') {
    const act = M.acct.students.filter(s => s.active).sort(byRoll);
    const map = new Map((M.att ? M.att.rows : []).map(r => [r.student_id, r.status]));
    const rows = M.att ? (act.length ? act.map(s => { const cur = map.get(s.id) || null;
      return `<div class="att-row st-${cur || 'none'}"><div class="who">${avatar(s.name)}<div><b>${esc(s.name)}</b><small>${idOf(M.acct.settings).short} ${esc(s.roll_no)}${s.class_name ? ' · ' + esc(s.class_name) : ''}</small></div></div>
        <div class="seg status">${['present', 'leave', 'absent'].map(k => `<button data-action="m-mark" data-id="${s.id}" data-status="${k}" class="${k} ${cur === k ? 'on' : ''}">${icon({ present: 'check', leave: 'calendar', absent: 'x' }[k])}<span>${cap(k)}</span></button>`).join('')}</div></div>`; }).join('') : empty('No active students in this account.')) : mSkel();
    body = `<div class="card flush"><div class="toolbar"><div class="date-nav"><button class="icon-btn" data-action="m-date-prev" aria-label="Previous day">${icon('chevL')}</button><input type="date" id="m-att-date" value="${M.attDate}"><button class="icon-btn" data-action="m-date-next" aria-label="Next day">${icon('chevR')}</button></div><span class="muted">Tap a status to save it instantly; tap it again to clear.</span></div>${rows}</div>`;
  } else if (M.sub === 'settings') {
    const st = M.acct.settings || { institution_name: 'My Institution', default_class: '', leave_counts_present: true, id_field: 'gr' };
    body = `<div class="card" style="max-width:520px"><h3 style="margin-bottom:14px">Account settings</h3><form id="m-set-form">
      <label>Institution / class name<input name="inst" maxlength="120" value="${esc(st.institution_name)}" required></label>
      <label>Default class for new students<input name="cls" maxlength="40" value="${esc(st.default_class)}" placeholder="optional"></label>
      ${idSelect(st.id_field)}
      <label class="check"><input type="checkbox" name="leave" ${st.leave_counts_present ? 'checked' : ''}> Count “Leave” as attended in attendance %</label>
      <button class="btn primary" type="submit">Save settings</button></form></div>`;
  } else {
    body = `<div class="card flush">${mLogTable(M.log, false)}</div>`;
  }
  return back + head + tabs + body;
}

/* ------------------------------------------------------------ frozen accounts */
async function checkFrozen(ms = 2500) {
  if (isLocal()) return false;
  if (!navigator.onLine || !sb || !S.user) return false;
  try {
    const { data, error } = await tmo(sb.from('account_status').select('frozen').eq('user_id', S.user.id).maybeSingle(), ms);
    if (error) return false;
    const fz = !!(data && data.frozen);
    if (fz) Offline.set('frozen:' + S.user.id, '1'); else Offline.del('frozen:' + S.user.id);
    return fz;
  } catch (e) { return !!(S.user && await Offline.get('frozen:' + S.user.id)); }   // slow / no connection: use the last known state
}
function showFrozen() {
  S.frozen = true; S.viewAs = null; masterReset(); closeModal();
  // nothing may stay on this device: no data, no graphs, no waiting changes
  clearTimeout(S.refreshTimer); destroyCharts(); try { window.Scene3D && Scene3D.dial.detach(); } catch (e) { /* ignore */ }
  S.students = []; S.att = []; S.byDate = new Map(); S.dirty = {}; S.stashOps = []; Q.ops = [];
  if (S.user) { Offline.set('frozen:' + S.user.id, '1'); Offline.del('snap:' + S.user.id); Offline.del('queue:' + S.user.id); }
  if (S.channel) { sb.removeChannel(S.channel); S.channel = null; }
  showOnly('auth');
  $('#auth').innerHTML = `<div class="auth-card setup"><div class="brand"><span class="logo"><img src="icons/logo.png" alt="Logo"></span><div><b>Attendance Management System</b><small>Account frozen</small></div></div>
  <div class="empty"><div class="empty-ic">${icon('lock')}</div><div><h3>This account is frozen</h3><p class="muted">Access to this account has been paused by the administrator. Your data is safe. Contact the administrator to get it unfrozen.</p></div></div>
  <button class="btn warn block" id="fz-out">${icon('logout')}Sign out</button></div>`;
  $('#fz-out').onclick = () => userSignOut();
  clearInterval(S.fzTimer);
  S.fzTimer = setInterval(async () => {
    if (!S.frozen || !S.user) { clearInterval(S.fzTimer); return; }
    if (!navigator.onLine || await checkFrozen()) return;   // offline = cannot know, stay frozen
    clearInterval(S.fzTimer); S.frozen = false;
    const u = S.user; S.user = null; onSignedIn(u);   // unfrozen: open the app again
  }, 8000);
}

/* ------------------------------------------------------------------ render */
function render() {
  if (!S.user || S.frozen) return;
  const ae = document.activeElement; const fid = ae && ae.id; const ss = ae && ae.selectionStart; const y = window.scrollY;
  destroyCharts(); chartDefaults(); S.post = [];
  const mainEl = $('#main');
  $('#page-title').textContent = TITLES[S.view];
  $('#brand-inst').textContent = S.settings.institution_name || 'Student Management';
  $('#nav').innerHTML = [...VIEWS.filter(v => v !== 'settings'), ...(isLocal() ? [] : ['master']), 'settings'].map(v => `<a href="#/${v}" class="${v === S.view ? 'on' : ''}">${icon(v)}<span>${TITLES[v]}</span></a>`).join('');
  $('#bnav').innerHTML = ['dashboard', 'students', 'attendance', 'reports', 'analytics'].map(v => `<a href="#/${v}" class="${v === S.view ? 'on' : ''}">${icon(v)}<span>${v === 'analytics' ? 'Analytics' : TITLES[v]}</span></a>`).join('') + `<button data-global="menu">${icon('menu')}<span>More</span></button>`;
  if (!S.loaded) { mainEl.innerHTML = '<div class="grid stats">' + '<div class="card skel"></div>'.repeat(6) + '</div><div class="card skel tall"></div>'; return; }
  mainEl.innerHTML = viewBanner() + ({ dashboard: vDash, students: vStudents, attendance: vAttendance, history: vHistory, reports: vReports, analytics: vAnalytics, settings: vSettings, master: vMaster })[S.view]();
  updateSync();
  if (isLocal()) { const pw = $('#pw-form'); if (pw) pw.remove(); }
  if (S.view !== 'dashboard' && window.Scene3D) Scene3D.dial.detach();
  S.post.forEach(fn => fn());
  window.scrollTo(0, y);
  if (fid) { const n = document.getElementById(fid); if (n) { n.focus(); try { n.setSelectionRange(ss, ss); } catch (e) { /* not text input */ } } }
}
function route() {
  const v = location.hash.replace(/^#\/?/, '') || 'dashboard';
  S.view = VIEWS.includes(v) || (v === 'master' && !isLocal()) ? v : 'dashboard';
  closeSidebar(); render();
  if (S.view === 'master' && M.token) masterLoad();   // locked: the page itself shows the password box
}
const closeSidebar = () => { $('#sidebar').classList.remove('open'); $('#scrim').classList.remove('open'); };

/* --------------------------------------------------------------------- PDFs */
const PDF = { p: [[209, 250, 229], [4, 120, 87]], a: [[254, 226, 226], [185, 28, 28]], l: [[219, 234, 254], [29, 78, 216]], b: [[219, 234, 254], [29, 78, 216]], n: [[241, 245, 249], [51, 65, 85]] };
const PDF_TOP = 20;                       // where content starts on pages 2, 3, ...
const PDF_NAVY = [10, 18, 40], PDF_INK = [30, 41, 59], PDF_MUTE = [100, 116, 139], PDF_LINE = [226, 232, 240];
const PDF_GREEN = [47, 214, 154], PDF_BLUE = [90, 169, 255], PDF_RED = [251, 95, 130];
/* logo is read once in the background so the PDF can show it (PDF stays plain if it is not ready) */
let PDF_LOGO = null;
try { const im = new Image(); im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 200; c.getContext('2d').drawImage(im, 0, 0, 200, 200); PDF_LOGO = c.toDataURL('image/png'); } catch (e) { /* ignore */ } }; im.src = 'icons/logo.png'; } catch (e) { /* ignore */ }
/* colour of a percentage – same bands as the student-wise chart */
const pdfBand = n => n >= 70 ? { t: [4, 120, 87], bar: [47, 214, 154] } : n >= 50 ? { t: [161, 98, 7], bar: [250, 204, 21] } : n >= 40 ? { t: [194, 65, 12], bar: [251, 146, 60] } : { t: [185, 28, 28], bar: [251, 95, 130] };

function pdfDoc(title, sub) {
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const gs = o => new doc.GState({ opacity: o });
  /* header band with soft decorative circles */
  doc.setFillColor(...PDF_NAVY); doc.rect(0, 0, w, 42, 'F');
  doc.setGState(gs(0.16)); doc.setFillColor(37, 99, 235); doc.circle(w - 14, 2, 30, 'F');
  doc.setGState(gs(0.11)); doc.setFillColor(90, 169, 255); doc.circle(w - 64, 30, 10, 'F'); doc.circle(w - 46, 9, 5, 'F');
  doc.setGState(gs(1));
  doc.setFillColor(37, 99, 235); doc.rect(0, 42, w, 1.6, 'F');
  doc.setFillColor(34, 211, 238); doc.rect(0, 42, 42, 1.6, 'F');
  let tx = 14;
  if (PDF_LOGO) { doc.setFillColor(255, 255, 255); doc.roundedRect(14, 9, 24, 24, 5, 5, 'F'); try { doc.addImage(PDF_LOGO, 'PNG', 15.2, 10.2, 21.6, 21.6); } catch (e) { /* ignore */ } tx = 44; }
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text(String(S.settings.institution_name || 'Institution'), tx, 18, { maxWidth: w - tx - 62 });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(186, 220, 255); doc.text(title, tx, 25.5);
  /* period / filter pill */
  doc.setFontSize(8.5);
  const maxW = w - tx - 62; let line = doc.splitTextToSize(String(sub || ''), maxW); if (line.length > 1) line = [String(line[0]).replace(/\s+$/, '') + '…']; line = String(line[0] || '');
  const pw = Math.min(maxW, doc.getTextWidth(line) + 8);
  doc.setGState(gs(0.16)); doc.setFillColor(255, 255, 255); doc.roundedRect(tx, 29.5, pw, 7, 3.5, 3.5, 'F'); doc.setGState(gs(1));
  doc.setTextColor(255, 255, 255); doc.text(line, tx + 4, 34.2);
  /* report date on the right */
  const now = new Date();
  doc.setFontSize(6.5); doc.setTextColor(150, 190, 240); doc.text('REPORT DATE', w - 14, 29, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(255, 255, 255);
  doc.text(now.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }), w - 14, 34.5, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(186, 220, 255);
  doc.text(now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }), w - 14, 39, { align: 'right' });
  doc.setTextColor(...PDF_INK);
  return doc;
}
function pdfFinish(doc, title, file, mode, headAll) {
  const n = doc.getNumberOfPages();
  const inst = String(S.settings.institution_name || '');
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
    if (i > 1 || headAll) { /* slim running header (also on page 1 when there is no big cover) */
      doc.setFillColor(...PDF_NAVY); doc.rect(0, 0, w, 11, 'F'); doc.setFillColor(37, 99, 235); doc.rect(0, 11, w, 0.8, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(255, 255, 255); doc.text(inst, 14, 7, { maxWidth: 110 });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(186, 220, 255); doc.text(title, w - 14, 7, { align: 'right' });
    }
    doc.setDrawColor(...PDF_LINE); doc.setLineWidth(0.3); doc.line(14, h - 13, w - 14, h - 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...PDF_MUTE);
    doc.text(`${inst}  ·  ${title}`, 14, h - 7.6, { maxWidth: 130 });
    doc.setFillColor(219, 234, 254); doc.roundedRect(w - 14 - 22, h - 11.6, 22, 6.2, 3.1, 3.1, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(29, 78, 216);
    doc.text(`Page ${i} / ${n}`, w - 14 - 11, h - 7.4, { align: 'center' });
  }
  if (mode === 'print') return pdfPrint(doc, file);
  doc.save(file);
}
/* Print = the very same PDF as the Complete Class Report, opened for printing (so print looks exactly like the report) */
function pdfPrint(doc, file) {
  const url = URL.createObjectURL(doc.output('blob'));
  const touch = matchMedia('(hover:none)').matches || innerWidth < 900;
  if (!touch) {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    fr.onload = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } setTimeout(() => { fr.remove(); URL.revokeObjectURL(url); }, 120000); };
    fr.src = url; document.body.appendChild(fr); return;
  }
  if (!window.open(url, '_blank')) doc.save(file);   // phones: the PDF opens in the viewer, whose menu has Print
}
/* white rounded card with a soft shadow (optionally with a small title) */
function pdfCard(doc, x, y, w, h, title) {
  doc.setFillColor(234, 237, 246); doc.roundedRect(x + 0.5, y + 0.8, w, h, 3, 3, 'F');
  doc.setFillColor(255, 255, 255); doc.setDrawColor(...PDF_LINE); doc.setLineWidth(0.25); doc.roundedRect(x, y, w, h, 3, 3, 'FD');
  if (title) { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(14, 24, 64); doc.text(title, x + 4, y + 6.4); doc.setFont('helvetica', 'normal'); doc.setTextColor(...PDF_INK); }
}
function pdfKpis(doc, y, items) {
  const w = doc.internal.pageSize.getWidth(); const gap = 3.5; const bw = (w - 28 - gap * (items.length - 1)) / items.length;
  items.forEach((it, i) => {
    const x = 14 + i * (bw + gap); const [bg, fg] = PDF[it.c];
    pdfCard(doc, x, y, bw, 21);
    doc.setFillColor(...fg); doc.roundedRect(x, y + 3, 1.8, 15, 0.9, 0.9, 'F');
    doc.setFillColor(...bg); doc.circle(x + bw - 5.2, y + 5.2, 2.2, 'F');
    doc.setTextColor(...fg); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(String(it.v), x + bw / 2 + 0.8, y + 11.2, { align: 'center' });
    doc.setTextColor(...PDF_MUTE); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.text(it.l.toUpperCase(), x + bw / 2 + 0.8, y + 17, { align: 'center' });
  });
  doc.setTextColor(...PDF_INK); doc.setFont('helvetica', 'normal');
  return y + 27;
}
/* one bar split into present / leave / absent */
function pdfSplit(doc, y, t) {
  if (!t.total) return y;
  const x = 14, W = 182;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...PDF_MUTE); doc.text('ATTENDANCE BREAKDOWN', x, y + 1.5);
  const by = y + 4.2;
  doc.setFillColor(...PDF_LINE); doc.roundedRect(x, by, W, 5, 2.5, 2.5, 'F');
  const segs = [['Present', t.present, PDF_GREEN], ['Leave', t.leave, PDF_BLUE], ['Absent', t.absent, PDF_RED]];
  let cum = 0; const cums = segs.map(s => (cum += s[1]));
  for (let k = segs.length - 1; k >= 0; k--) { if (!segs[k][1]) continue; const sw = W * cums[k] / t.total; doc.setFillColor(...segs[k][2]); doc.roundedRect(x, by, Math.max(sw, 5), 5, 2.5, 2.5, 'F'); }
  doc.setFontSize(7.5);
  segs.forEach(([n, v, c], i) => {
    const lx = x + i * 52;
    doc.setFillColor(...c); doc.circle(lx + 1.4, by + 9.4, 1.4, 'F');
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...PDF_INK); doc.text(n, lx + 4.6, by + 10.4);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...PDF_MUTE); doc.text(`${v} day${v === 1 ? '' : 's'} · ${Math.round(v / t.total * 1000) / 10}%`, lx + 4.6 + doc.getTextWidth(n) + 2, by + 10.4);
  });
  doc.setTextColor(...PDF_INK);
  return y + 20;
}
/* two cards side by side: best attendance / needs attention */
function pdfHighlights(doc, y, list) {
  const top = list.filter(x => x.t.total).sort(starCmp).slice(0, 6);
  if (top.length < 2) return y;
  const rowsPer = Math.ceil(top.length / 2), H = 14 + rowsPer * 7;
  if (y + H > 276) { doc.addPage(); y = PDF_TOP; }
  const medal = [[245, 158, 11], [148, 163, 184], [217, 119, 6]];
  pdfCard(doc, 14, y, 182, H);
  doc.setFillColor(4, 120, 87); doc.roundedRect(14, y + 3, 1.8, H - 6, 0.9, 0.9, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(4, 120, 87); doc.text('TOP ATTENDANCE', 19, y + 6.6);
  top.forEach((r, i) => {
    const col = i < rowsPer ? 0 : 1, x = 19 + col * 90, ry = y + 14 + (i - col * rowsPer) * 7; const p = presPct(r.t);
    doc.setFillColor(...(medal[i] || [37, 99, 235])); doc.circle(x + 3, ry - 1, 2.6, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.text(String(i + 1), x + 3, ry + 0.1, { align: 'center' });
    doc.setTextColor(...PDF_INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.8);
    doc.text(String(doc.splitTextToSize(String(r.s.name), 50)[0] || ''), x + 8, ry);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...pdfBand(p).t); doc.text(p + '%', x + 80, ry, { align: 'right' });
  });
  doc.setTextColor(...PDF_INK); doc.setFont('helvetica', 'normal');
  return y + H + 8;
}
function pdfHeading(doc, y, text) {
  if (y > 262) { doc.addPage(); y = PDF_TOP; }
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(37, 99, 235); doc.roundedRect(14, y - 4.4, 1.8, 6, 0.9, 0.9, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(14, 24, 64); doc.text(text, 19, y);
  const tw = doc.getTextWidth(text); doc.setDrawColor(...PDF_LINE); doc.setLineWidth(0.3); doc.line(19 + tw + 4, y - 1.4, w - 14, y - 1.4);
  doc.setTextColor(...PDF_INK); doc.setFont('helvetica', 'normal'); return y + 5;
}
/* chart pictures */
const pdfCenter = (big, sub) => ({ id: 'pdfc', afterDraw(ch) {
  const a = ch.chartArea; if (!a) return; const c = ch.ctx, x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2;
  c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#14133f'; c.font = '700 30px Helvetica, Arial, sans-serif'; c.fillText(big, x, y - 6);
  c.fillStyle = '#64748b'; c.font = '600 11px Helvetica, Arial, sans-serif'; c.fillText(sub, x, y + 17); c.restore();
} });
const pdfLegend = { position: 'bottom', labels: { color: '#334155', usePointStyle: true, pointStyle: 'circle', boxWidth: 8, padding: 14, font: { size: 11 } } };
function pdfDonut(t) {
  const c = doughnutCfg(['Present', 'Leave', 'Absent'], [t.present, t.leave, t.absent], [COL.p, COL.v, COL.a]);
  c.data.datasets[0].borderWidth = 3; c.data.datasets[0].borderColor = '#ffffff'; c.options.cutout = '68%'; c.options.plugins.legend = pdfLegend;
  c.plugins = [pdfCenter(t.total ? pctOf(t) + '%' : '—', 'attendance')];
  return chartImage(c, 400, 300);
}
function pdfDailyBars(daily) {
  const c = stackCfg(daily.map(x => short(x.key)), daily);
  c.data.datasets.forEach(d => { d.borderRadius = 3; d.maxBarThickness = 26; });
  c.options.scales = { x: { stacked: true, ticks: { color: '#334155', autoSkip: true, maxTicksLimit: 14, maxRotation: 0 }, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0, color: '#334155' }, grid: { color: '#e8ecf4' } } };
  c.options.plugins.legend = pdfLegend;
  return chartImage(c, 440, 240);
}
/* the two chart cards that sit side by side */
function pdfChartRow(doc, y, imgA, titleA, imgB, titleB) {
  const H = 66;
  if (y + H > 278) { doc.addPage(); y = PDF_TOP; }
  pdfCard(doc, 14, y, 72, H, titleA); doc.addImage(imgA, 'PNG', 17.5, y + 9.5, 65, 48.75);
  pdfCard(doc, 90, y, 106, H, titleB); doc.addImage(imgB, 'PNG', 93, y + 9.5, 100, 54.5);
  return y + H + 8;
}
const statusStyle = (data, col) => {
  if (data.section !== 'body' || data.column.index !== col) return;
  const v = String(data.cell.raw).toLowerCase();
  const m = { present: PDF.p, absent: PDF.a, leave: PDF.l }[v];
  if (m) { data.cell.styles.textColor = m[1]; data.cell.styles.fillColor = m[0]; data.cell.styles.fontStyle = 'bold'; data.cell.styles.halign = 'center'; }
};
const pctStyle = (data, col) => {
  if (data.section !== 'body' || data.column.index !== col) return;
  const n = parseFloat(data.cell.raw); if (isNaN(n)) return;
  data.cell.styles.textColor = pdfBand(n).t; data.cell.styles.fontStyle = 'bold'; data.cell.styles.halign = 'right';
};
/* small coloured bar inside the % cell */
const pctBar = (data, col) => {
  if (data.section !== 'body' || data.column.index !== col) return;
  const n = parseFloat(data.cell.raw); if (isNaN(n)) return;
  const c = data.cell, bw = c.width - 19, by = c.y + c.height / 2 - 1.1;
  data.doc.setFillColor(...PDF_LINE); data.doc.roundedRect(c.x + 2.5, by, bw, 2.2, 1.1, 1.1, 'F');
  if (n > 0) { data.doc.setFillColor(...pdfBand(n).bar); data.doc.roundedRect(c.x + 2.5, by, Math.max(2.2, bw * Math.min(100, n) / 100), 2.2, 1.1, 1.1, 'F'); }
};
const tableOpts = { theme: 'grid', showFoot: 'lastPage',
  styles: { fontSize: 8.5, cellPadding: 2.5, lineColor: [232, 236, 244], lineWidth: 0.1, textColor: PDF_INK, valign: 'middle' },
  headStyles: { fillColor: [18, 32, 72], textColor: 255, fontStyle: 'bold', fontSize: 8, cellPadding: 3 },
  alternateRowStyles: { fillColor: [247, 248, 252] }, margin: { top: PDF_TOP, left: 14, right: 14, bottom: 18 } };

/* date-wise register: GR, name, then one coloured P / A / L box per class day */
function pdfRegister(doc, d) {
  const dates = [...new Set(d.rows.map(r => r.date))].sort();
  const G = [47, 214, 154], R = [251, 95, 130], B = [90, 169, 255];   // same as the student-wise chart
  const mark = { present: ['P', G], absent: ['A', R], leave: ['L', B] };
  const PER = 22;
  for (let k = 0; k < dates.length; k += PER) {
    const days = dates.slice(k, k + PER);
    doc.addPage('a4', 'landscape');
    const y = pdfHeading(doc, PDF_TOP, `Attendance register · ${pretty(days[0])} – ${pretty(days[days.length - 1])}`);
    const n = days.length, cols = { 0: { cellWidth: 17, halign: 'center', fontStyle: 'bold' }, 1: { cellWidth: 44, halign: 'left', fontStyle: 'bold' } };
    days.forEach((x, i) => { cols[i + 2] = { cellWidth: 7.6 }; });
    [G, R, B].forEach((c, i) => { cols[n + 2 + i] = { cellWidth: 9, textColor: c, fontStyle: 'bold' }; });
    cols[n + 5] = { cellWidth: 13, fontStyle: 'bold' };
    doc.autoTable({ ...tableOpts, startY: y + 1, tableWidth: 'wrap',
      styles: { ...tableOpts.styles, fontSize: 7.5, cellPadding: 1.2, halign: 'center', overflow: 'ellipsize', minCellHeight: 6.4 },
      headStyles: { ...tableOpts.headStyles, fontSize: 7, cellPadding: 1, halign: 'center' },
      columnStyles: cols,
      head: [[idt().short, 'Name', ...days.map(x => `${x.slice(8, 10)}\n${x.slice(5, 7)}`), 'P', 'A', 'L', '%']],
      body: d.list.map(({ s, t, recs }) => {
        const by = new Map(recs.map(r => [r.date, r.status]));
        return [s.roll_no, s.name + (s.active ? '' : ' (removed)'), ...days.map(x => (mark[by.get(x)] || [''])[0]), t.present, t.absent, t.leave, t.total ? pctOf(t) + '%' : '-'];
      }),
      didParseCell: c => {
        if (c.section !== 'body') return;
        const i = c.column.index;
        if (i >= 2 && i < n + 2) { const m = Object.values(mark).find(v => v[0] === c.cell.raw); if (m) { c.cell.styles.fillColor = m[1]; c.cell.styles.textColor = 255; c.cell.styles.fontStyle = 'bold'; } }
        if (i === n + 5) { const p = parseFloat(c.cell.raw); if (!isNaN(p)) c.cell.styles.textColor = pdfBand(p).t; }
      } });
  }
}
/* Complete Class Report (and Print), all A4 landscape —
   1) cover with logo, class totals and top 6  2) date-wise attendance register  3) class positions with percentage */
const REP_C = [[37, 99, 235], [8, 145, 178], [5, 150, 105], [13, 116, 144], [30, 64, 175], [51, 65, 85]];
const REP_DARK = [18, 32, 72], REP_NAVY = [18, 32, 72];
const onC = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 160 ? REP_DARK : [255, 255, 255];   // readable text on a colour
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
/* students with exactly the same record share one position (1st, 1st, 3rd ...) */
function classRanks(studs) {
  const same = (a, b) => a.t.present === b.t.present && starPc(a.t) === starPc(b.t) && a.t.absent === b.t.absent;
  const out = [];
  studs.forEach((x, i) => out.push(i && same(x, studs[i - 1]) ? out[i - 1] : i + 1));
  return out;
}
const fitText = (doc, text, w) => { let s = String(text || ''); if (doc.getTextWidth(s) <= w) return s; while (s && doc.getTextWidth(s + '…') > w) s = s.slice(0, -1); return s + '…'; };
/* percentage colours, same bands as the app: green 70+, yellow 50–70, orange 40–50, red below 40 */
const repBand = p => p >= 70 ? { bar: [47, 214, 154], soft: [206, 241, 226], t: [4, 110, 76] } : p >= 50 ? { bar: [250, 204, 21], soft: [254, 243, 190], t: [146, 96, 4] } : p >= 40 ? { bar: [251, 146, 60], soft: [255, 228, 204], t: [184, 74, 6] } : { bar: [226, 45, 45], soft: [255, 218, 214], t: [190, 24, 24] };
/* thick rounded percentage line with a light shine */
function repBar(doc, x, y, w, h, p, noTrack) {
  const b = repBand(p);
  if (!noTrack) { doc.setFillColor(...b.soft); doc.roundedRect(x, y, w, h, h / 2, h / 2, 'F'); }
  if (p > 0) {
    const fw = Math.max(h, w * Math.min(100, p) / 100);
    doc.setFillColor(...b.bar); doc.roundedRect(x, y, fw, h, h / 2, h / 2, 'F');
    if (fw > h) { doc.setFillColor(...b.bar.map(v => Math.round(v + (255 - v) * 0.4))); doc.roundedRect(x + h / 2, y + h * 0.18, fw - h, h * 0.2, h * 0.1, h * 0.1, 'F'); }
  }
}
const repPaper = doc => { doc.setFillColor(240, 246, 255); doc.rect(0, 0, doc.internal.pageSize.getWidth(), doc.internal.pageSize.getHeight(), 'F'); };
/* blue → cyan presentation line */
function repLine(doc, x, y, w, h) {
  const n = 90, a = [37, 99, 235], b = [34, 211, 238];
  for (let i = 0; i < n; i++) { doc.setFillColor(...a.map((v, k) => Math.round(v + (b[k] - v) * i / (n - 1)))); doc.rect(x + w * i / n, y, w / n + 0.3, h, 'F'); }
}
function repLogo(doc, x, y, s) {
  doc.setFillColor(255, 255, 255); doc.roundedRect(x, y, s, s, s * 0.22, s * 0.22, 'F');
  if (PDF_LOGO) { try { doc.addImage(PDF_LOGO, 'PNG', x + s * 0.06, y + s * 0.06, s * 0.88, s * 0.88); return; } catch (e) { /* fall back to letter */ } }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(s * 1.5); doc.setTextColor(...REP_DARK);
  doc.text(String(S.settings.institution_name || 'A').trim().charAt(0).toUpperCase(), x + s / 2, y + s * 0.68, { align: 'center' });
}
function repCover(doc, d, studs, ranks) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  doc.setFillColor(10, 18, 40); doc.rect(0, 0, W, H, 'F');
  /* soft corner circles (solid colours, so they look the same in every PDF viewer) */
  doc.setFillColor(22, 32, 68); doc.circle(W - 8, 0, 62, 'F'); doc.setFillColor(32, 46, 92); doc.circle(W - 8, 0, 42, 'F'); doc.setFillColor(37, 99, 235); doc.circle(W - 8, 0, 23, 'F');
  repLine(doc, 0, 0, W, 3);
  repLogo(doc, 16, 14, 32);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(103, 204, 255);
  doc.text(fitText(doc, String(S.settings.institution_name || 'Institution').toUpperCase(), 190), 56, 21);
  doc.setFontSize(27); doc.setTextColor(255, 255, 255); doc.text('Complete Class Attendance Report', 56, 33);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11.5); doc.setTextColor(186, 220, 255);
  doc.text('Manage your class, live & effortlessly.', 56, 42);
  /* period pill */
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  const per = fitText(doc, `Period: ${pretty(d.a)} – ${pretty(d.b)}${repLabel() ? '  ·  ' + repLabel() : ''}`, 250);
  const pw = doc.getTextWidth(per) + 12;
  doc.setFillColor(37, 99, 235); doc.roundedRect(16, 52, pw, 8.5, 4.2, 4.2, 'F'); doc.setTextColor(255, 255, 255); doc.text(per, 22, 57.6);
  /* class totals */
  const O = d.overall;
  const k = [[d.list.length, 'STUDENTS'], [O.present, 'PRESENT'], [O.absent, 'ABSENT'], [O.leave, 'LEAVE'], [O.total ? pctOf(O) + '%' : '-', 'ATTENDANCE']];
  const kc = [[37, 99, 235], [6, 150, 105], [226, 45, 45], [14, 135, 225], [8, 140, 165]];
  const bw = (W - 32 - 4 * 5) / 5;
  k.forEach(([v, l], i) => {
    const x = 16 + i * (bw + 5);
    doc.setFillColor(...kc[i]); doc.roundedRect(x, 67, bw, 29, 4, 4, 'F');
    doc.setTextColor(...onC(kc[i])); doc.setFont('helvetica', 'bold'); doc.setFontSize(23); doc.text(String(v), x + bw / 2, 81.5, { align: 'center' });
    doc.setFontSize(8); doc.text(l, x + bw / 2, 90, { align: 'center' });
  });
  /* top six */
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(255, 255, 255); doc.text('TOP POSITIONS', 16, 108);
  repLine(doc, 16, 111, 34, 1.4);
  const cw = (W - 32 - 6) / 2;
  studs.filter(x => x.t.present).slice(0, 4).forEach((r, i) => {
    const x = 16 + (i % 2) * (cw + 6), y = 117 + Math.floor(i / 2) * 34, c = REP_C[i];
    doc.setFillColor(22, 32, 66); doc.setDrawColor(...c); doc.setLineWidth(0.7); doc.roundedRect(x, y, cw, 29, 4, 4, 'FD');
    doc.setFillColor(...c); doc.roundedRect(x + 3, y + 3, 23, 23, 3.5, 3.5, 'F');
    doc.setTextColor(...onC(c)); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(ordinal(ranks[i]), x + 14.5, y + 16.5, { align: 'center' });
    doc.setTextColor(255, 255, 255); doc.setFontSize(11.5); doc.text(fitText(doc, r.s.name, cw - 34), x + 30, y + 10.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(186, 198, 224);
    doc.text(fitText(doc, `${idt().short}: ${r.s.roll_no}${r.s.class_name ? '  ·  Class ' + r.s.class_name : ''}`, cw - 34), x + 30, y + 16.5);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(110, 232, 190);
    doc.text(`${pctOf(r.t)}%  ·  ${r.t.present} of ${r.t.total} days`, x + 30, y + 23.5);
  });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(150, 164, 196);
  doc.text(`Report date: ${new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}`, 16, H - 8);
  doc.text('Attendance Management System', W - 16, H - 8, { align: 'right' });
  repLine(doc, 0, H - 3, W, 3);
  doc.setTextColor(...PDF_INK);
}
function repHeading(doc, y, text) {
  const end = pdfHeading(doc, y, text);
  doc.setFillColor(37, 99, 235); doc.roundedRect(14, end - 9.4, 1.8, 6, 0.9, 0.9, 'F');
  return end;
}
/* one row per student: position, name, counts, bar */
function repRanking(doc, studs, ranks, d) {
  const PER = 18, W = doc.internal.pageSize.getWidth() - 28;
  const cols = [[14, 'POSITION'], [42, 'STUDENT'], [123, idt().short.toUpperCase()], [147, 'PRESENT'], [167, 'ABSENT'], [186, 'LEAVE'], [203, 'ATTENDANCE']];
  for (let k = 0; k < studs.length; k += PER) {
    doc.addPage('a4', 'landscape'); repPaper(doc);
    let y = repHeading(doc, 24, `Class positions · ${pretty(d.a)} – ${pretty(d.b)}`);
    doc.setFillColor(...REP_NAVY); doc.roundedRect(14, y, W, 8, 2, 2, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
    cols.forEach(([x, t]) => doc.text(t, x + 3, y + 5.3));
    y += 9.5;
    studs.slice(k, k + PER).forEach((r, j) => {
      const i = k + j, rank = ranks[i], top = rank <= 4 && r.t.present > 0, c = top ? REP_C[rank - 1] : [100, 116, 139], p = pctOf(r.t);
      const band = repBand(p);
      doc.setFillColor(...(top ? [219, 234, 254] : [255, 255, 255])); doc.roundedRect(14, y, W, 7.9, 1.6, 1.6, 'F');
      doc.setFillColor(...band.bar); doc.roundedRect(14, y, 1.8, 7.9, 0.9, 0.9, 'F');
      doc.setFillColor(...c); doc.roundedRect(17, y + 0.9, 18, 6.1, 3, 3, 'F');
      doc.setTextColor(...onC(c)); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(r.t.present ? ordinal(rank) : '-', 26, y + 5.2, { align: 'center' });
      doc.setTextColor(...PDF_INK); doc.setFontSize(9.5); doc.text(fitText(doc, r.s.name + (r.s.active ? '' : ' (removed)'), 76), 45, y + 5.3);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text(fitText(doc, r.s.roll_no, 21), 126, y + 5.3);
      doc.setFont('helvetica', 'bold');
      [[150, r.t.present, [4, 120, 87]], [170, r.t.absent, [185, 28, 28]], [189, r.t.leave, [29, 78, 216]]].forEach(([x, v, col]) => { doc.setTextColor(...col); doc.text(String(v), x, y + 5.3); });
      repBar(doc, 206, y + 1.7, W + 14 - 206 - 22, 4.5, p);
      doc.setFillColor(...band.bar); doc.roundedRect(14 + W - 19, y + 1, 17, 5.9, 2.9, 2.9, 'F');
      doc.setTextColor(...onC(band.bar)); doc.setFontSize(8.5); doc.text(p + '%', 14 + W - 10.5, y + 5.2, { align: 'center' });
      y += 8.6;
    });
  }
  doc.setTextColor(...PDF_INK); doc.setFont('helvetica', 'normal');
}
/* header with logo + line, footer with page number, on every page after the cover */
function repFrame(doc, title = 'Complete Class Attendance Report', from = 2) {
  const n = doc.getNumberOfPages(), inst = String(S.settings.institution_name || 'Institution');
  for (let i = from; i <= n; i++) {
    doc.setPage(i);
    const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
    doc.setFillColor(10, 18, 40); doc.rect(0, 0, w, 13.5, 'F'); repLine(doc, 0, 13.5, w, 1.3);
    repLogo(doc, 14, 2, 9.5);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(255, 255, 255); doc.text(fitText(doc, inst, 160), 27, 8.4);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(186, 220, 255); doc.text(title, w - 14, 8.4, { align: 'right' });
    repLine(doc, 14, h - 13, w - 28, 0.6);
    doc.setFontSize(7.5); doc.setTextColor(...PDF_MUTE); doc.text('Manage your class, live & effortlessly.', 14, h - 7.4);
    doc.setFillColor(219, 234, 254); doc.roundedRect(w - 36, h - 11, 22, 6.2, 3.1, 3.1, 'F');
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...REP_DARK); doc.text(`Page ${i} / ${n}`, w - 25, h - 6.8, { align: 'center' });
  }
}
/* register pages of the Complete Class Report: position, ID, name, one box per class day, totals */
function repRegister(doc, d, ranks, studs) {
  const dates = [...new Set(d.rows.map(r => r.date))].sort();
  const pos = new Map(studs.map((x, i) => [x.s.id, x.t.present ? ranks[i] : 0]));   // no present day = no position
  const MARK = { present: ['P', [16, 170, 112], [255, 255, 255]], absent: ['A', [226, 45, 45], [255, 255, 255]], leave: ['L', [14, 165, 233], [255, 255, 255]] };
  const PER = 31, W = doc.internal.pageSize.getWidth() - 28;
  for (let k = 0; k < dates.length; k += PER) {
    const days = dates.slice(k, k + PER), n = days.length;
    doc.addPage('a4', 'landscape'); repPaper(doc);
    const first = doc.getNumberOfPages();
    repHeading(doc, 23, `Attendance register · ${pretty(days[0])} – ${pretty(days[n - 1])}`);
    /* legend */
    let lx = 208; doc.setFillColor(240, 246, 255); doc.rect(lx - 3, 18, W + 14 - lx + 3, 7, 'F');
    [['present', 'Present'], ['absent', 'Absent'], ['leave', 'Leave']].forEach(([key, label]) => {
      const [ch, bg, fg] = MARK[key];
      doc.setFillColor(...bg); doc.roundedRect(lx, 19, 6, 5.4, 1.4, 1.4, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...fg); doc.text(ch, lx + 3, 22.9, { align: 'center' });
      doc.setTextColor(...PDF_INK); doc.text(label, lx + 8, 22.9); lx += 26;
    });
    /* columns always fill the full page width */
    const fixed = 11 + 14 + 3 * 7 + 26, dw = Math.min(8.4, (W - fixed - 44) / n), nameW = W - fixed - dw * n;
    const cols = { 0: { cellWidth: 11 }, 1: { cellWidth: 14, fontStyle: 'bold' }, 2: { cellWidth: nameW, halign: 'left', fontStyle: 'bold' } };
    days.forEach((x, i) => { cols[i + 3] = { cellWidth: dw }; });
    [[6, 122, 80], [196, 32, 24], [29, 98, 200]].forEach((c, i) => { cols[n + 3 + i] = { cellWidth: 7, textColor: c, fontStyle: 'bold' }; });
    cols[n + 6] = { cellWidth: 26, fontStyle: 'bold' };
    doc.autoTable({ ...tableOpts, startY: 27, tableWidth: 'wrap', margin: { top: 19, left: 14, right: 14, bottom: 17 },
      styles: { fontSize: 7.5, cellPadding: 1, halign: 'center', valign: 'middle', overflow: 'ellipsize', minCellHeight: 6.3, textColor: PDF_INK, lineColor: [255, 255, 255], lineWidth: 0.55 },
      headStyles: { fillColor: REP_NAVY, textColor: 255, fontStyle: 'bold', fontSize: 7, cellPadding: 1.1, halign: 'center', lineColor: [255, 255, 255], lineWidth: 0.55 },
      alternateRowStyles: { fillColor: [248, 251, 255] }, bodyStyles: { fillColor: [255, 255, 255] },
      willDrawPage: () => { if (doc.getNumberOfPages() !== first) repPaper(doc); },
      columnStyles: cols,
      head: [['Pos', idt().short, 'Name', ...days.map(x => `${x.slice(8, 10)}\n${x.slice(5, 7)}`), 'P', 'A', 'L', '%']],
      body: d.list.map(({ s, t, recs }) => {
        const by = new Map(recs.map(r => [r.date, r.status]));
        return [pos.get(s.id) ? ordinal(pos.get(s.id)) : '-', s.roll_no, s.name + (s.active ? '' : ' (removed)'), ...days.map(x => (MARK[by.get(x)] || [''])[0]), t.present, t.absent, t.leave, t.total ? pctOf(t) + '%' : '-'];
      }),
      didParseCell: c => {
        if (c.section === 'head') { if (c.column.index >= 3 && c.column.index < n + 3) c.cell.styles.fillColor = [34, 66, 118]; return; }
        const i = c.column.index, rank = parseInt(c.row.raw[0], 10);
        if (rank <= 4 && i < 3) c.cell.styles.fillColor = [219, 234, 254];
        if (rank <= 4 && i === 0) { c.cell.styles.fillColor = REP_C[rank - 1]; c.cell.styles.textColor = onC(REP_C[rank - 1]); c.cell.styles.fontStyle = 'bold'; }
        if (i >= 3 && i < n + 3) { const m = Object.values(MARK).find(v => v[0] === c.cell.raw); if (m) { c.cell.styles.fillColor = m[1]; c.cell.styles.textColor = m[2]; c.cell.styles.fontStyle = 'bold'; } }
        if (i === n + 6) c.cell.text = [''];          // drawn below: number + percentage line
        if (i === n + 6) { const p = parseFloat(c.cell.raw); if (!isNaN(p)) { const { soft: bg, t: fg } = repBand(p); c.cell.styles.fillColor = bg; c.cell.styles.textColor = fg; } }
      },
      didDrawCell: c => {
        if (c.section !== 'body' || c.column.index !== n + 6) return;
        const p = parseFloat(c.cell.raw); if (isNaN(p)) return;
        const { x, y, width, height } = c.cell;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...repBand(p).t); doc.text(p + '%', x + 11.5, y + height / 2 + 1, { align: 'right' });
        repBar(doc, x + 13, y + height / 2 - 1.6, width - 15, 3.2, p);
      } });
  }
}
function pdfLandscapeReport(d, title, mode) {
  const studs = d.list.filter(x => x.t.total).sort(starCmp);
  if (!studs.length) return toast('No attendance records in this period – nothing to export.', 'err');
  const ranks = studs.map((x, i) => i + 1);   // 1st, 2nd, 3rd ... without repeats
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  repCover(doc, d, studs, ranks);
  repRegister(doc, d, ranks, studs);
  repRanking(doc, studs, ranks, d);
  repFrame(doc);
  const file = `Attendance_Complete_Report_${d.a}_to_${d.b}.pdf`;
  if (mode === 'print') return pdfPrint(doc, file);
  doc.save(file);
  toast('PDF downloaded');
}
/* "Download PDF" report (A4 landscape): summary cards, top 4, and one table of all students */
function repSummary(d, mode, complete) {
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const W = 269, O = d.overall, title = 'Attendance Report';
  const studs = d.list.filter(x => x.t.total).sort(starCmp), ranks = studs.map((x, i) => i + 1);   // every student gets the next position: 1st, 2nd, 3rd ...
  const rows = studs.map((x, i) => ({ ...x, rank: x.t.present ? ranks[i] : 0 })).concat(d.list.filter(x => !x.t.total).map(x => ({ ...x, rank: 0 })));
  const days = new Set(d.rows.map(r => r.date)).size;
  const MEDAL = [{ c: [245, 158, 11], soft: [255, 247, 224] }, { c: [120, 137, 163], soft: [238, 242, 248] }, { c: [196, 106, 45], soft: [253, 239, 228] }, { c: [37, 99, 235], soft: [230, 238, 255] }];
  const medal = r => r.rank && r.rank <= 4 ? MEDAL[r.rank - 1] : null;
  const status = p => p >= 70 ? 'GOOD' : p >= 50 ? 'AVERAGE' : p >= 40 ? 'LOW' : 'CRITICAL';
  const bold = (size, col) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(size); doc.setTextColor(...col); };
  const plain = (size, col) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(size); doc.setTextColor(...col); };
  const card = (x, y, w, h) => { doc.setFillColor(222, 230, 244); doc.roundedRect(x + 0.5, y + 0.9, w, h, 3, 3, 'F'); doc.setFillColor(255, 255, 255); doc.roundedRect(x, y, w, h, 3, 3, 'F'); };
  const badge = (x, y, r, text, col, size) => { doc.setFillColor(...col); doc.circle(x, y, r, 'F'); bold(size, onC(col)); doc.text(text, x, y + size * 0.125, { align: 'center' }); };
  /* ring chart: present / leave / absent, drawn as thin slices */
  const ring = (cx, cy, r) => {
    const parts = [[O.present, [47, 214, 154]], [O.leave, [90, 169, 255]], [O.absent, [251, 95, 130]]];
    doc.setFillColor(226, 232, 240); doc.circle(cx, cy, r, 'F');
    let a = -Math.PI / 2;
    parts.forEach(([v, col]) => {
      if (!v || !O.total) return;
      const sweep = Math.PI * 2 * v / O.total, n = Math.max(1, Math.ceil(sweep / 0.06));
      doc.setFillColor(...col);
      for (let i = 0; i < n; i++) {
        const p = a + sweep * i / n, q = Math.min(a + sweep, a + sweep * (i + 1.25) / n);
        doc.triangle(cx, cy, cx + r * Math.cos(p), cy + r * Math.sin(p), cx + r * Math.cos(q), cy + r * Math.sin(q), 'F');
      }
      a += sweep;
    });
    doc.setFillColor(255, 255, 255); doc.circle(cx, cy, r * 0.68, 'F');
  };

  /* page 1: banner */
  repPaper(doc);
  doc.setFillColor(10, 18, 40); doc.rect(0, 0, 297, 41, 'F');
  doc.setFillColor(22, 32, 68); doc.circle(297, 0, 26, 'F'); doc.setFillColor(32, 46, 92); doc.circle(297, 0, 18, 'F'); doc.setFillColor(37, 99, 235); doc.circle(297, 0, 10, 'F');
  repLine(doc, 0, 41, 297, 1.8);
  repLogo(doc, 14, 7.5, 26);
  bold(10, [103, 204, 255]); doc.text(fitText(doc, String(S.settings.institution_name || 'Institution').toUpperCase(), 170), 46, 13.5);
  bold(23, [255, 255, 255]); doc.text(title, 46, 24);
  bold(8.5, [255, 255, 255]);
  const per = fitText(doc, `Period: ${pretty(d.a)} – ${pretty(d.b)}${repLabel() ? '  ·  ' + repLabel() : ''}`, 160);
  doc.setFillColor(37, 99, 235); doc.roundedRect(46, 28.5, doc.getTextWidth(per) + 9, 7, 3.5, 3.5, 'F'); doc.setTextColor(255, 255, 255); doc.text(per, 50.5, 33.3);
  plain(7.5, [150, 190, 240]); doc.text('REPORT DATE', 283, 27, { align: 'right' });
  bold(11, [255, 255, 255]); doc.text(new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }), 283, 33.5, { align: 'right' });

  /* headline numbers */
  const kpis = [['STUDENTS', d.list.length, [37, 99, 235]], ['CLASS DAYS', days, [99, 102, 241]], ['PRESENT', O.present, [5, 150, 105]], ['ABSENT', O.absent, [225, 45, 72]], ['LEAVE', O.leave, [14, 135, 225]]];
  kpis.forEach(([l, v, c], i) => {
    const x = 14 + i * 37.4;
    card(x, 48, 34.4, 30);
    doc.setFillColor(...c); doc.roundedRect(x + 11.2, 48, 12, 1.8, 0.9, 0.9, 'F');
    bold(22, c); doc.text(String(v), x + 17.2, 63.5, { align: 'center' });
    bold(7, PDF_MUTE); doc.text(l, x + 17.2, 72, { align: 'center' });
  });
  card(201, 48, 82, 30);
  ring(217, 63, 12.5);
  bold(9, PDF_INK); doc.text(O.total ? Math.round(pctOf(O)) + '%' : '-', 217, 64.2, { align: 'center' });
  bold(8.5, [14, 24, 64]); doc.text('Class attendance', 234, 55);
  [['Present', O.present, [47, 214, 154]], ['Leave', O.leave, [90, 169, 255]], ['Absent', O.absent, [251, 95, 130]]].forEach(([n, v, c], i) => {
    const y = 62 + i * 5.6;
    doc.setFillColor(...c); doc.circle(235.4, y - 1, 1.4, 'F');
    plain(7.5, PDF_INK); doc.text(n, 239, y);
    bold(7.5, PDF_INK); doc.text(O.total ? Math.round(v / O.total * 1000) / 10 + '%' : '-', 277, y, { align: 'right' });
  });

  /* top four */
  const best = rows.filter(r => r.rank).slice(0, 4);
  let top = 85;
  if (best.length) {
    bold(11, [14, 24, 64]); doc.text('Top 4 performers', 14, top + 1); repLine(doc, 14, top + 3, 22, 1);
    best.forEach((r, i) => {
      const x = 14 + i * 68.2, y = top + 7, m = MEDAL[r.rank - 1] || MEDAL[3], mid = x + 32.2;
      card(x, y, 64.4, 34);
      doc.setFillColor(...m.soft); doc.roundedRect(x, y, 64.4, 14, 3, 3, 'F');
      badge(mid, y + 8, 6, ordinal(r.rank), m.c, 9);
      bold(9.5, [14, 24, 64]); doc.text(fitText(doc, r.s.name, 59), mid, y + 19.5, { align: 'center' });
      plain(7, PDF_MUTE); doc.text(fitText(doc, `${idt().short}: ${r.s.roll_no}${r.s.class_name ? '  ·  ' + r.s.class_name : ''}`, 59), mid, y + 24, { align: 'center' });
      bold(8, repBand(pctOf(r.t)).t); doc.text(`${pctOf(r.t)}%  ·  ${r.t.present} of ${r.t.total} days`, mid, y + 30, { align: 'center' });
    });
    top += 46;
  }

  /* all students */
  const head = y => {
    bold(11, [14, 24, 64]); doc.text('Student summary', 14, y + 1); repLine(doc, 14, y + 3, 22, 1);
    y += 6.5;
    doc.setFillColor(...REP_NAVY); doc.roundedRect(14, y, W, 8, 2, 2, 'F');
    bold(7, [255, 255, 255]);
    [['RANK', 22], ['STUDENT', 44], ['DAYS', 127], ['PRESENT', 143], ['ABSENT', 160], ['LEAVE', 176], ['STATUS', 267]].forEach(([t, x]) => doc.text(t, x, y + 5.3, { align: x === 44 ? 'left' : 'center' }));
    doc.text('ATTENDANCE', 188, y + 5.3);
    return y + 10;
  };
  const newPage = () => { doc.addPage(); repPaper(doc); return head(22); };
  let y = head(top);
  rows.forEach((r, i) => {
    if (y + 10 > 192) y = newPage();
    const p = pctOf(r.t), m = medal(r), band = repBand(p);
    doc.setFillColor(...(m ? m.soft : i % 2 ? [248, 250, 255] : [255, 255, 255])); doc.roundedRect(14, y, W, 10, 2, 2, 'F');
    if (r.t.total) { doc.setFillColor(...band.bar); doc.roundedRect(14, y + 1.5, 1.6, 7, 0.8, 0.8, 'F'); }
    badge(22, y + 5, 3.8, r.rank ? ordinal(r.rank) : '-', m ? m.c : [226, 232, 240], 7);
    badge(35, y + 5, 3.8, String(r.s.name || '?').trim().charAt(0).toUpperCase() || '?', REP_C[i % REP_C.length], 8.5);
    bold(9, PDF_INK); doc.text(fitText(doc, r.s.name + (r.s.active ? '' : ' (removed)'), 74), 44, y + 4.4);
    plain(6.8, PDF_MUTE); doc.text(fitText(doc, `${idt().short}: ${r.s.roll_no}${r.s.class_name ? '  ·  Class ' + r.s.class_name : ''}`, 74), 44, y + 8.2);
    [[127, r.t.total, PDF_INK], [143, r.t.present, [4, 120, 87]], [160, r.t.absent, [190, 24, 24]], [176, r.t.leave, [29, 78, 216]]].forEach(([x, v, col]) => { bold(9, col); doc.text(String(v), x, y + 6.3, { align: 'center' }); });
    if (r.t.total) {
      repBar(doc, 188, y + 3, 48, 4, p);
      bold(9, band.t); doc.text(p + '%', 252, y + 6.3, { align: 'right' });
      doc.setFillColor(...band.soft); doc.roundedRect(256, y + 2.2, 22, 5.6, 2.8, 2.8, 'F');
      bold(6.5, band.t); doc.text(status(p), 267, y + 6, { align: 'center' });
    } else { plain(8, PDF_MUTE); doc.text('No records', 188, y + 6.3); }
    y += 11;
  });
  if (y + 10 > 192) y = newPage();
  doc.setFillColor(37, 99, 235); doc.roundedRect(14, y, W, 10, 2, 2, 'F');
  bold(9.5, [255, 255, 255]); doc.text('Class total', 44, y + 6.4);
  [[127, O.total], [143, O.present], [160, O.absent], [176, O.leave]].forEach(([x, v]) => doc.text(String(v), x, y + 6.4, { align: 'center' }));
  doc.text(O.total ? pctOf(O) + '%' : '-', 252, y + 6.4, { align: 'right' });

  repFrame(doc, title, 2);
  doc.setPage(1);
  repLine(doc, 14, 197, W, 0.6);
  plain(7.5, PDF_MUTE); doc.text('Good 70%+  ·  Average 50–70%  ·  Low 40–50%  ·  Critical below 40%', 14, 203); doc.text(`Page 1 / ${doc.getNumberOfPages()}`, 283, 203, { align: 'right' });
  const file = `Attendance_${complete ? 'Summary_' : ''}Report_${d.a}_to_${d.b}.pdf`;
  if (mode === 'print') return pdfPrint(doc, file);
  doc.save(file);
  toast('PDF downloaded');
}
function pdfClassReport(complete, mode, register) {
  const d = repData();
  if (!d.list.length) return toast('No students match these filters – nothing to export.', 'err');
  if (register) return pdfLandscapeReport(d, 'Complete Class Attendance Report', mode);
  return repSummary(d, mode, complete);
}
function pdfStudent(id) {
  const s = studentById(id); if (!s) return;
  const [a, b] = range(F.rep);
  const rows = inRange(S.att, a, b).filter(r => r.student_id === id).sort((x, y) => x.date.localeCompare(y.date));
  const t = tally(rows);
  const doc = pdfDoc('Student Attendance Report', `Period: ${pretty(a)} – ${pretty(b)}`);
  /* student profile card */
  pdfCard(doc, 14, 50, 182, 24);
  doc.setFillColor(37, 99, 235); doc.circle(27, 62, 8.5, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(String(s.name || '?').trim().charAt(0).toUpperCase() || '?', 27, 66.2, { align: 'center' });
  doc.setTextColor(14, 24, 64); doc.setFontSize(14); doc.text(String(doc.splitTextToSize(String(s.name), 120)[0] || ''), 40, 59);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...PDF_MUTE);
  doc.text(`${s.father_name ? 'Father: ' + s.father_name + '   ·   ' : ''}${idt().label}: ${s.roll_no}   ·   Class: ${s.class_name || '-'}`, 40, 66, { maxWidth: 150 });
  if (!s.active) { doc.setFillColor(...PDF[ 'a' ][0]); doc.roundedRect(176, 54, 16, 5.5, 2.7, 2.7, 'F'); doc.setTextColor(...PDF.a[1]); doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.text('REMOVED', 184, 57.9, { align: 'center' }); }
  doc.setTextColor(...PDF_INK);
  let y = pdfKpis(doc, 80, [{ c: 'n', v: t.total, l: 'Total days' }, { c: 'p', v: t.present, l: 'Present' }, { c: 'a', v: t.absent, l: 'Absent' }, { c: 'l', v: t.leave, l: 'Leave' }, { c: 'b', v: t.total ? pctOf(t) + '%' : '—', l: 'Attendance' }]);
  if (!rows.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...PDF_MUTE); doc.text('No attendance records for this period.', 14, y + 6); pdfFinish(doc, 'Student Report', `Student_${safeName(s.roll_no)}_${safeName(s.name)}.pdf`); return; }
  y = pdfSplit(doc, y, t);
  let run = 0, att = 0;
  const pts = rows.map((r, i) => { att += r.status === 'present' ? 1 : 0; run = i + 1; return Math.round(att / run * 1000) / 10; });
  const lc = { type: 'line', data: { labels: rows.map(r => short(r.date)), datasets: [{ label: 'Running attendance %', data: pts, borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,.16)', fill: true, tension: .3, pointRadius: 2, pointBackgroundColor: '#2563eb', borderWidth: 2 }] },
    options: { plugins: { legend: pdfLegend }, scales: lightScales({ x: { ticks: { color: '#334155', autoSkip: true, maxTicksLimit: 12, maxRotation: 0 }, grid: { display: false } }, y: { min: 0, max: 100, ticks: { color: '#334155', callback: v => v + '%' } } }) } };
  y = pdfChartRow(doc, y, pdfDonut(t), 'Overall attendance', chartImage(lc, 440, 240), 'Attendance trend');
  y = pdfHeading(doc, y, 'Daily record');
  doc.autoTable({ ...tableOpts, startY: y, head: [['#', 'Date', 'Day', 'Status']],
    columnStyles: { 0: { cellWidth: 12, halign: 'center' }, 1: { halign: 'left' }, 2: { halign: 'center' }, 3: { halign: 'center', cellWidth: 40 } },
    body: rows.map((r, i) => [i + 1, pretty(r.date), dayName(r.date), cap(r.status)]), didParseCell: dd => statusStyle(dd, 3) });
  pdfFinish(doc, 'Student Attendance Report', `Student_${safeName(s.roll_no)}_${safeName(s.name)}.pdf`);
  toast('PDF downloaded');
}

/* ------------------------------------------------------------- UI events */
const main = () => $('#main');
function bindMain() {
  const m = main();
  m.addEventListener('click', async e => {
    const pr = e.target.closest('[data-preset]');
    if (pr) { const key = pr.closest('[data-range]').dataset.range; F[key].preset = pr.dataset.preset; render(); return; }
    const el = e.target.closest('[data-action]'); if (!el) return;
    const id = el.dataset.id; const act = el.dataset.action;
    const map = () => dayMap(F.attDate);
    switch (act) {
      case 'add-student': studentModal(null); break;
      case 'import-students': importModal(); break;
      case 'scan-register': scanModal(); break;
      case 'edit-student': studentModal(studentById(id)); break;
      case 'del-student': await removeStudent(id); break;
      case 'del-class': if (F.stClass) await removeClass(F.stClass); else pickClassToRemove(); break;
      case 'restore-all': { const ids = S.students.filter(x => !x.active).map(x => x.id); if (ids.length && await ask('Restore all?', `${ids.length} removed students will come back.`, 'Restore all')) await commit({ t: 'students_patch_many', ids, patch: { active: true, removed_at: null } }, 'Students restored'); break; }
      case 'restore': await commit({ t: 'student_patch', id, patch: { active: true, removed_at: null } }, 'Student restored'); break;
      case 'purge': await purgeStudents([id]); break;
      case 'purge-all': await purgeStudents(S.students.filter(x => !x.active).map(x => x.id)); break;
      case 'mark': {
        const mp = map(); const cur = effStatus(id, mp); const st = el.dataset.status;
        if (cur === st) setMark(id, null, mp);
        else {
          // Auto-fill: Present => rest Absent, Absent => rest Present (only students not yet marked)
          const opp = F.autoRest && (st === 'present' || st === 'absent') ? (st === 'present' ? 'absent' : 'present') : null;
          if (opp) attClassList().forEach(x => { if (x.id !== id && !effStatus(x.id, mp)) setMark(x.id, opp, mp); });
          setMark(id, st, mp);
        }
        render(); break;
      }
      case 'mark-all': { const mp = map(); attClassList().forEach(s => setMark(s.id, el.dataset.status, mp)); render(); break; }
      case 'reset-att': { const mp = map(); attClassList().forEach(s => setMark(s.id, null, mp)); render(); toast('All marks cleared – press Save to apply.'); break; }
      case 'undo-att': S.dirty = {}; render(); break;
      case 'save-att': await saveAttendance(el); break;
      case 'date-prev': await changeDate(addDays(F.attDate, -1)); break;
      case 'date-next': await changeDate(addDays(F.attDate, 1)); break;
      case 'date-today': await changeDate(today()); break;
      case 'edit-day': await changeDate(el.dataset.date, true); break;
      case 'off-add': offModal(F.attDate); break;
      case 'off-go': await changeDate(el.dataset.date); break;
      case 'off-del': { const c = offCfg(); delete c.hol[el.dataset.k]; await offSave(c, 'Off day removed'); break; }
      case 'del-day': {
        const ok = await ask('Delete this day?', `All attendance records for <b>${pretty(el.dataset.date)}</b> will be permanently deleted.`, 'Delete', true);
        if (!ok) break;
        await commit({ t: 'att_del_day', date: el.dataset.date }, 'Day deleted');
        break;
      }
      case 'pdf-summary': busyPdf(el, () => pdfClassReport(true)); break;
      case 'pdf-complete': busyPdf(el, () => pdfClassReport(true, undefined, true)); break;
      case 'pdf-student': busyPdf(el, () => pdfStudent(id)); break;
      case 'print': busyPdf(el, () => pdfClassReport(true, 'print', true)); break;
      case 'theme-set': setTheme(el.dataset.t); render(); break;
      case 'm-enter': await enterAccount(id, el.dataset.email); break;
      case 'exit-account': await exitAccount(el.dataset.to === 'master'); break;
      case 'master-open': location.hash = '#/master'; break;
      case 'master-lock': masterLockNow('Admin Control Panel locked'); break;
      case 'm-refresh': await masterLoad(); break;
      case 'm-tab': M.tab = el.dataset.t; await masterLoad(); break;
      case 'm-open': M.uid = id; M.sub = 'students'; M.acct = null; M.att = null; M.log = null; await masterLoad(); break;
      case 'm-back': M.uid = null; M.acct = null; M.att = null; await masterLoad(); break;
      case 'm-sub': M.sub = el.dataset.t; await masterLoad(); break;
      case 'm-logout': await masterLogoutUser(id); break;
      case 'm-delete': await masterDeleteAccount(id); break;
      case 'm-verify': await masterVerifyEmail(id); break;
      case 'master-logout-all': await masterSignOut(); break;
      case 'm-creds': masterCredsModal(M.uid && M.acct && M.acct.user ? M.acct.user : (M.accounts || []).find(x => x.id === id)); break;
      case 'm-freeze': await masterFreeze(id, el.dataset.f === '1'); break;
      case 'm-session': masterSessionModal(id); break;
      case 'm-add-student': masterStudentModal(null); break;
      case 'm-edit-student': masterStudentModal(M.acct.students.find(x => x.id === id)); break;
      case 'm-toggle-student': await masterToggleStudent(id); break;
      case 'm-purge-student': await masterPurgeStudents([id]); break;
      case 'm-purge-removed': await masterPurgeStudents(M.acct.students.filter(x => !x.active).map(x => x.id)); break;
      case 'm-mark': await masterMark(id, el.dataset.status); break;
      case 'm-date-prev': masterSetDate(addDays(M.attDate, -1)); break;
      case 'm-date-next': masterSetDate(addDays(M.attDate, 1)); break;
    }
  });
  m.addEventListener('input', e => {
    const id = e.target.id;
    if (id === 'st-search') { F.stSearch = e.target.value; render(); }
    else if (id === 'att-search') { F.attSearch = e.target.value; render(); }
    else if (id === 'rep-roll') { F.rep.roll = e.target.value; render(); }
    else if (id === 'm-search') { F.mSearch = e.target.value; render(); }
  });
  m.addEventListener('change', async e => {
    const t = e.target; const id = t.id;
    if (id === 'st-class') { F.stClass = t.value; render(); }
    else if (id === 'att-class') { F.attClass = t.value; render(); }
    else if (id === 'auto-rest') { F.autoRest = t.checked; try { localStorage.setItem('autoRest', t.checked ? '1' : '0'); } catch {} render(); }
    else if (id === 'att-date') { if (t.value) await changeDate(t.value); else render(); }
    else if (id === 'rep-student') { F.rep.student = t.value; render(); }
    else if (id === 'rep-class') { F.rep.cls = t.value; render(); }
    else if (id === 'ana-class') { F.ana.cls = t.value; render(); }
    else if (id === 'm-att-date') masterSetDate(t.value);
    else if (id === 'm-log-acct') { M.logUid = t.value; await masterLoad(); }
    else if (t.dataset.rf) { F[t.dataset.rf][t.dataset.k] = t.value; render(); }
  });
  m.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]'); const f = new FormData(e.target);
    if (e.target.id === 'set-form') {
      const inst = String(f.get('inst')).trim(); if (!inst) return toast('Institution name is required.', 'err');
      const idf = ID_TYPES[f.get('idf')] ? String(f.get('idf')) : 'gr'; idSave(idf);
      await commit({ t: 'settings', row: { user_id: S.user.id, institution_name: inst, default_class: String(f.get('cls')).trim(), leave_counts_present: f.get('leave') === 'on', id_field: idf } }, 'Settings saved');
    } else if (e.target.id === 'mc-form') {
      await masterUnlock(String(f.get('mpw')), btn); e.target.reset();
    } else if (e.target.id === 'm-set-form') {
      const inst = String(f.get('inst')).trim(); if (!inst) return toast('Institution name is required.', 'err');
      await busy(btn, async () => { await mrpc('master_save_settings', { p_uid: M.uid, p_inst: inst, p_class: String(f.get('cls')).trim(), p_leave: f.get('leave') === 'on', p_id_field: ID_TYPES[f.get('idf')] ? String(f.get('idf')) : 'gr' }); toast('Account settings saved'); await masterLoad(); });
    } else if (e.target.id === 'pw-form') {
      const pw = String(f.get('pw')); if (pw.length < 8) return toast('Password must be at least 8 characters.', 'err');
      if (!navigator.onLine) return toast('Connect to the internet to change your password.', 'err');
      await busy(btn, async () => { const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw error; await saveCred(S.user.email, pw, S.user.id); e.target.reset(); toast('Password updated'); });
    }
  });
}
async function changeDate(d, go) {
  if (Object.keys(S.dirty).length && d !== F.attDate) {
    const ok = await ask('Discard unsaved changes?', 'You have unsaved attendance changes for this date. Switching dates will discard them.', 'Discard', true);
    if (!ok) { render(); return; }
  }
  S.dirty = {}; F.attDate = d;
  if (go) location.hash = '#/attendance'; else render();
}
function busyPdf(btn, fn) {
  btn.disabled = true; const h = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span>';
  setTimeout(() => { try { fn(); } catch (e) { console.error(e); toast('PDF failed: ' + errMsg(e), 'err'); } finally { btn.disabled = false; btn.innerHTML = h; } }, 30);
}

/* -------------------------------------------------------------- theme, shell */
function setTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('theme', t); } catch (e) { /* ignore */ } syncThemeBtn(); }
function syncThemeBtn() { $('#theme-btn').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); }
function bindShell() {
  $('#menu-btn').innerHTML = icon('menu');
  $('#logout-btn').innerHTML = icon('logout') + 'Sign out';
  syncThemeBtn();
  document.addEventListener('click', async e => {
    const g = e.target.closest('[data-global]'); if (!g) return;
    if (g.dataset.global === 'theme') { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); render(); }
    if (g.dataset.global === 'menu') { $('#sidebar').classList.toggle('open'); $('#scrim').classList.toggle('open'); }
    if (g.dataset.global === 'backup-save') await downloadBackup();
    if (g.dataset.global === 'backup-load') pickBackup();
    if (g.dataset.global === 'wipe') await deleteAllRecords();
    if (g.dataset.global === 'register') await promptRegister(true);
    if (g.dataset.global === 'phone-upload' && S.phoneData) await importData({ ...S.phoneData, owner: LOCAL_USER.id });
    if (g.dataset.global === 'copy-recover' && S.autoCopy) await importData({ ...S.autoCopy, owner: S.user.id });
    if (g.dataset.global === 'sync') {
      if (isLocal()) { toast('Offline: your data is saved on this phone.'); return; }
      if (navigator.onLine && !(await live())) {
        if (!(await dbUp())) toast('Database is not responding – your changes are safe on this phone.');
        else if (((await Offline.get(credKey(S.user.email))) || {}).unverified) {
          if (await ask('Verify email', `Send a code to <b>${esc(S.user.email)}</b>? Your saved data uploads after you enter it.`, 'Send code')) openVerify();
        }
        else if (await ask('Sign in again', 'The database is back. Sign in once more to upload your saved changes.', 'Sign in')) showAuth('in');
        return;
      }
      if (!navigator.onLine) toast('Still offline – your changes are safe on this phone.'); else if (Q.ops.length) { toast('Uploading…'); flush(); } else if (Q.offline) { toast('Offline: your data is safe on this phone.'); refresh(); } else toast('Online: everything is uploaded.');
    }
    if (g.dataset.global === 'install') {
      if (installPrompt) { installPrompt.prompt(); installPrompt = null; }
      else toast('Open your browser menu and choose “Install app” or “Add to Home screen”. On iPhone: Share, then Add to Home Screen.');
    }
    if (g.dataset.global === 'logout') {
      if (Q.ops.length && !(await ask('Sign out?', `${Q.ops.length} change${Q.ops.length > 1 ? 's are' : ' is'} still waiting to upload. Connect to the internet first, or they will stay on this phone until you sign in again.`, 'Sign out', true))) return;
      if (Object.keys(S.dirty).length && !(await ask('Sign out?', 'You have unsaved attendance changes that will be lost.', 'Sign out', true))) return;
      await userSignOut();
    }
  });
  $('#scrim').addEventListener('click', closeSidebar);
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', e => { if (Object.keys(S.dirty).length) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user) scheduleRefresh(); });
  window.addEventListener('online', () => { updateSync(); autoRegister(true); if (S.user && !S.frozen && !isLocal()) { subscribe(); flush().then(scheduleRefresh); } });
  window.addEventListener('offline', () => { updateSync(); if (S.user && !isLocal()) toast('You are offline – you can keep working, changes upload later.'); });
  main().addEventListener('click', e => { if (e.target.closest('[data-today]')) { F.attDate = today(); S.dirty = {}; } });
  bindMain();
}

/* ------------------------------------------------------------------- auth */
function dropCap() { if (S.capOff) { S.capOff(); S.capOff = null; } }
function showOnly(id) { if (id !== 'auth') dropCap(); ['boot', 'auth', 'app'].forEach(x => $('#' + x).classList.toggle('hidden', x !== id)); }
function showSetup() {
  showOnly('auth');
  $('#auth').innerHTML = `<div class="auth-card setup"><div class="brand"><span class="logo"><img src="icons/logo.png" alt="Logo"></span><div><b>Attendance Management System</b><small>Setup required</small></div></div>
  <h3>Connect your Supabase project</h3><ol><li>Create a project at <b>supabase.com</b></li><li>Run <code>schema.sql</code> in the SQL Editor</li><li>Paste your Project URL and anon key into <code>config.js</code></li><li>Reload this page</li></ol><p class="muted">Full steps are in README.md.</p></div>`;
}
function showAuth(mode = 'in', note = '') {
  S.user = null; S.loaded = false; dropCap(); showOnly('auth');
  const up = mode === 'up';
  $('#auth').innerHTML = `<div class="auth-wrap"><div class="auth-side"><div class="auth-copy"><span class="logo lg"><img src="icons/logo.png" alt="Logo"></span><h1>Manage your class,<br>live &amp; effortlessly.</h1><p>Attendance, reports and analytics that stay in sync on every device.</p>
  <ul><li>${icon('check')}Real-time attendance sync</li><li>${icon('check')}Live charts &amp; insights</li><li>${icon('check')}One-click professional PDF reports</li></ul></div><div class="cap3d" id="cap3d" aria-hidden="true"></div></div>
  <div class="auth-card"><div class="brand"><span class="logo"><img src="icons/logo.png" alt="Logo"></span><div><b>Attendance Management System</b><small>Student Management</small></div></div>
  <form id="auth-form" novalidate>
  <label class="ff"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 8 8 6 8-6"/></svg><input type="email" name="email" required autocomplete="email" placeholder=" "><span class="lbl">Email address</span></label>
  <label class="ff"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><input type="password" name="pw" required minlength="8" autocomplete="${up ? 'new-password' : 'current-password'}" placeholder=" "><span class="lbl">${up ? 'Create a password (8+ characters)' : 'Password'}</span><button type="button" class="eye" aria-label="Show password" tabindex="-1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></label>
  ${up ? '' : '<div class="forgot-row"><a id="forgot">Forgot password?</a></div>'}
  <p class="err" id="auth-err">${esc(note)}</p>
  <button class="btn primary block cta" type="submit"><span>${up ? 'Create account' : 'Sign in'}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>
  <p class="secure"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.5 3.2 7.7 8 9 4.8-1.3 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>${up ? 'Your data stays private &amp; encrypted' : 'Secure, encrypted sign-in'}</p>
  <div class="foot"><span>${up ? 'Already registered?' : 'New here?'}</span>${up ? '<button class="btn ghost-light" type="button" data-am="in">Sign in</button>' : '<button class="btn ghost-light" type="button" data-am="up">Create account</button>'}<button class="phone-pill" type="button" id="use-phone" title="Guest account: data stays on this phone"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg>Guest account</button></div></div></div>`;
  const a = $('#auth');
  if (window.Scene3D) S.capOff = Scene3D.mountCap($('#cap3d'));
  $('#use-phone').onclick = () => startLocal();
  a.querySelectorAll('[data-am]').forEach(b => b.onclick = () => showAuth(b.dataset.am));
  const f = $('#auth-form'); const err = $('#auth-err');
  const eye = f.querySelector('.eye');
  if (eye) eye.onclick = () => { const show = f.pw.type === 'password'; f.pw.type = show ? 'text' : 'password'; eye.classList.toggle('on', show); eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); };
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = '';
    const email = f.email.value.trim(); const pw = f.pw.value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return err.textContent = 'Enter a valid email address.';
    if (pw.length < 8) return err.textContent = 'Password must be at least 8 characters.';
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; const h = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span>';
    try {
      setMode('');
      if (await offlineAccount(email, pw, up, err)) return;
      if (!sb) throw new TypeError('Failed to fetch');
      if (up) {
        const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (!data.session) { showOtp(email, 'signup'); return; }   // confirmation mail carries a 6-digit code: ask for it right here
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) throw error;
        await saveCred(email, pw, data.user.id); onSignedIn(data.user);
      }
    } catch (ex) {
      if (!up && /not confirmed/i.test(String(ex && ex.message))) {
        const c = await Offline.get(credKey(email));
        if (c && c.unverified && await offlineLogin(email, pw)) { toast('Email not verified yet – tap the sync button to verify.'); return; }
        showOtp(email); return;
      }   // new email set by Master: verify with OTP
      err.style.color = '';
      if (isNetErr(ex)) {
        if (!up && await offlineLogin(email, pw)) return;
        err.textContent = 'Database is not responding. You can use "Guest account" below.';
      } else err.textContent = errMsg(ex);
    }
    finally { btn.disabled = false; btn.innerHTML = h; }
  };
  const fg = $('#forgot');
  if (fg) fg.onclick = async () => {
    if (!sb) return err.textContent = 'Database is not responding.';
    const email = f.email.value.trim(); if (!/^\S+@\S+\.\S+$/.test(email)) return err.textContent = 'Enter your email above first.';
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    err.style.color = error ? '' : 'var(--p)'; err.textContent = error ? errMsg(error) : 'Password reset email sent.';
  };
}
const sendLoginOtp = email => sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } }).then(r => { if (r.error) throw r.error; });
function showOtp(email, mode) {
  const N = 6;                                     // fixed: 6 boxes, verifies as soon as the 6th digit is in
  const boxHtml = n => Array.from({ length: n }, (_, i) => `<input class="otp-d" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="${i ? 'off' : 'one-time-code'}" aria-label="Digit ${i + 1}">`).join('');
  $('#auth .auth-card').innerHTML = `<div class="brand"><span class="logo"><img src="icons/logo.png" alt="Logo"></span><div><b>Attendance Management System</b><small>Verify your email</small></div></div>
  <div class="otp-hero"><span class="otp-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 8 8 6 8-6"/><circle cx="18" cy="17" r="4.2" fill="#0e0f30" stroke="#38d5f5"/><path d="m16.2 17 1.2 1.2 2.2-2.4" stroke="#38d5f5"/></svg></span>
  <h3 class="otp-title">Check your inbox</h3>
  <p class="otp-sub">We sent a verification code to<br><b>${esc(email)}</b></p></div>
  <form id="otp-form" novalidate>
  <div class="otp-boxes" role="group" aria-label="Verification code" style="--n:${N}">${boxHtml(N)}</div>
  <button type="button" class="otp-paste" id="otp-paste"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="3" width="8" height="4" rx="1.5"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/></svg>Paste code</button>
  <p class="err otp-err" id="otp-err"></p>
  <button class="btn primary block cta" type="submit"><span>Verify &amp; sign in</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
  <p class="otp-hint">Code is checked automatically as soon as you enter it</p></form>
  <div class="otp-foot"><a id="otp-resend">Resend code</a><i></i><a id="otp-back">Back</a></div>`;
  const err = $('#otp-err'), resend = $('#otp-resend'), form = $('#otp-form');
  const wrap = form.querySelector('.otp-boxes');
  let boxes = [];
  const getCode = () => boxes.map(b => b.value).join('');
  let busy = false, wait = 0, timer = null;
  const fillFrom = (start, digits) => {            // spread pasted / autofilled digits across the boxes
    digits.slice(0, N - start).split('').forEach((d, k) => { const bx = boxes[start + k]; bx.value = d; pop(bx, k * 70); });
    boxes[Math.min(start + digits.length, N - 1)].focus();
    sync();
  };
  const pop = (bx, delay) => { bx.classList.remove('pop'); void bx.offsetWidth; bx.style.animationDelay = delay + 'ms'; bx.classList.add('pop'); };
  const sync = () => {
    boxes.forEach(b => b.classList.toggle('filled', !!b.value));
    if (getCode().length === N) verify();          // auto-submit the moment all digits are in
  };
  function bind() {
    boxes = [...wrap.querySelectorAll('.otp-d')];
    boxes.forEach((b, i) => {
      b.addEventListener('input', () => {
        const v = b.value.replace(/\D/g, '');
        b.value = '';
        if (!v) return sync();
        if (v.length > 1) return fillFrom(i, v);   // autofill / paste landed in one box
        b.value = v; pop(b, 0); if (i < N - 1) boxes[i + 1].focus(); sync();
      });
      b.addEventListener('keydown', e => {
        if (e.key === 'Backspace' && !b.value && i) { boxes[i - 1].value = ''; boxes[i - 1].focus(); sync(); e.preventDefault(); }
        else if (e.key === 'ArrowLeft' && i) { boxes[i - 1].focus(); e.preventDefault(); }
        else if (e.key === 'ArrowRight' && i < N - 1) { boxes[i + 1].focus(); e.preventDefault(); }
      });
      b.addEventListener('focus', () => b.select());
      b.addEventListener('paste', e => {
        const t = ((e.clipboardData || window.clipboardData).getData('text') || '').replace(/\D/g, '');
        if (t) { e.preventDefault(); fillFrom(0, t); }
      });
    });
  }
  bind(); boxes[0].focus();
  $('#otp-paste').onclick = async () => {
    try { const t = ((await navigator.clipboard.readText()) || '').replace(/\D/g, ''); if (t.length >= 6) fillFrom(0, t); else { err.style.color = ''; err.textContent = 'Copy the code from your email first.'; } }
    catch (e) { err.style.color = ''; err.textContent = 'Allow clipboard access, or long-press a box and choose Paste.'; }
  };
  const send = async () => {
    err.style.color = ''; err.textContent = '';
    try { if (mode === 'signup') { const r = await sb.auth.resend({ type: 'signup', email }); if (r.error) throw r.error; } else await sendLoginOtp(email); err.style.color = 'var(--p)'; err.textContent = 'Code sent. Check your inbox (and spam).'; }
    catch (e) { err.style.color = ''; err.textContent = errMsg(e); }
  };
  const startWait = () => {
    wait = 30; resend.classList.add('off'); clearInterval(timer);
    const tick = () => { if (!resend.isConnected) return clearInterval(timer); if (wait <= 0) { clearInterval(timer); resend.classList.remove('off'); resend.textContent = 'Resend code'; } else resend.textContent = 'Resend in ' + wait-- + 's'; };
    tick(); timer = setInterval(tick, 1000);
  };
  if (mode === 'signup') { err.style.color = 'var(--p)'; err.textContent = 'Account created. Enter the code we just emailed you.'; } else send();   // signUp() already sent the mail
  startWait();
  resend.onclick = () => { if (wait > 0) return; send(); startWait(); };
  $('#otp-back').onclick = () => { const back = S.verifyBack; S.verifyBack = null; if (back) back(); else showAuth('in'); };
  async function verify() {
    if (busy) return;
    const token = getCode();
    if (token.length < 6) { err.style.color = ''; return err.textContent = 'Enter the code from your email.'; }
    busy = true; err.style.color = ''; err.textContent = '';
    const btn = form.querySelector('[type=submit]'), h = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
    wrap.classList.add('checking'); boxes.forEach(b => b.blur());
    const t1 = mode === 'signup' ? 'signup' : 'email', t2 = mode === 'signup' ? 'email' : 'signup';
    let r = await sb.auth.verifyOtp({ email, token, type: t1 });
    if (r.error && !isNetErr(r.error)) r = await sb.auth.verifyOtp({ email, token, type: t2 });
    wrap.classList.remove('checking');
    if (r.error) {
      err.textContent = /expired|invalid/i.test(r.error.message || '') ? 'That code is wrong or has expired. Tap Resend code.' : errMsg(r.error);
      wrap.classList.add('bad'); setTimeout(() => wrap.classList.remove('bad'), 600);
      boxes.forEach(b => { b.value = ''; b.classList.remove('filled'); }); boxes[0].focus();
      btn.disabled = false; btn.innerHTML = h; busy = false;
    } else {
      wrap.classList.add('ok'); err.style.color = 'var(--p)'; err.textContent = 'Verified! Signing you in…';
    }
  }
  form.onsubmit = e => { e.preventDefault(); verify(); };
}
function recoveryModal() {
  openModal(`<h3>Set a new password</h3><form id="rf"><label>New password (min 8 characters)<input type="password" name="pw" minlength="8" required autocomplete="new-password"></label><p class="err" id="rf-err"></p><div class="row end"><button class="btn primary" type="submit">Update password</button></div></form>`);
  $('#rf').onsubmit = async e => {
    e.preventDefault(); const pw = e.target.pw.value;
    if (pw.length < 8) return $('#rf-err').textContent = 'At least 8 characters.';
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) $('#rf-err').textContent = errMsg(error); else { closeModal(); toast('Password updated'); }
  };
}
async function onSignedIn(user) {
  if (S.user && S.user.id === user.id) {
    if (S.user.offline && !user.offline) { S.user = user; subscribe(); flush().then(refresh); }   // real session is back
    return;
  }
  S.user = user; S.verifyBack = null; hideVerifyPop(); S.loaded = false;
  if (!user.offline && !user.local) Offline.get(credKey(user.email || '')).then(c => { if (c && c.unverified) Offline.set(credKey(user.email), { ...c, unverified: false }); }); S.dirty = {};
  S.students = []; S.att = []; S.byDate = new Map(); S.settings = { institution_name: 'My Institution', default_class: '', leave_counts_present: true, id_field: idLocal() || 'gr' };
  masterReset();
  try { Q.ops = JSON.parse((await Offline.get('queue:' + user.id)) || '[]'); } catch (e) { Q.ops = []; }
  Offline.set('lastUser', { id: user.id, email: user.email, local: user.local, pending: user.pending, offline: user.offline });
  if (await checkFrozen() || (!navigator.onLine && await Offline.get('frozen:' + user.id))) { showFrozen(); return; }   // frozen from Admin Control Panel: no data, no app
  S.frozen = false;
  showOnly('app');
  $('#me-email').textContent = user.email; $('#me-av').textContent = (user.email || '?')[0].toUpperCase();
  route();
  if (user.local) { await loadAll(); render(); if (user.pending) { S.asked = false; setTimeout(() => promptRegister(), 4000); } return; }
  try { if (await loadCache()) { Q.ops.forEach(applyLocal); S.byDate = groupBy(S.att, r => r.date); S.loaded = true; render(); } } catch (e) { /* no saved copy yet */ }
  try { await loadAll(); subscribe(); render(); flush(); }
  catch (e) {
    console.error(e); S.loaded = true; render();
    toast(isNetErr(e) ? 'No internet and no saved data yet. Connect once so your data can be saved on this phone.' : errMsg(e) + ' – did you run schema.sql?', 'err');
  }
}
function onSignedOut() {
  setMode(''); Offline.del('lastUser'); Q.ops = [];
  if (S.channel) { sb.removeChannel(S.channel); S.channel = null; }
  if (S.statusCh) { sb.removeChannel(S.statusCh); S.statusCh = null; }
  clearInterval(S.fzTimer); S.frozen = false; masterReset();
  S.students = []; S.att = []; S.byDate = new Map(); S.dirty = {}; S.user = null; S.loaded = false;
  S.settings = { institution_name: 'My Institution', default_class: '', leave_counts_present: true, id_field: idLocal() || 'gr' };
  showAuth('in');
}

/* ------------------------------------------------------------------- boot */
async function boot() {
  bindShell();
  if (!configured || !window.supabase) { if (modeIsLocal()) resumeLocal(); else showAuth('in'); return; }
  sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { global: { fetch: safeFetch }, auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((ev, sess) => {
    // never await supabase calls inside this callback – defer instead
    setTimeout(async () => {
      if (modeIsLocal() || S.registering) return;
      if (ev === 'PASSWORD_RECOVERY') recoveryModal();
      if (ev === 'SIGNED_OUT' && !navigator.onLine && S.user) return; // not a real sign-out: just no network
      if (ev === 'SIGNED_OUT') { if (S.signingOut || !S.user || await dbUp()) { if (S.user) onSignedOut(); else if ($('#auth').classList.contains('hidden')) showAuth('in'); } }   // database down is not a sign-out
      else if (sess && sess.user) onSignedIn(sess.user);
    }, 0);
  });
  if (modeIsLocal()) return resumeLocal();
  const got = await Promise.race([sb.auth.getSession().catch(() => ({ data: {}, error: true })), new Promise(r => setTimeout(() => r({ data: {}, timedOut: true }), 3000))]);
  const data = got.data;
  const saved = !(data && data.session) && await Offline.get('lastUser');
  if (data && data.session) onSignedIn(data.session.user);
  else if (saved && saved.offline) onSignedIn(saved);
  else {
    const last = (!navigator.onLine || got.timedOut || got.error) && await Offline.get('lastUser'); // no / slow internet: let the saved account in
    if (last) onSignedIn(last);
    else setTimeout(() => { if (!S.user) showAuth('in'); }, 50);
  }
}
setTimeout(autoRegister, 2500); setInterval(() => { if (document.visibilityState === 'visible') autoRegister(); }, 15000);
setInterval(verifyPop, 1000);
boot().catch(e => { console.error(e); toast(errMsg(e), 'err'); showAuth('in'); });
// safety net: the splash screen can never stay forever
setTimeout(async () => {
  const bt = $('#boot'); if (!bt || bt.classList.contains('hidden') || S.user) return;
  const last = await Offline.get('lastUser'); if (last) onSignedIn(last); else showAuth('in');
}, 6000);
// auto-upload: retry waiting changes (and reload server data) every 15 s, even when the phone says "online" but the net is weak
setInterval(() => {
  if (!S.user || S.frozen || S.viewAs || document.visibilityState !== 'visible') return;
  if (S.user.pending) return;
  if (Q.ops.length && !Q.flushing) flush();
  else if (Q.offline && navigator.onLine && !Q.flushing) refresh().then(() => { if (!Q.offline) subscribe(); });
}, 15000);
})();
