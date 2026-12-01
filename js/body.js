// Suivi du corps : pesée hebdomadaire, tendance de poids, dépense réelle (calories adaptatives), mensurations.
import { state, save, dk, addDays, parseDk, dayTotals, hasEntries, targets, num, tomb } from './store.js';
import { icon } from './icons.js';
import { actions, refresh, esc, fr, fr0, openSheet, sheetHead, toast, closeSheet, lineChart, relDay } from './ui.js';

export const MEASURES = [['waist', 'Tour de taille'], ['hips', 'Hanches'], ['chest', 'Poitrine'], ['arm', 'Bras'], ['thigh', 'Cuisse']];
export const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const KCAL_PER_KG = 7700;
// jusqu'à 2 décimales (0,25 kg/sem et non « 0,3 »)
export const fr2 = n => (Math.round((n || 0) * 100) / 100).toLocaleString('fr-FR');

const sortedW = () => [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
const sortedM = () => [...(state.measures || [])].sort((a, b) => a.date.localeCompare(b.date));
const dayDiff = (a, b) => Math.round((parseDk(b) - parseDk(a)) / 864e5);
const short = k => parseDk(k).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// ---------- Pesée de la semaine ----------
// date du jour de pesée de cette semaine (aujourd'hui, ou le dernier passé)
export function weighDate() {
  const wd = state.settings.weighDay ?? 1;
  const d = parseDk(dk());
  while (d.getDay() !== wd) d.setDate(d.getDate() - 1);
  return dk(d);
}
export const checkInDue = () => !state.weights.some(w => w.date >= weighDate());

// ---------- Tendance : régression linéaire sur les 6 dernières semaines ----------
// (avec une pesée par semaine, une pente sur plusieurs pesées lisse les variations d'eau)
export function weightTrend(days = 42) {
  const from = addDays(dk(), -days);
  const pts = sortedW().filter(w => w.date >= from);
  if (pts.length < 2) return null;
  const xs = pts.map(p => dayDiff(pts[0].date, p.date)), ys = pts.map(p => p.kg);
  const span = xs.at(-1);
  if (span < 7) return null;
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  const perDay = sxx ? sxy / sxx : 0;
  return { perDay, perWeek: perDay * 7, n, span, from: pts[0].date, to: pts.at(-1).date, smoothed: my + perDay * (span - mx) };
}

// ---------- Dépense réelle ----------
// dépense = apport moyen des jours notés − variation de poids × 7 700 kcal/kg
export function adaptiveTdee() {
  const tr = weightTrend();
  const need = { weighIns: 3, span: 14 };
  if (!tr || tr.n < need.weighIns || tr.span < need.span) return { ready: false, reason: 'weights', tr };
  const days = [];
  for (let k = tr.from; k < tr.to; k = addDays(k, 1)) days.push(k);
  const logged = days.filter(hasEntries);
  const ratio = days.length ? logged.length / days.length : 0;
  if (logged.length < 7 || ratio < 0.5) return { ready: false, reason: 'log', tr, ratio, logged: logged.length, days: days.length };
  const intake = logged.reduce((s, k) => s + dayTotals(k).kcal, 0) / logged.length;
  const tdee = intake - tr.perDay * KCAL_PER_KG;
  const conf = tr.n >= 4 && tr.span >= 21 && ratio >= 0.8 ? 'bonne' : 'moyenne';
  return { ready: true, tdee, intake, ratio, tr, conf, logged: logged.length, days: days.length };
}

export const rateOf = p => +p.rate || (p.goal === 'gain' ? 0.25 : 0.5);
export function suggestedKcal(tdee, p = state.profile) {
  const r = rateOf(p);
  const adj = p.goal === 'lose' ? -r * 1100 : p.goal === 'gain' ? r * 1100 : 0;
  return Math.round((tdee + adj) / 10) * 10;
}

// ---------- Cartes ----------
export function checkInCard() {
  const today = dk() === weighDate();
  return `<div class="card checkin">
    <div class="ico">${icon('scale')}</div>
    <div style="flex:1;min-width:0"><b>Pesée de la semaine</b>
      <p class="muted small">${today ? `C'est ${DAYS[state.settings.weighDay ?? 1]} : pèse-toi le matin, à jeun.` : `Prévue ${DAYS[state.settings.weighDay ?? 1]}, pas encore faite.`}</p></div>
    <button class="btn sm primary" data-act="checkIn">Me peser</button>
  </div>`;
}

export function weightCardBody() {
  const w = sortedW(), last = w.at(-1), tr = weightTrend();
  const trendTxt = tr
    ? `<span class="delta ${tr.perWeek <= 0 ? 'down' : 'up'} tnum">${tr.perWeek > 0 ? '+' : ''}${fr2(tr.perWeek)} kg/sem</span><span class="muted small">tendance sur ${Math.round(tr.span / 7)} sem.</span>`
    : `<span class="muted small">${w.length < 2 ? 'Tendance après 2 pesées' : 'Tendance après 1 semaine'}</span>`;
  return `
    <div style="display:flex;align-items:baseline;gap:10px;margin-bottom:10px;flex-wrap:wrap">
      <span class="big-num tnum">${last ? fr(last.kg) : '—'}</span><span class="muted">kg</span>${trendTxt}
    </div>
    ${lineChart(w.slice(-60).map(x => ({ label: short(x.date), v: x.kg })))}
    <div class="row-actions" style="margin-top:12px">
      <button class="btn primary" data-act="checkIn">${icon('scale')} Pesée / mensurations</button>
      ${w.length ? `<button class="btn ghost" data-act="weightHistory">Historique</button>` : ''}
    </div>`;
}

export function tdeeCard() {
  const p = state.profile, t = targets(), a = adaptiveTdee();
  const goalTxt = p.goal === 'lose' ? `perdre ${fr2(rateOf(p))} kg/sem` : p.goal === 'gain' ? `prendre ${fr2(rateOf(p))} kg/sem` : 'maintenir ton poids';
  let body;
  if (!a.ready && a.reason === 'weights') {
    const n = a.tr?.n || state.weights.length;
    body = `<p class="muted small">Il me faut <b>au moins 3 pesées sur 2 semaines</b> et la plupart de tes repas notés pour calculer ta vraie dépense.</p>
      <div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, n / 3 * 100)}%"></i></div>
      <p class="muted small" style="margin-top:6px">${Math.min(n, 3)}/3 pesées${a.tr ? ` sur ${a.tr.span} jours` : ''}</p>`;
  } else if (!a.ready) {
    body = `<p class="muted small">Tu as noté tes repas ${a.logged} jours sur ${a.days} depuis ta première pesée. Note au moins la moitié de tes journées (idéalement toutes) pour une estimation fiable.</p>`;
  } else {
    const sug = suggestedKcal(a.tdee), diff = sug - t.kcal;
    body = `
      <div class="target" style="margin-bottom:12px">
        <div class="main"><b class="tnum">${fr0(a.tdee)}</b><span>dépense réelle / jour</span></div>
        <div><b class="tnum">${fr0(t.tdee)}</b><span>estimée par la formule</span></div>
        <div><b class="tnum">${fr0(a.intake)}</b><span>mangé en moyenne</span></div>
      </div>
      <p class="muted small">Sur ${Math.round(a.tr.span / 7)} semaines : ${a.logged}/${a.days} jours notés, poids ${a.tr.perWeek <= 0 ? 'en baisse' : 'en hausse'} de ${fr2(Math.abs(a.tr.perWeek))} kg/sem. Fiabilité : <b>${a.conf}</b>.</p>
      <div class="suggest">
        <div><span class="muted small">Pour ${goalTxt}</span><b class="tnum">${fr0(sug)} kcal / jour</b>
          <span class="muted small">${Math.abs(diff) < 50 ? 'Ton objectif actuel est déjà bon.' : `Objectif actuel : ${fr0(t.kcal)} (${diff > 0 ? '+' : ''}${fr0(diff)})`}</span></div>
        ${Math.abs(diff) >= 50 ? (p.macroMode === 'grams'
          ? `<p class="muted small">Tu suis les grammes de ton plan diet : vois avec ta diététicienne pour viser environ ${fr0(sug)} kcal.</p>`
          : `<button class="btn sm primary" data-act="applyTdee" data-k="${sug}">Appliquer</button>`) : ''}
      </div>`;
  }
  return `<div class="card">
    <div class="card-head"><h2>Dépense réelle</h2><span class="sub">calories adaptatives</span></div>
    ${body}
    <p class="muted small" style="margin-top:10px">Calcul : ce que tu manges en moyenne, corrigé par l'évolution réelle de ton poids (1 kg ≈ 7 700 kcal). Note tout ce que tu manges : des oublis feraient sous-estimer ta dépense.</p>
  </div>`;
}

let selMeasure = 'waist';
export function measuresCard() {
  const m = sortedM();
  if (!m.length) return `<div class="card">
    <div class="card-head"><h2>Mensurations</h2></div>
    <p class="muted small" style="margin-bottom:12px">Tour de taille, hanches, poitrine, bras, cuisse. En sèche, le tour de taille baisse parfois alors que la balance stagne.</p>
    <button class="btn" data-act="checkIn">${icon('plus')} Ajouter mes mesures</button></div>`;
  const latest = k => [...m].reverse().find(x => x[k] > 0);
  const first = k => m.find(x => x[k] > 0);
  const tiles = MEASURES.map(([k, l]) => {
    const a = latest(k), b = first(k);
    if (!a) return '';
    const d = a && b && a !== b ? a[k] - b[k] : null;
    return `<button class="stat measure ${selMeasure === k ? 'on' : ''}" data-act="pickMeasure" data-k="${k}">
      <span>${l}</span><b class="tnum">${fr(a[k])} cm</b>
      ${d != null ? `<span class="delta ${d <= 0 ? 'down' : 'up'} tnum">${d > 0 ? '+' : ''}${fr(Math.round(d * 10) / 10)} cm</span>` : '<span class="muted small">—</span>'}</button>`;
  }).join('');
  const pts = m.filter(x => x[selMeasure] > 0).map(x => ({ label: short(x.date), v: x[selMeasure] }));
  return `<div class="card">
    <div class="card-head"><h2>Mensurations</h2><span class="sub">${relDay(parseDk(m.at(-1).date))}</span></div>
    <div class="measures">${tiles}</div>
    <p class="muted small" style="margin:10px 0 4px">${MEASURES.find(x => x[0] === selMeasure)[1]} (cm)</p>
    ${lineChart(pts, { h: 170 })}
    <div class="row-actions" style="margin-top:12px">
      <button class="btn" data-act="checkIn">${icon('plus')} Nouvelles mesures</button>
      <button class="btn ghost" data-act="measureHistory">Historique</button>
    </div></div>`;
}

// ---------- Saisie : poids + mensurations ----------
function checkInHtml(date) {
  const w = state.weights.find(x => x.date === date), m = (state.measures || []).find(x => x.date === date) || {};
  const lastM = k => [...sortedM()].reverse().find(x => x[k] > 0)?.[k];
  const lastW = sortedW().at(-1)?.kg;
  return `${sheetHead('Pesée et mensurations', 'Le matin, à jeun, après être passé aux toilettes')}
    <div class="stack">
      <label class="field"><span>Date</span><input id="ci-date" class="input" type="date" max="${dk()}" value="${date}" data-change="ciDate"></label>
      <label class="field"><span>Poids</span><div class="input-unit"><input id="ci-kg" class="input tnum" inputmode="decimal" value="${w ? fr(w.kg) : ''}" placeholder="${lastW ? fr(lastW) : ''}"><em>kg</em></div></label>
      <details ${Object.keys(m).length > 1 ? 'open' : ''}><summary>Mensurations (optionnel, en cm)</summary>
        <div class="form-grid" style="margin-top:10px">${MEASURES.map(([k, l]) => `<label class="field"><span>${l}</span>
          <div class="input-unit"><input id="ci-${k}" class="input tnum" inputmode="decimal" value="${m[k] ? fr(m[k]) : ''}" placeholder="${lastM(k) ? fr(lastM(k)) : ''}"><em>cm</em></div></label>`).join('')}</div>
        <p class="muted small" style="margin-top:8px">Taille : au niveau du nombril. Bras et cuisse : au plus large, toujours du même côté.</p>
      </details>
    </div>
    <div class="sheet-actions"><button class="btn" data-act="closeSheet">Annuler</button><button class="btn primary" data-act="ciSave">Enregistrer</button></div>`;
}
let ciDate = dk();

Object.assign(actions, {
  checkIn: () => { ciDate = dk(); openSheet(() => checkInHtml(ciDate)); },
  ciDate: el => { if (el.value && el.value <= dk()) { ciDate = el.value; openSheet(() => checkInHtml(ciDate)); } },
  ciSave: () => {
    const date = document.getElementById('ci-date').value || dk();
    if (date > dk()) return toast('Date dans le futur');
    const raw = document.getElementById('ci-kg').value.trim();
    const kg = num(raw);
    if (raw && !(kg > 20 && kg < 400)) return toast('Poids invalide');
    const vals = {};
    for (const [k] of MEASURES) { const v = num(document.getElementById(`ci-${k}`).value); if (v) { if (!(v > 5 && v < 300)) return toast('Mesure invalide'); vals[k] = v; } }
    if (!raw && !Object.keys(vals).length) return toast('Indique ton poids ou une mesure');
    if (raw) {
      state.weights = state.weights.filter(x => x.date !== date);
      state.weights.push({ date, kg });
      const latest = sortedW().at(-1);
      if (latest) state.profile.weight = latest.kg;
    }
    if (Object.keys(vals).length) {
      state.measures = (state.measures || []).filter(x => x.date !== date);
      state.measures.push({ date, ...vals });
    }
    save(); closeSheet(); refresh();
    toast(raw ? 'Pesée enregistrée' : 'Mesures enregistrées', 'check');
  },
  applyTdee: el => {
    state.profile.kcalOverride = +el.dataset.k;
    save(); refresh(); toast(`Objectif réglé à ${fr0(+el.dataset.k)} kcal`, 'check');
  },
  pickMeasure: el => { selMeasure = el.dataset.k; refresh(); },
  measureHistory: () => {
    const m = [...sortedM()].reverse();
    openSheet(() => `${sheetHead('Historique des mensurations')}
      <div class="list">${m.map(x => `<div class="item"><div class="main"><div class="name">${parseDk(x.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        <div class="meta" style="white-space:normal">${MEASURES.filter(([k]) => x[k]).map(([k, l]) => `${l} ${fr(x[k])}`).join(' · ')}</div></div>
        <button class="icon-btn" data-act="delMeasure" data-d="${esc(x.date)}" aria-label="Supprimer">${icon('trash')}</button></div>`).join('')}</div>`);
  },
  delMeasure: el => {
    tomb('m:' + el.dataset.d);
    state.measures = (state.measures || []).filter(x => x.date !== el.dataset.d);
    save(); refresh(); actions.measureHistory();
  },
});
