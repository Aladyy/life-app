// Synchronisation avec le serveur PHP (api/index.php) : compte, envoi/réception, fusion.
import { state, saveHooks, replaceState, setHealth, health } from './store.js';
import { importWorkouts } from './health.js';
import { EXERCISES } from './data.js';

const API = new URL('api/index.php', location.href).href;
const TOKEN_KEY = 'life.token';
const META_KEY = 'life.sync';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let meta = read(META_KEY, { rev: 0, seq: 0, sent: 0, email: null, last: 0 });
const saveMeta = () => write(META_KEY, meta);

export const sync = {
  available: false,     // le serveur répond (app hébergée avec son API)
  register: false,      // création de compte ouverte
  status: 'off',        // off | idle | syncing | offline | error
  error: '',
  get email() { return meta.email; },
  get last() { return meta.last; },
  get loggedIn() { return !!token(); },
  get pending() { return meta.seq !== meta.sent; },
};

let listeners = [];
export const onSync = f => listeners.push(f);
const emit = (remoteChanged = false) => listeners.forEach(f => f(remoteChanged));

const token = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };

async function call(action, body = null, timeout = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(`${API}?a=${action}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token() ? { 'X-Auth-Token': token() } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      cache: 'no-store',
    });
    let data = null;
    try { data = await res.json(); } catch { throw Object.assign(new Error('not_json'), { status: res.status }); }
    if (!res.ok && res.status !== 409) throw Object.assign(new Error(data?.error || 'http_' + res.status), { status: res.status, data });
    return { status: res.status, data };
  } finally { clearTimeout(t); }
}

// Appel authentifié générique (ex. analyse photo). Lève une Error dont .message = code d'erreur du serveur.
export async function apiPost(action, body, timeout = 15000) {
  const { data } = await call(action, body, timeout);
  return data;
}

export async function apiGet(action, timeout = 15000) {
  const { data } = await call(action, null, timeout);
  return data;
}

// ---------- Apple Santé : pas, dépense active et séances reçus par le serveur ----------
const exName = id => EXERCISES.find(e => e.id === id)?.n || id;
export async function pullHealth() {
  if (!sync.available || !token() || !state.settings.health) return false;
  const h = await apiGet('health_pull');
  if (!h.connected) return false;
  setHealth({ days: h.days, workouts: h.workouts, updated: h.updated });
  importWorkouts(h.workouts, exName);
  return true;
}

// ---------- Fusion de deux états (ce téléphone + le serveur) ----------
const byId = (a, b, tomb, newerIsB) => {
  const m = new Map();
  const [first, second] = newerIsB ? [a, b] : [b, a];   // le plus récent écrase
  for (const x of first || []) m.set(x.id, x);
  for (const x of second || []) m.set(x.id, x);
  return [...m.values()].filter(x => !tomb[x.id]);
};

export function mergeStates(local, remote) {
  if (!remote) return local;
  const tomb = { ...(remote.tomb || {}), ...(local.tomb || {}) };
  const cutoff = Date.now() - 120 * 864e5;
  for (const k in tomb) if (tomb[k] < cutoff) delete tomb[k];
  const remoteNewer = (remote.u || 0) > (local.u || 0);
  const newer = remoteNewer ? remote : local;
  const out = structuredClone(newer);
  out.tomb = tomb;
  out.u = Math.max(local.u || 0, remote.u || 0);

  // Journal : par jour, chaque aliment est identifié par son id
  out.diary = {};
  const days = new Set([...Object.keys(local.diary || {}), ...Object.keys(remote.diary || {})]);
  for (const k of days) {
    const L = local.diary?.[k], R = remote.diary?.[k];
    const base = structuredClone((remoteNewer ? R : L) || L || R);
    const placed = new Map();   // id -> [meal, entry]
    for (const src of remoteNewer ? [L, R] : [R, L]) {
      if (!src) continue;
      for (const [meal, list] of Object.entries(src.meals || {})) for (const e of list) placed.set(e.id, [meal, e]);
    }
    base.meals = { breakfast: [], lunch: [], dinner: [], snack: [] };
    for (const [id, [meal, e]] of placed) if (!tomb[id]) (base.meals[meal] ||= []).push(e);
    out.diary[k] = base;
  }

  out.sessions = byId(local.sessions, remote.sessions, tomb, remoteNewer).sort((a, b) => a.start - b.start);
  out.routines = byId(local.routines, remote.routines, tomb, remoteNewer);
  out.savedMeals = byId(local.savedMeals, remote.savedMeals, tomb, remoteNewer);
  out.exercises = byId(local.exercises, remote.exercises, tomb, remoteNewer);
  out.foods = { custom: byId(local.foods?.custom, remote.foods?.custom, tomb, remoteNewer) };
  // corrections d'aliments : la plus récente gagne, aliment par aliment
  out.foods.edits = { ...(local.foods?.edits || {}) };
  for (const [id, e] of Object.entries(remote.foods?.edits || {})) if (!out.foods.edits[id] || (e.t || 0) > (out.foods.edits[id].t || 0)) out.foods.edits[id] = e;
  // formats trouvés par l'IA / portion choisie : même règle
  out.foods.formats = { ...(local.foods?.formats || {}) };
  for (const [id, m] of Object.entries(remote.foods?.formats || {})) if (!out.foods.formats[id] || (m.t || 0) > (out.foods.formats[id].t || 0)) out.foods.formats[id] = m;
  // aliments récents : ceux de l'appareil le plus récent d'abord
  out.foods.recent = [...new Map([...(newer.foods?.recent || []), ...((newer === remote ? local : remote).foods?.recent || [])].map(f => [f.id, f])).values()].filter(f => !tomb[f.id]).slice(0, 40);

  const w = new Map();
  for (const x of (remoteNewer ? local.weights : remote.weights) || []) w.set(x.date, x);
  for (const x of (remoteNewer ? remote.weights : local.weights) || []) w.set(x.date, x);
  out.weights = [...w.values()].filter(x => !tomb['w:' + x.date]);
  const mm = new Map();
  for (const x of (remoteNewer ? local.measures : remote.measures) || []) mm.set(x.date, x);
  for (const x of (remoteNewer ? remote.measures : local.measures) || []) mm.set(x.date, x);
  out.measures = [...mm.values()].filter(x => !tomb['m:' + x.date]);
  const lf = local.finance || {}, rf = remote.finance || {}, nf = remoteNewer ? rf : lf;
  out.finance = {
    tx: byId(lf.tx, rf.tx, tomb, remoteNewer),
    rules: byId(lf.rules, rf.rules, tomb, remoteNewer),
    budgets: { ...(remoteNewer ? lf.budgets : rf.budgets), ...(nf.budgets || {}) },
    // le côté le plus récent décide, y compris quand le code a été retiré (null)
    pin: 'pin' in nf ? nf.pin : ((remoteNewer ? lf.pin : rf.pin) ?? null),
  };

  // séance en cours : on garde la plus récente, sauf si elle a déjà été terminée ailleurs
  if (out.active && out.sessions.some(s => s.id === out.active.id)) out.active = null;
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- Cycle de synchro ----------
let busy = false, again = false, pushT = null;

export async function syncNow() {
  if (!sync.available || !token()) return;
  if (busy) { again = true; return; }
  busy = true; again = false;
  sync.status = 'syncing'; sync.error = ''; emit();
  let remoteChanged = false;
  try {
    const { data: pulled } = await call('pull');
    let rev = pulled.rev;
    if (pulled.data && rev !== meta.rev) {
      const before = structuredClone(state);
      const next = sync.pending || meta.rev === 0 ? mergeStates(before, pulled.data) : pulled.data;
      if (!same(next, before)) { replaceState(next, { silent: true }); remoteChanged = true; }
    }
    meta.rev = rev;
    const needPush = sync.pending || !pulled.data || (pulled.data && !same(state, pulled.data));
    if (needPush) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const seq = meta.seq;
        const { status, data } = await call('push', { rev: meta.rev, data: state });
        if (status === 409) {
          if (data.data) {
            const merged = mergeStates(structuredClone(state), data.data);
            if (!same(merged, state)) { replaceState(merged, { silent: true }); remoteChanged = true; }
          }
          meta.rev = data.rev;
          continue;
        }
        meta.rev = data.rev;
        meta.sent = seq;
        break;
      }
    }
    meta.last = Date.now();
    sync.status = 'idle';
    if (state.settings.health) {
      const before = `${state.sessions.length}:${health.updated}`;
      try { await pullHealth(); } catch {}
      if (before !== `${state.sessions.length}:${health.updated}`) remoteChanged = true;
    }
  } catch (e) {
    if (e.status === 401) { localStorage.removeItem(TOKEN_KEY); sync.error = 'Session expirée, reconnecte-toi.'; sync.status = 'off'; }
    else { sync.status = navigator.onLine ? 'error' : 'offline'; sync.error = navigator.onLine ? 'Serveur injoignable, nouvel essai bientôt.' : ''; }
  } finally {
    saveMeta();
    busy = false;
    emit(remoteChanged);
    if (again || (sync.pending && sync.status === 'idle')) setTimeout(syncNow, 300);
  }
}

// Chaque modification locale : on note qu'il y a quelque chose à envoyer
saveHooks.push(() => {
  meta.seq++; saveMeta();
  if (!token() || !sync.available) return;
  clearTimeout(pushT);
  pushT = setTimeout(syncNow, 1500);
});

// ---------- Compte ----------
const ERR = {
  bad_email: 'Adresse email invalide.',
  bad_password: 'Le mot de passe doit faire au moins 8 caractères.',
  bad_credentials: 'Email ou mot de passe incorrect.',
  email_taken: 'Un compte existe déjà avec cet email.',
  register_closed: 'La création de compte est fermée sur ce serveur.',
  too_many_attempts: 'Trop d’essais. Réessaie dans 15 minutes.',
};
const errMsg = e => ERR[e.message] || (navigator.onLine ? 'Le serveur ne répond pas correctement.' : 'Pas de connexion internet.');

export async function auth(kind, email, password) {
  try {
    const { data } = await call(kind, { email, password });
    localStorage.setItem(TOKEN_KEY, data.token);
    meta = { rev: 0, seq: meta.seq, sent: meta.sent - 1, email: data.email, last: 0 };  // force une première fusion + envoi
    saveMeta();
    await syncNow();
    return null;
  } catch (e) { return errMsg(e); }
}

export async function logout() {
  try { await call('logout', {}); } catch {}
  localStorage.removeItem(TOKEN_KEY);
  meta = { rev: 0, seq: meta.seq, sent: meta.seq, email: null, last: 0 };
  saveMeta();
  sync.status = 'off';
  emit();
}

export async function deleteAccount(password) {
  try { await call('delete_account', { password }); } catch (e) { return errMsg(e); }
  localStorage.removeItem(TOKEN_KEY);
  meta = { rev: 0, seq: meta.seq, sent: meta.seq, email: null, last: 0 };
  saveMeta(); sync.status = 'off'; emit();
  return null;
}

// ---------- Démarrage ----------
export async function initSync() {
  try {
    const { data } = await call('ping', null, 6000);
    sync.available = data?.app === 'life';
    sync.register = !!data?.register;
  } catch { sync.available = false; }
  if (!sync.available) { emit(); return; }
  sync.status = token() ? 'idle' : 'off';
  emit();
  if (token()) syncNow();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  window.addEventListener('online', () => syncNow());
  setInterval(() => { if (!document.hidden) syncNow(); }, 60000);
}
