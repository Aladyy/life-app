// Musculation : routines, séance guidée, minuteur de repos, records, historique.
import { state, save, uid, num } from '../store.js';
import { EXERCISES, PROGRAMS, MUSCLES } from '../data.js';
import { MEDIA, MEDIA_BASE } from '../exmedia.js';
import { icon } from '../icons.js';
import { actions, refresh, esc, fr, fr0, norm, relDay, dur, openSheet, refreshSheet, closeSheet, sheetHead, confirmSheet, toast } from '../ui.js';

// ---------- Logique ----------
const EX_MAP = Object.fromEntries(EXERCISES.map(e => [e.id, e]));
export const exById = id => EX_MAP[id] || state.exercises.find(e => e.id === id) || { id, n: 'Exercice supprimé', m: 'Autre', t: 'w' };
const allEx = () => [...state.exercises, ...EXERCISES];
const COLS = { w: ['kg', 'reps'], bw: ['+kg', 'reps'], time: [null, 'sec'], cardio: ['km', 'min'] };
export const e1rm = (w, r) => (!w || !r) ? 0 : r === 1 ? w : w * (1 + r / 30);

export function fmtSet(ex, s) {
  switch (ex.t) {
    case 'time': return `${fr(s.r)} s`;
    case 'cardio': return `${fr(s.r)} min${s.w ? ` · ${fr(s.w)} km` : ''}`;
    case 'bw': return s.w ? `+${fr(s.w)} kg × ${fr(s.r)}` : `${fr(s.r)} reps`;
    default: return `${fr(s.w)} kg × ${fr(s.r)}`;
  }
}
const sorted = () => [...state.sessions].sort((a, b) => b.start - a.start);
export function lastSets(exId) {
  for (const s of sorted()) { const it = s.items.find(i => i.exId === exId); if (it) return it.sets; }
  return [];
}
export const setScore = (ex, s) => ex.t === 'w' || ex.t === 'bw' ? (ex.t === 'w' ? e1rm(+s.w, +s.r) : (+s.w || 0) * 100 + (+s.r || 0)) : +s.r || 0;
function bestScore(exId, exclude = null) {
  const ex = exById(exId); let b = 0;
  for (const s of state.sessions) if (s !== exclude) for (const it of s.items) if (it.exId === exId) for (const st of it.sets) b = Math.max(b, setScore(ex, st));
  return b;
}
export function volume(s) {
  let v = 0;
  for (const it of s.items) if (exById(it.exId).t === 'w') for (const st of it.sets) v += (+st.w || 0) * (+st.r || 0);
  return v;
}
const setCount = s => s.items.reduce((n, it) => n + it.sets.length, 0);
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
      <span class="thumb">${icon('dumbbell')}</span>
      <div class="main"><div class="name">${esc(s.name)}</div>
      <div class="meta">${relDay(s.start)} · ${dur(s.end - s.start)} · ${setCount(s)} séries</div></div>
      <div class="end tnum">${volume(s) ? fr0(volume(s)) + '<small>kg soulevés</small>' : ''}</div></button>`).join('')}</div>`
    : `<div class="empty">Tes séances terminées apparaîtront ici.</div>`}</div>`;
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
        <div><h2>${esc(ex.n)}</h2><p class="muted small">${esc(ex.m)}${it.target ? ` · objectif ${it.sets.length} × ${esc(it.target)}` : ''}</p></div>
      </button>
      <div style="display:flex">
        <button class="icon-btn" data-act="exMove" data-i="${i}" data-d="-1" aria-label="Monter">${icon('up')}</button>
        <button class="icon-btn" data-act="exMove" data-i="${i}" data-d="1" aria-label="Descendre">${icon('down')}</button>
        <button class="icon-btn" data-act="exRemove" data-i="${i}" aria-label="Retirer">${icon('trash')}</button>
      </div>
    </div>
    <div class="sets">
      <div class="set-h"><span>#</span><span>Précédent</span><span>${c1 || ''}</span><span>${c2}</span><span></span></div>
      ${it.sets.map((s, j) => {
        const p = prev[j] || prev.at(-1);
        return `<div class="set ${s.done ? 'done' : ''} ${s.pr ? 'pr' : ''}">
          <span class="set-n">${s.pr ? icon('trophy') : j + 1}</span>
          <span class="set-prev">${prev[j] ? fmtSet(ex, prev[j]) : '—'}</span>
          ${c1 ? `<input class="set-in" inputmode="decimal" data-change="setVal" data-i="${i}" data-j="${j}" data-k="w" value="${esc(s.w)}" placeholder="${p?.w ?? ''}" aria-label="${c1}">` : '<span></span>'}
          <input class="set-in" inputmode="decimal" data-change="setVal" data-i="${i}" data-j="${j}" data-k="r" value="${esc(s.r)}" placeholder="${p?.r ?? it.target ?? ''}" aria-label="${c2}">
          <button class="set-check" data-act="toggleSet" data-i="${i}" data-j="${j}" aria-label="Valider la série">${icon('check')}</button>
        </div>`;
      }).join('')}
    </div>
    <div class="set-tools">
      <button class="btn sm" data-act="addSet" data-i="${i}">${icon('plus')} Série</button>
      ${it.sets.length > 1 ? `<button class="btn sm ghost" data-act="rmSet" data-i="${i}">${icon('minus')} Série</button>` : ''}
      <span style="flex:1"></span>
      <button class="btn sm ghost" data-act="setRest" data-i="${i}">${icon('timer')} ${it.rest || state.settings.rest} s</button>
    </div>
  </div>`;
}

// ---------- Démarrer / terminer ----------
function newItem(exId, sets = 3, reps = '', rest = null) {
  const prev = lastSets(exId);
  return {
    exId, target: reps || '', rest: rest || state.settings.rest,
    sets: Array.from({ length: sets }, (_, j) => {
      const p = prev[j] || prev.at(-1);
      return { w: p?.w ?? '', r: reps || p?.r || '', done: false };
    }),
  };
}

function start(name, routineId, items) {
  if (state.active) { location.hash = '#sport'; return toast('Une séance est déjà en cours'); }
  state.active = { id: uid(), name, routineId, start: Date.now(), items, rest: null };
  save();
  if (location.hash !== '#sport') location.hash = '#sport'; else refresh();
  window.scrollTo(0, 0);
}

Object.assign(actions, {
  startRoutine: el => {
    const r = state.routines.find(x => x.id === el.dataset.id);
    if (r) start(r.name, r.id, r.items.map(it => newItem(it.exId, it.sets, it.reps, it.rest)));
  },
  startEmpty: () => start('Séance libre', null, []),
  sName: el => { state.active.name = el.value.trim() || 'Séance'; save(); },
  setVal: el => { const s = state.active.items[+el.dataset.i].sets[+el.dataset.j]; s[el.dataset.k] = el.value.replace(',', '.').trim(); save(); },
  toggleSet: el => {
    const a = state.active, it = a.items[+el.dataset.i], s = it.sets[+el.dataset.j], ex = exById(it.exId);
    // récupère aussi les valeurs encore en cours de saisie
    el.closest('.set').querySelectorAll('input').forEach(inp => { s[inp.dataset.k] = inp.value.replace(',', '.').trim(); });
    if (!s.done) {
      const row = el.closest('.set');
      if (s.w === '' && COLS[ex.t][0] && ex.t !== 'bw' && ex.t !== 'cardio') s.w = row.querySelector('[data-k=w]')?.placeholder || '';
      if (s.r === '') s.r = row.querySelector('[data-k=r]')?.placeholder || '';
      if (!num(s.r)) return toast(`Indique ${COLS[ex.t][1] === 'reps' ? 'le nombre de répétitions' : 'la durée'}`);
      s.done = true;
      // recopie la charge sur les séries suivantes encore vides
      for (const nx of it.sets.slice(+el.dataset.j + 1)) if (!nx.done && nx.w === '' && s.w !== '') nx.w = s.w;
      const score = setScore(ex, s);
      const hist = bestScore(it.exId);
      const inSession = Math.max(0, ...it.sets.filter(x => x !== s && x.done).map(x => setScore(ex, x)));
      s.pr = hist > 0 && score > hist && score > inSession;
      if (s.pr) toast(`Nouveau record · ${ex.n} ${fmtSet(ex, s)}`, 'trophy');
      startRest(it.rest || state.settings.rest);
    } else {
      s.done = false; s.pr = false;
    }
    save(); refresh();
  },
  addSet: el => {
    const it = state.active.items[+el.dataset.i], last = it.sets.at(-1);
    it.sets.push({ w: last?.w ?? '', r: last?.r ?? it.target ?? '', done: false });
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
  addExToSession: () => pickExercise(id => { state.active.items.push(newItem(id)); save(); closeSheet(); refresh(); setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50); }),
  cancelSession: async () => {
    if (!await confirmSheet({ title: 'Abandonner la séance ?', text: 'Rien ne sera enregistré.', ok: 'Abandonner', danger: true })) return;
    state.active = null; save(); hideRest(); refresh();
  },
  finishSession: async () => {
    const a = state.active;
    const items = a.items.map(it => ({ exId: it.exId, sets: it.sets.filter(s => s.done).map(s => ({ w: num(s.w), r: num(s.r), ...(s.pr ? { pr: true } : {}) })) })).filter(it => it.sets.length);
    if (!items.length) {
      if (await confirmSheet({ title: 'Aucune série validée', text: 'Valide tes séries avec ✓. Abandonner la séance ?', ok: 'Abandonner', danger: true })) { state.active = null; save(); hideRest(); refresh(); }
      return;
    }
    const undone = a.items.reduce((n, it) => n + it.sets.filter(s => !s.done).length, 0);
    if (undone && !await confirmSheet({ title: 'Terminer la séance ?', text: `${undone} série(s) non validée(s) seront ignorée(s).`, ok: 'Terminer' })) return;
    const s = { id: a.id, name: a.name, routineId: a.routineId, start: a.start, end: Date.now(), items };
    state.sessions.push(s);
    state.active = null; save(); hideRest(); refresh();
    showSession(s, true);
  },
});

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
function startRest(sec) {
  try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch {}
  state.active.rest = { end: Date.now() + sec * 1000, total: sec };
  buildRest();
}
function buildRest() {
  const el = document.getElementById('rest');
  el.innerHTML = `<div class="rest-t">${icon('timer')}<span data-rest-t></span><small>repos</small></div>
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
    toast('Repos terminé, série suivante !', 'bolt');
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
  if (state.active?.rest) tickRest(); else if (!document.getElementById('rest').classList.contains('hidden')) hideRest();
}

// ---------- Détail d'une séance ----------
function showSession(s, justDone = false) {
  const prs = s.items.reduce((n, it) => n + it.sets.filter(x => x.pr).length, 0);
  openSheet(() => `${sheetHead(justDone ? 'Bien joué ! 💪' : esc(s.name), `${new Date(s.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`)}
    <div class="stats" style="margin-bottom:14px">
      <div class="stat"><b class="tnum">${dur(s.end - s.start)}</b><span>durée</span></div>
      <div class="stat"><b class="tnum">${fr0(volume(s))}</b><span>kg soulevés</span></div>
      <div class="stat"><b class="tnum">${prs}</b><span>record${prs > 1 ? 's' : ''}</span></div>
    </div>
    <div class="list">${s.items.map(it => {
      const ex = exById(it.exId);
      return `<div class="item">${exThumb(it.exId)}<div class="main"><div class="name">${esc(ex.n)}</div>
        <div class="meta" style="white-space:normal">${it.sets.map(x => (x.pr ? '🏆 ' : '') + fmtSet(ex, x)).join(' · ')}</div></div></div>`;
    }).join('')}</div>
    <div class="sheet-actions">
      ${justDone ? `<button class="btn primary" data-act="closeSheet">Fermer</button>` : `
      <button class="btn danger" data-act="delSession" data-id="${s.id}">${icon('trash')} Supprimer</button>
      <button class="btn primary" data-act="redoSession" data-id="${s.id}">${icon('rotate')} Refaire</button>`}
    </div>`);
}
Object.assign(actions, {
  showSession: el => { const s = state.sessions.find(x => x.id === el.dataset.id); if (s) showSession(s); },
  delSession: async el => {
    const id = el.dataset.id;
    if (!await confirmSheet({ title: 'Supprimer cette séance ?', text: 'Cette action est définitive.', ok: 'Supprimer', danger: true })) return;
    state.sessions = state.sessions.filter(s => s.id !== id); save(); refresh();
  },
  redoSession: el => {
    const s = state.sessions.find(x => x.id === el.dataset.id);
    if (!s) return;
    closeSheet();
    start(s.name, s.routineId, s.items.map(it => newItem(it.exId, it.sets.length)));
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

export function exThumb(exId) {
  const m = MEDIA[exId];
  return m ? `<img class="thumb ex-thumb" src="${MEDIA_BASE}${m.src}/0.jpg" alt="" loading="lazy">` : `<span class="thumb">${icon('dumbbell')}</span>`;
}

export function exAnim(exId, cls = '') {
  const m = MEDIA[exId];
  if (!m) return '';
  const src = i => `${MEDIA_BASE}${m.src}/${i}.jpg`;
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
      ${m ? exAnim(exId) : `<div class="note">Pas d'animation pour cet exercice perso.</div>`}
      <div class="tags" style="margin:0">${chips.join('')}</div>
      ${hist.length ? `<div class="stats">
        <div class="stat"><b class="tnum" style="font-size:16px">${best ? fmtSet(ex, best) : '—'}</b><span>meilleure série</span></div>
        <div class="stat"><b class="tnum">${ex.t === 'w' && best ? fr0(e1rm(+best.w, +best.r)) + ' kg' : hist.length}</b><span>${ex.t === 'w' ? '1RM estimé' : 'séances'}</span></div>
        <div class="stat"><b class="tnum" style="font-size:16px">${relDay(hist[0].start)}</b><span>dernière fois</span></div>
      </div>
      <p class="muted small">Dernière séance : ${last.sets.map(st => fmtSet(ex, st)).join(' · ')}</p>` : `<p class="muted small">Pas encore fait. Ton historique apparaîtra ici.</p>`}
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
function pickList() {
  const q = norm(pick.q.trim());
  const l = allEx().filter(e => (pick.m === 'Tous' || (pick.m === 'Perso' ? e.custom : e.m === pick.m)) && (!q || norm(e.n + ' ' + e.m).includes(q)));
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
          <div class="nums">
            <label class="field"><span>Séries</span><input class="input tnum" inputmode="numeric" value="${it.sets}" data-input="rField" data-i="${i}" data-k="sets"></label>
            <label class="field"><span>${exById(it.exId).t === 'time' ? 'Secondes' : exById(it.exId).t === 'cardio' ? 'Minutes' : 'Reps'}</span><input class="input tnum" inputmode="numeric" value="${esc(it.reps)}" data-input="rField" data-i="${i}" data-k="reps"></label>
            <label class="field"><span>Repos (s)</span><input class="input tnum" inputmode="numeric" value="${it.rest || state.settings.rest}" data-input="rField" data-i="${i}" data-k="rest"></label>
          </div></div>`).join('') : `<div class="empty small">Aucun exercice pour l'instant.</div>`}</div>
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
  rField: el => { const it = draft.items[+el.dataset.i]; const v = parseInt(el.value, 10) || 0; it[el.dataset.k] = el.dataset.k === 'sets' ? Math.max(1, Math.min(20, v || 1)) : v; },
  rMove: el => { const l = draft.items, i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; refreshSheet(); },
  rDel: el => { draft.items.splice(+el.dataset.i, 1); refreshSheet(); },
  rAddEx: () => pickExercise(id => {
    const t = exById(id).t;
    draft.items.push({ exId: id, sets: 3, reps: t === 'time' ? 45 : t === 'cardio' ? 20 : 10, rest: state.settings.rest });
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
    state.routines = state.routines.filter(r => r.id !== id); save(); refresh();
  },
  programs: () => openSheet(() => `${sheetHead('Programmes types', 'Ajoutés comme routines modifiables')}
    <div class="stack">${PROGRAMS.map(p => `<div class="card" style="box-shadow:none">
      <div class="card-head" style="margin-bottom:6px"><h3>${p.name}</h3><button class="btn sm primary" data-act="loadProgram" data-id="${p.id}">Ajouter</button></div>
      <p class="muted small">${p.desc}</p>
      <div class="tags" style="margin-bottom:0">${p.routines.map(r => `<span class="tag">${r.name}</span>`).join('')}</div></div>`).join('')}</div>`),
  loadProgram: el => {
    const p = PROGRAMS.find(x => x.id === el.dataset.id);
    for (const r of p.routines) state.routines.push({ id: uid(), name: r.name, items: r.items.map(([exId, sets, reps]) => ({ exId, sets, reps, rest: exById(exId).t === 'w' && sets >= 4 && reps <= 6 ? 150 : state.settings.rest })) });
    save(); closeSheet(); refresh(); toast(`${p.name} ajouté`, 'check');
  },
});
