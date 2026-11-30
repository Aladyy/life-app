// Journal alimentaire : résumé du jour, repas, eau, ajout d'aliments.
import { state, save, day, dk, addDays, parseDk, targets, dayTotals, entryNut, sumEntries, uid, num, hasEntries } from '../store.js';
import { MEALS, BASE_FOODS } from '../data.js';
import { icon } from '../icons.js';
import { actions, refresh, esc, r0, fr, fr0, norm, openSheet, refreshSheet, closeSheet, sheetHead, toast } from '../ui.js';
import { searchOFF, fetchProduct, scanBarcode } from '../off.js';

let cur = dk();
export const setJournalDay = k => { cur = k; };

function dayLabel(k) {
  const t = dk();
  if (k === t) return "Aujourd'hui";
  if (k === addDays(t, -1)) return 'Hier';
  if (k === addDays(t, 1)) return 'Demain';
  return parseDk(k).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

const defaultMeal = () => { const h = new Date().getHours(); return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 18 ? 'snack' : 'dinner'; };

function ring(val, goal) {
  const R = 58, C = 2 * Math.PI * R, pct = goal ? Math.min(val / goal, 1) : 0;
  const left = goal - val;
  return `<div class="ring ${left < 0 ? 'over' : ''}">
    <svg viewBox="0 0 140 140"><circle class="track" cx="70" cy="70" r="${R}"/><circle class="val" cx="70" cy="70" r="${R}" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
    <div class="center"><b class="tnum">${fr0(Math.abs(left))}</b><span>${left < 0 ? 'kcal en trop' : 'kcal restantes'}</span></div></div>`;
}

const macro = (cls, label, v, goal) => `<div class="macro ${cls}">
  <div class="lbl"><span>${label}</span><b class="tnum">${r0(v)} g</b></div>
  <div class="bar"><i style="width:${goal ? Math.min(100, v / goal * 100) : 0}%"></i></div>
  <div class="of tnum">sur ${goal} g</div></div>`;

export function journalView() {
  const t = targets(), tot = dayTotals(cur), d = state.diary[cur];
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
      <div class="card">
        <div class="summary">
          ${ring(tot.kcal, t.kcal)}
          <div class="kpis">
            <div class="kpi"><span>Objectif</span><b class="tnum">${fr0(t.kcal)}</b></div>
            <div class="kpi"><span>Mangé</span><b class="tnum">${fr0(tot.kcal)}</b></div>
            <div class="kpi"><span>Reste</span><b class="tnum">${fr0(t.kcal - tot.kcal)}</b></div>
          </div>
        </div>
        <div class="macros">
          ${macro('p', 'Protéines', tot.p, t.p)}
          ${macro('c', 'Glucides', tot.c, t.c)}
          ${macro('f', 'Lipides', tot.f, t.f)}
        </div>
      </div>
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
  return `<div class="card meal">
    <div class="card-head">
      <h2>${m.label}${list.length ? `<span class="meal-kcal tnum">${fr0(s.kcal)} kcal</span>` : ''}</h2>
      <div style="display:flex;gap:4px">
        ${!list.length ? `<button class="icon-btn" data-act="copyMeal" data-m="${m.id}" title="Copier depuis la veille" aria-label="Copier depuis la veille">${icon('copy')}</button>` : ''}
        <button class="icon-btn" data-act="scanMeal" data-m="${m.id}" title="Scanner un code-barres" aria-label="Scanner un code-barres pour ${m.label}">${icon('scan')}</button>
        <button class="add-btn" data-act="addFood" data-m="${m.id}" aria-label="Ajouter à ${m.label}">${icon('plus')}</button>
      </div>
    </div>
    ${list.length ? `<div class="list">${list.map(e => {
      const n = entryNut(e);
      return `<button class="item" data-act="editEntry" data-m="${m.id}" data-id="${e.id}">
        <div class="main"><div class="name">${esc(e.name)}</div>
        <div class="meta">${e.quick ? 'Ajout rapide' : `${fr(e.grams)} g`}${e.brand && !e.quick ? ' · ' + esc(e.brand) : ''} · P ${r0(n.p)} · G ${r0(n.c)} · L ${r0(n.f)}</div></div>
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
  addFood: el => openAddFood(el.dataset.m),
  editEntry: el => {
    const e = state.diary[cur].meals[el.dataset.m].find(x => x.id === el.dataset.id);
    if (!e) return;
    if (e.quick) openQuick(el.dataset.m, e);
    else openDetail({ id: e.foodId, name: e.name, brand: e.brand, per100: e.per100, serving: e.serving, code: e.code }, el.dataset.m, e);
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

function openAddFood(meal) {
  add = { meal: meal || defaultMeal(), q: '', results: null, loading: false, error: false };
  openSheet(addHtml, { onMount: body => { const i = body.querySelector('#food-q'); if (matchMedia('(min-width:700px)').matches) i?.focus(); } });
}

function addHtml() {
  const label = MEALS.find(m => m.id === add.meal).label;
  return `${sheetHead('Ajouter un aliment', `${label} · ${dayLabel(cur)}`)}
    <div class="stack">
      <div style="display:flex;gap:8px">
        <div class="search" style="flex:1">${icon('search')}<input id="food-q" class="input" type="search" placeholder="Rechercher (ex. skyr, riz, banane)" value="${esc(add.q)}" data-input="foodQ" autocomplete="off" enterkeyhint="search"></div>
      </div>
      <div class="row-actions">
        <button class="btn sm primary" data-act="scanFood">${icon('scan')} Scanner</button>
        <button class="btn sm" data-act="quickAdd">${icon('bolt')} Ajout rapide</button>
        <button class="btn sm" data-act="newFood">${icon('plus')} Créer un aliment</button>
      </div>
      <div id="food-results">${resultsHtml()}</div>
    </div>`;
}

const foodRow = f => {
  const kcal = f.per100?.kcal ?? f.kcalHint;
  return `<button class="item" data-act="pickFood" data-id="${esc(f.id)}">
    ${f.img ? `<img class="thumb" src="${esc(f.img)}" alt="" loading="lazy">` : `<span class="thumb">${icon('food')}</span>`}
    <div class="main"><div class="name">${esc(f.name)}</div><div class="meta">${esc(f.brand || '')}</div></div>
    <div class="end tnum">${kcal != null ? fr0(kcal) : '—'}<small>kcal/100 g</small></div></button>`;
};

let lastShown = new Map();
function resultsHtml() {
  lastShown = new Map();
  const q = norm(add.q.trim());
  const sections = [];
  const reg = (title, list) => { if (!list.length) return; list.forEach(f => lastShown.set(f.id, f)); sections.push(`<div class="list-label">${title}</div><div class="list">${list.map(foodRow).join('')}</div>`); };
  if (!q) {
    reg('Récents', state.foods.recent.slice(0, 15));
    reg('Mes aliments', state.foods.custom);
    if (!sections.length) sections.push(`<div class="empty small">Cherche un aliment, scanne un code-barres ou fais un ajout rapide.</div>`);
    return sections.join('');
  }
  const words = q.split(/\s+/);
  const match = f => { const s = norm(f.name + ' ' + (f.brand || '')); return words.every(w => s.includes(w)); };
  const seen = new Set();
  const uniq = l => l.filter(f => !seen.has(f.id) && seen.add(f.id));
  reg('Mes aliments', uniq([...state.foods.custom, ...state.foods.recent].filter(match)));
  reg('Aliments de base', uniq(BASE_FOODS.filter(match)));
  if (add.loading) sections.push(`<div class="list-label">Open Food Facts</div><div class="spinner"></div>`);
  else if (add.error) sections.push(`<div class="empty small">Recherche en ligne indisponible (hors connexion ?).</div>`);
  else if (add.results) reg('Open Food Facts', uniq(add.results));
  if (!sections.length && !add.loading) sections.push(`<div class="empty small">Aucun résultat. Essaie un autre mot ou crée l'aliment.</div>`);
  return sections.join('');
}
const paintResults = () => { const el = document.getElementById('food-results'); if (el) el.innerHTML = resultsHtml(); };

Object.assign(actions, {
  foodQ: el => {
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

function openDetail(food, meal, entry = null) {
  fd = { food, meal, entry, grams: entry ? entry.grams : (food.serving || 100) };
  openSheet(detailHtml, { onMount: b => { const i = b.querySelector('#fd-g'); if (i && matchMedia('(min-width:700px)').matches) { i.focus(); i.select(); } } });
}

const nutFor = (per100, g) => { const r = g / 100; return { kcal: per100.kcal * r, p: per100.p * r, c: per100.c * r, f: per100.f * r }; };
const nutBig = n => `<div class="nut-big"><div><b class="tnum">${fr0(n.kcal)}</b><span>kcal</span></div>
  <div class="p"><b class="tnum">${fr(n.p)}</b><span>Protéines</span></div><div class="c"><b class="tnum">${fr(n.c)}</b><span>Glucides</span></div><div class="f"><b class="tnum">${fr(n.f)}</b><span>Lipides</span></div></div>`;

function detailHtml() {
  const f = fd.food, x = f.per100;
  const chips = [...new Set([f.serving, 50, 100, 150, 200].filter(Boolean))];
  const rows = [['Énergie', `${fr0(x.kcal)} kcal`], ['Protéines', `${fr(x.p)} g`], ['Glucides', `${fr(x.c)} g`], ['dont sucres', x.sug != null ? `${fr(x.sug)} g` : null], ['Lipides', `${fr(x.f)} g`], ['dont saturés', x.sat != null ? `${fr(x.sat)} g` : null], ['Fibres', x.fib != null ? `${fr(x.fib)} g` : null], ['Sel', x.salt != null ? `${fr(x.salt)} g` : null]].filter(r => r[1]);
  return `${sheetHead(esc(f.name), esc(f.brand || ''))}
    <div class="stack">
      <label class="field"><span>Quantité</span>
        <div class="input-unit"><input id="fd-g" class="input tnum" inputmode="decimal" value="${fd.grams}" data-input="fdGrams"><em>g</em></div></label>
      <div class="chips">${chips.map(g => `<button class="chip" data-act="fdSet" data-g="${g}">${g === f.serving ? `1 portion · ${fr(g)} g` : `${g} g`}</button>`).join('')}</div>
      <div class="seg">${MEALS.map(m => `<button class="${m.id === fd.meal ? 'on' : ''}" data-act="fdMeal" data-m="${m.id}">${m.label.replace('Petit-déjeuner', 'Matin')}</button>`).join('')}</div>
      <div id="fd-nut">${nutBig(nutFor(x, fd.grams))}</div>
      <details><summary>Valeurs pour 100 g</summary><table class="nut-table">${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table></details>
    </div>
    <div class="sheet-actions">
      ${fd.entry ? `<button class="btn danger" data-act="fdDelete">${icon('trash')} Supprimer</button>` : ''}
      <button class="btn primary" data-act="fdSave">${fd.entry ? 'Enregistrer' : 'Ajouter'}</button>
    </div>`;
}

function rememberFood(f) {
  if (f.id?.startsWith('custom:')) return;
  const { kcalHint, partial, ...clean } = f;
  const r = state.foods.recent.filter(x => x.id !== clean.id);
  r.unshift(clean);
  state.foods.recent = r.slice(0, 40);
}

Object.assign(actions, {
  fdGrams: el => { fd.grams = num(el.value); document.getElementById('fd-nut').innerHTML = nutBig(nutFor(fd.food.per100, fd.grams)); },
  fdSet: el => { fd.grams = +el.dataset.g; const i = document.getElementById('fd-g'); i.value = fd.grams; actions.fdGrams(i); },
  fdMeal: el => { fd.meal = el.dataset.m; refreshSheet(); },
  fdSave: () => {
    if (!(fd.grams > 0)) return toast('Indique une quantité');
    const f = fd.food, d = day(cur);
    if (fd.entry) {
      for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === fd.entry.id); if (i >= 0) m.splice(i, 1); }
    }
    d.meals[fd.meal].push({ id: fd.entry?.id || uid(), foodId: f.id, code: f.code, name: f.name, brand: f.brand, serving: f.serving, grams: fd.grams, per100: f.per100 });
    rememberFood(f);
    save(); closeSheet(); refresh();
    toast(fd.entry ? 'Modifié' : `${f.name} ajouté`, 'check');
  },
  fdDelete: () => {
    const d = day(cur);
    for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === fd.entry.id); if (i >= 0) m.splice(i, 1); }
    save(); closeSheet(); refresh(); toast('Supprimé');
  },
});

// ---------- Ajout rapide ----------
let qa = null;
function openQuick(meal, entry = null) {
  qa = { meal, entry };
  const x = entry?.per100 || {};
  openSheet(() => `${sheetHead('Ajout rapide', 'Saisis directement les valeurs')}
    <div class="form-grid">
      <label class="field full"><span>Nom (optionnel)</span><input id="qa-n" class="input" value="${esc(entry?.name && entry.name !== 'Ajout rapide' ? entry.name : '')}" placeholder="Ex. Resto midi"></label>
      <label class="field full"><span>Calories</span><div class="input-unit"><input id="qa-kcal" class="input" inputmode="decimal" value="${x.kcal ?? ''}"><em>kcal</em></div></label>
      <label class="field"><span>Protéines</span><div class="input-unit"><input id="qa-p" class="input" inputmode="decimal" value="${x.p ?? ''}"><em>g</em></div></label>
      <label class="field"><span>Glucides</span><div class="input-unit"><input id="qa-c" class="input" inputmode="decimal" value="${x.c ?? ''}"><em>g</em></div></label>
      <label class="field"><span>Lipides</span><div class="input-unit"><input id="qa-f" class="input" inputmode="decimal" value="${x.f ?? ''}"><em>g</em></div></label>
    </div>
    <div class="sheet-actions">
      ${entry ? `<button class="btn danger" data-act="qaDelete">${icon('trash')} Supprimer</button>` : ''}
      <button class="btn primary" data-act="qaSave">${entry ? 'Enregistrer' : 'Ajouter'}</button></div>`,
  { onMount: b => matchMedia('(min-width:700px)').matches && b.querySelector('#qa-kcal').focus() });
}
Object.assign(actions, {
  qaSave: () => {
    const v = id => num(document.getElementById(id).value);
    const per100 = { kcal: v('qa-kcal'), p: v('qa-p'), c: v('qa-c'), f: v('qa-f') };
    if (!per100.kcal && !per100.p && !per100.c && !per100.f) return toast('Indique au moins les calories');
    if (!per100.kcal) per100.kcal = Math.round(per100.p * 4 + per100.c * 4 + per100.f * 9);
    const d = day(cur);
    if (qa.entry) for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === qa.entry.id); if (i >= 0) m.splice(i, 1); }
    d.meals[qa.meal].push({ id: qa.entry?.id || uid(), quick: true, name: document.getElementById('qa-n').value.trim() || 'Ajout rapide', grams: 100, per100 });
    save(); closeSheet(); refresh(); toast('Ajouté', 'check');
  },
  qaDelete: () => {
    const d = day(cur);
    for (const m of Object.values(d.meals)) { const i = m.findIndex(e => e.id === qa.entry.id); if (i >= 0) m.splice(i, 1); }
    save(); closeSheet(); refresh();
  },
});

// ---------- Créer un aliment ----------
function openNewFood() {
  openSheet(() => `${sheetHead('Créer un aliment', 'Valeurs pour 100 g (voir l’étiquette)')}
    <div class="form-grid">
      <label class="field full"><span>Nom</span><input id="nf-n" class="input" placeholder="Ex. Granola maison"></label>
      <label class="field full"><span>Marque (optionnel)</span><input id="nf-b" class="input"></label>
      <label class="field"><span>Calories / 100 g</span><div class="input-unit"><input id="nf-kcal" class="input" inputmode="decimal"><em>kcal</em></div></label>
      <label class="field"><span>Portion (optionnel)</span><div class="input-unit"><input id="nf-s" class="input" inputmode="decimal"><em>g</em></div></label>
      <label class="field"><span>Protéines</span><div class="input-unit"><input id="nf-p" class="input" inputmode="decimal"><em>g</em></div></label>
      <label class="field"><span>Glucides</span><div class="input-unit"><input id="nf-c" class="input" inputmode="decimal"><em>g</em></div></label>
      <label class="field"><span>Lipides</span><div class="input-unit"><input id="nf-f" class="input" inputmode="decimal"><em>g</em></div></label>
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
    const per100 = { kcal: num(g('nf-kcal')), p: num(g('nf-p')), c: num(g('nf-c')), f: num(g('nf-f')) };
    if (!per100.kcal) per100.kcal = Math.round(per100.p * 4 + per100.c * 4 + per100.f * 9);
    const food = { id: 'custom:' + uid(), name, brand: g('nf-b'), serving: num(g('nf-s')) || null, per100 };
    state.foods.custom.unshift(food);
    save();
    openDetail(food, add.meal);
  },
});
