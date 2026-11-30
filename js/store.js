// État de l'app, persistance locale et calculs nutrition.
const KEY = 'life.v1';

const defaults = () => ({
  v: 1,
  profile: {
    sex: 'm', age: 30, height: 178, weight: 75,
    activity: 1.55, goal: 'maintain', kcalOverride: null,
    macros: { c: 50, p: 20, f: 30 }, waterGoal: 2500,
  },
  diary: {},            // { 'YYYY-MM-DD': { meals: {breakfast:[],lunch:[],dinner:[],snack:[]}, water: ml } }
  foods: { recent: [], custom: [] },
  weights: [],          // [{ date, kg }]
  exercises: [],        // exercices perso
  routines: [],         // [{ id, name, items: [{ exId, sets, reps, rest }] }]
  sessions: [],         // séances terminées
  active: null,         // séance en cours
  settings: { theme: 'auto', rest: 90, onboarded: false },
});

function merge(d, s) {
  for (const k in d) {
    if (s[k] === undefined) s[k] = d[k];
    else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && s[k] && typeof s[k] === 'object') merge(d[k], s[k]);
  }
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return merge(defaults(), JSON.parse(raw));
  } catch (e) { console.warn('load failed', e); }
  return defaults();
}

export const state = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { console.error('save failed', e); }
}

export function replaceState(obj) {
  const fresh = merge(defaults(), obj);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, fresh);
  save();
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
export function targets(p = state.profile) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
  const tdee = bmr * p.activity;
  const adj = { lose: -500, maintain: 0, gain: 300 }[p.goal] ?? 0;
  const kcal = Math.round(p.kcalOverride || tdee + adj);
  const m = p.macros;
  return {
    bmr: Math.round(bmr), tdee: Math.round(tdee), kcal,
    p: Math.round(kcal * m.p / 100 / 4),
    c: Math.round(kcal * m.c / 100 / 4),
    f: Math.round(kcal * m.f / 100 / 9),
  };
}

export function entryNut(e) {
  const r = e.grams / 100, x = e.per100;
  return { kcal: x.kcal * r, p: x.p * r, c: x.c * r, f: x.f * r };
}

export function sumEntries(list) {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const e of list) { const n = entryNut(e); for (const k in t) t[k] += n[k]; }
  return t;
}

export function dayTotals(k) {
  const d = state.diary[k];
  if (!d) return { kcal: 0, p: 0, c: 0, f: 0 };
  return sumEntries(Object.values(d.meals).flat());
}

export const hasEntries = k => !!state.diary[k] && Object.values(state.diary[k].meals).some(m => m.length);
