// Budget : import des relevés bancaires (CSV / OFX), catégories, statistiques. Aucune connexion à la banque.
import { state, uid } from './store.js';
import { norm } from './ui.js';

// ---------- Catégories ----------
// [id, libellé, couleur]  (income / transfer ne comptent pas comme dépenses)
export const CATS = [
  ['groceries', 'Courses', '#22c55e'],
  ['food', 'Restos & livraison', '#f97316'],
  ['transport', 'Transport', '#3b82f6'],
  ['housing', 'Logement', '#a855f7'],
  ['bills', 'Factures & énergie', '#eab308'],
  ['subs', 'Abonnements', '#ec4899'],
  ['health', 'Santé', '#14b8a6'],
  ['sport', 'Sport', '#84cc16'],
  ['shopping', 'Shopping', '#f43f5e'],
  ['leisure', 'Loisirs & sorties', '#06b6d4'],
  ['travel', 'Voyages', '#0ea5e9'],
  ['bank', 'Banque & frais', '#64748b'],
  ['cash', 'Retraits', '#94a3b8'],
  ['other', 'Autre', '#9ca3af'],
  ['income', 'Revenus', '#16a34a'],
  ['transfer', 'Virements internes', '#6b7280'],
];
export const catById = id => CATS.find(c => c[0] === id) || CATS.find(c => c[0] === 'other');
export const isSpendCat = c => c !== 'income' && c !== 'transfer';

// Règles par défaut (libellés courants en France) — les règles de l'utilisateur passent avant
const BUILTIN = [
  ['transfer', /\b(vir(ement)?\s+(interne|permanent|vers|de)\s+.*(livret|ldd|lep|pel|epargne|compte joint))|virement interne|vers livret/],
  ['income', /\b(salaire|paie|traitement|caf\b|pole emploi|france travail|cpam rembours|remboursement|remb\b|prime|indemnit)/],
  ['groceries', /\b(carrefour|leclerc|auchan|lidl|aldi|intermarche|monoprix|franprix|casino|super u|hyper u|u express|netto|picard|biocoop|naturalia|grand frais|g20|spar|cora|match|leader price|la vie claire)/],
  ['food', /\b(uber ?eats|deliveroo|just ?eat|mcdo|mc donald|burger king|kfc|quick|domino|pizza|o.?tacos|subway|starbucks|paul\b|brioche doree|restaurant|resto|brasserie|cafe|bar\b|boulangerie|sushi|kebab|five guys|big fernand)/],
  ['transport', /\b(sncf|ratp|navigo|uber\b|bolt|heetch|blablacar|total(energies)?|esso|shell|\bbp\b|avia|station|carburant|peage|autoroute|sanef|vinci autoroute|aprr|indigo|parking|lime|tier|dott|transavia|easyjet|ryanair|air france)/],
  ['subs', /\b(netflix|spotify|deezer|disney|prime video|amazon prime|canal\+?|youtube|apple\.com|icloud|google (one|storage|play)|playstation|xbox|nintendo|chatgpt|openai|anthropic|claude|adobe|microsoft 365|dropbox|molotov|dazn|crunchyroll)/],
  ['bills', /\b(edf|engie|totalenergies electricite|ekwateur|eau |veolia|suez|saur|free (mobile|telecom)|free\b|orange|sfr|bouygues|sosh|red by sfr|b&you|assurance|maif|macif|matmut|axa|allianz|groupama|gmf|mma)/],
  ['housing', /\b(loyer|foncia|nexity|citya|syndic|charges copro|taxe fonciere|habitation)/],
  ['health', /\b(pharmacie|doctolib|medecin|docteur|dentiste|kine|osteo|opticien|mutuelle|hopital|clinique|laboratoire|labo)/],
  ['sport', /\b(basic ?fit|fitness park|neoness|keepcool|l.?orange bleue|on air|cmg|salle de sport|decathlon|go sport|intersport|myprotein|prozis|nutrimuscle)/],
  ['shopping', /\b(amazon|amzn|fnac|darty|boulanger|cdiscount|zara|h&m|uniqlo|kiabi|primark|ikea|leroy merlin|castorama|action\b|vinted|zalando|shein|temu|aliexpress|sephora|nocibe)/],
  ['leisure', /\b(cinema|ugc|pathe|gaumont|mk2|fnac spectacles|ticketmaster|steam|epic games|bowling|concert|musee|parc)/],
  ['travel', /\b(airbnb|booking|hotel|ibis|novotel|accor|abritel|expedia|trainline|ouigo)/],
  ['bank', /\b(frais|commission|cotisation|agios|interets debiteurs|carte (gold|premier|visa)|tenue de compte|forfait)/],
  ['cash', /\b(retrait|dab|distributeur)/],
];

// Libellé « marchand » stable : sans préfixes bancaires, dates, numéros de carte ou de référence
export function merchantKey(label) {
  return norm(label)
    .replace(/\[(n°|iban)\]/g, ' ')
    .replace(/\b(paiement|achat|carte|cb|cb\*|prlv|prelevement|sepa|vir|virement|recu|emis|instantane|inst|de|du|le|la|facture|fact|ech|echeance|dont frais)\b/g, ' ')
    .replace(/\b\d{1,2}[\/.-]\d{1,2}([\/.-]\d{2,4})?\b/g, ' ')
    .replace(/[x*]{2,}\d*|\d{4,}/g, ' ')
    .replace(/[^a-z0-9&+ ]/g, ' ')
    .replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
}

export function categorize(label, amount) {
  const key = merchantKey(label), n = norm(label);
  const rule = (state.finance?.rules || []).find(r => r.match && key.includes(r.match));
  if (rule) return rule.cat;
  for (const [cat, re] of BUILTIN) if (re.test(n)) return (cat === 'income' && amount < 0) ? 'other' : cat;
  return amount > 0 ? 'income' : 'other';
}

// ---------- Nettoyage (aucun numéro de compte, IBAN ou carte n'est conservé) ----------
export function cleanLabel(s) {
  return String(s || '')
    .replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?\b/gi, '[IBAN]')
    .replace(/\b(?:\d[ -]?){12,19}\b/g, '[n°]')
    .replace(/\b\d{8,}\b/g, '[n°]')
    .replace(/\s+/g, ' ').trim().slice(0, 120);
}

// ---------- Lecture des fichiers ----------
export async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); }   // exports français souvent en Windows-1252
}

const pad = n => String(n).padStart(2, '0');
export function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  m = s.match(/^(\d{4})(\d{2})(\d{2})/);   // OFX : 20261130…
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
export function parseAmount(s) {
  let t = String(s ?? '').replace(/[€\s  ]|EUR/gi, '');
  if (!t) return null;
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');   // 1.234,56
  else t = t.replace(/,/g, '');                                          // 1,234.56
  const neg = /^\(.*\)$/.test(t) || t.endsWith('-');
  const n = parseFloat(t.replace(/[()]/g, '').replace(/-$/, ''));
  return Number.isFinite(n) ? (neg ? -Math.abs(n) : n) : null;
}

export function parseOFX(text) {
  const out = [];
  for (const block of text.split(/<STMTTRN>/i).slice(1)) {
    const get = tag => (block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i')) || [])[1]?.trim();
    const date = parseDate(get('DTPOSTED')), amount = parseAmount(get('TRNAMT'));
    const label = [get('NAME'), get('MEMO')].filter(Boolean).join(' ');
    if (date && amount != null) out.push({ date, label, amount });
  }
  return out;
}

function splitCSVLine(line, d) {
  const cells = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === d && !q) { cells.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

// Analyse un CSV : délimiteur, ligne d'en-tête, colonnes devinées (modifiables par l'utilisateur)
export function analyzeCSV(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  const d = [';', ',', '\t'].map(c => [c, lines.slice(0, 20).reduce((n, l) => n + l.split(c).length, 0)]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = lines.map(l => splitCSVLine(l, d));
  // en-tête = 1re ligne qui contient un mot « date » ; sinon 1re ligne dont une cellule est une date
  let h = rows.findIndex(r => r.some(c => /date/i.test(c)) && r.length >= 3);
  const firstData = rows.findIndex(r => r.some(c => parseDate(c)));
  if (h < 0 || h > firstData) h = firstData > 0 ? firstData - 1 : -1;
  const header = h >= 0 ? rows[h] : rows[firstData].map((_, i) => `Colonne ${i + 1}`);
  const data = rows.slice(h >= 0 ? h + 1 : firstData).filter(r => r.length >= Math.min(3, header.length));
  const find = re => header.findIndex(c => re.test(norm(c)));
  const map = {
    date: (() => { const i = find(/date\s*(d.)?op/); return i >= 0 ? i : find(/date/); })(),
    label: (() => { const i = find(/libelle|description|detail|intitule|nature|operation/); return i >= 0 ? i : find(/label|memo/); })(),
    amount: find(/^montant|amount|somme/),
    debit: find(/debit/),
    credit: find(/credit/),
  };
  if (map.date < 0) map.date = header.findIndex((_, i) => data.slice(0, 5).every(r => parseDate(r[i])));
  if (map.amount < 0 && map.debit < 0) map.amount = header.findIndex((_, i) => i !== map.date && data.slice(0, 5).every(r => parseAmount(r[i]) != null));
  if (map.label < 0) map.label = header.findIndex((_, i) => i !== map.date && i !== map.amount && data.slice(0, 5).some(r => /[a-z]{3}/i.test(r[i] || '')));
  return { header, data, map };
}

export function csvToTx({ data, map }) {
  const out = [];
  for (const r of data) {
    const date = parseDate(r[map.date]);
    let amount = map.amount >= 0 ? parseAmount(r[map.amount]) : null;
    if (amount == null && (map.debit >= 0 || map.credit >= 0)) {
      const db = map.debit >= 0 ? parseAmount(r[map.debit]) : null, cr = map.credit >= 0 ? parseAmount(r[map.credit]) : null;
      amount = (cr ? Math.abs(cr) : 0) - (db ? Math.abs(db) : 0);
      if (!db && !cr) amount = null;
    }
    if (date && amount != null && amount !== 0) out.push({ date, label: r[map.label] || '', amount });
  }
  return out;
}

// Identifiant stable : réimporter la même période ne crée pas de doublons
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
export function prepareImport(rows) {
  const seen = new Map(), existing = new Set((state.finance?.tx || []).map(t => t.id));
  const fresh = [];
  for (const r of rows) {
    const label = cleanLabel(r.label);
    const base = `${r.date}|${r.amount.toFixed(2)}|${norm(label)}`;
    const n = (seen.get(base) || 0) + 1; seen.set(base, n);
    const id = 'tx:' + hash(base + '|' + n);
    if (existing.has(id)) continue;
    fresh.push({ id, date: r.date, label, amount: Math.round(r.amount * 100) / 100, cat: categorize(label, r.amount) });
  }
  return { fresh, skipped: rows.length - fresh.length };
}

// ---------- Statistiques ----------
export const monthOf = d => d.slice(0, 7);
export function addMonths(m, n) { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
export const monthLabel = m => { const [y, mo] = m.split('-').map(Number); const s = new Date(y, mo - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };

export const txOfMonth = m => (state.finance?.tx || []).filter(t => monthOf(t.date) === m && !t.hidden);

export function monthStats(m) {
  const tx = txOfMonth(m);
  const byCat = {};
  let spend = 0, income = 0;
  for (const t of tx) {
    if (t.cat === 'transfer') continue;
    if (t.cat === 'income') { income += t.amount; continue; }
    byCat[t.cat] = (byCat[t.cat] || 0) - t.amount;   // dépenses en positif (remboursements déduits)
    spend -= t.amount;
  }
  return { tx, byCat, spend, income, net: income - spend };
}

// moyenne des 3 mois précédents (seulement les mois qui ont des opérations)
export function avgPrev(m, n = 3) {
  const months = Array.from({ length: n }, (_, i) => addMonths(m, -(i + 1))).filter(x => txOfMonth(x).length);
  if (!months.length) return null;
  const sums = { spend: 0, income: 0, byCat: {} };
  for (const x of months) {
    const s = monthStats(x);
    sums.spend += s.spend; sums.income += s.income;
    for (const [c, v] of Object.entries(s.byCat)) sums.byCat[c] = (sums.byCat[c] || 0) + v;
  }
  const k = months.length;
  return { months: k, spend: sums.spend / k, income: sums.income / k, byCat: Object.fromEntries(Object.entries(sums.byCat).map(([c, v]) => [c, v / k])) };
}

// Abonnements et prélèvements récurrents : même marchand, montant quasi identique (±3 %), environ tous les mois,
// au moins 2 fois. Les achats du quotidien (courses, restos, transport, shopping, retraits) en sont exclus.
const NOT_SUB = new Set(['groceries', 'food', 'transport', 'shopping', 'cash', 'travel', 'income', 'transfer']);
export function subscriptions() {
  const groups = new Map();
  for (const t of state.finance?.tx || []) {
    if (t.amount >= 0 || NOT_SUB.has(t.cat) || t.hidden) continue;
    const k = merchantKey(t.label);
    if (!k) continue;
    (groups.get(k) || groups.set(k, []).get(k)).push(t);
  }
  const out = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    const last = list.at(-1), amt = -last.amount;
    const similar = list.filter(t => Math.abs(-t.amount - amt) <= Math.max(0.5, amt * 0.03));
    if (similar.length < 2) continue;
    const gaps = similar.slice(1).map((t, i) => (new Date(t.date) - new Date(similar[i].date)) / 864e5);
    const monthly = gaps.filter(g => g >= 25 && g <= 35).length >= Math.max(1, gaps.length - 1);
    const recent = (Date.now() - new Date(last.date)) / 864e5 < 45;
    if (monthly && recent) out.push({ key: k, label: last.label, amount: amt, count: similar.length, last: last.date, cat: last.cat });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

// ---------- Résumé envoyé à l'assistant (anonymisé : ni IBAN, ni numéro de compte, ni nom de banque) ----------
export function assistantContext(m) {
  const lines = [];
  const eur = v => `${Math.round(v * 100) / 100} €`;
  const s = monthStats(m), prev = monthStats(addMonths(m, -1)), avg = avgPrev(m);
  const budgets = state.finance?.budgets || {};
  lines.push(`Mois analysé : ${monthLabel(m)} (opérations jusqu'au ${s.tx.map(t => t.date).sort().at(-1) || '—'})`);
  lines.push(`Dépenses : ${eur(s.spend)} · Revenus : ${eur(s.income)} · Solde du mois : ${eur(s.net)}`);
  lines.push(`Mois précédent : dépenses ${eur(prev.spend)}, revenus ${eur(prev.income)}`);
  if (avg) lines.push(`Moyenne des ${avg.months} mois précédents : dépenses ${eur(avg.spend)}, revenus ${eur(avg.income)}`);
  lines.push('\nDépenses par catégorie (ce mois | mois précédent | moyenne | budget) :');
  const cats = new Set([...Object.keys(s.byCat), ...Object.keys(prev.byCat), ...Object.keys(budgets)]);
  for (const c of cats) if (isSpendCat(c)) lines.push(`- ${catById(c)[1]} : ${eur(s.byCat[c] || 0)} | ${eur(prev.byCat[c] || 0)} | ${avg ? eur(avg.byCat[c] || 0) : '—'} | ${budgets[c] ? eur(budgets[c]) : '—'}`);
  const merch = new Map();
  for (const t of s.tx) if (t.amount < 0 && isSpendCat(t.cat)) { const k = merchantKey(t.label) || t.label; const e = merch.get(k) || { n: 0, v: 0, cat: t.cat }; e.n++; e.v -= t.amount; merch.set(k, e); }
  lines.push('\nPrincipaux marchands ce mois (total, nombre d\'opérations) :');
  [...merch.entries()].sort((a, b) => b[1].v - a[1].v).slice(0, 25).forEach(([k, e]) => lines.push(`- ${k} : ${eur(e.v)} (${e.n}×, ${catById(e.cat)[1]})`));
  const subs = subscriptions();
  if (subs.length) {
    lines.push(`\nAbonnements détectés (${eur(subs.reduce((a, x) => a + x.amount, 0))}/mois) :`);
    subs.forEach(x => lines.push(`- ${x.key} : ${eur(x.amount)}/mois (dernier le ${x.last})`));
  }
  lines.push('\nOpérations du mois (date | libellé | montant | catégorie) :');
  s.tx.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 120).forEach(t => lines.push(`${t.date} | ${t.label} | ${eur(t.amount)} | ${catById(t.cat)[1]}`));
  return lines.join('\n').slice(0, 30000);
}

export const newRule = (match, cat) => ({ id: 'rule:' + uid(), match, cat });
