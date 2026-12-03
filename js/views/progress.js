// Progrès : poids, calories, entraînement, records.
import { state, save, dk, addDays, parseDk, dayTotals, hasEntries, targets, num, tomb } from '../store.js';
import { icon } from '../icons.js';
import { mascotEmpty } from '../mascot.js';
import { actions, refresh, esc, fr, fr0, r0, lineChart, barChart, openSheet, sheetHead, toast, relDay } from '../ui.js';
import { exById, fmtSet, setScore } from './gym.js';
import { weightCardBody, tdeeCard, measuresCard } from '../body.js';
import '../share.js';
import { coachCard } from '../coach.js';

const short = k => parseDk(k).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

export function progressView() {
  const t = targets();
  // Poids
  const w = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
  const lastW = w.at(-1);

  // Calories 14 j
  const days = Array.from({ length: 14 }, (_, i) => addDays(dk(), i - 13));
  const kcalPts = days.map(k => ({ label: parseDk(k).getDate().toString(), v: dayTotals(k).kcal }));
  const logged = days.filter(hasEntries);
  const avg = key => logged.length ? logged.reduce((s, k) => s + dayTotals(k)[key], 0) / logged.length : 0;

  // Séances / semaine (8 semaines)
  const ws = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
  const thisW = ws(new Date());
  const weeks = Array.from({ length: 8 }, (_, i) => thisW - (7 - i) * 7 * 864e5);
  const wkPts = weeks.map(s => ({ label: new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' }), v: state.sessions.filter(x => x.start >= s && x.start < s + 7 * 864e5).length }));

  // Records
  const rec = new Map();
  for (const s of state.sessions) for (const it of s.items) {
    const ex = exById(it.exId);
    for (const st of it.sets) {
      const sc = setScore(ex, st), cur = rec.get(it.exId);
      if (!cur || sc > cur.score) rec.set(it.exId, { score: sc, set: st, ts: s.start, last: Math.max(cur?.last || 0, s.start) });
      else cur.last = Math.max(cur.last, s.start);
    }
  }
  const records = [...rec.entries()].sort((a, b) => b[1].last - a[1].last);

  return `
  <div class="page-head"><h1>Progrès</h1>
    <button class="btn sm primary" data-act="shareProgress">${icon('upload')} Partager</button></div>
  <div class="grid-2 even">
    ${coachCard()}
    <div class="card">
      <div class="card-head"><h2>Poids</h2><span class="sub">${lastW ? 'Pesée ' + relDay(parseDk(lastW.date)) : ''}</span></div>
      ${weightCardBody()}
    </div>

    ${tdeeCard()}
    ${measuresCard()}

    <div class="card">
      <div class="card-head"><h2>Calories · 14 jours</h2><span class="sub">objectif ${fr0(t.kcal)}</span></div>
      ${barChart(kcalPts, { goal: t.kcal, hiAbove: t.kcal * 1.05 })}
      <div class="stats" style="margin-top:12px">
        <div class="stat"><b class="tnum">${fr0(avg('kcal'))}</b><span>kcal / jour</span></div>
        <div class="stat"><b class="tnum">${r0(avg('p'))} g</b><span>protéines / jour</span></div>
        <div class="stat"><b class="tnum">${logged.length}</b><span>jours suivis</span></div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h2>Séances par semaine</h2><span class="sub">8 dernières semaines</span></div>
      ${barChart(wkPts, { fmt: v => String(Math.round(v)) })}
    </div>

    <div class="card">
      <div class="card-head"><h2>Records</h2><span class="sub">meilleure série par exercice</span></div>
      ${records.length ? `<div class="list">${records.slice(0, 30).map(([id, r]) => {
        const ex = exById(id);
        return `<button class="item" data-act="exProgress" data-id="${esc(id)}"><span class="thumb">${icon('trophy')}</span>
          <div class="main"><div class="name">${esc(ex.n)}</div><div class="meta">${fmtSet(ex, r.set)} · ${relDay(r.ts)}</div></div>
          <div class="end tnum">${ex.t === 'w' ? `${fr0(r.score)} kg<small>1RM estimé</small>` : ''}</div></button>`;
      }).join('')}</div>` : mascotEmpty('champion', 'Termine ta première séance pour voir tes records.')}
    </div>
  </div>`;
}

Object.assign(actions, {
  weightHistory: () => {
    const w = [...state.weights].sort((a, b) => b.date.localeCompare(a.date));
    openSheet(() => `${sheetHead('Historique du poids')}
      <div class="list">${w.map(x => `<div class="item"><div class="main"><div class="name">${parseDk(x.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
        <div class="end tnum">${fr(x.kg)} kg</div><button class="icon-btn" data-act="delWeight" data-d="${x.date}" aria-label="Supprimer">${icon('trash')}</button></div>`).join('')}</div>`);
  },
  delWeight: el => {
    tomb('w:' + el.dataset.d);
    state.weights = state.weights.filter(x => x.date !== el.dataset.d);
    save(); refresh(); actions.weightHistory();
  },
  exProgress: el => {
    const id = el.dataset.id, ex = exById(id);
    const pts = [...state.sessions].sort((a, b) => a.start - b.start).flatMap(s => {
      const it = s.items.find(i => i.exId === id);
      if (!it) return [];
      const best = it.sets.reduce((b, st) => setScore(ex, st) > setScore(ex, b) ? st : b, it.sets[0]);
      return [{ label: new Date(s.start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), v: ex.t === 'w' ? setScore(ex, best) : ex.t === 'bw' ? +best.r : +best.r, s, best }];
    });
    const unit = ex.t === 'w' ? '1RM estimé (kg)' : ex.t === 'bw' ? 'reps max' : ex.t === 'time' ? 'secondes' : 'minutes';
    openSheet(() => `${sheetHead(esc(ex.n), unit)}
      ${lineChart(pts.map(p => ({ label: p.label, v: p.v })), { fmt: v => fr0(v) })}
      <div class="list-label">Séances</div>
      <div class="list">${pts.slice().reverse().slice(0, 20).map(p => `<div class="item"><div class="main"><div class="name">${p.label}</div>
        <div class="meta" style="white-space:normal">${p.s.items.find(i => i.exId === id).sets.map(st => fmtSet(ex, st)).join(' · ')}</div></div>
        <div class="end tnum">${ex.t === 'w' ? fr0(p.v) + '<small>1RM</small>' : ''}</div></div>`).join('')}</div>`);
  },
});
