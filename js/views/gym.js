// Musculation : routines, séance guidée, minuteur de repos, records, historique.
import { state, save, uid, num, tomb } from '../store.js';
import { EXERCISES, PROGRAMS, MUSCLES, EX_KEYWORDS } from '../data.js';
import { MEDIA, MEDIA_BASE } from '../exmedia.js';
import { icon } from '../icons.js';
import { mascotImg, mascotEmpty } from '../mascot.js';
import { openFocus, focusTick, focusOpen, closeFocus } from './focus.js';
import '../share-session.js';
import { actions, refresh, esc, fr, fr0, norm, relDay, dur, openSheet, refreshSheet, closeSheet, sheetHead, confirmSheet, toast } from '../ui.js';

// ---------- Logique ----------
const EX_MAP = Object.fromEntries(EXERCISES.map(e => [e.id, e]));
export const exById = id => EX_MAP[id] || state.exercises.find(e => e.id === id) || { id, n: 'Exercice supprimé', m: 'Autre', t: 'w' };
const allEx = () => [...state.exercises, ...EXERCISES];
export const COLS = { w: ['kg', 'reps'], bw: ['+kg', 'reps'], time: [null, 'sec'], cardio: ['km', 'min'] };
export const e1rm = (w, r) => (!w || !r) ? 0 : r === 1 ? w : w * (1 + r / 30);

// Types de série : n = normale, wu = échauffement, fail = jusqu'à l'échec (max de reps), drop = dégressive
export const SET_TYPES = ['n', 'wu', 'fail', 'drop'];
export const TYPE_LABEL = { wu: 'échauff.', fail: 'échec', drop: 'dégressive' };
const TYPE_BADGE = { wu: 'É', fail: 'Max', drop: 'D' };

export function fmtSet(ex, s) {
  const tag = TYPE_LABEL[s.type] ? ` (${TYPE_LABEL[s.type]})` : '';
  switch (ex.t) {
    case 'time': return `${fr(s.r)} s${tag}`;
    case 'cardio': return `${fr(s.r)} min${s.w ? ` · ${fr(s.w)} km` : ''}`;
    case 'bw': return (s.w ? `+${fr(s.w)} kg × ${fr(s.r)}` : `${fr(s.r)} reps`) + tag;
    default: return `${fr(s.w)} kg × ${fr(s.r)}${tag}`;
  }
}

// « 8-12 » -> { lo: 8, hi: 12 } ; « 10 » -> { lo: 10, hi: 10 }
export function parseRange(v) {
  const m = String(v ?? '').match(/(\d+)\s*[-–à]\s*(\d+)/);
  if (m) return { lo: +m[1], hi: +m[2], range: true };
  const n = parseInt(v, 10);
  return n ? { lo: n, hi: n, range: false } : { lo: 0, hi: 0, range: false };
}

// Surcharge progressive (« double progression ») : quand toutes les séries de travail ont atteint
// le haut de la fourchette à une charge, on propose d'ajouter un palier de poids.
const INC = { barbell: 2.5, 'e-z curl bar': 2.5, dumbbell: 2, cable: 2.5, machine: 2.5, kettlebells: 4 };
export function suggest(exId, reps) {
  const ex = exById(exId);
  if (ex.t !== 'w') return null;
  const { hi } = parseRange(reps);
  const work = lastSets(exId).filter(s => s.type !== 'wu' && s.type !== 'drop' && +s.w > 0);
  if (!work.length) return null;
  const w = Math.max(...work.map(s => +s.w));
  const top = work.filter(s => +s.w === w);
  const check = top.some(s => s.type !== 'fail') ? top.filter(s => s.type !== 'fail') : top;
  if (hi && check.every(s => +s.r >= hi)) {
    const inc = INC[MEDIA[exId]?.eq] ?? 2.5;
    return { w: w + inc, up: true, why: `+${fr(inc)} kg : ${hi} reps atteintes partout la dernière fois` };
  }
  return { w, up: false, why: hi ? `Même charge : vise ${hi} reps sur chaque série pour augmenter` : '' };
}
const sorted = () => [...state.sessions].sort((a, b) => b.start - a.start);
export function lastSets(exId) {
  for (const s of sorted()) { const it = s.items.find(i => i.exId === exId); if (it) return it.sets; }
  return [];
}
// les séries d'échauffement ne comptent ni pour les records ni pour la progression
export const setScore = (ex, s) => s.type === 'wu' ? 0 : ex.t === 'w' || ex.t === 'bw' ? (ex.t === 'w' ? e1rm(+s.w, +s.r) : (+s.w || 0) * 100 + (+s.r || 0)) : +s.r || 0;
export function bestScore(exId, exclude = null) {
  const ex = exById(exId); let b = 0;
  for (const s of state.sessions) if (s !== exclude) for (const it of s.items) if (it.exId === exId) for (const st of it.sets) b = Math.max(b, setScore(ex, st));
  return b;
}
// Poulie démultipliée (2 brins) : la charge affichée n'est pas celle soulevée -> coefficient réglable par exercice
export const isPulley = exId => MEDIA[exId]?.eq === 'cable' || /poulie/i.test(exById(exId).n);
export const pulleyCoef = exId => isPulley(exId) ? (+state.settings.pulley?.[exId] || 1) : 1;
// Tonnage : séries de travail des exercices à charge, abdos comptés à part
function tonnage(s, abs) {
  let v = 0;
  for (const it of s.items) {
    const ex = exById(it.exId);
    if (ex.t !== 'w' || (ex.m === 'Abdos') !== abs) continue;
    const k = pulleyCoef(it.exId);
    for (const st of it.sets) if (st.type !== 'wu') v += (+st.w || 0) * (+st.r || 0) * k;
  }
  return v;
}
export const volume = s => tonnage(s, false);
export const absVolume = s => tonnage(s, true);
const setCount = s => s.items.reduce((n, it) => n + it.sets.length, 0);
const cardioKm = s => s.items.reduce((n, it) => n + (exById(it.exId).t === 'cardio' ? it.sets.reduce((k, x) => k + (+x.w || 0), 0) : 0), 0);
const lastDone = rid => sorted().find(s => s.routineId === rid)?.start || 0;
function nextRoutine() {
  if (!state.routines.length) return null;
  return [...state.routines].sort((a, b) => lastDone(a.id) - lastDone(b.id))[0];
}
const weekStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };

// ---------- Vue ----------
export function gymView() {
  return state.active ? sessionView() : homeView();
}

function homeView() {
  const next = nextRoutine();
  const ws = weekStart();
  const week = state.sessions.filter(s => s.start >= ws);
  const hist = sorted().slice(0, 20);
  return `
  <div class="page-head"><h1>Sport</h1>
    <button class="btn sm" data-act="startEmpty">${icon('plus')} Séance libre</button></div>
  <div class="stack">
    <div class="stats">
      <div class="stat"><b class="tnum">${week.length}</b><span>séances cette semaine</span></div>
      <div class="stat"><b class="tnum">${(v => v >= 1000 ? fr(v / 1000) + ' t' : fr0(v) + ' kg')(week.reduce((v, s) => v + volume(s), 0))}</b><span>volume semaine</span></div>
      <div class="stat"><b class="tnum">${state.sessions.length}</b><span>séances au total</span></div>
    </div>
    ${next ? `<div class="card hero">
      <div class="eyebrow">Prochaine séance</div>
      <h2>${esc(next.name)}</h2>
      <p class="muted small">${next.items.length} exercices · ${lastDone(next.id) ? 'dernière fois ' + relDay(lastDone(next.id)) : 'jamais faite'}</p>
      <div class="tags">${next.items.slice(0, 7).map(it => `<button class="tag" data-act="exInfo" data-id="${esc(it.exId)}">${esc(exById(it.exId).n)}</button>`).join('')}</div>
      <button class="btn primary" data-act="startRoutine" data-id="${next.id}">${icon('play')} Démarrer</button>
    </div>` : `<div class="card hero">
      <div class="eyebrow">Pour commencer</div>
      <h2>Choisis un programme</h2>
      <p class="muted small" style="margin-bottom:14px">Charge un programme type (modifiable) ou crée ta propre routine.</p>
      <div class="row-actions"><button class="btn primary" data-act="programs">${icon('list')} Programmes types</button>
      <button class="btn" data-act="editRoutine">${icon('plus')} Créer une routine</button></div>
    </div>`}
  </div>

  ${state.routines.length ? `
  <div class="section-title"><h2>Mes routines</h2>
    <div class="row-actions"><button class="btn sm ghost" data-act="programs">Programmes</button><button class="btn sm" data-act="editRoutine">${icon('plus')} Nouvelle</button></div></div>
  <div class="routines">${state.routines.map(r => `<div class="card routine">
      <h3>${esc(r.name)}</h3>
      <p class="muted small">${r.items.length} exercices · ${lastDone(r.id) ? relDay(lastDone(r.id)) : 'jamais faite'}</p>
      <p class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.items.map(it => exById(it.exId).n).join(', '))}</p>
      <div class="r-actions"><button class="btn sm primary" data-act="startRoutine" data-id="${r.id}">${icon('play')} Go</button>
      <button class="btn sm" data-act="editRoutine" data-id="${r.id}">${icon('edit')} Modifier</button></div>
    </div>`).join('')}</div>` : ''}

  <div class="section-title"><h2>Historique</h2></div>
  <div class="card">${hist.length ? `<div class="list">${hist.map(s => `<button class="item" data-act="showSession" data-id="${s.id}">
      <span class="thumb">${icon(s.src === 'sante' ? 'steps' : 'dumbbell')}</span>
      <div class="main"><div class="name">${esc(s.name)}</div>
      <div class="meta">${relDay(s.start)} · ${dur(s.end - s.start)} · ${s.src === 'sante' ? (cardioKm(s) ? fr(cardioKm(s)) + ' km · ' : '') + 'Apple Santé' : setCount(s) + ' séries'}</div></div>
      <div class="end tnum">${volume(s) ? fr0(volume(s)) + '<small>kg soulevés</small>' : s.kcal ? fr0(s.kcal) + '<small>kcal</small>' : ''}</div></button>`).join('')}</div>`
    : mascotEmpty('coach', 'Tes séances terminées apparaîtront ici.')}</div>`;
}

function sessionView() {
  const a = state.active;
  return `
  <div class="session-head">
    <div class="title">
      <input value="${esc(a.name)}" data-change="sName" aria-label="Nom de la séance">
      <div class="clock">${icon('timer')}<span class="tnum" data-elapsed="${a.start}">${dur(Date.now() - a.start)}</span></div>
    </div>
    <button class="btn primary" data-act="finishSession">Terminer</button>
  </div>
  ${a.items.length ? `<button class="btn block focus-cta" data-act="focusOpen">${icon('play')} Mode séance plein écran</button>` : ''}
  <div class="stack" style="max-width:720px;margin:0 auto">
    ${a.items.map((it, i) => exCard(it, i)).join('')}
    <button class="btn block" data-act="addExToSession">${icon('plus')} Ajouter un exercice</button>
    <button class="btn block ghost danger" data-act="cancelSession">Abandonner la séance</button>
  </div>`;
}

function exCard(it, i) {
  const ex = exById(it.exId), [c1, c2] = COLS[ex.t] || COLS.w;
  const prev = lastSets(it.exId);
  return `<div class="card ex-card">
    <div class="card-head">
      <button class="ex-link" data-act="exInfo" data-id="${esc(it.exId)}" title="Voir l'exercice">
        ${exThumb(it.exId)}
        <div><h2>${esc(ex.n)}</h2><p class="muted small">${esc(ex.m)}${it.target ? ` · objectif ${it.sets.filter(s => s.type !== 'wu').length} × ${esc(it.target)}` : ''}</p></div>
      </button>
      <div style="display:flex">
        <button class="icon-btn" data-act="exMove" data-i="${i}" data-d="-1" aria-label="Monter">${icon('up')}</button>
        <button class="icon-btn" data-act="exMove" data-i="${i}" data-d="1" aria-label="Descendre">${icon('down')}</button>
        <button class="icon-btn" data-act="exRemove" data-i="${i}" aria-label="Retirer">${icon('trash')}</button>
      </div>
    </div>
    ${it.hint ? `<p class="ex-hint ${it.hint.up ? 'up' : ''}">${icon(it.hint.up ? 'up' : 'right')}${esc(it.hint.why)}</p>` : ''}
    <div class="sets">
      <div class="set-h"><span>#</span><span>Précédent</span><span>${c1 || ''}</span><span>${c2}</span><span></span></div>
      ${(() => {
        // « précédent » : on compare échauffement avec échauffement, travail avec travail
        const prevWu = prev.filter(x => x.type === 'wu'), prevWork = prev.filter(x => x.type !== 'wu');
        let nWu = 0, nWork = 0;
        return it.sets.map((s, j) => {
          const wu = s.type === 'wu', k = wu ? nWu++ : nWork++;
          const p = (wu ? prevWu : prevWork)[k];
          const pp = p || (wu ? prevWu : prevWork).at(-1);
          const range = parseRange(it.target);
          const repsPh = s.type === 'fail' ? 'max' : (pp?.r ?? (range.range ? `${range.lo}-${range.hi}` : it.target ?? ''));
          const badge = s.pr ? icon('trophy') : TYPE_BADGE[s.type] || nWork;
          return `<div class="set ${s.done ? 'done' : ''} ${s.pr ? 'pr' : ''} t-${s.type || 'n'}">
            <button class="set-n" data-act="cycleType" data-i="${i}" data-j="${j}" aria-label="Type de série : ${TYPE_LABEL[s.type] || 'normale'} (toucher pour changer)">${badge}</button>
            <span class="set-prev">${p ? fmtSet(ex, p).replace(/ \(.*\)$/, '') : '—'}</span>
            ${c1 ? `<input class="set-in" inputmode="decimal" data-change="setVal" data-i="${i}" data-j="${j}" data-k="w" value="${esc(s.w)}" placeholder="${esc(pp?.w ?? '')}" aria-label="${c1}">` : '<span></span>'}
            <input class="set-in" inputmode="decimal" data-change="setVal" data-i="${i}" data-j="${j}" data-k="r" value="${esc(s.r)}" placeholder="${esc(repsPh)}" aria-label="${c2}">
            <button class="set-check" data-act="toggleSet" data-i="${i}" data-j="${j}" aria-label="Valider la série">${icon('check')}</button>
          </div>`;
        }).join('');
      })()}
    </div>
    <p class="set-legend">Touche le n° d'une série pour changer son type :
      <span class="badge t-wu">É</span> échauffement <span class="badge t-fail">Max</span> jusqu'à l'échec <span class="badge t-drop">D</span> dégressive</p>
    <div class="set-tools">
      <button class="btn sm" data-act="addSet" data-i="${i}">${icon('plus')} Série</button>
      ${it.sets.length > 1 ? `<button class="btn sm ghost" data-act="rmSet" data-i="${i}">${icon('minus')} Série</button>` : ''}
      <span style="flex:1"></span>
      <button class="btn sm ghost" data-act="setRest" data-i="${i}">${icon('timer')} ${it.rest || state.settings.rest} s</button>
    </div>
  </div>`;
}

// ---------- Démarrer / terminer ----------
// Réglages par défaut d'un nouvel exercice (modifiables dans Profil)
export const defaults = () => ({
  sets: state.settings.defSets || 3,
  reps: state.settings.defReps || '8-12',
  lastFail: state.settings.defFail ?? true,
});

export function newItem(exId, sets = 3, reps = '', rest = null, { lastFail = false, kg = null } = {}) {
  const ex = exById(exId);
  const prev = lastSets(exId).filter(s => s.type !== 'wu');
  const range = parseRange(reps);
  const sug = suggest(exId, reps);
  const fail = lastFail && sets > 1 && (ex.t === 'w' || ex.t === 'bw');
  return {
    exId, target: reps || '', rest: rest || state.settings.rest,
    hint: sug?.why ? { up: sug.up, why: sug.why } : null,
    sets: Array.from({ length: sets }, (_, j) => {
      const p = prev[j] || prev.at(-1);
      const type = fail && j === sets - 1 ? 'fail' : 'n';
      // charge : suggestion de progression > dernière fois > poids de départ de la routine
      const w = ex.t === 'w' ? (sug?.w ?? p?.w ?? kg ?? '') : (p?.w ?? '');
      // reps pré-remplies seulement pour un objectif fixe (ex. 5×5), pas pour une fourchette ni une série « max »
      const r = type === 'fail' || range.range ? '' : (reps || p?.r || '');
      return { w, r, type, done: false };
    }),
  };
}

function start(name, routineId, items) {
  if (state.active) { location.hash = '#sport'; return toast('Une séance est déjà en cours'); }
  state.active = { id: uid(), name, routineId, start: Date.now(), items, rest: null };
  save();
  if (location.hash !== '#sport') location.hash = '#sport'; else refresh();
  window.scrollTo(0, 0);
  // sur téléphone, la séance démarre directement en mode plein écran
  if (items.length && matchMedia('(max-width: 760px)').matches) openFocus(0);
}

Object.assign(actions, {
  startRoutine: el => {
    const r = state.routines.find(x => x.id === el.dataset.id);
    if (r) start(r.name, r.id, r.items.map(it => newItem(it.exId, it.sets, it.reps, it.rest, { lastFail: it.lastFail, kg: it.kg })));
  },
  startEmpty: () => start('Séance libre', null, []),
  sName: el => { state.active.name = el.value.trim() || 'Séance'; save(); },
  setVal: el => { const s = state.active.items[+el.dataset.i].sets[+el.dataset.j]; s[el.dataset.k] = el.value.replace(',', '.').trim(); if (el.dataset.k === 'w') s.wEdit = true; save(); },
  toggleSet: el => {
    const a = state.active, it = a.items[+el.dataset.i], s = it.sets[+el.dataset.j], ex = exById(it.exId);
    // récupère aussi les valeurs encore en cours de saisie
    el.closest('.set').querySelectorAll('input').forEach(inp => { s[inp.dataset.k] = inp.value.replace(',', '.').trim(); });
    if (!s.done) {
      const row = el.closest('.set');
      if (s.w === '' && COLS[ex.t][0] && ex.t !== 'bw' && ex.t !== 'cardio') s.w = row.querySelector('[data-k=w]')?.placeholder || '';
      // reps vides : on reprend le placeholder seulement si c'est un nombre (pas « 8-12 » ni « max »)
      if (s.r === '') { const ph = row.querySelector('[data-k=r]')?.placeholder || ''; if (/^\d+([.,]\d+)?$/.test(ph)) s.r = ph; }
      if (!completeSet(+el.dataset.i, +el.dataset.j)) return;
    } else {
      s.done = false; s.pr = false;
    }
    save(); refresh();
  },
  addSet: el => {
    const it = state.active.items[+el.dataset.i];
    const work = it.sets.filter(s => s.type !== 'wu'), last = work.at(-1);
    const fixed = !parseRange(it.target).range && it.target ? String(it.target) : '';
    const nw = { w: last?.w ?? '', r: fixed, type: 'n', done: false };
    // la nouvelle série se place avant la série « max » finale si elle existe
    if (last?.type === 'fail' && !last.done) it.sets.splice(it.sets.indexOf(last), 0, nw); else it.sets.push(nw);
    save(); refresh();
  },
  cycleType: el => {
    const it = state.active.items[+el.dataset.i], s = it.sets[+el.dataset.j];
    s.type = SET_TYPES[(SET_TYPES.indexOf(s.type || 'n') + 1) % SET_TYPES.length];
    s.pr = false;
    if (s.type === 'fail' && !s.done) s.r = '';
    save(); refresh();
  },
  rmSet: el => { state.active.items[+el.dataset.i].sets.pop(); save(); refresh(); },
  exMove: el => {
    const l = state.active.items, i = +el.dataset.i, j = i + +el.dataset.d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]]; save(); refresh();
  },
  exRemove: async el => {
    const it = state.active.items[+el.dataset.i];
    if (it.sets.some(s => s.done) && !await confirmSheet({ title: `Retirer ${exById(it.exId).n} ?`, text: 'Les séries validées de cet exercice seront perdues.', ok: 'Retirer', danger: true })) return;
    state.active.items.splice(+el.dataset.i, 1); save(); refresh();
  },
  setRest: el => {
    const it = state.active.items[+el.dataset.i];
    const opts = [30, 45, 60, 90, 120, 150, 180, 240, 300];
    openSheet(() => `${sheetHead('Temps de repos', esc(exById(it.exId).n))}
      <div class="chips" style="flex-wrap:wrap">${opts.map(s => `<button class="chip ${s === (it.rest || state.settings.rest) ? 'on' : ''}" data-act="pickRest" data-s="${s}">${s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60}` : `${s / 60} min`}</button>`).join('')}</div>`);
    actions.pickRest = b => { it.rest = +b.dataset.s; save(); closeSheet(); refresh(); };
  },
  addExToSession: () => pickExercise(id => {
    const t = exById(id).t, d = defaults();
    state.active.items.push(t === 'w' || t === 'bw' ? newItem(id, d.sets, d.reps, null, { lastFail: d.lastFail }) : newItem(id, 3, t === 'time' ? '45' : '20'));
    save(); closeSheet(); refresh(); setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50); }),
  cancelSession: async () => {
    if (!await confirmSheet({ title: 'Abandonner la séance ?', text: 'Rien ne sera enregistré.', ok: 'Abandonner', danger: true })) return;
    closeFocus(); state.active = null; save(); hideRest(); refresh();
  },
  finishSession: async () => {
    const a = state.active;
    const items = a.items.map(it => ({ exId: it.exId, sets: it.sets.filter(s => s.done).map(s => ({ w: num(s.w), r: num(s.r), ...(s.type && s.type !== 'n' ? { type: s.type } : {}), ...(s.pr ? { pr: true } : {}) })) })).filter(it => it.sets.length);
    if (!items.length) {
      if (await confirmSheet({ title: 'Aucune série validée', text: 'Valide tes séries avec ✓. Abandonner la séance ?', ok: 'Abandonner', danger: true })) { state.active = null; save(); hideRest(); refresh(); }
      return;
    }
    const undone = a.items.reduce((n, it) => n + it.sets.filter(s => !s.done).length, 0);
    if (undone && !await confirmSheet({ title: 'Terminer la séance ?', text: `${undone} série(s) non validée(s) seront ignorée(s).`, ok: 'Terminer' })) return;
    const s = { id: a.id, name: a.name, routineId: a.routineId, start: a.start, end: Date.now(), items };
    state.sessions.push(s);
    closeFocus(); state.active = null; save(); hideRest(); refresh();
    showSession(s, true);
  },
});

// Valide une série (vue liste ou mode séance) : records, recopie de la charge, repos. false si incomplet.
export function completeSet(i, j) {
  const it = state.active.items[i], s = it.sets[j], ex = exById(it.exId);
  if (!num(s.r)) { toast(s.type === 'fail' ? 'Indique combien de reps tu as réussi' : `Indique ${COLS[ex.t][1] === 'reps' ? 'le nombre de répétitions' : 'la durée'}`); return false; }
  s.done = true;
  // recopie la charge sur les séries suivantes vides ou pré-remplies (pas celles modifiées à la main)
  if (s.type !== 'wu' && s.w !== '') for (const nx of it.sets.slice(j + 1)) if (!nx.done && !nx.wEdit && nx.type !== 'wu') nx.w = s.w;
  const score = setScore(ex, s);
  const hist = bestScore(it.exId);
  const inSession = Math.max(0, ...it.sets.filter(x => x !== s && x.done).map(x => setScore(ex, x)));
  s.pr = hist > 0 && score > hist && score > inSession;
  if (s.pr && !focusOpen()) toast(`Nouveau record · ${ex.n} ${fmtSet(ex, s)}`, 'trophy');
  const last = state.active.items.every(x => x.sets.every(y => y.done));
  if (!last) startRest(it.rest || state.settings.rest);
  return true;
}

// Valeurs proposées pour une série vide (comme les indications grisées de la vue liste)
export function setDefaults(it, j) {
  const ex = exById(it.exId), s = it.sets[j], prev = lastSets(it.exId);
  const wu = s.type === 'wu';
  const same = prev.filter(x => (x.type === 'wu') === wu);
  const k = it.sets.slice(0, j).filter(x => (x.type === 'wu') === wu).length;
  const pp = same[k] || same.at(-1);
  const range = parseRange(it.target);
  const w = s.w !== '' ? s.w : (pp?.w ?? '');
  const r = s.r !== '' ? s.r : s.type === 'fail' ? '' : (pp?.r ?? (range.lo || it.target || ''));
  return { w, r, prev: same[k] || null };
}

// ---------- Minuteur de repos ----------
let audioCtx = null;
function beep() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach(t => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.25, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.18);
      o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.2);
    });
  } catch {}
}
export { beep };
export function startRest(sec) {
  try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch {}
  state.active.rest = { end: Date.now() + sec * 1000, total: sec };
  buildRest();
}
function buildRest() {
  const el = document.getElementById('rest');
  el.innerHTML = `${mascotImg('pause', 'rest-mascot')}<div class="rest-t">${icon('timer')}<span data-rest-t></span><small>repos</small></div>
    <button data-act="restAdd" data-s="-15">−15</button><button data-act="restAdd" data-s="15">+15</button><button data-act="restSkip">Passer</button><div class="rest-fill"></div>`;
  el.classList.remove('hidden');
  tickRest();
}
function hideRest() { document.getElementById('rest').classList.add('hidden'); }
function tickRest() {
  const r = state.active?.rest, el = document.getElementById('rest');
  if (!r) { hideRest(); return; }
  if (el.classList.contains('hidden')) return buildRest();
  const left = r.end - Date.now();
  if (left <= 0) {
    state.active.rest = null; save(); hideRest();
    beep(); navigator.vibrate?.([200, 100, 200]);
    if (focusOpen()) focusTick(true); else toast('Repos terminé, série suivante !', 'bolt');
    return;
  }
  el.querySelector('[data-rest-t]').textContent = dur(left + 999);
  el.querySelector('.rest-fill').style.width = `${(1 - left / (r.total * 1000)) * 100}%`;
}
Object.assign(actions, {
  restAdd: el => { const r = state.active?.rest; if (!r) return; r.end += +el.dataset.s * 1000; r.total = Math.max(1, r.total + +el.dataset.s); save(); tickRest(); },
  restSkip: () => { if (state.active) state.active.rest = null; save(); hideRest(); },
});

export function gymTick() {
  document.querySelectorAll('[data-elapsed]').forEach(e => { e.textContent = dur(Date.now() - +e.dataset.elapsed); });
  focusTick();
  if (state.active?.rest) tickRest(); else if (!document.getElementById('rest').classList.contains('hidden')) hideRest();
}

// ---------- Détail d'une séance ----------
function showSession(s, justDone = false) {
  const prs = s.items.reduce((n, it) => n + it.sets.filter(x => x.pr).length, 0);
  openSheet(() => `${sheetHead(justDone ? 'Bien joué ! 💪' : esc(s.name), `${new Date(s.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`)}
    <div class="stats" style="margin-bottom:14px">
      <div class="stat"><b class="tnum">${dur(s.end - s.start)}</b><span>durée</span></div>
      ${s.src === 'sante' ? `<div class="stat"><b class="tnum">${cardioKm(s) ? fr(cardioKm(s)) : '–'}</b><span>km</span></div>
      <div class="stat"><b class="tnum">${s.kcal ? fr0(s.kcal) : '–'}</b><span>kcal actives</span></div>` : `
      <div class="stat"><b class="tnum">${fr0(volume(s))}</b><span>kg soulevés</span></div>
      <div class="stat"><b class="tnum">${prs}</b><span>record${prs > 1 ? 's' : ''}</span></div>`}
    </div>
    <div class="list">${s.items.map(it => {
      const ex = exById(it.exId);
      return `<div class="item">${exThumb(it.exId)}<div class="main"><div class="name">${esc(ex.n)}</div>
        <div class="meta" style="white-space:normal">${it.sets.map(x => (x.pr ? '🏆 ' : '') + fmtSet(ex, x)).join(' · ')}</div></div></div>`;
    }).join('')}</div>
    <div class="sheet-actions">
      ${justDone ? `<button class="btn icon" data-act="editSession" data-id="${s.id}" aria-label="Modifier la séance">${icon('edit')}</button>
      <button class="btn" data-act="closeSheet">Fermer</button>
      <button class="btn primary" data-act="shareSession" data-id="${s.id}">${icon('upload')} Partager en story</button>` : s.src === 'sante' ? `
      <button class="btn danger" data-act="delSession" data-id="${s.id}">${icon('trash')} Supprimer</button>` : `
      <button class="btn danger icon" data-act="delSession" data-id="${s.id}" aria-label="Supprimer la séance">${icon('trash')}</button>
      <button class="btn icon" data-act="editSession" data-id="${s.id}" aria-label="Modifier la séance">${icon('edit')}</button>
      <button class="btn" data-act="redoSession" data-id="${s.id}">${icon('rotate')} Refaire</button>
      <button class="btn primary" data-act="shareSession" data-id="${s.id}">${icon('upload')} Partager</button>`}
    </div>`);
}
// ---------- Modifier une séance passée ----------
// Records recalculés sur tout l'historique, dans l'ordre : une série est un record si elle bat
// le meilleur des séances précédentes et les séries déjà faites dans la même séance.
export function recomputePRs() {
  const best = {};
  for (const s of [...state.sessions].filter(x => x.src !== 'sante').sort((a, b) => a.start - b.start)) {
    const after = {};
    for (const it of s.items) {
      const ex = exById(it.exId), hist = best[it.exId] || 0;
      let run = after[it.exId] || 0;
      for (const st of it.sets) {
        const sc = setScore(ex, st);
        if (hist > 0 && sc > hist && sc > run) st.pr = true; else delete st.pr;
        run = Math.max(run, sc);
      }
      after[it.exId] = run;
    }
    for (const [id, v] of Object.entries(after)) best[id] = Math.max(best[id] || 0, v);
  }
}

let se = null;   // brouillon de la séance en cours de modification
function editSessionHtml() {
  const s = se;
  return `${sheetHead('Modifier la séance', new Date(s.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}
    <div class="stack">
      <div class="form-grid">
        <label class="field full"><span>Nom</span><input class="input" data-change="seName" value="${esc(s.name || '')}"></label>
        <label class="field"><span>Durée</span><div class="input-unit"><input class="input" inputmode="numeric" data-change="seMin" value="${Math.round((s.end - s.start) / 6e4)}"><em>min</em></div></label>
      </div>
      ${s.items.map((it, i) => {
        const ex = exById(it.exId), [c1, c2] = COLS[ex.t] || COLS.w;
        let n = 0;
        return `<div class="card se-ex">
          <div class="se-ex-h"><b>${esc(ex.n)}</b><button class="icon-btn" data-act="seRmEx" data-i="${i}" aria-label="Retirer ${esc(ex.n)}">${icon('trash')}</button></div>
          <div class="sets">
            <div class="set-h"><span>#</span><span></span><span>${c1 || ''}</span><span>${c2}</span><span></span></div>
            ${it.sets.map((st, j) => `<div class="set t-${st.type || 'n'}">
              <button class="set-n" data-act="seType" data-i="${i}" data-j="${j}" aria-label="Type de série : ${TYPE_LABEL[st.type] || 'normale'} (toucher pour changer)">${TYPE_BADGE[st.type] || ++n}</button>
              <span></span>
              ${c1 ? `<input class="set-in" inputmode="decimal" data-change="seVal" data-i="${i}" data-j="${j}" data-k="w" value="${esc(st.w ?? '')}" aria-label="${c1}">` : '<span></span>'}
              <input class="set-in" inputmode="decimal" data-change="seVal" data-i="${i}" data-j="${j}" data-k="r" value="${esc(st.r ?? '')}" aria-label="${c2}">
              <button class="icon-btn" data-act="seRmSet" data-i="${i}" data-j="${j}" aria-label="Supprimer la série">${icon('x')}</button>
            </div>`).join('')}
          </div>
          <button class="btn sm" data-act="seAddSet" data-i="${i}">${icon('plus')} Série</button>
        </div>`;
      }).join('')}
    </div>
    <div class="sheet-actions">
      <button class="btn" data-act="seCancel">Annuler</button>
      <button class="btn primary" data-act="seSave">Enregistrer</button>
    </div>`;
}
// relit les champs affichés (un champ peut ne pas avoir encore déclenché « change »)
function seRead() {
  document.querySelectorAll('[data-change="seVal"]').forEach(x => { const st = se.items[+x.dataset.i]?.sets[+x.dataset.j]; if (st) st[x.dataset.k] = x.value.replace(',', '.').trim(); });
  const nm = document.querySelector('[data-change="seName"]'); if (nm) se.name = nm.value.trim();
  const mn = document.querySelector('[data-change="seMin"]'); if (mn && num(mn.value) > 0) se.end = se.start + Math.round(num(mn.value)) * 6e4;
}
const seRefresh = () => { seRead(); refreshSheet(); };

Object.assign(actions, {
  editSession: el => {
    const s = state.sessions.find(x => x.id === el.dataset.id);
    if (!s) return;
    se = JSON.parse(JSON.stringify(s));
    openSheet(editSessionHtml);
  },
  seName: el => { se.name = el.value.trim(); },
  seMin: el => { const m = num(el.value); if (m > 0) se.end = se.start + Math.round(m) * 6e4; },
  seVal: el => { const st = se.items[+el.dataset.i].sets[+el.dataset.j]; st[el.dataset.k] = el.value.replace(',', '.').trim(); },
  seType: el => { seRead(); const st = se.items[+el.dataset.i].sets[+el.dataset.j]; st.type = SET_TYPES[(SET_TYPES.indexOf(st.type || 'n') + 1) % SET_TYPES.length]; refreshSheet(); },
  seAddSet: el => { seRead(); const it = se.items[+el.dataset.i], last = it.sets.at(-1); it.sets.push({ w: last?.w ?? '', r: last?.r ?? '', type: 'n', done: true }); refreshSheet(); },
  seRmSet: el => { seRead(); const it = se.items[+el.dataset.i]; it.sets.splice(+el.dataset.j, 1); if (!it.sets.length) se.items.splice(+el.dataset.i, 1); refreshSheet(); },
  seRmEx: el => { seRead(); se.items.splice(+el.dataset.i, 1); refreshSheet(); },
  seCancel: () => { const s = state.sessions.find(x => x.id === se?.id); se = null; if (s) showSession(s); else closeSheet(); },
  seSave: () => {
    seRead();
    // séries sans reps / durée retirées, exercices vides retirés
    const items = se.items.map(it => ({ ...it, sets: it.sets.filter(st => num(st.r) > 0).map(st => ({ w: num(st.w), r: num(st.r), ...(st.type && st.type !== 'n' ? { type: st.type } : {}) })) })).filter(it => it.sets.length);
    if (!items.length) return toast('Garde au moins une série, ou supprime la séance');
    const i = state.sessions.findIndex(x => x.id === se.id);
    if (i < 0) return closeSheet();
    state.sessions[i] = { ...se, items };
    se = null;
    recomputePRs();
    save(); refresh();
    showSession(state.sessions[i]);
    toast('Séance modifiée, records recalculés', 'check');
  },
  showSession: el => { const s = state.sessions.find(x => x.id === el.dataset.id); if (s) showSession(s); },
  delSession: async el => {
    const id = el.dataset.id;
    if (!await confirmSheet({ title: 'Supprimer cette séance ?', text: 'Cette action est définitive.', ok: 'Supprimer', danger: true })) return;
    tomb(id); state.sessions = state.sessions.filter(s => s.id !== id); save(); refresh();
  },
  redoSession: el => {
    const s = state.sessions.find(x => x.id === el.dataset.id);
    if (!s) return;
    closeSheet();
    const r = state.routines.find(x => x.id === s.routineId);
    start(s.name, s.routineId, s.items.map(it => {
      const ri = r?.items.find(x => x.exId === it.exId);
      return ri ? newItem(it.exId, ri.sets, ri.reps, ri.rest, { lastFail: ri.lastFail, kg: ri.kg })
        : newItem(it.exId, it.sets.filter(x => x.type !== 'wu').length, '', null, { lastFail: it.sets.at(-1)?.type === 'fail' });
    }));
  },
});

// ---------- Fiche exercice (animation) ----------
const MUSCLE_FR = {
  abdominals: 'Abdominaux', abductors: 'Abducteurs', adductors: 'Adducteurs', biceps: 'Biceps', calves: 'Mollets',
  chest: 'Pectoraux', forearms: 'Avant-bras', glutes: 'Fessiers', hamstrings: 'Ischio-jambiers', lats: 'Grands dorsaux',
  'lower back': 'Lombaires', 'middle back': 'Milieu du dos', neck: 'Cou', quadriceps: 'Quadriceps', shoulders: 'Épaules',
  traps: 'Trapèzes', triceps: 'Triceps',
};
const EQUIP_FR = {
  barbell: 'Barre', dumbbell: 'Haltères', cable: 'Poulie', machine: 'Machine', 'body only': 'Poids du corps',
  'e-z curl bar': 'Barre EZ', kettlebells: 'Kettlebell', other: 'Autre', bands: 'Élastiques', 'exercise ball': 'Swiss ball',
};

const imgSrc = (exId, i) => `${MEDIA_BASE}${encodeURIComponent(exId)}-${i}.jpg`;

export function exThumb(exId) {
  const m = MEDIA[exId];
  return m ? `<img class="thumb ex-thumb" src="${imgSrc(exId, 0)}" alt="" loading="lazy">` : `<span class="thumb">${icon('dumbbell')}</span>`;
}

export function exAnim(exId, cls = '') {
  const m = MEDIA[exId];
  if (!m) return '';
  const src = i => imgSrc(exId, i);
  return `<div class="ex-anim ${cls}"><img src="${src(0)}" alt="" loading="lazy"><img class="f1" src="${src(1)}" alt="" loading="lazy"></div>`;
}

let exBack = null;
export function showExercise(exId, back = null) {
  exBack = back;
  const ex = exById(exId), m = MEDIA[exId];
  const hist = sorted().filter(s => s.items.some(i => i.exId === exId));
  const last = hist[0]?.items.find(i => i.exId === exId);
  let best = null;
  for (const s of hist) for (const st of s.items.find(i => i.exId === exId).sets) if (!best || setScore(ex, st) > setScore(ex, best)) best = st;
  const chips = m ? [...m.prim.map(x => `<span class="tag on">${MUSCLE_FR[x] || x}</span>`), ...m.sec.map(x => `<span class="tag">${MUSCLE_FR[x] || x}</span>`)] : [`<span class="tag on">${esc(ex.m)}</span>`];
  openSheet(() => `${sheetHead(esc(ex.n), [esc(ex.m), m?.eq ? EQUIP_FR[m.eq] || m.eq : ''].filter(Boolean).join(' · '))}
    <div class="stack">
      ${m ? exAnim(exId) : `<div class="note">Pas d'animation pour cet exercice.</div>`}
      <div class="tags" style="margin:0">${chips.join('')}</div>
      ${hist.length ? `<div class="stats">
        <div class="stat"><b class="tnum" style="font-size:16px">${best ? fmtSet(ex, best) : '—'}</b><span>meilleure série</span></div>
        <div class="stat"><b class="tnum">${ex.t === 'w' && best ? fr0(e1rm(+best.w, +best.r)) + ' kg' : hist.length}</b><span>${ex.t === 'w' ? '1RM estimé' : 'séances'}</span></div>
        <div class="stat"><b class="tnum" style="font-size:16px">${relDay(hist[0].start)}</b><span>dernière fois</span></div>
      </div>
      <p class="muted small">Dernière séance : ${last.sets.map(st => fmtSet(ex, st)).join(' · ')}</p>` : `<p class="muted small">Pas encore fait. Ton historique apparaîtra ici.</p>`}
      ${ex.t === 'w' && isPulley(exId) ? `<div class="field"><span>Poulie</span>
        <div class="seg">${[[1, 'Normale · ×1'], [0.5, 'Démultipliée · ×0,5']].map(([k, l]) => `<button class="${pulleyCoef(exId) === k ? 'on' : ''}" data-act="exPulley" data-id="${esc(exId)}" data-k="${k}">${l}</button>`).join('')}</div>
        <p class="muted small">Si la poulie a deux brins, tu tires la moitié de la charge affichée : choisis ×0,5 pour un tonnage juste.</p></div>` : ''}
      ${m?.steps?.length ? `<details><summary>Comment le faire (en anglais)</summary>
        <ol class="steps">${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></details>` : ''}
    </div>
    <div class="sheet-actions">
      ${exBack ? `<button class="btn" data-act="exBack">${icon('left')} Retour</button>` : ''}
      ${hist.length ? `<button class="btn" data-act="exProgress" data-id="${esc(exId)}">${icon('chart')} Progression</button>` : ''}
      ${!exBack ? `<button class="btn primary" data-act="closeSheet">Fermer</button>` : ''}
    </div>`);
}
Object.assign(actions, {
  exInfo: el => showExercise(el.dataset.id, el.dataset.back === 'routine' ? () => openSheet(routineHtml) : null),
  exBack: () => exBack?.(),
  exPulley: el => {
    const p = state.settings.pulley ||= {};
    if (+el.dataset.k === 1) delete p[el.dataset.id]; else p[el.dataset.id] = +el.dataset.k;
    save(); refreshSheet(); refresh();
  },
});

// ---------- Sélecteur d'exercice ----------
let pick = { q: '', m: 'Tous', cb: null };
export function pickExercise(cb) {
  pick = { q: '', m: 'Tous', cb };
  openSheet(pickHtml, { onMount: b => { const i = b.querySelector('#ex-q'); if (matchMedia('(min-width:700px)').matches) i?.focus(); } });
}
function pickHtml() {
  return `${sheetHead('Choisir un exercice')}
    <div class="stack">
      <div class="search">${icon('search')}<input id="ex-q" class="input" type="search" placeholder="Rechercher un exercice" value="${esc(pick.q)}" data-input="pickQ" autocomplete="off"></div>
      <div class="chips">${['Tous', 'Perso', ...MUSCLES].map(m => `<button class="chip ${m === pick.m ? 'on' : ''}" data-act="pickM" data-m="${m}">${m}</button>`).join('')}</div>
      <div id="pick-list">${pickList()}</div>
      <button class="btn block" data-act="newExercise">${icon('plus')} Créer un exercice</button>
    </div>`;
}
// Recherche mot à mot : chaque mot de la requête doit commencer un mot du nom, du groupe, des mots-clés
// ou du nom anglais. Les petits mots et les chiffres (« 3 × 12 ») sont ignorés, singulier = pluriel.
const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'en', 'et', 'ou', 'un', 'une', 'avec', 'sur', 'par', 'pour', 'd', 'seule', 'seul', 'variante', 'alternant', 'semaine', 'autre', 'x']);
const stem = w => w.length > 3 ? w.replace(/(es|s|x)$/, '') : w;
const SYN = { croise: ['ecarte', 'crossover'], ecarte: ['croise', 'fly'], tete: ['nuque', 'overhead'], nuque: ['tete', 'overhead'], corde: ['rope'], rope: ['corde'], haltere: ['dumbbell'], poulie: ['cable'], cable: ['poulie'], tirage: ['rowing', 'pulldown'], developpe: ['press'], pompe: ['pushup'], traction: ['pullup', 'chin'] };
const toWords = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
function queryWords(q) {
  return [...new Set(toWords(q).filter(w => /[a-z]/.test(w) && !STOP.has(w)).map(stem))];
}
const hayCache = new Map();
function hay(e) {
  let h = hayCache.get(e.id);
  if (!h || h.n !== e.n) {
    h = { n: e.n, w: toWords(`${e.n} ${e.m} ${EX_KEYWORDS[e.id] || ''} ${MEDIA[e.id]?.src || ''}`).map(stem) };
    hayCache.set(e.id, h);
  }
  return h.w;
}
function matchScore(e, words) {
  const h = hay(e);
  return words.filter(w => [w, ...(SYN[w] || [])].some(v => h.some(x => x.startsWith(v)))).length;
}
function nameHits(e, words) {
  const h = toWords(e.n).map(stem);
  return words.filter(w => h.some(x => x.startsWith(w))).length;
}
function pickList() {
  const words = queryWords(pick.q);
  const need = Math.max(1, Math.ceil(words.length * 0.6));
  const l = allEx().filter(e => pick.m === 'Tous' || (pick.m === 'Perso' ? e.custom : e.m === pick.m))
    .map(e => ({ e, s: words.length ? matchScore(e, words) : 0, t: words.length ? nameHits(e, words) : 0 }))
    .filter(x => !words.length || x.s >= need)
    .sort((a, b) => b.s - a.s || b.t - a.t)
    .map(x => x.e);
  if (!l.length) return `<div class="empty small">Aucun exercice trouvé.</div>`;
  return `<div class="list">${l.map(e => {
    const last = lastSets(e.id);
    return `<button class="item" data-act="pickEx" data-id="${e.id}">${exThumb(e.id)}<div class="main"><div class="name">${esc(e.n)}</div>
      <div class="meta">${esc(e.m)}${last.length ? ' · dernier : ' + fmtSet(e, last[0]) : ''}</div></div>${icon('plus')}</button>`;
  }).join('')}</div>`;
}
Object.assign(actions, {
  pickQ: el => { pick.q = el.value; document.getElementById('pick-list').innerHTML = pickList(); },
  pickM: el => { pick.m = el.dataset.m; document.getElementById('pick-list').innerHTML = pickList(); document.querySelectorAll('[data-act=pickM]').forEach(c => c.classList.toggle('on', c === el)); },
  pickEx: el => pick.cb?.(el.dataset.id),
  newExercise: () => {
    const cb = pick.cb;
    openSheet(() => `${sheetHead('Nouvel exercice')}
      <div class="form-grid">
        <label class="field full"><span>Nom</span><input id="ne-n" class="input" value="${esc(pick.q)}" placeholder="Ex. Rowing machine"></label>
        <label class="field"><span>Groupe musculaire</span><select id="ne-m" class="input">${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select></label>
        <label class="field"><span>Type</span><select id="ne-t" class="input">
          <option value="w">Charge (kg × reps)</option><option value="bw">Poids du corps</option><option value="time">Durée (sec)</option><option value="cardio">Cardio (min + km)</option></select></label>
      </div>
      <div class="sheet-actions"><button class="btn" data-act="neBack">Retour</button><button class="btn primary" data-act="neSave">Créer</button></div>`,
    { onMount: b => b.querySelector('#ne-n').focus() });
    actions.neBack = () => pickExercise(cb);
    actions.neSave = () => {
      const n = document.getElementById('ne-n').value.trim();
      if (!n) return toast('Donne un nom à l’exercice');
      const ex = { id: 'c-' + uid(), n, m: document.getElementById('ne-m').value, t: document.getElementById('ne-t').value, custom: true };
      state.exercises.push(ex); save();
      cb?.(ex.id);
    };
  },
});

// ---------- Routines ----------
let draft = null;
function editRoutine(id) {
  const r = id && state.routines.find(x => x.id === id);
  draft = r ? structuredClone(r) : { id: uid(), name: '', items: [] };
  draft._new = !r;
  openSheet(routineHtml);
}
function routineHtml() {
  return `${sheetHead(draft._new ? 'Nouvelle routine' : 'Modifier la routine')}
    <div class="stack">
      <label class="field"><span>Nom</span><input class="input" value="${esc(draft.name)}" data-input="rName" placeholder="Ex. Push, Jambes, Full body…"></label>
      <div>${draft.items.length ? draft.items.map((it, i) => `<div class="r-edit-item">
          <div class="top"><button class="name ex-link" data-act="exInfo" data-id="${esc(it.exId)}" data-back="routine">${exThumb(it.exId)}<span>${esc(exById(it.exId).n)}</span></button>
            <button class="icon-btn" data-act="rMove" data-i="${i}" data-d="-1" aria-label="Monter">${icon('up')}</button>
            <button class="icon-btn" data-act="rMove" data-i="${i}" data-d="1" aria-label="Descendre">${icon('down')}</button>
            <button class="icon-btn" data-act="rDel" data-i="${i}" aria-label="Retirer">${icon('x')}</button></div>
          ${(() => {
            const t = exById(it.exId).t, lifts = t === 'w' || t === 'bw';
            return `<div class="nums ${t === 'w' ? 'four' : ''}">
              <label class="field"><span>Séries</span><input class="input tnum" inputmode="numeric" value="${esc(it.sets)}" data-input="rField" data-i="${i}" data-k="sets"></label>
              <label class="field"><span>${t === 'time' ? 'Secondes' : t === 'cardio' ? 'Minutes' : 'Reps'}</span><input class="input tnum" inputmode="${lifts ? 'text' : 'numeric'}" value="${esc(it.reps)}" placeholder="${lifts ? '8-12' : ''}" data-input="rField" data-i="${i}" data-k="reps"></label>
              ${t === 'w' ? `<label class="field"><span>Kg départ</span><input class="input tnum" inputmode="decimal" value="${esc(it.kg ?? '')}" placeholder="—" data-input="rField" data-i="${i}" data-k="kg"></label>` : ''}
              <label class="field"><span>Repos (s)</span><input class="input tnum" inputmode="numeric" value="${esc(it.rest || state.settings.rest)}" data-input="rField" data-i="${i}" data-k="rest"></label>
            </div>
            ${lifts ? `<button class="toggle ${it.lastFail ? 'on' : ''}" data-act="rFail" data-i="${i}"><i></i>Dernière série jusqu'à l'échec (max de reps)</button>` : ''}`;
          })()}
          </div>`).join('') : `<div class="empty small">Aucun exercice pour l'instant.</div>`}</div>
      ${draft.items.length ? `<p class="muted small">Reps : un nombre (ex. 5) ou une fourchette (ex. 8-12). Avec une fourchette, l'app te propose d'augmenter la charge quand tu atteins le haut de la fourchette sur toutes tes séries.</p>` : ''}
      <button class="btn block" data-act="rAddEx">${icon('plus')} Ajouter un exercice</button>
    </div>
    <div class="sheet-actions">
      ${!draft._new ? `<button class="btn danger" data-act="rRemove">${icon('trash')} Supprimer</button>` : ''}
      <button class="btn primary" data-act="rSave">Enregistrer</button>
    </div>`;
}
Object.assign(actions, {
  editRoutine: el => editRoutine(el.dataset.id),
  rName: el => { draft.name = el.value; },
  rField: el => {
    const it = draft.items[+el.dataset.i], k = el.dataset.k, raw = el.value.trim();
    if (k === 'reps') it.reps = raw.replace(/[^\d\-–]/g, '').replace('–', '-').slice(0, 7);
    else if (k === 'kg') it.kg = raw === '' ? null : num(raw);
    else { const v = parseInt(raw, 10) || 0; it[k] = k === 'sets' ? Math.max(1, Math.min(20, v || 1)) : v; }
  },
  rFail: el => { const it = draft.items[+el.dataset.i]; it.lastFail = !it.lastFail; refreshSheet(); },
  rMove: el => { const l = draft.items, i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; refreshSheet(); },
  rDel: el => { draft.items.splice(+el.dataset.i, 1); refreshSheet(); },
  rAddEx: () => pickExercise(id => {
    const t = exById(id).t, d = defaults(), lifts = t === 'w' || t === 'bw';
    draft.items.push({ exId: id, sets: lifts ? d.sets : 3, reps: t === 'time' ? '45' : t === 'cardio' ? '20' : d.reps, rest: state.settings.rest, lastFail: lifts && d.lastFail, kg: null });
    openSheet(routineHtml);
  }),
  rSave: () => {
    if (!draft.name.trim()) return toast('Donne un nom à la routine');
    if (!draft.items.length) return toast('Ajoute au moins un exercice');
    const { _new, ...r } = draft; r.name = r.name.trim();
    const i = state.routines.findIndex(x => x.id === r.id);
    if (i >= 0) state.routines[i] = r; else state.routines.push(r);
    save(); closeSheet(); refresh(); toast('Routine enregistrée', 'check');
  },
  rRemove: async () => {
    const id = draft.id, name = draft.name;
    if (!await confirmSheet({ title: `Supprimer « ${name} » ?`, text: 'L’historique de tes séances est conservé.', ok: 'Supprimer', danger: true })) return;
    tomb(id); state.routines = state.routines.filter(r => r.id !== id); save(); refresh();
  },
  programs: () => openSheet(() => `${sheetHead('Programmes types', 'Ajoutés comme routines modifiables')}
    <div class="stack">${PROGRAMS.map(p => `<div class="card" style="box-shadow:none">
      <div class="card-head" style="margin-bottom:6px"><h3>${p.name}</h3><button class="btn sm primary" data-act="loadProgram" data-id="${p.id}">Ajouter</button></div>
      <p class="muted small">${p.desc}</p>
      <div class="tags" style="margin-bottom:0">${p.routines.map(r => `<span class="tag">${r.name}</span>`).join('')}</div></div>`).join('')}</div>`),
  loadProgram: el => {
    const p = PROGRAMS.find(x => x.id === el.dataset.id);
    for (const r of p.routines) state.routines.push({ id: uid(), name: r.name, items: r.items.map(([exId, sets, reps]) => ({ exId, sets, reps: String(reps), lastFail: false, kg: null, rest: p.rest || (exById(exId).t === 'w' && sets >= 4 && reps <= 6 ? 150 : state.settings.rest) })) });
    save(); closeSheet(); refresh(); toast(`${p.name} ajouté`, 'check');
  },
});
