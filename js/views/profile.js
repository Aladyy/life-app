// Profil : objectifs nutrition, réglages, sauvegarde des données.
import { state, save, targets, replaceState, resetAll, dk, num } from '../store.js';
import { icon } from '../icons.js';
import { actions, refresh, fr, fr0, confirmSheet, toast } from '../ui.js';

const ACTIVITY = [
  [1.2, 'Sédentaire', 'Bureau, peu de marche'],
  [1.375, 'Légère', '1–3 séances / semaine'],
  [1.55, 'Modérée', '3–5 séances / semaine'],
  [1.725, 'Élevée', '6–7 séances / semaine'],
  [1.9, 'Très élevée', 'Travail physique + sport'],
];

const seg = (k, opts, val) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(v) === String(val) ? 'on' : ''}" data-act="profSet" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
const numField = (label, k, val, unit, full = false) => `<label class="field ${full ? 'full' : ''}"><span>${label}</span>
  <div class="input-unit"><input class="input tnum" inputmode="decimal" value="${val ?? ''}" data-change="prof" data-k="${k}"><em>${unit}</em></div></label>`;

export function profileView() {
  const p = state.profile, t = targets(), m = p.macros;
  const sum = m.p + m.c + m.f;
  return `
  <div class="page-head"><h1>Profil</h1></div>
  <div class="grid-2">
    <div class="stack sticky-col">
      <div class="card">
        <div class="card-head"><h2>Ton objectif quotidien</h2></div>
        <div class="target">
          <div><b class="tnum">${fr0(t.bmr)}</b><span>métabolisme de base</span></div>
          <div><b class="tnum">${fr0(t.tdee)}</b><span>dépense estimée</span></div>
          <div class="main"><b class="tnum">${fr0(t.kcal)}</b><span>kcal objectif</span></div>
        </div>
        <div class="macros">
          <div class="macro p"><div class="lbl"><span>Protéines</span><b>${t.p} g</b></div><div class="bar"><i style="width:${m.p}%"></i></div></div>
          <div class="macro c"><div class="lbl"><span>Glucides</span><b>${t.c} g</b></div><div class="bar"><i style="width:${m.c}%"></i></div></div>
          <div class="macro f"><div class="lbl"><span>Lipides</span><b>${t.f} g</b></div><div class="bar"><i style="width:${m.f}%"></i></div></div>
        </div>
        <p class="muted small" style="margin-top:14px">Formule de Mifflin-St Jeor × niveau d'activité${p.goal === 'lose' ? ', −500 kcal pour perdre ~0,5 kg/semaine' : p.goal === 'gain' ? ', +300 kcal pour une prise de masse propre' : ''}.${p.kcalOverride ? ' <b>Objectif manuel actif.</b>' : ''}</p>
      </div>
    </div>

    <div class="stack">
      <div class="card">
        <div class="card-head"><h2>Toi</h2></div>
        <div class="form-grid">
          <div class="field full"><span>Sexe</span>${seg('sex', [['m', 'Homme'], ['f', 'Femme']], p.sex)}</div>
          ${numField('Âge', 'age', p.age, 'ans')}
          ${numField('Taille', 'height', p.height, 'cm')}
          ${numField('Poids', 'weight', p.weight, 'kg', true)}
          <label class="field full"><span>Activité</span>
            <select class="input" data-change="prof" data-k="activity">${ACTIVITY.map(([v, l, d]) => `<option value="${v}" ${+p.activity === v ? 'selected' : ''}>${l} — ${d}</option>`).join('')}</select></label>
          <div class="field full"><span>Objectif</span>${seg('goal', [['lose', 'Perdre'], ['maintain', 'Maintenir'], ['gain', 'Prendre']], p.goal)}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Réglages nutrition</h2></div>
        <div class="form-grid">
          ${numField('Calories manuelles (optionnel)', 'kcalOverride', p.kcalOverride || '', 'kcal', true)}
          ${numField('Protéines', 'm.p', m.p, '%')}
          ${numField('Glucides', 'm.c', m.c, '%')}
          ${numField('Lipides', 'm.f', m.f, '%')}
          ${numField('Eau / jour', 'waterGoal', p.waterGoal, 'ml')}
        </div>
        ${sum !== 100 ? `<p class="warn-text" style="margin-top:10px">La répartition fait ${sum} % au lieu de 100 %.</p>` : ''}
        <p class="muted small" style="margin-top:10px">Repère : ${fr(t.p / p.weight)} g de protéines par kg de poids (1,6–2,2 g/kg conseillé en musculation).</p>
      </div>

      <div class="card">
        <div class="card-head"><h2>Sport & apparence</h2></div>
        <div class="form-grid">
          <label class="field full"><span>Repos par défaut entre les séries</span>
            <select class="input" data-change="setting" data-k="rest">${[45, 60, 90, 120, 150, 180].map(s => `<option value="${s}" ${state.settings.rest === s ? 'selected' : ''}>${s < 60 ? s + ' s' : s % 60 ? Math.floor(s / 60) + ' min ' + (s % 60) : s / 60 + ' min'}</option>`).join('')}</select></label>
          <div class="field full"><span>Thème</span>
            <div class="seg">${[['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']].map(([v, l]) => `<button class="${state.settings.theme === v ? 'on' : ''}" data-act="setTheme" data-v="${v}">${l}</button>`).join('')}</div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Données</h2></div>
        <p class="muted small" style="margin-bottom:12px">Tout est stocké sur cet appareil, rien n'est envoyé. Exporte une sauvegarde pour la garder ou la transférer sur un autre appareil.</p>
        <div class="row-actions">
          <button class="btn" data-act="exportData">${icon('download')} Exporter</button>
          <label class="btn" style="cursor:pointer">${icon('upload')} Importer<input type="file" accept="application/json,.json" data-change="importData" hidden></label>
          <button class="btn danger" data-act="resetData">${icon('trash')} Tout effacer</button>
        </div>
      </div>
      <p class="muted small" style="text-align:center;padding:8px">Inspiré d'OpenNutriTracker et openGym · Données aliments : Open Food Facts (ODbL)</p>
    </div>
  </div>`;
}

Object.assign(actions, {
  prof: el => {
    const k = el.dataset.k, p = state.profile;
    const v = num(el.value);
    if (k.startsWith('m.')) p.macros[k.slice(2)] = Math.max(0, Math.min(100, Math.round(v)));
    else if (k === 'kcalOverride') p.kcalOverride = v >= 800 ? Math.round(v) : null;
    else if (k === 'activity') p.activity = v;
    else if (v > 0) p[k] = v;
    state.settings.onboarded = true;
    save(); refresh();
  },
  profSet: el => { state.profile[el.dataset.k] = el.dataset.v; state.settings.onboarded = true; save(); refresh(); },
  setting: el => { state.settings[el.dataset.k] = +el.value; save(); },
  setTheme: el => { state.settings.theme = el.dataset.v; save(); refresh(); },
  exportData: () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `life-sauvegarde-${dk()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  importData: async el => {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || typeof data !== 'object' || !data.profile) throw new Error('format');
      if (!await confirmSheet({ title: 'Importer cette sauvegarde ?', text: 'Les données actuelles de cet appareil seront remplacées.', ok: 'Importer', danger: true })) return;
      replaceState(data); refresh(); toast('Données importées', 'check');
    } catch { toast('Fichier invalide'); }
  },
  resetData: async () => {
    if (!await confirmSheet({ title: 'Tout effacer ?', text: 'Journal, séances, routines et profil seront supprimés de cet appareil. Pense à exporter avant.', ok: 'Tout effacer', danger: true })) return;
    resetAll(); location.hash = ''; location.reload();
  },
});
