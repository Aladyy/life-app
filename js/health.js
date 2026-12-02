// Apple Santé : séances reçues via le Raccourci iPhone / Health Auto Export -> séances dans Sport.
import { state, save } from './store.js';

// Type d'activité Santé (français ou anglais) -> exercice Life. null = ignoré (la muscu se note dans l'app).
const TYPES = [
  [/strength|muscu|weight|renfo|halt[eè]ro/, null],
  [/trail/, 'trail'],
  [/run|course|jog|footing/, 'run'],
  [/walk|marche|hik|randonn/, 'walking'],
  [/cycl|bike|biking|v[eé]lo|spinning/, 'bike'],
  [/row|rameur|aviron/, 'rower'],
  [/ellip/, 'elliptical'],
  [/swim|natation|nage|piscine/, 'swim'],
  [/stair|escalier|step/, 'stairs'],
  [/hiit|interval|fractionn/, 'hiit'],
  [/rope|corde/, 'rope'],
  [/box|kick/, 'boxing'],
];
const TIME_TYPES = new Set(['hiit', 'rope', 'boxing']);
const IMPORT_DAYS = 30;

export function exForType(type) {
  const t = String(type || '').toLowerCase();
  for (const [re, id] of TYPES) if (re.test(t)) return id;
  return 'cardio-other';
}

// Ajoute aux séances les activités Santé pas encore importées (ni supprimées par l'utilisateur).
export function importWorkouts(list, exName) {
  const have = new Set(state.sessions.map(s => s.id));
  const since = Date.now() - IMPORT_DAYS * 864e5;
  let added = 0;
  for (const w of list || []) {
    if (!w?.id || have.has(w.id) || state.tomb?.[w.id] || !(w.start >= since)) continue;
    const exId = exForType(w.type);
    if (!exId) continue;
    const min = Math.max(0, +w.min || 0);
    const set = TIME_TYPES.has(exId) ? { w: 0, r: Math.round(min * 60) } : { w: +w.km || 0, r: Math.round(min * 10) / 10 };
    state.sessions.push({
      id: w.id, name: exId === 'cardio-other' ? String(w.type).slice(0, 60) : exName(exId),
      start: +w.start, end: Math.max(+w.end || 0, +w.start + min * 6e4), src: 'sante',
      ...(Number.isFinite(+w.kcal) && w.kcal !== null ? { kcal: Math.round(+w.kcal) } : {}),
      items: [{ exId, sets: [set] }],
    });
    added++;
  }
  if (added) { state.sessions.sort((a, b) => a.start - b.start); save(); }
  return added;
}
