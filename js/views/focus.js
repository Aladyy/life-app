// Mode séance plein écran (surtout pour le téléphone) : un exercice à la fois, gros boutons +/−,
// repos en plein écran avec compte à rebours, records célébrés, écran gardé allumé.
import { state, save, num } from '../store.js';
import { icon } from '../icons.js';
import { mascotImg } from '../mascot.js';
import { actions, esc, fr, fr0, dur, openSheet, closeSheet, sheetHead, refresh } from '../ui.js';
import { MEDIA } from '../exmedia.js';
import {
  exById, exAnim, exThumb, fmtSet, parseRange, COLS, TYPE_LABEL, SET_TYPES, completeSet, setDefaults,
  volume, beep, newItem, defaults, pickExercise,
} from './gym.js';

const F = { open: false, i: 0, j: null, celebrate: null, chrono: null, shown: '' };
let wake = null;

const root = () => {
  let el = document.getElementById('focus');
  if (!el) {
    el = document.createElement('div');
    el.id = 'focus'; el.className = 'focus';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Séance en cours');
    document.body.append(el);
    bindSwipe(el);
  }
  return el;
};

export const focusOpen = () => F.open && !!state.active;

export function openFocus(i = null) {
  if (!state.active?.items.length) return;
  F.open = true;
  F.i = i ?? firstUndoneEx() ?? 0;
  F.j = null;
  document.documentElement.classList.add('focus-open');
  keepAwake();
  renderFocus();
}

export function closeFocus() {
  F.open = false; F.chrono = null; F.celebrate = null;
  document.documentElement.classList.remove('focus-open');
  document.getElementById('focus')?.classList.remove('on');
  try { wake?.release(); } catch {}
  wake = null;
}

// garde l'écran allumé pendant la séance (Safari iOS 16.4+, Chrome)
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener?.('release', () => { wake = null; }); } } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && focusOpen()) keepAwake(); });

// ---------- Helpers ----------
const items = () => state.active?.items || [];
const undoneIdx = it => it.sets.findIndex(s => !s.done);
const firstUndoneEx = (from = 0) => {
  const l = items();
  for (let k = 0; k < l.length; k++) { const n = (from + k) % l.length; if (undoneIdx(l[n]) >= 0) return n; }
  return null;
};
const allDone = () => items().length && items().every(it => it.sets.every(s => s.done));
const curSet = it => (F.j != null && it.sets[F.j] ? F.j : undoneIdx(it));
const stepOf = (ex, k) => k === 'w' ? (ex.t === 'w' ? ({ dumbbell: 2, kettlebells: 4 }[MEDIA[ex.id]?.eq] ?? 2.5) : ex.t === 'cardio' ? 0.5 : 1) : ex.t === 'time' ? 5 : 1;
const unitOf = (ex, k) => (COLS[ex.t] || COLS.w)[k === 'w' ? 0 : 1];
const unitLabel = u => ({ kg: 'kg', '+kg': 'kg lest', reps: 'reps', sec: 'secondes', km: 'km', min: 'min' }[u] || u);
const fmtNum = v => v === '' || v == null ? '—' : fr(num(v));

// ---------- Rendu ----------
export function renderFocus() {
  if (!F.open) return;
  const el = root();
  if (!state.active) { closeFocus(); return; }
  if (F.i >= items().length) F.i = Math.max(0, items().length - 1);
  const mode = state.active.rest ? 'rest' : allDone() ? 'done' : 'ex';
  F.shown = mode;
  el.innerHTML = `${topBar()}${mode === 'rest' ? restScreen() : mode === 'done' ? doneScreen() : exScreen()}${celebrateHtml()}`;
  el.classList.add('on');
  if (mode === 'rest') focusTick();
}

function topBar() {
  const a = state.active;
  const segs = items().map((it, k) => {
    const d = it.sets.filter(s => s.done).length, n = it.sets.length || 1;
    return `<button class="fx-seg ${k === F.i ? 'cur' : ''}" data-act="fxGo" data-i="${k}" aria-label="Exercice ${k + 1}"><i style="width:${d / n * 100}%"></i></button>`;
  }).join('');
  return `<header class="fx-top">
    <button class="fx-icon" data-act="focusClose" aria-label="Quitter le plein écran (vue liste)">${icon('down')}</button>
    <div class="fx-title"><b>${esc(a.name)}</b><span class="tnum" data-elapsed="${a.start}">${dur(Date.now() - a.start)}</span></div>
    <button class="fx-icon" data-act="fxList" aria-label="Tous les exercices">${icon('list')}</button>
  </header>
  <div class="fx-segs">${segs}</div>`;
}

function exScreen() {
  const it = items()[F.i], ex = exById(it.exId), j = curSet(it);
  const work = it.sets.filter(s => s.type !== 'wu').length;
  const anim = exAnim(it.exId, 'fx-anim');
  const pills = it.sets.map((s, k) => {
    const lbl = s.done ? (ex.t === 'time' ? `${fr(s.r)}s` : `${s.w !== '' && +s.w ? fr(s.w) + '×' : ''}${fr(s.r)}`) : (s.type === 'wu' ? 'É' : s.type === 'fail' ? 'Max' : s.type === 'drop' ? 'D' : it.sets.slice(0, k + 1).filter(x => x.type !== 'wu').length);
    return `<button class="fx-pill ${s.done ? 'done' : ''} ${k === j ? 'cur' : ''} ${s.pr ? 'pr' : ''} t-${s.type || 'n'}" data-act="fxPick" data-j="${k}">${s.pr ? icon('trophy') : ''}${lbl}</button>`;
  }).join('');
  const nav = `<nav class="fx-nav">
      <button class="fx-navbtn" data-act="fxMove" data-d="-1" ${F.i === 0 ? 'disabled' : ''} aria-label="Exercice précédent">${icon('left')}</button>
      <button class="fx-navbtn wide" data-act="fxAddSet">${icon('plus')} Série</button>
      <button class="fx-navbtn" data-act="fxMove" data-d="1" ${F.i >= items().length - 1 ? 'disabled' : ''} aria-label="Exercice suivant">${icon('right')}</button>
    </nav>`;
  const head = `<div class="fx-hero" data-act="exInfo" data-id="${esc(it.exId)}" role="button" aria-label="Voir l'exercice">
      ${anim || `<div class="fx-noanim">${mascotImg('coach', 'fx-mascot')}</div>`}
      <span class="fx-count">${F.i + 1} / ${items().length}</span>
    </div>
    <div class="fx-name">
      <h1>${esc(ex.n)}</h1>
      <p>${esc(ex.m)}${it.target ? ` · objectif ${work} × ${esc(it.target)}` : ''} · repos ${it.rest || state.settings.rest} s</p>
      ${it.hint ? `<p class="fx-hint ${it.hint.up ? 'up' : ''}">${icon(it.hint.up ? 'up' : 'right')}${esc(it.hint.why)}</p>` : ''}
    </div>
    <div class="fx-pills">${pills}</div>`;

  if (j < 0) {
    const next = firstUndoneEx(F.i + 1);
    return `<main class="fx-body">${head}
      <div class="fx-card fx-finished">${icon('check')}<b>Exercice terminé</b>
        <p class="muted small">Touche une série pour la corriger, ou ajoute-en une.</p></div>
      <button class="fx-go" data-act="fxGo" data-i="${next ?? F.i}">${next != null ? `Exercice suivant ${icon('right')}` : 'Voir le résumé'}</button>
      ${nav}</main>`;
  }

  const s = it.sets[j], d = setDefaults(it, j);
  const [c1, c2] = COLS[ex.t] || COLS.w;
  const n = it.sets.slice(0, j + 1).filter(x => x.type !== 'wu').length;
  const setLabel = s.type === 'wu' ? 'Échauffement' : `Série ${n} sur ${work}`;
  const stepper = (k, val, ph) => `<div class="fx-step">
      <button class="fx-pm" data-act="fxStep" data-k="${k}" data-d="-1" aria-label="Moins">${icon('minus')}</button>
      <label class="fx-val"><input class="tnum" inputmode="decimal" data-change="fxVal" data-k="${k}" value="${esc(val)}" placeholder="${esc(ph)}" aria-label="${unitLabel(unitOf(ex, k))}"><span>${unitLabel(unitOf(ex, k))}</span></label>
      <button class="fx-pm" data-act="fxStep" data-k="${k}" data-d="1" aria-label="Plus">${icon('plus')}</button>
    </div>`;
  const chrono = F.chrono && F.chrono.i === F.i && F.chrono.j === j;
  const time = ex.t === 'time';
  return `<main class="fx-body">${head}
    <div class="fx-card ${s.done ? 'is-done' : ''}">
      <div class="fx-card-h">
        <b>${setLabel}</b>
        <button class="fx-type t-${s.type || 'n'}" data-act="fxType" aria-label="Changer le type de série">${TYPE_LABEL[s.type] || 'normale'} ${icon('rotate')}</button>
      </div>
      <p class="fx-prev">${d.prev ? `La dernière fois : <b>${fmtSet(ex, d.prev).replace(/ \(.*\)$/, '')}</b>` : 'Première fois sur cet exercice'}${s.type === 'fail' ? ' · fais le maximum de reps' : ''}</p>
      ${chrono ? `<div class="fx-chrono"><b class="tnum" data-chrono>${Math.max(0, Math.ceil((F.chrono.end - Date.now()) / 1000))}</b><span>secondes</span></div>`
        : `${c1 ? stepper('w', s.w, d.w === '' ? (ex.t === 'bw' ? '0' : '—') : d.w) : ''}${stepper('r', s.r, d.r === '' ? (s.type === 'fail' ? 'max' : '—') : d.r)}`}
    </div>
    ${s.done ? `<button class="fx-go ghost" data-act="fxUndo">${icon('rotate')} Annuler la validation</button>`
      : time ? (chrono ? `<button class="fx-go" data-act="fxChronoStop">${icon('check')} Arrêter et valider</button>`
        : `<div class="fx-two"><button class="fx-go ghost" data-act="fxChrono">${icon('timer')} Chrono</button><button class="fx-go" data-act="fxDone">${icon('check')} Valider</button></div>`)
      : `<button class="fx-go" data-act="fxDone">${icon('check')} Valider la série</button>`}
    ${nav}</main>`;
}

function upNext() {
  const it = items()[F.i];
  if (it) {
    const j = undoneIdx(it);
    if (j >= 0) {
      const ex = exById(it.exId), d = setDefaults(it, j), s = it.sets[j];
      const what = ex.t === 'time' ? `${fmtNum(d.r)} s` : `${c1Txt(ex, d.w)}${s.type === 'fail' ? 'max de reps' : `${fmtNum(d.r)} ${unitOf(ex, 'r')}`}`;
      return `<div class="fx-next">${exThumb(it.exId)}<div><span>À suivre</span><b>${esc(ex.n)}</b><small>${s.type === 'wu' ? 'Échauffement' : `Série ${it.sets.slice(0, j + 1).filter(x => x.type !== 'wu').length}`} · ${what}</small></div></div>`;
    }
  }
  const n = firstUndoneEx(F.i);
  if (n == null) return '';
  const nx = items()[n], ex = exById(nx.exId);
  return `<div class="fx-next">${exThumb(nx.exId)}<div><span>Exercice suivant</span><b>${esc(ex.n)}</b><small>${nx.sets.length} séries${nx.target ? ` · ${esc(nx.target)}` : ''}</small></div></div>`;
}
const c1Txt = (ex, w) => ex.t === 'w' && w !== '' ? `${fmtNum(w)} kg × ` : ex.t === 'bw' && +w ? `+${fmtNum(w)} kg × ` : '';

const R = 88, CIRC = 2 * Math.PI * R;
function restScreen() {
  return `<main class="fx-body fx-rest">
    <div class="fx-ring">
      <svg viewBox="0 0 200 200"><circle class="track" cx="100" cy="100" r="${R}"/><circle class="val" cx="100" cy="100" r="${R}" stroke-dasharray="${CIRC.toFixed(1)}" stroke-dashoffset="0" data-ring/></svg>
      <div class="fx-ring-c"><b class="tnum" data-rest-left>0:00</b><span>repos</span></div>
      ${mascotImg('pause', 'fx-rest-mascot')}
    </div>
    <div class="fx-rest-btns">
      <button class="fx-navbtn" data-act="restAdd" data-s="-15">−15 s</button>
      <button class="fx-navbtn" data-act="restAdd" data-s="15">+15 s</button>
    </div>
    ${upNext()}
    <button class="fx-go" data-act="fxSkipRest">Passer le repos ${icon('right')}</button>
  </main>`;
}

function doneScreen() {
  const a = state.active;
  const fake = { items: a.items.map(it => ({ exId: it.exId, sets: it.sets.filter(s => s.done).map(s => ({ w: num(s.w), r: num(s.r), type: s.type })) })) };
  const sets = a.items.reduce((n, it) => n + it.sets.filter(s => s.done && s.type !== 'wu').length, 0);
  const prs = a.items.reduce((n, it) => n + it.sets.filter(s => s.pr).length, 0);
  const min = (Date.now() - a.start) / 6e4;
  const kcal = Math.round(3.5 * (+state.profile.weight || 70) * Math.min(150, min) / 60);
  return `<main class="fx-body fx-done">
    ${mascotImg('champion', 'fx-champ')}
    <h1>Dernière série validée !</h1>
    <p class="muted">Enregistre ta séance pour garder tes records.</p>
    <div class="fx-stats">
      <div><b class="tnum">${dur(Date.now() - a.start)}</b><span>durée</span></div>
      <div><b class="tnum">${sets}</b><span>séries</span></div>
      <div><b class="tnum">${fr0(volume(fake))}</b><span>kg soulevés</span></div>
      <div><b class="tnum">${prs}</b><span>record${prs > 1 ? 's' : ''}</span></div>
      <div><b class="tnum">≈ ${fr0(kcal)}</b><span>kcal</span></div>
    </div>
    <button class="fx-go" data-act="finishSession">${icon('check')} Terminer et enregistrer</button>
    <button class="fx-go ghost" data-act="fxAddEx">${icon('plus')} Ajouter un exercice</button>
  </main>`;
}

function celebrateHtml() {
  const c = F.celebrate;
  if (!c || c.until < Date.now()) { F.celebrate = null; return ''; }
  const bits = Array.from({ length: 26 }, (_, k) => `<i style="--x:${(k * 37) % 100}%;--d:${(k % 7) * 0.08}s;--r:${(k * 53) % 360}deg;--c:${['var(--accent)', 'var(--prot)', 'var(--carb)', 'var(--good)', 'var(--fat)'][k % 5]}"></i>`).join('');
  return `<div class="fx-confetti" aria-hidden="true">${bits}</div>
    <div class="fx-pr" role="status">${icon('trophy')}<div><b>Nouveau record !</b><span>${esc(c.text)}</span></div></div>`;
}

// ---------- Tic (chaque seconde) ----------
export function focusTick(force = false) {
  if (!focusOpen()) return;
  const el = document.getElementById('focus');
  const mode = state.active.rest ? 'rest' : allDone() ? 'done' : 'ex';
  if (force || mode !== F.shown) {
    if (mode === 'ex' && F.shown === 'rest') { F.j = null; const it = items()[F.i]; if (it && undoneIdx(it) < 0) F.i = firstUndoneEx(F.i) ?? F.i; }
    return renderFocus();
  }
  if (F.celebrate && F.celebrate.until < Date.now()) { F.celebrate = null; el.querySelector('.fx-confetti')?.remove(); el.querySelector('.fx-pr')?.remove(); }
  const r = state.active.rest;
  if (r && el) {
    const left = Math.max(0, r.end - Date.now());
    const t = el.querySelector('[data-rest-left]'), ring = el.querySelector('[data-ring]');
    if (t) t.textContent = dur(left + 999);
    if (ring) ring.style.strokeDashoffset = (CIRC * (1 - left / (r.total * 1000))).toFixed(1);
  }
  if (F.chrono) {
    const left = F.chrono.end - Date.now();
    const c = el?.querySelector('[data-chrono]');
    if (c) c.textContent = Math.max(0, Math.ceil(left / 1000));
    if (left <= 0) { const { i, j, sec } = F.chrono; F.chrono = null; beep(); navigator.vibrate?.([200, 100, 200]); validate(i, j, sec); }
  }
}

// ---------- Actions ----------
function validate(i, j, forceR = null) {
  const it = items()[i], s = it.sets[j], ex = exById(it.exId), d = setDefaults(it, j);
  if (forceR != null) s.r = String(forceR);
  const [c1] = COLS[ex.t] || COLS.w;
  if (s.w === '' && c1 && d.w !== '' && ex.t !== 'cardio') s.w = String(d.w);
  if (s.r === '' && /^\d+([.,]\d+)?$/.test(String(d.r))) s.r = String(d.r);
  if (!completeSet(i, j)) return;
  if (s.pr) F.celebrate = { text: `${ex.n} · ${fmtSet(ex, { ...s, w: num(s.w), r: num(s.r) }).replace(/ \(.*\)$/, '')}`, until: Date.now() + 4500 };
  navigator.vibrate?.(30);
  F.j = null;
  save(); refresh(); renderFocus();
}

Object.assign(actions, {
  focusOpen: () => openFocus(),
  focusClose: () => { closeFocus(); refresh(); },
  fxGo: el => { const i = +el.dataset.i; F.i = Math.min(Math.max(0, i), items().length - 1); F.j = null; F.chrono = null; renderFocus(); },
  fxMove: el => { const i = F.i + +el.dataset.d; if (i < 0 || i >= items().length) return; F.i = i; F.j = null; F.chrono = null; renderFocus(); },
  fxPick: el => { F.j = +el.dataset.j; F.chrono = null; renderFocus(); },
  fxStep: el => {
    const it = items()[F.i], j = curSet(it), s = it.sets[j], ex = exById(it.exId), k = el.dataset.k;
    const d = setDefaults(it, j), base = s[k] !== '' ? num(s[k]) : num(d[k]) || 0;
    const v = Math.max(0, Math.round((base + stepOf(ex, k) * +el.dataset.d) * 100) / 100);
    s[k] = String(v); if (k === 'w') s.wEdit = true; save(); renderFocus();
  },
  fxVal: el => { const it = items()[F.i], s = it.sets[curSet(it)]; s[el.dataset.k] = el.value.replace(',', '.').trim(); if (el.dataset.k === 'w') s.wEdit = true; save(); },
  fxDone: () => {
    const inp = document.querySelectorAll('#focus [data-change="fxVal"]');
    const it = items()[F.i], j = curSet(it);
    inp.forEach(x => { it.sets[j][x.dataset.k] = x.value.replace(',', '.').trim(); });
    validate(F.i, j);
  },
  fxUndo: () => { const it = items()[F.i], s = it.sets[curSet(it)]; s.done = false; s.pr = false; save(); refresh(); renderFocus(); },
  fxType: () => {
    const it = items()[F.i], s = it.sets[curSet(it)];
    s.type = SET_TYPES[(SET_TYPES.indexOf(s.type || 'n') + 1) % SET_TYPES.length];
    s.pr = false; if (s.type === 'fail' && !s.done) s.r = '';
    save(); renderFocus();
  },
  fxAddSet: () => {
    const it = items()[F.i];
    const work = it.sets.filter(s => s.type !== 'wu'), last = work.at(-1);
    const fixed = !parseRange(it.target).range && it.target ? String(it.target) : '';
    const nw = { w: last?.w ?? '', r: fixed, type: 'n', done: false };
    if (last?.type === 'fail' && !last.done) it.sets.splice(it.sets.indexOf(last), 0, nw); else it.sets.push(nw);
    F.j = it.sets.indexOf(nw);
    save(); refresh(); renderFocus();
  },
  fxSkipRest: () => { if (state.active) state.active.rest = null; save(); document.getElementById('rest')?.classList.add('hidden'); focusTick(true); },
  fxChrono: () => {
    const it = items()[F.i], j = curSet(it), d = setDefaults(it, j);
    const sec = num(it.sets[j].r) || num(d.r) || 30;
    F.chrono = { i: F.i, j, sec, end: Date.now() + sec * 1000 };
    renderFocus();
  },
  fxChronoStop: () => {
    if (!F.chrono) return;
    const { i, j, sec, end } = F.chrono; F.chrono = null;
    validate(i, j, Math.max(1, Math.round(sec - Math.max(0, end - Date.now()) / 1000)));
  },
  fxList: () => openSheet(() => `${sheetHead('Exercices de la séance', esc(state.active?.name || ''))}
    <div class="list">${items().map((it, k) => {
      const ex = exById(it.exId), d = it.sets.filter(s => s.done).length;
      return `<button class="item" data-act="fxJump" data-i="${k}">${exThumb(it.exId)}<div class="main"><div class="name">${esc(ex.n)}</div>
        <div class="meta">${d} / ${it.sets.length} séries${d === it.sets.length ? ' · terminé' : ''}</div></div>${k === F.i ? icon('play') : icon('right')}</button>`;
    }).join('')}</div>
    <div class="sheet-actions"><button class="btn" data-act="fxAddEx">${icon('plus')} Ajouter un exercice</button><button class="btn danger" data-act="cancelSession">Abandonner</button></div>`),
  fxJump: el => { closeSheet(); F.i = +el.dataset.i; F.j = null; renderFocus(); },
  fxAddEx: () => pickExercise(id => {
    const t = exById(id).t, d = defaults();
    state.active.items.push(t === 'w' || t === 'bw' ? newItem(id, d.sets, d.reps, null, { lastFail: d.lastFail }) : newItem(id, 3, t === 'time' ? '45' : '20'));
    F.i = state.active.items.length - 1; F.j = null;
    save(); closeSheet(); refresh(); renderFocus();
  }),
});

// glisser à gauche / à droite pour changer d'exercice
function bindSwipe(el) {
  let x0 = null, y0 = 0;
  el.addEventListener('touchstart', e => {
    if (e.target.closest('input, .fx-step, .fx-pills')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 == null || F.shown !== 'ex') return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const i = F.i + (dx < 0 ? 1 : -1);
    if (i < 0 || i >= items().length) return;
    F.i = i; F.j = null; F.chrono = null; renderFocus();
  }, { passive: true });
}
