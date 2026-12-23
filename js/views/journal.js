// Journal alimentaire : résumé du jour, repas, eau, ajout d'aliments.
import { state, save, day, dk, addDays, parseDk, targets, dayTotals, entryNut, sumEntries, uid, num, hasEntries, tomb, healthDay, stepsKcal, fromSteps, trainingKcal, nutOf, microTargets, per100Of, withEdit } from '../store.js';
import { MEALS, BASE_FOODS, plural } from '../data.js';
import { icon } from '../icons.js';
import { mascotEmpty } from '../mascot.js';
import { actions, refresh, esc, r0, fr, fr0, norm, openSheet, refreshSheet, closeSheet, sheetHead, toast, confirmSheet } from '../ui.js';
import { searchOFF, fetchProduct, scanBarcode, storeQuery } from '../off.js';
import { loadCiqual, searchCiqual, ciqualReady } from '../ciqual.js';
import { sync, apiPost } from '../sync.js';
import { checkInDue, checkInCard } from '../body.js';

let cur = dk();
// Repas repliés : aujourd'hui, un repas se replie une fois son créneau passé ; un tap sur le titre l'ouvre ou le referme
const mealOpen = {};   // { 'YYYY-MM-DD:breakfast': true|false } choix manuel, prioritaire
function isCollapsed(m) {
  const k = `${cur}:${m.id}`;
  if (k in mealOpen) return !mealOpen[k];
  return cur === dk() && m.until != null && new Date().getHours() >= m.until;
}
export const setJournalDay = k => { cur = k; };

function dayLabel(k) {
  const t = dk();
  if (k === t) return "Aujourd'hui";
  if (k === addDays(t, -1)) return 'Hier';
  if (k === addDays(t, 1)) return 'Demain';
  return parseDk(k).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

const defaultMeal = () => { const h = new Date().getHours(); return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 18 ? 'snack' : 'dinner'; };

// Anneau : jaune = mangé ; arc orange en fin d'anneau = kcal gagnées grâce à l'activité (Apple Santé)
function ring(val, goal, steps = 0, train = 0) {
  const R = 58, C = 2 * Math.PI * R, pct = goal ? Math.min(val / goal, 1) : 0;
  const left = goal - val;
  // arcs en fin d'anneau : orange = pas, violet = séances (ce que l'activité te laisse manger en plus)
  const arc = (cls, from, len) => len > 0 ? `<circle class="${cls}" cx="70" cy="70" r="${R}" stroke-dasharray="${Math.max(0, len * C - 4).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-from * C - 2).toFixed(1)}"/>` : '';
  const bt = goal ? Math.min(train / goal, 1) : 0, bs = goal ? Math.min(steps / goal, 1 - bt) : 0;
  const arcs = arc('bonus', 1 - bt - bs, bs) + arc('train', 1 - bt, bt);
  return `<div class="ring ${left < 0 ? 'over' : ''}">
    <svg viewBox="0 0 140 140"><circle class="track" cx="70" cy="70" r="${R}"/>${arcs}<circle class="val" cx="70" cy="70" r="${R}" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
    <div class="center"><b class="tnum">${fr0(Math.abs(left))}</b><span>${left < 0 ? 'kcal en trop' : 'kcal restantes'}</span></div></div>`;
}

const macro = (cls, label, v, goal) => `<div class="macro ${cls}">
  <div class="lbl"><span>${label}</span><b class="tnum">${r0(v)} g</b></div>
  <div class="bar"><i style="width:${goal ? Math.min(100, v / goal * 100) : 0}%"></i></div>
  <div class="of tnum">sur ${goal} g</div></div>`;

// Fibres (objectif à atteindre) ; sucres, saturés, sel (plafonds à ne pas dépasser)
function microCard(tot, kcal) {
  const g = microTargets(kcal);
  const row = (k, label, goal, isMax) => {
    const v = tot[k], pct = goal ? Math.min(100, v / goal * 100) : 0;
    const st = isMax ? (v > goal ? 'over' : v > goal * 0.85 ? 'near' : '') : (v >= goal ? 'done' : '');
    return `<div class="micro ${st}"><div class="lbl"><span>${label}</span><b class="tnum">${k === 'salt' ? fr(v) : r0(v)}<small> / ${goal} g${isMax ? ' max' : ''}</small></b></div>
      <div class="bar"><i style="width:${pct}%"></i></div></div>`;
  };
  return `<details class="micros-box"${microOpen ? ' open' : ''}>
    <summary data-act="microToggle"><span>Fibres, sucres, saturés, sel</span><span class="muted small tnum">Fibres ${r0(tot.fib)} / ${g.fib} g</span></summary>
    <div class="micros">${row('fib', 'Fibres', g.fib, false)}${row('sug', 'Sucres', g.sug, true)}${row('sat', 'Saturés', g.sat, true)}${row('salt', 'Sel', g.salt, true)}</div>
    ${tot.missing ? `<p class="muted small" style="margin-top:8px">${tot.missing} ${plural('aliment', tot.missing)} sans ces valeurs (ajout rapide, produit mal renseigné) : les totaux sont un minimum.</p>` : ''}
    <p class="muted small" style="margin-top:6px">Fibres : 14 g / 1 000 kcal, elles calent et aident la digestion. Plafonds : sucres totaux 100 g (ANSES), saturés 10 % des kcal, sel 5 g (OMS).</p>
  </details>`;
}
let microOpen = false;

// Pas + dépense active venant d'Apple Santé (si connecté dans Profil)
function activityCard(t) {
  if (!state.settings.health) return '';
  const hd = healthDay(cur);
  const at = hd?.at ? new Date(hd.at * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  const steps = fromSteps();
  const sk = hd && steps ? stepsKcal(cur) : null;
  const tr = steps ? trainingKcal(cur) : { list: [], total: 0 };
  const off = state.settings.healthBonus === false;
  const dot = c => `<i class="legend" style="background:var(--${c})"></i>`;
  const lines = [];
  if (hd) lines.push(sk ? `${dot('fat')}Pas : ≈ ${fr(sk.km)} km → <b>${fr0(sk.total)} kcal</b>${sk.extra ? ` (dont ${fr0(sk.extra)} de séances Santé)` : ''}` : `${dot('fat')}Énergie active Santé : <b>${fr0(hd.kcal || 0)} kcal</b>`);
  for (const x of tr.list) lines.push(`${dot('train')}${esc(x.name)} · ${x.min} min → <b>≈ ${fr0(x.kcal)} kcal</b>`);
  if (!hd && !tr.list.length) return `<div class="card activity"><div class="ico">${icon('steps')}</div><div class="info">
      <div class="t"><b>Activité</b><span class="muted small">Pas encore de données</span></div>
      <p class="muted small">Ton objectif utilise ton niveau d'activité du profil en attendant l'envoi du Raccourci ou ta première séance du jour.</p></div></div>`;
  return `<div class="card activity">
    <div class="ico">${icon('steps')}</div>
    <div class="info">
      <div class="t"><b>Activité</b><span class="muted small">${hd ? `Apple Santé${at ? ' · ' + at : ''}` : 'Séances du jour'}</span></div>
      <div class="act-kpis">${hd ? `<span><b class="tnum">${fr0(hd.steps || 0)}</b> pas</span>` : ''}${tr.total ? `<span class="train">${icon('dumbbell')}<b class="tnum">${fr0(tr.total)}</b> kcal séances</span>` : ''}</div>
      <p class="muted small">${lines.join('<br>')}</p>
      <p class="muted small" style="margin-top:4px">${off ? 'Bonus activité désactivé dans Profil : ton objectif ne bouge pas.' : `Ajoutées à ton objectif : <b>+${fr0(t.bonus)} kcal</b> (arcs ${t.train ? 'orange et violet' : 'orange'} de l'anneau).`}</p>
    </div></div>`;
}

export function journalView() {
  const t = targets(state.profile, cur), tot = dayTotals(cur), d = state.diary[cur];
  const water = d?.water || 0, wg = state.profile.waterGoal;
  const onboard = !state.settings.onboarded ? `<div class="card note" style="display:flex;gap:12px;align-items:center">
      <div style="flex:1">Renseigne ton profil pour calculer ton objectif calorique personnalisé.</div>
      <a class="btn sm primary" href="#profil">Profil</a></div>` : '';

  return `
  <div class="page-head">
    <h1>Journal</h1>
    <div class="day-switch">
      <button class="icon-btn" data-act="jDay" data-d="-1" aria-label="Jour précédent">${icon('left')}</button>
      <button class="day-label" data-act="jToday" aria-label="Ouvrir le calendrier">${icon('calendar')}<span>${dayLabel(cur)}</span></button>
      <button class="icon-btn" data-act="jDay" data-d="1" aria-label="Jour suivant">${icon('right')}</button>
    </div>
  </div>
  <div class="grid-2">
    <div class="stack sticky-col">
      ${onboard}
      ${cur === dk() && state.settings.onboarded && checkInDue() ? checkInCard() : ''}
      <div class="card">
        <div class="summary">
          ${ring(tot.kcal, t.kcal, t.steps, t.train)}
          <div class="kpis">
            <div class="kpi"><span>Objectif</span><b class="tnum">${fr0(t.goal)}</b></div>
            ${t.active !== null && (t.steps || !t.train) ? `<div class="kpi bonus"><span>${icon('flame')}${t.train ? 'Pas' : 'Activité'}</span><b class="tnum">+${fr0(t.steps)}</b></div>` : ''}
            ${t.train ? `<div class="kpi train"><span>${icon('dumbbell')}Sport</span><b class="tnum">+${fr0(t.train)}</b></div>` : ''}
            <div class="kpi"><span>Mangé</span><b class="tnum">${fr0(tot.kcal)}</b></div>
            <div class="kpi"><span>Reste</span><b class="tnum">${fr0(t.kcal - tot.kcal)}</b></div>
          </div>
        </div>
        <div class="macros">
          ${macro('p', 'Protéines', tot.p, t.p)}
          ${macro('c', 'Glucides', tot.c, t.c)}
          ${macro('f', 'Lipides', tot.f, t.f)}
        </div>
        ${microCard(tot, t.kcal)}
      </div>
      ${activityCard(t)}
      <div class="card water">
        <div class="ico">${icon('drop')}</div>
        <div class="info">
          <div class="t"><b>Eau</b><span class="muted tnum">${fr(water / 1000)} / ${fr(wg / 1000)} L</span></div>
          <div class="bar"><i style="width:${Math.min(100, water / wg * 100)}%"></i></div>
        </div>
        <button class="icon-btn" data-act="water" data-v="-250" aria-label="Retirer 250 ml">${icon('minus')}</button>
        <button class="add-btn" data-act="water" data-v="250" aria-label="Ajouter 250 ml">${icon('plus')}</button>
      </div>
    </div>
    <div class="stack">
      ${MEALS.map(m => mealCard(m, d?.meals[m.id] || [])).join('')}
    </div>
  </div>`;
}

function mealCard(m, list) {
  const s = sumEntries(list);
  const closed = isCollapsed(m);
  const title = `<button class="meal-toggle" data-act="toggleMeal" data-m="${m.id}" aria-expanded="${!closed}">
        <h2>${m.label}${list.length ? `<span class="meal-kcal tnum">${fr0(s.kcal)} kcal</span>` : ''}</h2>${icon('down')}</button>`;
  if (closed) return `<div class="card meal closed">
    <div class="card-head">
      ${title}
      <div style="display:flex;gap:4px;align-items:center">
        <span class="muted small">${list.length ? `${list.length} ${plural('aliment', list.length)}` : 'Rien noté'}</span>
        <button class="add-btn" data-act="addFood" data-m="${m.id}" aria-label="Ajouter à ${m.label}">${icon('plus')}</button>
      </div>
    </div></div>`;
  return `<div class="card meal">
    <div class="card-head">
      ${title}
      <div style="display:flex;gap:4px">
        ${!list.length ? `<button class="icon-btn" data-act="copyMeal" data-m="${m.id}" title="Copier depuis la veille" aria-label="Copier depuis la veille">${icon('copy')}</button>`
          : `<button class="icon-btn" data-act="saveMeal" data-m="${m.id}" title="Enregistrer ce repas" aria-label="Enregistrer ${m.label} comme repas type">${icon('bookmark')}</button>`}
        <button class="icon-btn" data-act="scanMeal" data-m="${m.id}" title="Scanner un code-barres" aria-label="Scanner un code-barres pour ${m.label}">${icon('scan')}</button>
        <button class="add-btn" data-act="addFood" data-m="${m.id}" aria-label="Ajouter à ${m.label}">${icon('plus')}</button>
      </div>
    </div>
    ${list.length ? `<div class="list">${list.map(e => {
      const n = entryNut(e);
      return `<button class="item" data-act="editEntry" data-m="${m.id}" data-id="${e.id}">
        <div class="main"><div class="name">${esc(e.name)}</div>
        ${e.quick && e.name === 'Ajout rapide' ? '' : `<div class="meta">${e.quick ? 'Ajout rapide' : qtyText(e)}${e.brand && !e.quick ? ' · ' + esc(e.brand) : ''}</div>`}
        <div class="macro-line"><span class="p"><b>P</b>${r0(n.p)}</span><span class="c"><b>G</b>${r0(n.c)}</span><span class="f"><b>L</b>${r0(n.f)}</span></div></div>
        <div class="end tnum">${fr0(n.kcal)}<small>kcal</small></div></button>`;
    }).join('')}</div>` : `<p class="muted small" style="padding:2px 0 4px">Rien pour l'instant</p>`}
  </div>`;
}

// ---------- Actions journal ----------
Object.assign(actions, {
  jDay: el => { cur = addDays(cur, +el.dataset.d); refresh(); },
  jToday: () => openCalendar(),
  calNav: el => { calMonth.setMonth(calMonth.getMonth() + +el.dataset.d); refreshSheet(); },
  calPick: el => { cur = el.dataset.k; closeSheet(); refresh(); },
  calToday: () => { cur = dk(); closeSheet(); refresh(); },
  water: el => {
    const d = day(cur);
    d.water = Math.max(0, d.water + +el.dataset.v);
    save(); refresh();
  },
  copyMeal: el => {
    const m = el.dataset.m, prev = state.diary[addDays(cur, -1)]?.meals[m] || [];
    if (!prev.length) return toast('Rien à copier depuis la veille');
    day(cur).meals[m].push(...prev.map(e => ({ ...structuredClone(e), id: uid() })));
    save(); refresh(); toast(`${prev.length} aliment(s) copié(s)`, 'check');
  },
  addFood: el => { mealOpen[`${cur}:${el.dataset.m}`] = true; openAddFood(el.dataset.m); },
  microToggle: el => { microOpen = !microOpen; el.parentElement.open = microOpen; },
  toggleMeal: el => { const m = MEALS.find(x => x.id === el.dataset.m); mealOpen[`${cur}:${m.id}`] = isCollapsed(m); refresh(); },
  editEntry: el => {
    adoptAiFoods();
    const e = state.diary[cur].meals[el.dataset.m].find(x => x.id === el.dataset.id);
    if (!e) return;
    if (e.quick) openQuick(el.dataset.m, e);
    else openDetail({ id: e.foodId, name: e.name, brand: e.brand, per100: per100Of(e), serving: e.serving, code: e.code, unit: e.unit, portion: e.portion }, el.dataset.m, e);
  },
});

// ---------- Calendrier ----------
let calMonth = new Date();
function openCalendar() {
  const d = parseDk(cur);
  calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  openSheet(calendarHtml);
}

function calendarHtml() {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const first = new Date(y, m, 1), offset = (first.getDay() + 6) % 7;
  const nDays = new Date(y, m + 1, 0).getDate();
  const today = dk(), goal = targets().kcal;
  const gymDays = new Set(state.sessions.map(s => dk(new Date(s.start))));
  if (state.active) gymDays.add(dk(new Date(state.active.start)));

  // Stats du mois
  let logged = 0, kcalSum = 0, onTarget = 0, workouts = 0;
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span></span>');
  for (let n = 1; n <= nDays; n++) {
    const k = dk(new Date(y, m, n));
    const has = hasEntries(k), kcal = has ? dayTotals(k).kcal : 0;
    const gym = gymDays.has(k);
    let st = '';
    if (has) {
      logged++; kcalSum += kcal;
      const r = kcal / goal;
      st = r > 1.1 ? 'over' : r >= 0.9 ? 'ok' : 'under';
      if (st === 'ok') onTarget++;
    }
    if (gym) workouts++;
    cells.push(`<button class="cal-day ${k === cur ? 'sel' : ''} ${k === today ? 'today' : ''} ${k > today ? 'future' : ''}" data-act="calPick" data-k="${k}"
      aria-label="${parseDk(k).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}${has ? `, ${r0(kcal)} kcal` : ''}${gym ? ', séance' : ''}">
      <span class="cal-n">${n}</span>
      <span class="cal-marks">${st ? `<i class="nut ${st}"></i>` : ''}${gym ? `<i class="gym"></i>` : ''}</span>
    </button>`);
  }
  const title = calMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return `${sheetHead('Calendrier')}
    <div class="cal-head">
      <button class="icon-btn" data-act="calNav" data-d="-1" aria-label="Mois précédent">${icon('left')}</button>
      <b>${title.charAt(0).toUpperCase() + title.slice(1)}</b>
      <button class="icon-btn" data-act="calNav" data-d="1" aria-label="Mois suivant">${icon('right')}</button>
    </div>
    <div class="cal-grid cal-dow">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="cal-grid">${cells.join('')}</div>
    <div class="legend cal-legend">
      <span><i class="nut ok"></i>Dans l'objectif</span><span><i class="nut under"></i>En dessous</span>
      <span><i class="nut over"></i>Au-dessus</span><span><i class="gym"></i>Séance</span>
    </div>
    <div class="stats" style="margin-top:14px">
      <div class="stat"><b class="tnum">${logged}</b><span>jours suivis</span></div>
      <div class="stat"><b class="tnum">${logged ? fr0(kcalSum / logged) : '—'}</b><span>kcal / jour</span></div>
      <div class="stat"><b class="tnum">${workouts}</b><span>séances</span></div>
    </div>
    <div class="sheet-actions"><button class="btn primary" data-act="calToday">Revenir à aujourd'hui</button></div>`;
}

// ---------- Recherche d'aliments ----------
let add = { meal: 'lunch', q: '', results: null, loading: false, error: false };
let searchT = null;

let showAllCiq = false;
function openAddFood(meal) {
  adoptAiFoods();
  loadCiqual().then(() => { if (add.q.trim()) paintResults(); }).catch(() => {});
  ed = null;   // on sort de l'éditeur de repas s'il était ouvert
  add = { meal: meal || defaultMeal(), q: '', results: null, loading: false, error: false };
  openSheet(addHtml, { onMount: body => { const i = body.querySelector('#food-q'); if (matchMedia('(min-width:700px)').matches) i?.focus(); } });
}

function addHtml() {
  const label = MEALS.find(m => m.id === add.meal).label;
  const picking = !!ed?.picking;
  return `${picking ? sheetHead('Ajouter au repas', `« ${esc(ed.name || 'Nouveau repas')} »`) : sheetHead('Ajouter un aliment', `${label} · ${dayLabel(cur)}`)}
    <div class="stack">
      <div class="search-bar">
        <div class="search" style="flex:1">${icon('search')}<input id="food-q" class="input" type="search" placeholder="Rechercher (ex. skyr, riz, banane)" value="${esc(add.q)}" data-input="foodQ" autocomplete="off" enterkeyhint="search"></div>
      </div>
      <div class="row-actions">
        <button class="btn sm primary" data-act="scanFood">${icon('scan')} Scanner</button>
        ${sync.available && !picking ? `<button class="btn sm primary" data-act="photoFood" title="Analyser une photo du plat">${icon('camera')} Photo</button>` : ''}
        <button class="btn sm" data-act="quickAdd" title="Saisir directement des kcal / macros">${icon('bolt')} Rapide</button>
        <button class="btn sm" data-act="newFood" title="Créer un aliment">${icon('plus')} Créer</button>
      </div>
      <div id="food-results">${resultsHtml()}</div>
    </div>
    ${picking ? `<div class="sheet-actions"><button class="btn" data-act="edBack">${icon('left')} Retour au repas</button></div>` : ''}`;
}

const foodRow = f => {
  const kcal = f.per100?.kcal ?? f.kcalHint;
  return `<button class="item" data-act="pickFood" data-id="${esc(f.id)}">
    ${f.img ? `<img class="thumb" src="${esc(f.img)}" alt="" loading="lazy">` : `<span class="thumb">${icon('food')}</span>`}
    <div class="main"><div class="name">${esc(f.name)}</div><div class="meta">${esc(f.brand || '')}</div></div>
    <div class="end tnum">${kcal != null ? fr0(kcal) : '—'}<small>kcal/100 ${f.unit === 'ml' ? 'ml' : 'g'}</small></div></button>`;
};

let lastShown = new Map();
function resultsHtml() {
  lastShown = new Map();
  const q = norm(add.q.trim());
  const sections = [];
  const reg = (title, list) => { if (!list.length) return; list = list.map(withEdit); list.forEach(f => lastShown.set(f.id, f)); sections.push(`<div class="list-label">${title}</div><div class="list">${list.map(foodRow).join('')}</div>`); };
  if (!ed?.picking) {
    const saved = (state.savedMeals || []).filter(sm => !q || norm(sm.name).includes(q));
    const head = `<div class="list-label list-label-row"><span>Mes repas</span><button class="link-btn" data-act="newMeal">${icon('plus')} Créer un repas</button></div>`;
    if (saved.length) sections.push(`${head}<div class="list">${saved.map(savedRow).join('')}</div>`);
    else if (!q) sections.push(`${head}<p class="muted small" style="padding:2px 4px 6px">Enregistre les repas que tu manges souvent pour les ajouter en un tap.</p>`);
  }
  if (!q) {
    reg('Récents', state.foods.recent.slice(0, 15));
    reg('Mes aliments', state.foods.custom);
    if (!sections.length) sections.push(mascotEmpty('gourmand', 'Cherche un aliment, scanne un code-barres ou fais un ajout rapide.', 'small'));
    return sections.join('');
  }
  const words = q.split(/\s+/);
  const match = f => { const s = norm(f.name + ' ' + (f.brand || '')); return words.every(w => s.includes(w) || (w.length > 3 && s.includes(w.replace(/s$/, '')))); };  // pluriel toléré (« crus » trouve « cru »)
  const seen = new Set();
  const uniq = l => l.filter(f => !seen.has(f.id) && seen.add(f.id));
  reg('Mes aliments', uniq([...state.foods.custom, ...state.foods.recent].filter(match)));
  reg('Aliments de base', uniq(BASE_FOODS.filter(match)));
  // table Ciqual (Anses) : aliments génériques, sauf si on cherche un magasin
  if (!storeQuery(add.q.trim()).store) {
    if (ciqualReady()) reg('Ciqual · table de l’Anses', uniq(searchCiqual(add.q.trim(), showAllCiq ? 80 : 12)));
    if (ciqualReady() && !showAllCiq && searchCiqual(add.q.trim(), 13).length > 12) sections.push(`<button class="link-btn more-ciq" data-act="moreCiqual">Voir plus d'aliments Ciqual</button>`);
  }
  if (add.loading) sections.push(`<div class="list-label">Open Food Facts</div><div class="spinner"></div>`);
  else if (add.error) sections.push(`<div class="empty small">Recherche en ligne indisponible (hors connexion ?).</div>`);
  else if (add.results) { const st = storeQuery(add.q.trim()).store; reg(st ? `Open Food Facts · vendus chez ${st.replace('E.Leclerc', 'Leclerc').replace('Magasins U', 'Super U')}` : 'Open Food Facts', uniq(add.results)); }
  if (!sections.length && !add.loading) sections.push(`<div class="empty small">Aucun résultat. Essaie un autre mot ou crée l'aliment.</div>`);
  if (sync.available && add.q.trim().length >= 3) sections.push(`<button class="item ai-row" data-act="aiEstimate">
      <span class="thumb">${icon('sparkle')}</span>
      <div class="main"><div class="name">Demander à l'IA : « ${esc(add.q.trim())} »</div>
      <div class="meta">Elle cherche le poids de la portion et les valeurs du produit</div></div>${icon('right')}</button>`);
  return sections.join('');
}
const paintResults = () => { const el = document.getElementById('food-results'); if (el) el.innerHTML = resultsHtml(); };

Object.assign(actions, {
  moreCiqual: () => { showAllCiq = true; paintResults(); },
  foodQ: el => {
    showAllCiq = false;
    add.q = el.value;
    add.results = null; add.error = false;
    clearTimeout(searchT);
    const q = add.q.trim();
    add.loading = q.length >= 2;
    paintResults();
    if (q.length < 2) return;
    searchT = setTimeout(async () => {
      try { const r = await searchOFF(q); if (add.q.trim() === q) { add.results = r; add.loading = false; paintResults(); } }
      catch (e) { if (e.name !== 'AbortError' && add.q.trim() === q) { add.loading = false; add.error = true; paintResults(); } }
    }, 350);
  },
  pickFood: async el => {
    const f = lastShown.get(el.dataset.id);
    if (!f) return;
    if (f.partial) {
      el.style.opacity = .5;
      const full = await fetchProduct(f.code).catch(() => null);
      el.style.opacity = 1;
      if (!full || full.missing) return toast('Valeurs nutritionnelles manquantes pour ce produit');
      return openDetail(full, add.meal);
    }
    openDetail(f, add.meal);
  },
  scanMeal: el => { add = { meal: el.dataset.m, q: '', results: null, loading: false, error: false }; actions.scanFood(); },
  scanFood: async () => {
    const code = await scanBarcode();
    if (!code) return;
    toast('Recherche du produit…');
    const p = await fetchProduct(code).catch(() => null);
    if (!p) return toast('Produit introuvable — crée-le manuellement');
    if (p.missing) return toast(`${p.name} : valeurs nutritionnelles manquantes`);
    openDetail(p, add.meal);
  },
  quickAdd: () => openQuick(add.meal),
  newFood: () => openNewFood(),
});

// ---------- Fiche aliment (quantité) ----------
let fd = null;

// Quantité : soit en portions (« 2 œufs »), soit en g / ml. 1 ml est compté comme 1 g pour les calculs.
const unitOf = f => f.unit === 'ml' ? 'ml' : 'g';
const hasPortion = f => +f.serving > 0;
const fdGramsNow = () => fd.mode === 'portion' ? fd.count * fd.food.serving : fd.grams;
export const qtyText = e => {
  const u = unitOf(e);
  return e.portions ? `${fr(e.portions)} ${esc(plural(e.portion || 'portion', e.portions))} · ${fr(e.grams)} ${u}` : `${fr(e.grams)} ${u}`;
};

function openDetail(food, meal, entry = null, tpl = undefined) {
  food = entry ? withFormats(food) : withEdit(food);
  const byPortion = entry ? !!entry.portions && hasPortion(food) : hasPortion(food) && !!food.portion;
  fd = {
    food, meal, entry,
    mode: byPortion ? 'portion' : 'qty',
    count: entry?.portions || 1,
    grams: entry ? entry.grams : (food.serving || 100),
    // tpl : l'aliment va dans le repas en cours de composition ({ i } = index modifié, null = ajout)
    tpl: tpl !== undefined ? tpl : (ed?.picking ? { i: null } : null),
  };
  openSheet(detailHtml, { onMount: b => { const i = b.querySelector('#fd-g, #fd-n'); if (i && matchMedia('(min-width:700px)').matches) { i.focus(); i.select(); } } });
}

function qtyBlock() {
  const f = fd.food, u = unitOf(f), label = f.portion || 'portion';
  const toggle = hasPortion(f) ? `<div class="seg">
      <button class="${fd.mode === 'portion' ? 'on' : ''}" data-act="fdMode" data-v="portion">${esc(plural(label, 2).replace(/^./, c => c.toUpperCase()))}</button>
      <button class="${fd.mode === 'qty' ? 'on' : ''}" data-act="fdMode" data-v="qty">${u === 'ml' ? 'Millilitres' : 'Grammes'}</button></div>` : '';
  if (fd.mode === 'portion') {
    return `${toggle}
      <div class="stepper">
        <button class="btn icon" data-act="fdStep" data-d="-1" aria-label="Moins">${icon('minus')}</button>
        <input id="fd-n" class="input tnum" inputmode="decimal" value="${fr(fd.count)}" data-input="fdCount" aria-label="Nombre de ${esc(plural(label, 2))}">
        <button class="btn icon" data-act="fdStep" data-d="1" aria-label="Plus">${icon('plus')}</button>
      </div>
      <p class="muted small" id="fd-plabel" style="text-align:center">${portionText()}</p>
      <div class="chips" style="justify-content:center">${[0.5, 1, 2, 3, 4].map(n => `<button class="chip" data-act="fdCountSet" data-n="${n}">${n === 0.5 ? '½' : n}</button>`).join('')}</div>
      ${formatsBlock()}`;
  }
  const chips = [...new Set([f.serving, ...(u === 'ml' ? [100, 200, 250, 330, 500] : [50, 100, 150, 200])].filter(Boolean))];
  return `${toggle}
    <label class="field"><span>Quantité</span>
      <div class="input-unit"><input id="fd-g" class="input tnum" inputmode="decimal" value="${fd.grams}" data-input="fdGrams"><em>${u}</em></div></label>
    <div class="chips">${chips.map(g => `<button class="chip" data-act="fdSet" data-g="${g}">${g === f.serving ? `1 ${esc(label)} · ${fr(g)} ${u}` : `${g} ${u}`}</button>`).join('')}</div>
    ${formatsBlock()}`;
}
const portionText = () => {
  const f = fd.food, u = unitOf(f), l = f.portion || 'portion';
  if (fd.count === 1) return `1 ${esc(l)} = <b>${fr(f.serving)} ${u}</b>`;
  return `${fr(fd.count)} ${esc(plural(l, fd.count))} = <b>${fr(fdGramsNow())} ${u}</b> · 1 ${esc(l)} = ${fr(f.serving)} ${u}`;
};

// Formats connus du produit : paquet entier (Open Food Facts) + formats trouvés par l'IA (biscuit, sachet…)
function knownFormats(f) {
  const list = [...(f.formats || [])];
  if (f.pack && !list.some(x => Math.abs(x.grams - f.pack) < 0.5)) list.push({ label: 'paquet entier', grams: f.pack });
  return list.filter(x => x.grams > 0);
}
const canAskFormats = f => sync.available && sync.loggedIn && !String(f.id || '').startsWith('base:') && !(f.formats?.length);

function formatsBlock() {
  const f = fd.food, u = unitOf(f), list = knownFormats(f);
  const isCur = x => hasPortion(f) && Math.abs(x.grams - f.serving) < 0.5 && x.label === f.portion;
  const chips = list.map(x => `<button class="chip ${isCur(x) ? 'on' : ''}" data-act="fdFormat" data-l="${esc(x.label)}" data-g="${x.grams}">1 ${esc(x.label)} · ${fr(x.grams)} ${u}</button>`).join('');
  const ask = fd.formatsLoading
    ? `<p class="muted small formats-wait"><span class="spinner"></span> Recherche des formats du produit…</p>`
    : canAskFormats(f) ? `<button class="btn sm ghost ai-ask" data-act="fdAskFormats">${icon('sparkle')} ${f.formats ? 'Aucun format trouvé la dernière fois · réessayer' : "Pas sûr de la portion ? Trouver les formats avec l'IA"}</button>` : '';
  if (!chips && !ask && !f.formatsNote) return '';
  return `<div class="formats">
      ${chips ? `<span class="formats-title">Formats du produit</span><div class="chips" style="flex-wrap:wrap">${chips}</div>` : ''}
      ${f.formatsNote ? `<p class="muted small">${esc(f.formatsNote)}</p>` : ''}
      ${ask}
    </div>`;
}

// mémorise les formats / la portion choisie sur l'aliment (récents ou aliments perso) pour les prochaines fois
function persistFood(f) {
  if (String(f.id || '').startsWith('custom:')) {
    const i = state.foods.custom.findIndex(x => x.id === f.id);
    if (i >= 0) state.foods.custom[i] = { ...state.foods.custom[i], serving: f.serving, portion: f.portion, formats: f.formats, formatsNote: f.formatsNote };
    else addCustom(f);
  } else if (f.id && !String(f.id).startsWith('base:')) {
    rememberFood(f);
    // gardé à part des « Récents » (limités à 40) : retrouvé au prochain scan ou à la prochaine recherche
    (state.foods.formats ||= {})[f.id] = { formats: f.formats || [], note: f.formatsNote || '', serving: f.serving || null, portion: f.portion || null, t: Date.now() };
  }
  save();
}
const addCustom = ({ edited, kcalHint, partial, ...f }) => { state.foods.custom.unshift(f); };
// fiche ouverte depuis le journal : les formats déjà trouvés, sans toucher à la portion notée ce jour-là
function withFormats(f) {
  const c = state.foods.custom.find(x => x.id === f.id), m = state.foods.formats?.[f.id];
  if (c) return { ...f, formats: c.formats, formatsNote: c.formatsNote };
  return m ? { ...f, formats: m.formats, formatsNote: m.note } : f;
}

// ---------- Aliments trouvés par l'IA : gardés dans « Mes aliments » ----------
// identifiant tiré du nom : le même produit redemandé ne crée pas de doublon, même sur deux appareils
const aiId = name => 'custom:ai-' + norm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
function keepAiFood(e) {
  let id = aiId(e.name);
  if (state.tomb?.[id]) id = 'custom:' + uid();   // supprimé avant : la synchro effacerait l'ancien identifiant
  const food = { id, name: e.name, brand: e.brand, unit: 'g', serving: e.serving || e.grams, portion: e.portion || 'portion', per100: { ...e.per100 } };
  const i = state.foods.custom.findIndex(x => x.id === id);
  if (i < 0) state.foods.custom.unshift(food);
  else if (!state.foods.custom[i].mine) state.foods.custom[i] = { ...state.foods.custom[i], ...food };   // corrigé à la main : on n'y touche pas
  return id;
}
// Anciennes entrées (identifiant commun « ai » / « photo ») : on récupère les aliments déjà payés en analyses
function adoptAiFoods() {
  const old = x => x.foodId === 'ai' || x.foodId === 'photo';
  const items = [
    ...Object.keys(state.diary).sort().reverse().flatMap(k => Object.values(state.diary[k].meals || {}).flat()),
    ...(state.savedMeals || []).flatMap(m => m.items),
  ].filter(old);
  for (const e of items) {
    const id = aiId(e.name);
    if (e.brand !== 'Aliment de base' && !state.tomb?.[id] && !state.foods.custom.some(x => x.id === id))
      state.foods.custom.push({ id, name: e.name, brand: e.brand, unit: 'g', serving: e.serving || e.grams, portion: e.portion || 'portion', per100: { ...e.per100 } });
    e.foodId = id;
  }
  const shared = state.foods.recent.some(f => f.id === 'ai' || f.id === 'photo');
  if (shared) state.foods.recent = state.foods.recent.filter(f => f.id !== 'ai' && f.id !== 'photo');
  for (const k of ['ai', 'photo']) if (state.foods.edits) delete state.foods.edits[k];
  if (items.length || shared) save({ silent: true });
}

const nutFor = (per100, g) => nutOf(per100 || {}, g);
const nutBig = n => `<div class="nut-big"><div><b class="tnum">${fr0(n.kcal)}</b><span>kcal</span></div>
  <div class="p"><b class="tnum">${fr(n.p)}</b><span>Protéines</span></div><div class="c"><b class="tnum">${fr(n.c)}</b><span>Glucides</span></div><div class="f"><b class="tnum">${fr(n.f)}</b><span>Lipides</span></div></div>${microLine(n)}`;
// fibres / sucres / saturés / sel de la quantité choisie (seulement ceux qu'on connaît)
const MICRO = [['fib', 'Fibres'], ['sug', 'Sucres'], ['sat', 'Saturés'], ['salt', 'Sel']];
const microLine = n => { const parts = MICRO.filter(([k]) => n[k] != null).map(([k, l]) => `<span>${l} <b class="tnum">${fr(n[k])} g</b></span>`);
  return parts.length ? `<div class="micro-line">${parts.join('')}</div>` : ''; };

function detailHtml() {
  const f = fd.food, x = f.per100;
  const rows = [['Énergie', `${fr0(x.kcal)} kcal`], ['Protéines', `${fr(x.p)} g`], ['Glucides', `${fr(x.c)} g`], ['dont sucres', x.sug != null ? `${fr(x.sug)} g` : null], ['Lipides', `${fr(x.f)} g`], ['dont saturés', x.sat != null ? `${fr(x.sat)} g` : null], ['Fibres', x.fib != null ? `${fr(x.fib)} g` : null], ['Sel', x.salt != null ? `${fr(x.salt)} g` : null]].filter(r => r[1]);
  return `${sheetHead(esc(f.name), esc(f.brand || ''))}
    <div class="stack">
      ${qtyBlock()}
      ${fd.tpl ? '' : `<div class="seg">${MEALS.map(m => `<button class="${m.id === fd.meal ? 'on' : ''}" data-act="fdMeal" data-m="${m.id}">${m.label.replace('Petit-déjeuner', 'Matin')}</button>`).join('')}</div>`}
      <div id="fd-nut">${nutBig(nutFor(x, fdGramsNow()))}</div>
      <details><summary>Valeurs pour 100 ${unitOf(f)}</summary><table class="nut-table">${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table></details>
      <button class="link-btn fd-edit" data-act="feOpen">${icon('edit')} ${f.edited ? 'Aliment corrigé · modifier' : 'Portion ou valeurs fausses ? Modifier l’aliment'}</button>
    </div>
    <div class="sheet-actions">
      ${fd.tpl ? `<button class="btn" data-act="edBack">${icon('left')} Retour</button>` : fd.entry ? `<button class="btn danger" data-act="fdDelete">${icon('trash')} Supprimer</button>` : ''}
      <button class="btn primary" data-act="fdSave">${fd.tpl ? (fd.tpl.i != null ? 'Valider' : 'Ajouter au repas') : fd.entry ? 'Enregistrer' : 'Ajouter'}</button>
    </div>`;
}

function rememberFood(f) {
  if (f.id?.startsWith('custom:')) return;
  const { kcalHint, partial, edited, ...clean } = f;
  const r = state.foods.recent.filter(x => x.id !== clean.id);
  r.unshift(clean);
  state.foods.recent = r.slice(0, 40);
}

Object.assign(actions, {
  fdGrams: el => { fd.grams = num(el.value); document.getElementById('fd-nut').innerHTML = nutBig(nutFor(fd.food.per100, fd.grams)); },
  fdSet: el => { fd.grams = +el.dataset.g; const i = document.getElementById('fd-g'); i.value = fd.grams; actions.fdGrams(i); },
  fdMode: el => {
    if (el.dataset.v === fd.mode) return;
    // on garde la même quantité en passant d'un mode à l'autre
    if (el.dataset.v === 'qty') fd.grams = Math.round(fdGramsNow());
    else fd.count = Math.max(0.5, Math.round(fd.grams / fd.food.serving * 2) / 2);
    fd.mode = el.dataset.v; refreshSheet();
  },
  fdCount: el => {
    fd.count = num(el.value);
    document.getElementById('fd-plabel').innerHTML = portionText();
    document.getElementById('fd-nut').innerHTML = nutBig(nutFor(fd.food.per100, fdGramsNow()));
  },
  fdStep: el => {
    const d = +el.dataset.d, c = fd.count;
    fd.count = d < 0 ? (c > 1 ? Math.ceil(c - 1) : 0.5) : (c < 1 ? 1 : Math.floor(c + 1));
    const i = document.getElementById('fd-n'); i.value = fr(fd.count); actions.fdCount(i);
  },
  fdCountSet: el => { fd.count = +el.dataset.n; const i = document.getElementById('fd-n'); i.value = fr(fd.count); actions.fdCount(i); },
  fdMeal: el => { fd.meal = el.dataset.m; refreshSheet(); },
  fdFormat: el => {
    const f = fd.food;
    f.serving = +el.dataset.g; f.portion = el.dataset.l;
    fd.mode = 'portion'; fd.count = 1;
    persistFood(f); refreshSheet();
  },
  fdAskFormats: async () => {
    const f = fd.food, mine = fd;
    fd.formatsLoading = true; refreshSheet();
    try {
      const r = await apiPost('formats', { name: f.name, brand: f.brand || '', code: f.code || '', serving: f.serving || 0, pack: f.pack || 0, unit: unitOf(f) }, 130000);
      f.formats = r.formats || []; f.formatsNote = r.note || '';
      // la portion de l'étiquette correspond à un format trouvé : on lui donne son vrai nom (« biscuit »)
      const same = hasPortion(f) && f.formats.find(x => Math.abs(x.grams - f.serving) / f.serving < 0.05);
      if (same && (!f.portion || f.portion === 'portion')) f.portion = same.label;
      if (!f.formats.length) toast('Aucun format trouvé pour ce produit');
      persistFood(f);
    } catch (e) { toast(photoErrMsg(e)); }
    if (fd === mine) { fd.formatsLoading = false; refreshSheet(); }
  },
  fdSave: () => {
    const grams = Math.round(fdGramsNow() * 10) / 10;
    if (!(grams > 0)) return toast('Indique une quantité');
    const f = fd.food;
    if (fd.tpl) {
      const item = { foodId: f.id, code: f.code, name: f.name, brand: f.brand, serving: f.serving, unit: unitOf(f), portion: f.portion || null,
        ...(fd.mode === 'portion' ? { portions: fd.count } : {}), grams, per100: f.per100 };
      if (fd.tpl.i != null) ed.items[fd.tpl.i] = item; else ed.items.push(item);
      if (!f.id?.startsWith('photo')) rememberFood(f);
      ed.picking = false; openEditor();
      return;
    }
    const d = day(cur);
    if (fd.entry) {
      for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === fd.entry.id); if (i >= 0) m.splice(i, 1); }
    }
    d.meals[fd.meal].push({
      id: fd.entry?.id || uid(), foodId: f.id, code: f.code, name: f.name, brand: f.brand, serving: f.serving,
      unit: unitOf(f), portion: f.portion || null, ...(fd.mode === 'portion' ? { portions: fd.count } : {}),
      grams, per100: f.per100,
    });
    rememberFood(f);
    save(); closeSheet(); refresh();
    toast(fd.entry ? 'Modifié' : `${f.name} ajouté`, 'check');
  },
  fdDelete: () => {
    const d = day(cur);
    tomb(fd.entry.id);
    for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === fd.entry.id); if (i >= 0) m.splice(i, 1); }
    save(); closeSheet(); refresh(); toast('Supprimé');
  },
});

// champs optionnels fibres / sucres / saturés / sel : vides = inconnus (pas 0)
function readExtras(pre) {
  const o = {};
  for (const k of ['fib', 'sug', 'sat', 'salt']) { const v = document.getElementById(`${pre}-${k}`)?.value.trim(); if (v) o[k] = num(v); }
  return o;
}

// ---------- Ajout rapide ----------
let qa = null;
function openQuick(meal, entry = null, tpl = undefined) {
  qa = { meal, entry, tpl: tpl !== undefined ? tpl : (ed?.picking ? { i: null } : null) };
  const x = entry?.per100 || {};
  openSheet(() => `${sheetHead('Ajout rapide', 'Saisis directement les valeurs')}
    <div class="form-grid">
      <label class="field full"><span>Nom (optionnel)</span><input id="qa-n" class="input" value="${esc(entry?.name && entry.name !== 'Ajout rapide' ? entry.name : '')}" placeholder="Ex. Resto midi"></label>
      <label class="field full"><span>Calories</span><div class="input-unit"><input id="qa-kcal" class="input" inputmode="decimal" value="${x.kcal ?? ''}"><em>kcal</em></div></label>
      <label class="field"><span>Protéines</span><div class="input-unit"><input id="qa-p" class="input" inputmode="decimal" value="${x.p ?? ''}"><em>g</em></div></label>
      <label class="field"><span>Glucides</span><div class="input-unit"><input id="qa-c" class="input" inputmode="decimal" value="${x.c ?? ''}"><em>g</em></div></label>
      <label class="field"><span>Lipides</span><div class="input-unit"><input id="qa-f" class="input" inputmode="decimal" value="${x.f ?? ''}"><em>g</em></div></label>
      <details class="field full more-nut"${x.fib != null || x.sug != null || x.sat != null || x.salt != null ? ' open' : ''}><summary>Fibres, sucres, saturés, sel (optionnel)</summary><div class="form-grid">
        <label class="field"><span>Fibres</span><div class="input-unit"><input id="qa-fib" class="input" inputmode="decimal" value="${x.fib ?? ''}"><em>g</em></div></label>
        <label class="field"><span>dont sucres</span><div class="input-unit"><input id="qa-sug" class="input" inputmode="decimal" value="${x.sug ?? ''}"><em>g</em></div></label>
        <label class="field"><span>dont saturés</span><div class="input-unit"><input id="qa-sat" class="input" inputmode="decimal" value="${x.sat ?? ''}"><em>g</em></div></label>
        <label class="field"><span>Sel</span><div class="input-unit"><input id="qa-salt" class="input" inputmode="decimal" value="${x.salt ?? ''}"><em>g</em></div></label>
      </div></details>
    </div>
    <div class="sheet-actions">
      ${qa.tpl ? `<button class="btn" data-act="edBack">${icon('left')} Retour</button>` : entry ? `<button class="btn danger" data-act="qaDelete">${icon('trash')} Supprimer</button>` : ''}
      <button class="btn primary" data-act="qaSave">${qa.tpl ? 'Valider' : entry ? 'Enregistrer' : 'Ajouter'}</button></div>`,
  { onMount: b => matchMedia('(min-width:700px)').matches && b.querySelector('#qa-kcal').focus() });
}
Object.assign(actions, {
  qaSave: () => {
    const v = id => num(document.getElementById(id).value);
    const per100 = { kcal: v('qa-kcal'), p: v('qa-p'), c: v('qa-c'), f: v('qa-f'), ...readExtras('qa') };
    if (!per100.kcal && !per100.p && !per100.c && !per100.f) return toast('Indique au moins les calories');
    if (!per100.kcal) per100.kcal = Math.round(per100.p * 4 + per100.c * 4 + per100.f * 9);
    if (qa.tpl) {
      const item = { quick: true, name: document.getElementById('qa-n').value.trim() || 'Ajout rapide', grams: 100, per100 };
      if (qa.tpl.i != null) ed.items[qa.tpl.i] = item; else ed.items.push(item);
      ed.picking = false; openEditor();
      return;
    }
    const d = day(cur);
    if (qa.entry) for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === qa.entry.id); if (i >= 0) m.splice(i, 1); }
    d.meals[qa.meal].push({ id: qa.entry?.id || uid(), quick: true, name: document.getElementById('qa-n').value.trim() || 'Ajout rapide', grams: 100, per100 });
    save(); closeSheet(); refresh(); toast('Ajouté', 'check');
  },
  qaDelete: () => {
    const d = day(cur);
    tomb(qa.entry.id);
    for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === qa.entry.id); if (i >= 0) m.splice(i, 1); }
    save(); closeSheet(); refresh();
  },
});

// ---------- Corriger un aliment (définitivement) ----------
const isCustom = f => String(f.id || '').startsWith('custom:');
function editFoodHtml() {
  const f = fd.food, x = f.per100, u = unitOf(f), v = n => n != null && n !== '' ? fr(n).replace(/\u202f/g, '') : '';
  const fld = (id, label, val, unit, cls = '') => `<label class="field ${cls}"><span>${label}</span><div class="input-unit"><input id="fe-${id}" class="input" inputmode="decimal" value="${val}"><em>${unit}</em></div></label>`;
  return `${sheetHead('Modifier l’aliment', 'Gardé pour les prochaines fois (scan, recherche)')}
    <div class="form-grid">
      <label class="field full"><span>Nom</span><input id="fe-n" class="input" value="${esc(f.name)}"></label>
      <label class="field full"><span>Marque</span><input id="fe-b" class="input" value="${esc(f.brand || '')}"></label>
      ${fld('s', 'Poids d’une portion', v(f.serving), u)}
      <label class="field"><span>Nom de la portion</span><input id="fe-pl" class="input" value="${esc(f.portion || '')}" placeholder="ex. pot, biscuit"></label>
      <p class="muted small full">Valeurs pour 100 ${u}, comme sur l’étiquette :</p>
      ${fld('kcal', 'Calories', v(x.kcal), 'kcal')}
      ${fld('p', 'Protéines', v(x.p), 'g')}
      ${fld('c', 'Glucides', v(x.c), 'g')}
      ${fld('f', 'Lipides', v(x.f), 'g')}
      ${fld('fib', 'Fibres', v(x.fib), 'g')}
      ${fld('sug', 'dont sucres', v(x.sug), 'g')}
      ${fld('sat', 'dont saturés', v(x.sat), 'g')}
      ${fld('salt', 'Sel', v(x.salt), 'g')}
    </div>
    ${f.edited ? `<button class="link-btn" data-act="feReset" style="margin-top:12px">${icon('rotate')} Rétablir les valeurs d’origine</button>` : ''}
    ${isCustom(f) && state.foods.custom.some(x => x.id === f.id) ? `<button class="link-btn fe-del" data-act="feDelete">${icon('trash')} Supprimer de « Mes aliments »</button>` : ''}
    <div class="sheet-actions"><button class="btn" data-act="feBack">Annuler</button><button class="btn primary" data-act="feSave">Enregistrer</button></div>`;
}
// applique la correction à la fiche ouverte (et garde la même quantité)
function feApply(nf) {
  const grams = fdGramsNow();
  fd.food = nf;
  if (!hasPortion(nf)) { fd.mode = 'qty'; fd.grams = Math.round(grams); }
  else if (fd.mode === 'qty' && !fd.entry && !fd.grams) fd.grams = nf.serving;
  if (fd.mode === 'portion') fd.grams = fdGramsNow();
  openSheet(detailHtml);
}
Object.assign(actions, {
  feOpen: () => openSheet(editFoodHtml),
  feBack: () => openSheet(detailHtml),
  feDelete: async () => {
    const f = fd.food;
    if (!await confirmSheet({ title: `Supprimer « ${f.name} » ?`, text: 'Il disparaît de « Mes aliments ». Ce que tu as déjà noté dans le Journal ne change pas.', ok: 'Supprimer', danger: true })) return;
    tomb(f.id); state.foods.custom = state.foods.custom.filter(x => x.id !== f.id);
    save(); refresh(); toast('Aliment supprimé');
  },
  feSave: () => {
    const f = fd.food, g = id => document.getElementById('fe-' + id).value.trim();
    const name = g('n');
    if (!name) return toast('Donne un nom à l’aliment');
    const per100 = { kcal: num(g('kcal')), p: num(g('p')), c: num(g('c')), f: num(g('f')) };
    if (!per100.kcal) per100.kcal = Math.round(per100.p * 4 + per100.c * 4 + per100.f * 9);
    for (const k of ['fib', 'sug', 'sat', 'salt']) { const s = g(k); per100[k] = s === '' ? null : num(s); }
    const serving = num(g('s')) || null;
    const v = { name, brand: g('b'), serving, portion: serving ? (g('pl').toLowerCase().slice(0, 25) || 'portion') : null, per100 };
    if (isCustom(f)) {
      const i = state.foods.custom.findIndex(x => x.id === f.id);
      if (i >= 0) state.foods.custom[i] = { ...state.foods.custom[i], ...v, mine: true };
      else addCustom({ ...f, ...v, mine: true });
      save(); feApply({ ...f, ...v });
    } else {
      const edits = state.foods.edits ||= {};
      const prev = edits[f.id];
      const base = prev?.orig || { name: f.name, brand: f.brand || '', serving: f.serving || null, portion: f.portion || null, per100: { ...f.per100 } };
      edits[f.id] = { ...v, orig: base, t: Date.now() };
      save(); feApply(withEdit({ ...f, ...base, per100: { ...base.per100 } }));
    }
    toast('Aliment corrigé pour les prochaines fois', 'check');
  },
  feReset: () => {
    const f = fd.food, e = state.foods.edits?.[f.id];
    if (!e) return;
    state.foods.edits[f.id] = { reset: true, t: Date.now() };
    const { edited, ...rest } = f;
    const o = e.orig || {};
    const back = { ...rest, ...o, per100: { ...(o.per100 || f.per100) } };
    const r = state.foods.recent.findIndex(x => x.id === f.id);
    if (r >= 0) state.foods.recent[r] = { ...state.foods.recent[r], ...o, per100: back.per100 };
    save(); feApply(back); toast('Valeurs d’origine rétablies');
  },
});

// ---------- Créer un aliment ----------
function openNewFood() {
  openSheet(() => `${sheetHead('Créer un aliment', 'Valeurs pour 100 g ou 100 ml (voir l’étiquette)')}
    <div class="form-grid">
      <label class="field full"><span>Nom</span><input id="nf-n" class="input" placeholder="Ex. Granola maison"></label>
      <label class="field full"><span>Marque (optionnel)</span><input id="nf-b" class="input"></label>
      <label class="field full"><span>Type</span><select id="nf-u" class="input"><option value="g">Solide (valeurs pour 100 g)</option><option value="ml">Boisson (valeurs pour 100 ml)</option></select></label>
      <label class="field"><span>Calories / 100 g</span><div class="input-unit"><input id="nf-kcal" class="input" inputmode="decimal"><em>kcal</em></div></label>
      <label class="field"><span>Taille d'une portion</span><div class="input-unit"><input id="nf-s" class="input" inputmode="decimal" placeholder="optionnel"><em>g/ml</em></div></label>
      <label class="field"><span>Nom de la portion</span><input id="nf-pl" class="input" placeholder="ex. pot, tranche"></label>
      <label class="field"><span>Protéines</span><div class="input-unit"><input id="nf-p" class="input" inputmode="decimal"><em>g</em></div></label>
      <label class="field"><span>Glucides</span><div class="input-unit"><input id="nf-c" class="input" inputmode="decimal"><em>g</em></div></label>
      <label class="field"><span>Lipides</span><div class="input-unit"><input id="nf-f" class="input" inputmode="decimal"><em>g</em></div></label>
      <details class="field full more-nut"${{}.fib != null || {}.sug != null || {}.sat != null || {}.salt != null ? ' open' : ''}><summary>Fibres, sucres, saturés, sel (optionnel)</summary><div class="form-grid">
        <label class="field"><span>Fibres</span><div class="input-unit"><input id="nf-fib" class="input" inputmode="decimal" value="${{}.fib ?? ''}"><em>g</em></div></label>
        <label class="field"><span>dont sucres</span><div class="input-unit"><input id="nf-sug" class="input" inputmode="decimal" value="${{}.sug ?? ''}"><em>g</em></div></label>
        <label class="field"><span>dont saturés</span><div class="input-unit"><input id="nf-sat" class="input" inputmode="decimal" value="${{}.sat ?? ''}"><em>g</em></div></label>
        <label class="field"><span>Sel</span><div class="input-unit"><input id="nf-salt" class="input" inputmode="decimal" value="${{}.salt ?? ''}"><em>g</em></div></label>
      </div></details>
    </div>
    <div class="sheet-actions"><button class="btn" data-act="nfBack">Retour</button><button class="btn primary" data-act="nfSave">Créer</button></div>`,
  { onMount: b => b.querySelector('#nf-n').focus() });
}
Object.assign(actions, {
  nfBack: () => openSheet(addHtml),
  nfSave: () => {
    const g = id => document.getElementById(id).value.trim();
    const name = g('nf-n');
    if (!name) return toast('Donne un nom à l’aliment');
    const per100 = { kcal: num(g('nf-kcal')), p: num(g('nf-p')), c: num(g('nf-c')), f: num(g('nf-f')), ...readExtras('nf') };
    if (!per100.kcal) per100.kcal = Math.round(per100.p * 4 + per100.c * 4 + per100.f * 9);
    const serving = num(g('nf-s')) || null;
    const food = { id: 'custom:' + uid(), name, brand: g('nf-b'), serving, per100,
      unit: document.getElementById('nf-u').value === 'ml' ? 'ml' : 'g',
      portion: serving ? (g('nf-pl').toLowerCase().slice(0, 25) || 'portion') : null };
    state.foods.custom.unshift(food);
    save();
    openDetail(food, add.meal);
  },
});

// ---------- Analyse d'une photo de repas ----------
const PHOTO_ERR = {
  photo_quota: 'Limite de photos atteinte pour aujourd’hui.',
  photo_not_configured: 'L’analyse photo n’est pas configurée sur le serveur (clé API manquante dans config.php).',
  sdk_missing: 'La bibliothèque Anthropic manque sur le serveur (envoie life-sdk.zip dans api/).',
  php_too_old: 'Le serveur doit être en PHP 8.2 ou plus (N0C → Langages → PHP).',
  photo_bad_key: 'La clé API a été refusée par Anthropic : vérifie-la dans config.php.',
  photo_refused: 'Cette photo n’a pas pu être analysée.',
  image_too_large: 'Photo trop lourde, réessaie.',
  bad_image: 'Format de photo non reconnu.',
  bad_text: 'Décris un peu plus ce que tu as mangé.',
  unauthorized: 'Session expirée : reconnecte-toi dans Profil.',
};
const photoErrMsg = e => PHOTO_ERR[e?.message] || (navigator.onLine ? 'Analyse impossible pour le moment, réessaie dans un instant.' : 'Pas de connexion internet.');

let ph = null;

// Réduit la photo dans le téléphone (1024 px, JPEG) : envoi rapide et coût d'analyse réduit
async function shrink(file, max = 1024) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  const w = src.width, h = src.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
  const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  return { b64, url: URL.createObjectURL(blob) };
}

// Si l'aliment existe dans la base, on préfère ses valeurs (plus fiables que l'estimation)
function baseMatch(search) {
  const q = norm(search).split(/\s+/).filter(w => w.length > 2);
  if (!q.length) return null;
  return BASE_FOODS.find(f => { const n = norm(f.name); return q.every(w => n.includes(w)); }) || null;
}

function toRow(it, useBase = true) {
  const g = it.grams > 0 ? it.grams : 100;
  const base = useBase ? baseMatch(it.search) : null;
  const per100 = base ? { ...base.per100 } : { kcal: it.kcal / g * 100, p: it.p / g * 100, c: it.c / g * 100, f: it.f / g * 100 };
  if (!base) for (const k of ['fib', 'sug', 'sat', 'salt']) if (it[k] != null) per100[k] = it[k] / g * 100;
  return { on: true, name: it.name, baseName: base?.name, baseId: base?.id, grams: Math.round(g), per100, src: base ? 'base' : 'ia', confidence: it.confidence };
}

const rowNut = r => nutFor(r.per100, r.grams);
function photoTotals() {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const r of ph.rows) if (r.on) { const n = rowNut(r); for (const k in t) t[k] += n[k]; }
  return t;
}
const totalLine = t => `<b class="tnum">${fr0(t.kcal)} kcal</b><span class="macro-line"><span class="p"><b>P</b>${r0(t.p)}</span><span class="c"><b>G</b>${r0(t.c)}</span><span class="f"><b>L</b>${r0(t.f)}</span></span>`;

function photoHtml() {
  const label = MEALS.find(m => m.id === ph.meal).label;
  const isText = ph.kind === 'text';
  const where = ph.tpl ? `pour « ${esc(ed?.name || 'Nouveau repas')} »` : `${label} · ${dayLabel(cur)}`;
  const head = sheetHead(isText ? 'Estimation IA' : 'Photo du repas', where);
  const img = isText ? `<p class="ai-query">« ${esc(ph.text)} »</p>` : `<img class="photo-preview" src="${esc(ph.url)}" alt="Photo du repas">`;
  const retry = isText ? `<button class="btn" data-act="aiEstimate">${icon('edit')} Préciser</button>` : `<button class="btn" data-act="photoFood">${icon('camera')} Autre photo</button>`;
  if (ph.status === 'loading') return `${head}<div class="stack">${img}
    <div class="photo-wait"><div class="spinner"></div><p class="muted small">${isText ? 'Recherche du produit et de la portion… (10 à 40 secondes)' : 'Analyse en cours… (10 à 30 secondes)'}</p></div></div>`;
  if (ph.status === 'error') return `${head}<div class="stack">${img}<p class="warn-text">${esc(ph.error)}</p></div>
    <div class="sheet-actions"><button class="btn" data-act="closeSheet">Fermer</button>${retry.replace('class="btn"', 'class="btn primary"')}</div>`;
  const n = ph.rows.filter(r => r.on).length;
  return `${head}
    <div class="stack">
      ${img}
      ${ph.rows.length ? `<div class="list">${ph.rows.map((r, i) => {
        const x = rowNut(r);
        return `<div class="item photo-row ${r.on ? '' : 'off'}">
          <button class="pick ${r.on ? 'on' : ''}" data-act="phToggle" data-i="${i}" aria-label="${r.on ? 'Exclure' : 'Inclure'} ${esc(r.name)}">${icon('check')}</button>
          <div class="main">
            <div class="name">${esc(r.name)}</div>
            <div class="meta" title="${r.src === 'base' ? 'Valeurs de : ' + esc(r.baseName) : 'Valeurs estimées par l’IA'}">${r.src === 'base' ? 'valeurs base' : 'estimé'} · confiance ${esc(r.confidence)}</div>
            <div class="macro-line" id="ph-m-${i}"><span class="p"><b>P</b>${r0(x.p)}</span><span class="c"><b>G</b>${r0(x.c)}</span><span class="f"><b>L</b>${r0(x.f)}</span></div>
          </div>
          <div class="photo-qty">
            <div class="input-unit"><input class="input tnum" inputmode="decimal" value="${r.grams}" data-input="phG" data-i="${i}" aria-label="Grammes de ${esc(r.name)}"><em>g</em></div>
            <span class="tnum" id="ph-k-${i}">${fr0(x.kcal)} kcal</span>
          </div>
        </div>`;
      }).join('')}</div>
      <div class="photo-total"><span>Total</span><span id="ph-total">${totalLine(photoTotals())}</span></div>`
      : `<div class="empty small">${isText ? 'Rien trouvé pour cette description.' : 'Aucun aliment reconnu sur cette photo.'}</div>`}
      ${ph.note ? `<p class="note">${esc(ph.note)}</p>` : ''}
      <p class="muted small">Les quantités sont estimées : vérifie et corrige les grammes avant d'ajouter. Ils seront gardés dans « Mes aliments ».${ph.left != null ? ` Encore ${ph.left} analyse(s) IA aujourd'hui.` : ''}</p>
    </div>
    <div class="sheet-actions">
      ${retry}
      <button class="btn primary" data-act="phAdd" ${n ? '' : 'disabled'}>${ph.tpl ? 'Ajouter au repas' : `Ajouter ${n || ''} aliment${n > 1 ? 's' : ''}`}</button>
    </div>`;
}

async function analyzePhoto(file) {
  const meal = add.meal;
  let img;
  try { img = await shrink(file); } catch { return toast('Impossible de lire cette photo'); }
  ph = { kind: 'photo', status: 'loading', url: img.url, meal, rows: [], note: '', left: null, tpl: false };
  openSheet(photoHtml, { onClose: () => { if (ph?.url) URL.revokeObjectURL(ph.url); } });
  const mine = ph;
  try {
    const r = await apiPost('analyze', { image: img.b64 }, 100000);
    if (ph !== mine) return;
    ph.rows = (r.items || []).map(toRow);
    ph.note = r.note || ''; ph.left = r.left; ph.status = 'done';
  } catch (e) {
    if (ph !== mine) return;
    ph.status = 'error'; ph.error = photoErrMsg(e);
  }
  refreshSheet();
}

Object.assign(actions, {
  photoFood: () => {
    if (!sync.loggedIn) return toast('Connecte-toi d’abord (Profil → Compte & synchro)');
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => { if (inp.files?.[0]) analyzePhoto(inp.files[0]); };
    inp.click();
  },
  phToggle: el => { const r = ph.rows[+el.dataset.i]; r.on = !r.on; refreshSheet(); },
  phG: el => {
    const i = +el.dataset.i, r = ph.rows[i];
    r.grams = num(el.value);
    const x = rowNut(r);
    document.getElementById(`ph-k-${i}`).textContent = `${fr0(x.kcal)} kcal`;
    document.getElementById(`ph-m-${i}`).innerHTML = `<span class="p"><b>P</b>${r0(x.p)}</span><span class="c"><b>G</b>${r0(x.c)}</span><span class="f"><b>L</b>${r0(x.f)}</span>`;
    document.getElementById('ph-total').innerHTML = totalLine(photoTotals());
  },
  phAdd: () => {
    const rows = ph.rows.filter(r => r.on && r.grams > 0);
    if (!rows.length) return;
    // « 2 tranches de pizza » : une portion = une tranche (seulement si la réponse contient un seul aliment)
    const q = ph.kind === 'text' && ph.rows.length === 1 && ph.text.match(/^(\d+|une?)\s+(paquet|sachet|portion|bol|tranche|biscuit|barre|pot|part|canette|bouteille|verre|assiette)s?\s+(?:de\s|d['’])/i);
    const toEntry = r => {
      const e = { name: r.name, unit: 'g',
        brand: r.src === 'base' ? 'Aliment de base' : ph.kind === 'text' ? 'Estimé par IA' : 'Estimé par photo',
        grams: Math.round(r.grams), per100: Object.fromEntries(Object.entries(r.per100).filter(([, v]) => v != null).map(([k, v]) => [k, Math.round(v * 100) / 100])) };
      if (r.src === 'base') return { foodId: r.baseId, ...e };
      const n = q ? Math.max(1, parseInt(q[1], 10) || 1) : 1;
      e.serving = Math.round(e.grams / n * 10) / 10; e.portion = q ? q[2].toLowerCase() : 'portion';
      if (q) e.portions = n;
      return { foodId: keepAiFood(e), ...e };
    };
    if (ph.tpl && ed) {
      ed.items.push(...rows.map(toEntry)); save(); ed.picking = false; openEditor();
      return;
    }
    const d = day(cur);
    for (const r of rows) d.meals[ph.meal].push({ id: uid(), ...toEntry(r) });
    save(); closeSheet(); refresh();
    toast(`${rows.length} aliment${rows.length > 1 ? 's' : ''} ajouté${rows.length > 1 ? 's' : ''}`, 'check');
  },
});

// ---------- Repas enregistrés (« mon petit-déj habituel ») ----------
const smTotal = items => sumEntries(items);
const savedRow = sm => {
  const t = smTotal(sm.items);
  return `<button class="item" data-act="pickSaved" data-id="${esc(sm.id)}">
    <span class="thumb">${icon('bookmark')}</span>
    <div class="main"><div class="name">${esc(sm.name)}</div>
    <div class="meta">${sm.items.map(i => esc(i.name)).join(', ')}</div></div>
    <div class="end tnum">${fr0(t.kcal)}<small>kcal</small></div></button>`;
};

let sm = null;

function openSaved(tpl, meal) {
  sm = { tpl, meal, items: tpl.items.map(i => ({ ...structuredClone(i), on: true })), dirty: false };
  openSheet(savedHtml);
}

function savedHtml() {
  const label = MEALS.find(m => m.id === sm.meal).label;
  const n = sm.items.filter(i => i.on).length;
  return `${sheetHead(esc(sm.tpl.name), `${label} · ${dayLabel(cur)}`)}
    <div class="stack">
      <div class="list">${sm.items.map((it, i) => {
        const x = entryNut(it);
        return `<div class="item photo-row ${it.on ? '' : 'off'}">
          <button class="pick ${it.on ? 'on' : ''}" data-act="smToggle" data-i="${i}" aria-label="${it.on ? 'Exclure' : 'Inclure'} ${esc(it.name)}">${icon('check')}</button>
          <div class="main">
            <div class="name">${esc(it.name)}</div>
            <div class="meta" id="sm-q-${i}">${it.quick ? 'Ajout rapide' : qtyText(it)}</div>
            <div class="macro-line" id="sm-m-${i}"><span class="p"><b>P</b>${r0(x.p)}</span><span class="c"><b>G</b>${r0(x.c)}</span><span class="f"><b>L</b>${r0(x.f)}</span></div>
          </div>
          <div class="photo-qty">
            ${it.quick ? '' : `<div class="input-unit"><input class="input tnum" inputmode="decimal" value="${fr(it.grams)}" data-input="smG" data-i="${i}" aria-label="Quantité de ${esc(it.name)}"><em>${unitOf(it)}</em></div>`}
            <span class="tnum" id="sm-k-${i}">${fr0(x.kcal)} kcal</span>
          </div>
        </div>`;
      }).join('')}</div>
      <div class="photo-total"><span>Total</span><span id="sm-total">${totalLine(smTotal(sm.items.filter(i => i.on)))}</span></div>
      <p class="muted small">Tu peux ajuster les quantités pour aujourd'hui. ${sm.dirty ? '' : 'Le repas enregistré ne change pas.'}</p>
      <button class="btn sm ghost ${sm.dirty ? '' : 'hidden'}" id="sm-update" data-act="smUpdate">${icon('bookmark')} Garder ces quantités pour la prochaine fois</button>
    </div>
    <div class="sheet-actions">
      <button class="btn" data-act="smEdit" aria-label="Modifier ce repas enregistré">${icon('edit')} Modifier</button>
      <button class="btn primary" data-act="smAdd" ${n ? '' : 'disabled'}>Ajouter ${n} aliment${n > 1 ? 's' : ''}</button>
    </div>`;
}

const cleanItem = ({ on, id, ...rest }) => rest;

Object.assign(actions, {
  // depuis une carte repas du Journal : enregistrer son contenu actuel
  saveMeal: el => {
    const meal = el.dataset.m, list = state.diary[cur]?.meals[meal] || [];
    if (!list.length) return;
    const label = MEALS.find(m => m.id === meal).label;
    openSheet(() => `${sheetHead('Enregistrer ce repas', `${list.length} aliment${list.length > 1 ? 's' : ''} · ${fr0(sumEntries(list).kcal)} kcal`)}
      <div class="stack">
        <label class="field"><span>Nom</span><input id="sm-name" class="input" maxlength="40" value="${esc('Mon ' + label.toLowerCase().replace('collations', 'goûter'))}"></label>
        <p class="muted small">${list.map(e => esc(e.name)).join(', ')}</p>
        <p class="muted small">Tu le retrouveras en haut de « Ajouter un aliment », dans « Mes repas ».</p>
      </div>
      <div class="sheet-actions"><button class="btn" data-act="closeSheet">Annuler</button><button class="btn primary" data-act="smCreate" data-m="${meal}">Enregistrer</button></div>`,
    { onMount: b => { const i = b.querySelector('#sm-name'); i.focus(); i.select(); } });
  },
  smCreate: el => {
    const name = document.getElementById('sm-name').value.trim();
    if (!name) return toast('Donne un nom à ce repas');
    const list = state.diary[cur]?.meals[el.dataset.m] || [];
    (state.savedMeals ||= []).unshift({ id: 'meal:' + uid(), name, items: list.map(e => cleanItem(structuredClone(e))) });
    save(); closeSheet(); toast(`« ${name} » enregistré`, 'bookmark');
  },
  pickSaved: el => { const t = (state.savedMeals || []).find(x => x.id === el.dataset.id); if (t) openSaved(t, add.meal); },
  smToggle: el => { const it = sm.items[+el.dataset.i]; it.on = !it.on; refreshSheet(); },
  smG: el => {
    const i = +el.dataset.i, it = sm.items[i];
    it.grams = num(el.value);
    if (it.portions && it.serving) it.portions = Math.round(it.grams / it.serving * 10) / 10;
    const x = entryNut(it);
    document.getElementById(`sm-q-${i}`).innerHTML = qtyText(it);
    document.getElementById(`sm-k-${i}`).textContent = `${fr0(x.kcal)} kcal`;
    document.getElementById(`sm-m-${i}`).innerHTML = `<span class="p"><b>P</b>${r0(x.p)}</span><span class="c"><b>G</b>${r0(x.c)}</span><span class="f"><b>L</b>${r0(x.f)}</span>`;
    document.getElementById('sm-total').innerHTML = totalLine(smTotal(sm.items.filter(x => x.on)));
    sm.dirty = true; document.getElementById('sm-update').classList.remove('hidden');
  },
  smUpdate: () => {
    sm.tpl.items = sm.items.map(i => cleanItem(structuredClone(i)));
    sm.dirty = false; save(); toast('Quantités enregistrées', 'check');
    document.getElementById('sm-update').classList.add('hidden');
  },
  smAdd: () => {
    const items = sm.items.filter(i => i.on && (i.quick || i.grams > 0));
    if (!items.length) return;
    const d = day(cur);
    for (const it of items) d.meals[sm.meal].push({ ...cleanItem(structuredClone(it)), id: uid() });
    save(); closeSheet(); refresh();
    toast(`${sm.tpl.name} ajouté`, 'check');
  },
  smDelete: async () => {
    const t = sm.tpl;
    if (!await confirmSheet({ title: `Supprimer « ${t.name} » ?`, text: 'Le repas enregistré sera supprimé. Ce que tu as déjà noté dans le Journal ne change pas.', ok: 'Supprimer', danger: true })) return;
    tomb(t.id); state.savedMeals = state.savedMeals.filter(x => x.id !== t.id); save(); refresh();
  },
});

// ---------- Éditeur de repas enregistré (créer / modifier son contenu) ----------
// ed = brouillon : { id (null si nouveau), name, items, backMeal, picking }
let ed = null;

function openEditor(tpl = undefined, backMeal = undefined) {
  if (tpl !== undefined) {
    ed = tpl ? { id: tpl.id, name: tpl.name, items: structuredClone(tpl.items), picking: false }
      : { id: null, name: '', items: [], picking: false };
    ed.backMeal = backMeal || add.meal || defaultMeal();
  }
  ed.picking = false;
  openSheet(editorHtml);
}

function editorHtml() {
  const t = sumEntries(ed.items);
  return `${sheetHead(ed.id ? 'Modifier le repas' : 'Nouveau repas', ed.items.length ? `${ed.items.length} aliment${ed.items.length > 1 ? 's' : ''} · ${fr0(t.kcal)} kcal` : 'Ajoute les aliments et leurs quantités')}
    <div class="stack">
      <label class="field"><span>Nom</span><input id="ed-name" class="input" maxlength="40" value="${esc(ed.name)}" placeholder="Ex. Mon petit-déj, Bowl poulet riz…" data-input="edName"></label>
      ${ed.items.length ? `<div class="list">${ed.items.map((it, i) => {
        const x = entryNut(it);
        return `<div class="item ed-row">
          <button class="main" data-act="edItem" data-i="${i}" aria-label="Modifier ${esc(it.name)}">
            <div class="name">${esc(it.name)}</div>
            <div class="meta">${it.quick ? 'Ajout rapide' : qtyText(it)}</div>
            <div class="macro-line"><span class="p"><b>P</b>${r0(x.p)}</span><span class="c"><b>G</b>${r0(x.c)}</span><span class="f"><b>L</b>${r0(x.f)}</span></div>
          </button>
          <div class="end tnum">${fr0(x.kcal)}<small>kcal</small></div>
          <button class="icon-btn" data-act="edDel" data-i="${i}" aria-label="Retirer ${esc(it.name)}">${icon('x')}</button>
        </div>`;
      }).join('')}</div>
      <div class="photo-total"><span>Total</span><span>${totalLine(t)}</span></div>
      <p class="muted small">Touche un aliment pour changer sa quantité.</p>`
      : `<div class="empty small">Aucun aliment pour l'instant.</div>`}
      <button class="btn block" data-act="edAdd">${icon('plus')} Ajouter un aliment</button>
    </div>
    <div class="sheet-actions">
      ${ed.id ? `<button class="btn danger" data-act="edDelete" aria-label="Supprimer ce repas enregistré">${icon('trash')}</button>` : `<button class="btn" data-act="edCancel">Annuler</button>`}
      <button class="btn primary" data-act="edSave">Enregistrer</button>
    </div>`;
}

// après enregistrement / suppression, on revient à « Ajouter un aliment » sur le bon repas
function backToAdd(msg, ic) {
  const meal = ed?.backMeal || defaultMeal();
  ed = null;
  openAddFood(meal);
  if (msg) toast(msg, ic);
}

Object.assign(actions, {
  newMeal: () => openEditor(null, add.meal),
  smEdit: () => openEditor(sm.tpl, sm.meal),
  edName: el => { ed.name = el.value; },
  edAdd: () => {
    ed.name = document.getElementById('ed-name')?.value ?? ed.name;
    ed.picking = true;
    add = { ...add, q: '', results: null, loading: false, error: false };
    openSheet(addHtml);
  },
  edBack: () => { ed.picking = false; openEditor(); },
  edItem: el => {
    const i = +el.dataset.i, it = ed.items[i];
    ed.name = document.getElementById('ed-name')?.value ?? ed.name;
    if (it.quick) return openQuick(null, it, { i });
    openDetail({ id: it.foodId, name: it.name, brand: it.brand, per100: per100Of(it), serving: it.serving, code: it.code, unit: it.unit, portion: it.portion }, null, it, { i });
  },
  edDel: el => { ed.name = document.getElementById('ed-name')?.value ?? ed.name; ed.items.splice(+el.dataset.i, 1); refreshSheet(); },
  edCancel: () => backToAdd(),
  edSave: () => {
    const name = (document.getElementById('ed-name')?.value ?? ed.name).trim();
    if (!name) return toast('Donne un nom à ce repas');
    if (!ed.items.length) return toast('Ajoute au moins un aliment');
    const tpl = { id: ed.id || 'meal:' + uid(), name, items: ed.items.map(i => cleanItem(structuredClone(i))) };
    const list = (state.savedMeals ||= []);
    const at = list.findIndex(x => x.id === tpl.id);
    if (at >= 0) list[at] = tpl; else list.unshift(tpl);
    save();
    backToAdd(`« ${name} » enregistré`, 'bookmark');
  },
  edDelete: async () => {
    const id = ed.id, name = ed.name, back = ed.backMeal;
    if (!await confirmSheet({ title: `Supprimer « ${name} » ?`, text: 'Le repas enregistré sera supprimé. Ce que tu as déjà noté dans le Journal ne change pas.', ok: 'Supprimer', danger: true })) { openEditor(); return; }
    tomb(id); state.savedMeals = (state.savedMeals || []).filter(x => x.id !== id); save();
    ed = { backMeal: back }; backToAdd('Repas supprimé');
  },
});

// ---------- Estimation IA à partir d'une description (« 1 paquet de Palmito LU ») ----------
async function runEstimate(text) {
  ph = { kind: 'text', text, status: 'loading', meal: add.meal, rows: [], note: '', left: null, tpl: !!ed?.picking };
  openSheet(photoHtml);
  const mine = ph;
  try {
    const r = await apiPost('estimate', { text }, 130000);
    if (ph !== mine) return;
    ph.rows = (r.items || []).map(it => toRow(it, false));
    ph.note = r.note || ''; ph.left = r.left; ph.status = 'done';
  } catch (e) {
    if (ph !== mine) return;
    ph.status = 'error'; ph.error = photoErrMsg(e);
  }
  refreshSheet();
}

Object.assign(actions, {
  aiEstimate: () => {
    if (!sync.loggedIn) return toast('Connecte-toi d’abord (Profil → Compte & synchro)');
    const start = ph?.kind === 'text' && ph.status !== 'loading' ? ph.text : add.q.trim();
    openSheet(() => `${sheetHead('Demander à l’IA', 'Décris ce que tu as mangé, avec la quantité')}
      <div class="stack">
        <textarea id="ai-text" class="input" rows="3" maxlength="200" placeholder="Ex. 1 paquet de Palmito LU, 2 tranches de pizza, un bol de céréales avec du lait">${esc(start)}</textarea>
        <div class="chips">${['1 paquet', '1 sachet', '1 portion', '1 bol', '2 tranches'].map(c => `<button class="chip" data-act="aiChip" data-v="${c}">${c}</button>`).join('')}</div>
        <p class="muted small">Pour un produit de marque, l'IA cherche sur le web le poids réel de la portion et ses valeurs nutritionnelles. Tu pourras corriger avant d'ajouter.</p>
      </div>
      <div class="sheet-actions"><button class="btn" data-act="${ed?.picking ? 'edBack' : 'closeSheet'}">Annuler</button><button class="btn primary" data-act="aiGo">${icon('sparkle')} Estimer</button></div>`,
    { onMount: b => { const t = b.querySelector('#ai-text'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); } });
  },
  // ajoute la quantité devant la description (« palmito » -> « 1 paquet de palmito »)
  aiChip: el => {
    const t = document.getElementById('ai-text'), v = el.dataset.v, what = t.value.trim().replace(/^(\d+|un|une)\s+(paquet|sachet|portion|bol|tranches?)\s+(de\s+|d')?/i, '');
    t.value = what ? `${v} ${/^[aeiouyhéèêœ]/i.test(what) ? "d'" : 'de '}${what}` : `${v} de `;
    t.focus();
  },
  aiGo: () => {
    const text = document.getElementById('ai-text').value.trim();
    if (text.length < 3) return toast('Décris un peu plus ce que tu as mangé');
    runEstimate(text);
  },
});
