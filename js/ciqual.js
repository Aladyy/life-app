// Table Ciqual 2025 de l'Anses (≈ 3 300 aliments génériques français) : chargée à la première recherche.
import { norm } from './ui.js';

let foods = null, loading = null;

const LIQUID = /\b(boissons?|eaux?|jus|nectars?|sodas?|laits?|vins?|bieres?|cafe|the|tisanes?|sirops?|bouillons?|cidres?|spiritueux|liqueurs?)\b/;

export function loadCiqual() {
  if (foods) return Promise.resolve(foods);
  if (!loading) loading = fetch('assets/ciqual.json').then(r => { if (!r.ok) throw new Error('ciqual ' + r.status); return r.json(); }).then(d => {
    foods = d.foods.map(([code, name, kcal, p, c, f, fib, sug, sat, salt, g]) => {
      const group = d.groups[g] || '';
      const per100 = { kcal, p, c, f };
      if (fib != null) per100.fib = fib;
      if (sug != null) per100.sug = sug;
      if (sat != null) per100.sat = sat;
      if (salt != null) per100.salt = salt;
      const liquid = LIQUID.test(norm(group)) && !/poudre|lyophilis|deshydrat/.test(norm(name));
      return { id: 'ciq:' + code, name, brand: group && group !== '-' && group !== 'Autres' ? 'Ciqual · ' + group : 'Ciqual (Anses)', per100, unit: liquid ? 'ml' : 'g', _n: norm(name) };
    });
    return foods;
  }).catch(e => { loading = null; throw e; });
  return loading;
}
export const ciqualReady = () => !!foods;

// Tous les mots doivent être présents (pluriel toléré). Les noms courts et ceux qui
// commencent par le premier mot passent devant (« riz basmati cuit » avant « salade de riz… »).
export function searchCiqual(q, limit = 25) {
  if (!foods) return [];
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (s, w) => s.includes(w) || (w.length > 3 && s.includes(w.replace(/s$/, '')));
  const hits = [];
  for (const f of foods) {
    if (!words.every(w => has(f._n, w))) continue;
    let score = f._n.length;
    if (f._n.startsWith(words[0].replace(/s$/, ''))) score -= 100;
    if (/infantile|bebe|nourrisson/.test(f._n)) score += 200;
    hits.push([score, f]);
  }
  return hits.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, f]) => { const { _n, ...food } = f; return food; });
}
