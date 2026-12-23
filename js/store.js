// État de l'app, persistance locale et calculs nutrition.
import { EXERCISES, BASE_FOODS } from './data.js';
const KEY = 'life.v1';

const defaults = () => ({
  v: 1,
  profile: {
    sex: 'm', age: 30, height: 178, weight: 75,
    activity: 1.55, goal: 'maintain', kcalOverride: null,
    rate: 0.5,                  // rythme visé en kg / semaine (perte ou prise)
    macroMode: 'auto',          // 'auto' (g/kg) ou 'grams' (macros d'un plan diet)
    protKg: 2, fatKg: 0.8,      // mode auto
    macroG: { p: 0, c: 0, f: 0 }, // mode grammes
    waterGoal: 2500,
  },
  diary: {},            // { 'YYYY-MM-DD': { meals: {breakfast:[],lunch:[],dinner:[],snack:[]}, water: ml } }
  foods: { recent: [], custom: [], edits: {}, formats: {} },
  savedMeals: [],       // repas enregistrés : [{ id, name, items: [aliment + quantité] }]
  weights: [],          // [{ date, kg }]
  measures: [],
  finance: { tx: [], rules: [], budgets: {}, pin: null },   // Budget : opérations importées, règles de catégorie, budgets, code         // mensurations en cm : [{ date, waist, hips, chest, arm, thigh }]
  exercises: [],        // exercices perso
  routines: [],         // [{ id, name, items: [{ exId, sets, reps, rest }] }]
  sessions: [],         // séances terminées
  active: null,         // séance en cours
  settings: { theme: 'auto', rest: 90, onboarded: false, weighDay: 1, health: false, healthBonus: true, healthFrom: 'steps', pulley: {} },
  tomb: {},             // { id supprimé: timestamp } — pour la synchro
  u: 0,                 // dernière modification locale
});

function merge(d, s) {
  for (const k in d) {
    if (s[k] === undefined) s[k] = d[k];
    else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && s[k] && typeof s[k] === 'object') merge(d[k], s[k]);
  }
  return s;
}

// Nettoie toute donnée venant de l'extérieur (fichier importé, serveur, stockage) :
// identifiants et nombres ne peuvent contenir que des caractères sûrs, pour qu'aucune
// donnée piégée ne puisse injecter du HTML/JS une fois affichée.
const ID_KEYS = new Set(['id', 'exId', 'foodId', 'routineId', 'code']);
const NUM_KEYS = new Set(['w', 'r', 'grams', 'kcal', 'p', 'c', 'f', 'fib', 'sug', 'sat', 'salt', 'kg', 'sets', 'reps', 'rest',
  'target', 'start', 'end', 'serving', 'age', 'height', 'weight', 'activity', 'waterGoal', 'kcalOverride', 'total', 'water', 'u', 'kcalHint',
  'protKg', 'fatKg', 'portions', 'rate', 'weighDay', 'waist', 'hips', 'chest', 'arm', 'thigh', 'amount']);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export function sanitize(v, key = '') {
  if (Array.isArray(v)) return v.map(x => sanitize(x, key));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) if (!BAD_KEYS.has(k)) o[k] = sanitize(v[k], k);
    return o;
  }
  if (typeof v === 'string') {
    if (ID_KEYS.has(key)) return v.replace(/[^\w:.\-]/g, '_').slice(0, 100);
    if (NUM_KEYS.has(key)) return v.replace(/[^0-9.,\-]/g, '').slice(0, 16);
    if (key === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '1970-01-01';
    if (key === 'img') return /^https:\/\//.test(v) ? v : null;
    return v.slice(0, 500);
  }
  if (typeof v === 'number' && !Number.isFinite(v)) return 0;
  return v;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return merge(defaults(), sanitize(JSON.parse(raw)));
  } catch (e) { console.warn('load failed', e); }
  return defaults();
}

export const state = load();

// Corrections permanentes d'un aliment (portion, valeurs, nom) : appliquées partout où il réapparaît
// (scan, recherche, récents). { reset: true } = valeurs d'origine rétablies.
// Les formats trouvés par l'IA et la portion choisie (foods.formats) sont réappliqués aussi :
// entre une portion choisie et une correction à la main, la plus récente gagne.
export function withEdit(f) {
  const e = f && state.foods.edits?.[f.id], m = f && state.foods.formats?.[f.id];
  if (m) f = { ...f, formats: m.formats, formatsNote: m.note, ...(m.serving ? { serving: m.serving, portion: m.portion } : {}) };
  if (!e || e.reset) return f;
  const { t, orig, reset, ...v } = e;
  const out = { ...f, ...v, per100: { ...f.per100, ...v.per100 }, edited: true };
  if (m?.serving && m.t > (t || 0)) { out.serving = m.serving; out.portion = m.portion; }
  return out;
}

// Appelés après chaque modification locale (utilisé par la synchro)
export const saveHooks = [];

export function save({ silent = false } = {}) {
  if (!silent) state.u = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { console.error('save failed', e); }
  if (!silent) saveHooks.forEach(f => f());
}

export function replaceState(obj, { silent = false } = {}) {
  const fresh = merge(defaults(), sanitize(obj));
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, fresh);
  save({ silent });
}

// Mémorise une suppression pour qu'elle se propage aux autres appareils
export function tomb(id) {
  (state.tomb ||= {})[id] = Date.now();
}

export function resetAll() { localStorage.removeItem(KEY); }

// ---------- Helpers ----------
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
export const dk = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDk = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = parseDk(k); d.setDate(d.getDate() + n); return dk(d); };
export const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

export function day(k) {
  return (state.diary[k] ||= { meals: { breakfast: [], lunch: [], dinner: [], snack: [] }, water: 0 });
}

// ---------- Nutrition ----------
// ---------- Apple Santé (pas + dépense active, reçus via le Raccourci iPhone) ----------
// Copie locale de ce que le serveur a reçu ; chaque appareil la récupère lui-même à la synchro.
const HEALTH_KEY = 'life.health';
export const health = (() => { try { return JSON.parse(localStorage.getItem(HEALTH_KEY)) || { days: {}, workouts: [], updated: 0 }; } catch { return { days: {}, workouts: [], updated: 0 }; } })();
export function setHealth(h) {
  health.days = h.days || {}; health.workouts = h.workouts || []; health.updated = h.updated || 0;
  try { localStorage.setItem(HEALTH_KEY, JSON.stringify(health)); } catch {}
}
export const healthDay = k => (state.settings.health && health.days?.[k]) || null;
// Base sédentaire quand on connaît la vraie dépense active du jour (évite de compter l'activité deux fois)
export const SEDENTARY = 1.2;

// Kcal de marche calculées depuis les pas (coût net ≈ 0,5 kcal/kg/km, foulée ≈ 41,5 % de la taille),
// + kcal des séances Santé du jour qui ne font pas de pas (vélo, natation, rameur…).
const STEPLESS = /walk|marche|hik|randonn|run|course|jog|footing|trail/i;
export function stepsKcal(k, p = state.profile) {
  const hd = healthDay(k);
  if (!hd || !Number.isFinite(+hd.steps)) return null;
  const km = +hd.steps * (+p.height || 175) * 0.00415 / 1000;
  const walk = km * (+p.weight || 70) * 0.5;
  const [y, m, d] = k.split('-').map(Number);
  const t0 = new Date(y, m - 1, d).getTime(), t1 = t0 + 864e5;
  const extra = (health.workouts || []).filter(w => w.start >= t0 && w.start < t1 && !STEPLESS.test(w.type || '') && +w.kcal > 0)
    .reduce((a, w) => a + +w.kcal, 0);
  return { walk: Math.round(walk), extra: Math.round(extra), km, total: Math.round(walk + extra) };
}
export const fromSteps = () => state.settings.healthFrom !== 'kcal';

// Kcal estimées des séances notées dans Sport (hors séances importées de Santé, déjà comptées) :
// coût net = (MET − 1) × poids × durée ; MET ≈ 4,5 en muscu (repos compris), 7 en cardio.
const CARDIO = new Set(EXERCISES.filter(e => e.m === 'Cardio').map(e => e.id));
// kcal dépensées par une séance : MET 7 si surtout du cardio, sinon 4,5 (muscu), durée plafonnée à 2 h 30
export function sessionKcal(s, p = state.profile) {
  const min = Math.min(150, ((s.end || 0) - s.start) / 6e4);
  if (!(min >= 5)) return 0;
  const items = s.items || [];
  const cardio = items.length && items.filter(i => CARDIO.has(i.exId)).length * 2 > items.length;
  return Math.round(((cardio ? 7 : 4.5) - 1) * (+p.weight || 70) * min / 60);
}
export function trainingKcal(k, p = state.profile) {
  const [y, m, d] = k.split('-').map(Number);
  const t0 = new Date(y, m - 1, d).getTime(), t1 = t0 + 864e5;
  const list = [];
  for (const s of state.sessions || []) {
    if (s.src === 'sante' || !(s.start >= t0 && s.start < t1) || !s.end) continue;
    const min = Math.min(150, (s.end - s.start) / 6e4);
    if (min < 5) continue;
    list.push({ name: s.name || 'Séance', min: Math.round(min), kcal: sessionKcal(s, p) });
  }
  return { list, total: list.reduce((a, x) => a + x.kcal, 0) };
}


// k = jour 'YYYY-MM-DD' : si Apple Santé a envoyé la dépense active de ce jour, elle devient un bonus visible.
//  - mode auto : base = métabolisme × 1,2 (sédentaire) ± objectif, + bonus activité (au lieu du niveau d'activité estimé)
//  - objectif fixé à la main ou mode « mes grammes » : base = ton plan, + bonus activité (ajouté aux glucides)
// Retour : kcal = total du jour (base + bonus), goal = base, bonus = kcal actives ajoutées.
export function targets(p = state.profile, k = null) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
  const on = k && state.settings.health && state.settings.healthBonus !== false;
  const hd = on ? healthDay(k) : null;
  let steps = 0, train = 0, active = null;
  if (on && fromSteps()) {
    steps = hd ? stepsKcal(k, p)?.total ?? 0 : 0;
    train = trainingKcal(k, p).total;
    if (hd || train) active = steps + train;
  } else if (hd && Number.isFinite(+hd.kcal)) active = steps = Math.max(0, Math.round(+hd.kcal));
  const bonus = active ?? 0;
  const tdee = active !== null ? bmr * SEDENTARY + active : bmr * p.activity;
  // 1 kg de masse corporelle ≈ 7 700 kcal -> 1 100 kcal/jour pour 1 kg/semaine
  const rate = +p.rate || (p.goal === 'gain' ? 0.25 : 0.5);
  const adj = p.goal === 'lose' ? -rate * 1100 : p.goal === 'gain' ? rate * 1100 : 0;
  const autoBase = bmr * (active !== null ? SEDENTARY : p.activity) + adj;
  const base = { bmr: Math.round(bmr), tdee: Math.round(tdee), active, bonus, steps, train };

  // Mode « mes grammes » : les macros d'un plan diet, saisies telles quelles (le bonus activité va aux glucides)
  if (p.macroMode === 'grams') {
    const g = p.macroG || {};
    const P = Math.round(+g.p || 0), C = Math.round(+g.c || 0), F = Math.round(+g.f || 0);
    const fromMacros = P * 4 + C * 4 + F * 9;
    const goal = Math.round(p.kcalOverride || fromMacros || autoBase);
    return { ...base, goal, kcal: goal + bonus, p: P, c: C + Math.round(bonus / 4), f: F, fromMacros };
  }

  // Mode automatique : protéines et lipides en g/kg, les glucides prennent le reste des calories
  const goal = Math.round(p.kcalOverride || autoBase);
  const kcal = goal + bonus;
  const P = Math.round((p.protKg ?? 2) * p.weight);
  const F = Math.round((p.fatKg ?? 0.8) * p.weight);
  const C = Math.max(0, Math.round((kcal - P * 4 - F * 9) / 4));
  return { ...base, goal, kcal, p: P, c: C, f: F, fromMacros: P * 4 + C * 4 + F * 9 };
}

// Fibres, sucres, saturés, sel : optionnels (null = inconnu). Les anciennes entrées d'aliments de base
// sont complétées avec les valeurs actuelles de la base.
export const EXTRA_KEYS = ['fib', 'sug', 'sat', 'salt'];
const BASE_BY_ID = new Map(BASE_FOODS.map(f => [f.id, f.per100]));
export function per100Of(e) {
  const x = e.per100 || {};
  if (x.fib == null && String(e.foodId || '').startsWith('base:')) { const b = BASE_BY_ID.get(e.foodId); if (b) return { ...b, ...x, fib: b.fib, sug: b.sug, sat: b.sat, salt: b.salt }; }
  return x;
}
export function nutOf(x, grams) {
  const r = grams / 100, n = { kcal: x.kcal * r, p: x.p * r, c: x.c * r, f: x.f * r };
  for (const k of EXTRA_KEYS) n[k] = x[k] != null && Number.isFinite(+x[k]) ? +x[k] * r : null;
  return n;
}
export const entryNut = e => nutOf(per100Of(e), e.grams);

// Totaux ; « missing » = nombre d'aliments sans fibres connues (hors boissons et produits sans glucides)
export function sumEntries(list) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fib: 0, sug: 0, sat: 0, salt: 0, missing: 0 };
  for (const e of list) {
    const n = entryNut(e);
    for (const k of ['kcal', 'p', 'c', 'f']) t[k] += n[k];
    for (const k of EXTRA_KEYS) if (n[k] != null) t[k] += n[k];
    if (n.fib == null && n.kcal > 20) t.missing++;
  }
  return t;
}

export function dayTotals(k) {
  const d = state.diary[k];
  if (!d) return sumEntries([]);
  return sumEntries(Object.values(d.meals).flat());
}

// Repères du jour : fibres = objectif (14 g / 1 000 kcal, entre 25 et 45 g) ;
// sucres totaux < 100 g (ANSES), saturés < 10 % des kcal (OMS), sel < 5 g (OMS) = plafonds.
export function microTargets(kcal) {
  return {
    fib: Math.round(Math.min(45, Math.max(25, kcal * 14 / 1000))),
    sug: 100,
    sat: Math.round(kcal * 0.1 / 9),
    salt: 5,
  };
}

export const hasEntries = k => !!state.diary[k] && Object.values(state.diary[k].meals).some(m => m.length);
