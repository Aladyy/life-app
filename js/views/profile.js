// Profil : objectifs nutrition, réglages, sauvegarde des données.
import { state, save, targets, replaceState, resetAll, dk, num } from '../store.js';
import { icon } from '../icons.js';
import { actions, refresh, esc, fr, fr0, confirmSheet, toast, openSheet, closeSheet, sheetHead } from '../ui.js';
import { sync, auth, logout, deleteAccount, syncNow, apiPost, pullHealth } from '../sync.js';
import { health } from '../store.js';
import { rateOf, DAYS, fr2 } from '../body.js';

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

function nutritionCard(p, t) {
  const grams = p.macroMode === 'grams';
  const diff = t.kcal - t.fromMacros;
  const kcalNote = grams
    ? (p.kcalOverride && Math.abs(diff) > 20
      ? `<p class="note" style="margin-top:12px">Tes macros font <b>${fr0(t.fromMacros)} kcal</b> et ton objectif est de <b>${fr0(t.kcal)} kcal</b> (écart ${diff > 0 ? '+' : ''}${fr0(diff)}). C'est normal si ton plan compte les fibres (~2 kcal/g) ou arrondit : l'anneau du Journal suit ${fr0(t.kcal)} kcal.</p>`
      : `<p class="muted small" style="margin-top:12px">Tes macros font <b>${fr0(t.fromMacros)} kcal</b>${p.kcalOverride ? '' : ' : c’est ton objectif calorique'}.</p>`)
    : (t.c === 0 && t.p * 4 + t.f * 9 > t.kcal
      ? `<p class="warn-text" style="margin-top:12px">Protéines + lipides dépassent déjà ${fr0(t.kcal)} kcal : baisse les g/kg ou augmente les calories.</p>`
      : `<p class="muted small" style="margin-top:12px">= <b>${t.p} g</b> de protéines, <b>${t.f} g</b> de lipides, et les glucides complètent : <b>${t.c} g</b>.</p>`);
  return `<div class="card">
    <div class="card-head"><h2>Réglages nutrition</h2></div>
    <div class="form-grid">
      <div class="field full"><span>Mes macros</span>${seg('macroMode', [['auto', 'Automatique'], ['grams', 'Mes grammes (plan diet)']], grams ? 'grams' : 'auto')}</div>
      ${numField(grams ? 'Calories de ton plan (optionnel)' : 'Calories manuelles (optionnel)', 'kcalOverride', p.kcalOverride || '', 'kcal', true)}
      ${grams ? `
        ${numField('Protéines', 'g.p', p.macroG?.p || '', 'g')}
        ${numField('Glucides', 'g.c', p.macroG?.c || '', 'g')}
        ${numField('Lipides', 'g.f', p.macroG?.f || '', 'g')}
      ` : `
        ${numField('Protéines', 'protKg', p.protKg ?? 2, 'g/kg')}
        ${numField('Lipides', 'fatKg', p.fatKg ?? 0.8, 'g/kg')}
      `}
      ${numField('Eau / jour', 'waterGoal', p.waterGoal, 'ml')}
    </div>
    ${kcalNote}
    <p class="muted small" style="margin-top:8px">Repères : protéines 1,6–2,2 g/kg en musculation (tu es à <b>${fr(t.p / p.weight)} g/kg</b>), lipides au moins 0,6–0,8 g/kg.</p>
  </div>`;
}

export function profileView() {
  const p = state.profile, t = targets();
  const tot = t.p * 4 + t.c * 4 + t.f * 9 || 1;
  const m = { p: t.p * 400 / tot, c: t.c * 400 / tot, f: t.f * 900 / tot };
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
        <p class="muted small" style="margin-top:14px">${p.macroMode === 'grams'
          ? `Macros de ton plan diet${p.kcalOverride ? ', calories saisies à la main' : ', calories calculées depuis tes grammes'}. Dépense estimée : Mifflin-St Jeor × activité.`
          : `Calories : formule de Mifflin-St Jeor × niveau d'activité${p.goal === 'lose' ? `, −${fr0(rateOf(p) * 1100)} kcal pour perdre ${fr2(rateOf(p))} kg/semaine` : p.goal === 'gain' ? `, +${fr0(rateOf(p) * 1100)} kcal pour prendre ${fr2(rateOf(p))} kg/semaine` : ''}.${p.kcalOverride ? ' <b>Objectif manuel actif.</b>' : ''} Macros : protéines et lipides en g/kg, glucides = le reste.`}</p>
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
          ${p.goal !== 'maintain' ? `<div class="field full"><span>Rythme visé</span>${seg('rate', (p.goal === 'gain' ? [0.1, 0.25, 0.5] : [0.25, 0.5, 0.75, 1]).map(r => [r, `${fr2(r)} kg/sem`]), rateOf(p))}
            <p class="muted small">${p.goal === 'lose' ? 'En sèche, 0,5 à 1 % de ton poids par semaine préserve mieux le muscle.' : 'Une prise lente limite la prise de gras.'}</p></div>` : ''}
          <label class="field full"><span>Jour de pesée</span>
            <select class="input" data-change="setting" data-k="weighDay">${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}" ${(state.settings.weighDay ?? 1) === d ? 'selected' : ''}>${DAYS[d][0].toUpperCase() + DAYS[d].slice(1)}</option>`).join('')}</select></label>
        </div>
      </div>

      ${nutritionCard(p, t)}

      <div class="card">
        <div class="card-head"><h2>Sport & apparence</h2></div>
        <div class="form-grid">
          <label class="field full"><span>Repos par défaut entre les séries</span>
            <select class="input" data-change="setting" data-k="rest">${[45, 60, 90, 120, 150, 180].map(s => `<option value="${s}" ${state.settings.rest === s ? 'selected' : ''}>${s < 60 ? s + ' s' : s % 60 ? Math.floor(s / 60) + ' min ' + (s % 60) : s / 60 + ' min'}</option>`).join('')}</select></label>
          <div class="field full"><span>Par défaut pour un nouvel exercice</span></div>
          <label class="field"><span>Séries</span><div class="input-unit"><input class="input tnum" inputmode="numeric" value="${state.settings.defSets || 3}" data-change="defSet" data-k="defSets"><em>×</em></div></label>
          <label class="field"><span>Reps</span><div class="input-unit"><input class="input tnum" inputmode="text" value="${esc(state.settings.defReps || '8-12')}" data-change="defSet" data-k="defReps"><em>reps</em></div></label>
          <div class="field full"><button class="toggle ${(state.settings.defFail ?? true) ? 'on' : ''}" data-act="defFail"><i></i>Dernière série jusqu'à l'échec (max de reps)</button></div>
          <div class="field full"><span>Thème</span>
            <div class="seg">${[['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']].map(([v, l]) => `<button class="${state.settings.theme === v ? 'on' : ''}" data-act="setTheme" data-v="${v}">${l}</button>`).join('')}</div></div>
        </div>
      </div>

      ${accountCard()}
      ${healthCard()}

      <div class="card">
        <div class="card-head"><h2>Données</h2></div>
        <p class="muted small" style="margin-bottom:12px">${sync.loggedIn ? 'Sauvegarde manuelle en plus de la synchro.' : "Tes données sont stockées sur cet appareil. Exporte une sauvegarde pour la garder ou la transférer sur un autre appareil."}</p>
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

// ---------- Compte & synchronisation ----------
let authMode = 'login', authErr = '', authBusy = false;

function syncLine() {
  if (sync.status === 'syncing') return 'Synchronisation…';
  if (sync.status === 'offline') return `Hors ligne${sync.pending ? ' · tes modifications partiront au retour du réseau' : ''}`;
  if (sync.status === 'error') return sync.error || 'Erreur de synchronisation';
  if (sync.pending) return 'Modifications en attente d’envoi…';
  return sync.last ? `À jour · synchronisé ${new Date(sync.last).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'À jour';
}

function accountCard() {
  if (!sync.available) return '';
  if (sync.loggedIn) return `<div class="card">
      <div class="card-head"><h2>Compte & synchro</h2><span class="sync-dot ${sync.status}"></span></div>
      <p style="margin-bottom:4px">Connecté : <b>${esc(sync.email || '')}</b></p>
      <p class="muted small" data-sync-line style="margin-bottom:12px">${syncLine()}</p>
      <p class="muted small" style="margin-bottom:12px">Tes données sont sauvegardées sur ton serveur et partagées entre tous les appareils connectés à ce compte.</p>
      <div class="row-actions">
        <button class="btn" data-act="syncNow">${icon('rotate')} Synchroniser</button>
        <button class="btn" data-act="logout">Se déconnecter</button>
        <button class="btn ghost danger" data-act="deleteAccount">Supprimer le compte</button>
      </div></div>`;
  const reg = authMode === 'register';
  return `<div class="card">
    <div class="card-head"><h2>Compte & synchro</h2></div>
    <p class="muted small" style="margin-bottom:12px">Connecte-toi pour sauvegarder tes données en ligne et les retrouver sur tous tes appareils.</p>
    ${sync.register ? `<div class="seg" style="margin-bottom:12px"><button class="${!reg ? 'on' : ''}" data-act="authMode" data-v="login">Connexion</button><button class="${reg ? 'on' : ''}" data-act="authMode" data-v="register">Créer un compte</button></div>` : ''}
    <form class="form-grid" data-auth-form>
      <label class="field full"><span>Email</span><input id="au-email" class="input" type="email" autocomplete="email" inputmode="email" required></label>
      <label class="field full"><span>Mot de passe${reg ? ' (8 caractères min.)' : ''}</span><input id="au-pass" class="input" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" minlength="8" required></label>
      ${authErr ? `<p class="warn-text full">${esc(authErr)}</p>` : ''}
      <button class="btn primary full" data-act="authSubmit" ${authBusy ? 'disabled' : ''}>${authBusy ? 'Patiente…' : reg ? 'Créer mon compte' : 'Se connecter'}</button>
    </form></div>`;
}

Object.assign(actions, {
  authMode: el => { authMode = el.dataset.v; authErr = ''; refresh(); },
  authSubmit: async () => {
    const email = document.getElementById('au-email').value.trim();
    const pass = document.getElementById('au-pass').value;
    authBusy = true; authErr = ''; refresh();
    const err = await auth(authMode === 'register' ? 'register' : 'login', email, pass);
    authBusy = false; authErr = err || '';
    refresh();
    if (!err) toast(authMode === 'register' ? 'Compte créé, données synchronisées' : 'Connecté, données synchronisées', 'check');
    else { const i = document.getElementById('au-email'); if (i) i.value = email; }
  },
  syncNow: () => syncNow(),
  logout: async () => {
    if (!await confirmSheet({ title: 'Se déconnecter ?', text: 'Tes données restent sur cet appareil, mais ne seront plus synchronisées.', ok: 'Se déconnecter' })) return;
    await logout(); refresh();
  },
  deleteAccount: async () => {
    if (!await confirmSheet({ title: 'Supprimer ton compte en ligne ?', text: 'Tes données seront effacées du serveur (elles restent sur cet appareil). Action définitive.', ok: 'Continuer', danger: true })) return;
    const pass = prompt('Confirme avec ton mot de passe :');
    if (!pass) return;
    const err = await deleteAccount(pass);
    if (err) toast(err); else { toast('Compte supprimé'); refresh(); }
  },
});

Object.assign(actions, {
  prof: el => {
    const k = el.dataset.k, p = state.profile;
    const v = num(el.value);
    if (k.startsWith('g.')) (p.macroG ||= { p: 0, c: 0, f: 0 })[k.slice(2)] = Math.max(0, Math.min(2000, Math.round(v)));
    else if (k === 'protKg' || k === 'fatKg') p[k] = Math.max(0, Math.min(5, Math.round(v * 10) / 10));
    else if (k === 'kcalOverride') p.kcalOverride = v >= 800 ? Math.round(v) : null;
    else if (k === 'activity') p.activity = v;
    else if (v > 0) p[k] = v;
    state.settings.onboarded = true;
    save(); refresh();
  },
  profSet: el => {
    const p = state.profile;
    // en passant en mode grammes, on part des macros actuelles plutôt que de zéro
    if (el.dataset.k === 'macroMode' && el.dataset.v === 'grams' && !(p.macroG?.p || p.macroG?.c || p.macroG?.f)) {
      const t = targets(); p.macroG = { p: t.p, c: t.c, f: t.f };
    }
    state.profile[el.dataset.k] = el.dataset.v; state.settings.onboarded = true; save(); refresh(); },
  setting: el => { state.settings[el.dataset.k] = +el.value; save(); },
  defSet: el => {
    if (el.dataset.k === 'defSets') state.settings.defSets = Math.max(1, Math.min(10, parseInt(el.value, 10) || 3));
    else state.settings.defReps = el.value.replace(/[^\d\-–]/g, '').replace('–', '-').slice(0, 7) || '8-12';
    save(); refresh();
  },
  defFail: () => { state.settings.defFail = !(state.settings.defFail ?? true); save(); refresh(); },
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

// ---------- Apple Santé (Raccourci iPhone) ----------
const HEALTH_URL = new URL('api/index.php?a=health', location.href).href;
const KEY_LS = 'life.healthKey';
const savedKey = () => { try { return localStorage.getItem(KEY_LS) || ''; } catch { return ''; } };

function healthCard() {
  if (!sync.available) return '';
  const head = `<div class="card-head"><h2>Apple Santé</h2></div>`;
  if (!sync.loggedIn) return `<div class="card">${head}<p class="muted small">Connecte-toi à ton compte (ci-dessus) pour recevoir tes pas, ta dépense active et tes séances de cardio depuis l'iPhone.</p></div>`;
  if (!state.settings.health) return `<div class="card">${head}
    <p class="muted small" style="margin-bottom:12px">Un Raccourci iPhone envoie chaque jour tes <b>pas</b> et ta <b>dépense active</b> : ton objectif calorique s'ajuste à ce que tu as vraiment bougé. Tes séances de cardio peuvent aussi arriver dans Sport.</p>
    <button class="btn primary" data-act="healthConnect">${icon('steps')} Connecter Apple Santé</button></div>`;
  const last = health.updated ? new Date(health.updated * 1000).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  return `<div class="card">${head}
    <p style="margin-bottom:4px">${last ? `Dernier envoi reçu : <b>${last}</b>` : '<b>En attente du premier envoi du Raccourci</b>'}</p>
    <button class="toggle ${state.settings.healthBonus !== false ? 'on' : ''}" data-act="healthBonus" style="margin:6px 0 8px"><i></i>Ajouter mon activité à mon objectif</button>
    ${state.settings.healthBonus !== false ? `<p class="muted small" style="margin:4px 0 6px">Calculer l'activité depuis :</p>
    <div class="seg" style="margin-bottom:8px">${[['steps', 'Mes pas'], ['kcal', 'Énergie active Santé']].map(([v, l]) => `<button class="${(state.settings.healthFrom === 'kcal' ? 'kcal' : 'steps') === v ? 'on' : ''}" data-act="healthFrom" data-v="${v}">${l}</button>`).join('')}</div>
    <p class="muted small" style="margin-bottom:8px">${state.settings.healthFrom === 'kcal'
      ? "Utilise le chiffre « Énergie active » envoyé par le Raccourci (attention aux doublons iPhone + montre). Il inclut déjà tes séances si tu portes la montre : elles ne sont pas ajoutées en plus."
      : `Pas × ta foulée (≈ ${fr0(state.profile.height * 0.415)} cm) × ton poids : environ <b>${fr0(state.profile.height * 0.00415 * state.profile.weight * 0.5)} kcal pour 1 000 pas</b>. Les séances Santé sans pas (vélo, natation…) s'ajoutent, et tes séances notées dans Sport aussi (≈ ${fr0(3.5 * state.profile.weight)} kcal par heure de muscu).`}</p>` : ''}
    <p class="muted small" style="margin-bottom:12px">${state.settings.healthBonus === false
      ? "Désactivé : tes pas s'affichent mais ton objectif ne bouge pas (utile si ton plan diet compte déjà ton activité)."
      : state.profile.macroMode === 'grams' || state.profile.kcalOverride
        ? "Ton plan reste la base ; l'activité du jour s'ajoute par-dessus (en glucides). Coupe-le si ton plan compte déjà ton activité."
        : "Les jours avec des données Santé : objectif = métabolisme × 1,2 (sédentaire) ± ton objectif de poids, + ton activité, au lieu du niveau d'activité choisi plus haut."}</p>
    <div class="row-actions">
      <button class="btn" data-act="healthGuide">${icon('list')} Guide du Raccourci</button>
      <button class="btn" data-act="healthRefresh">${icon('rotate')} Actualiser</button>
      <button class="btn ghost danger" data-act="healthRevoke">Déconnecter</button>
    </div></div>`;
}

const copyRow = (label, value, id) => `<label class="field full"><span>${label}</span>
  <div class="copy-row"><input class="input" id="${id}" value="${esc(value)}" readonly><button class="btn sm" data-act="healthCopy" data-id="${id}">${icon('copy')} Copier</button></div></label>`;

function guideSheet(key) {
  const start = key ? `${HEALTH_URL}&k=${key}&steps=` : '';
  openSheet(() => `${sheetHead('Raccourci Apple Santé', 'À faire une fois sur ton iPhone')}
    <div class="stack guide">
      ${key ? `<div class="form-grid">${copyRow('Début de l\'adresse (contient ta clé, garde-la pour toi)', start, 'hk-start')}${copyRow('À coller entre les deux', '&kcal=', 'hk-mid')}</div>`
        : `<p class="note small">La clé ne s'affiche que sur l'appareil qui l'a créée. Sinon, crée une nouvelle clé (l'ancienne ne marchera plus) : <button class="link-btn" data-act="healthConnect">Nouvelle clé</button></p>`}
      <ol class="steps">
        <li>Ouvre <b>Raccourcis</b> → <b>+</b> (nouveau raccourci), nomme-le « Life Santé ».</li>
        <li>Ajoute <b>Rechercher des échantillons de santé</b> : Type <b>Nombre de pas</b>, Date de début <b>est aujourd'hui</b>.</li>
        <li>Ajoute <b>Calculer des statistiques</b> : <b>Somme</b> de <i>Échantillons de santé</i>. Puis ajoute <b>Définir la variable</b> et nomme-la <b>Pas</b>.</li>
        <li>Refais l'étape 2 avec le type <b>Énergie active</b>, puis <b>Calculer des statistiques</b> (Somme) et <b>Définir la variable</b> nommée <b>Kcal</b>.</li>
        <li>Ajoute l'action <b>Texte</b>. Dedans, colle le <b>début de l'adresse</b> copié ci-dessus. Juste après, sans espace, insère la variable <b>Pas</b> (barre au-dessus du clavier → <i>Sélectionner une variable</i>), colle <code>&amp;kcal=</code>, puis insère la variable <b>Kcal</b>.
          <br><span class="muted">Le texte doit ressembler à : <code>…a=health&amp;k=…&amp;steps=</code><i>Pas</i><code>&amp;kcal=</code><i>Kcal</i></span></li>
        <li>Ajoute <b>Obtenir le contenu de l'URL</b>. Elle prend toute seule le <i>Texte</i> au-dessus : rien d'autre à régler (pas besoin d'« Afficher plus »).
          <br><span class="muted">Si le champ bleu affiche autre chose que « Texte » : touche-le → <i>Effacer</i>, puis touche-le à nouveau et choisis <i>Texte</i>.</span></li>
        <li>Lance-le une fois avec ▶︎ et autorise l'accès à Santé. En ajoutant <b>Afficher le résultat</b> à la fin, tu dois voir « Life : 1 jour(s)… reçus ».</li>
        <li>Onglet <b>Automatisation</b> → <b>+</b> → <b>Heure de la journée</b> (par ex. 13 h, 19 h et 23 h), <b>Exécuter immédiatement</b>, action <b>Exécuter le raccourci</b> « Life Santé ».</li>
      </ol>
      <div class="note small"><b>Oublié d'envoyer un jour ?</b> Duplique le raccourci (appui long → <i>Dupliquer</i>) et nomme la copie « Life Santé hier ». Dans les deux <b>Rechercher des échantillons</b>, règle la date sur la journée d'<b>hier</b>. À la fin du <b>Texte</b>, ajoute <code>&amp;date=hier</code>. Sans ça, les pas sont rangés sur aujourd'hui. Pour corriger aujourd'hui, relance simplement « Life Santé » : il remplace les chiffres du jour.</div>
      <div class="note small"><b>Séances de cardio dans Sport :</b> Raccourcis ne donne pas le détail des séances (type, distance). L'app <b>Health Auto Export</b> sait les envoyer : Automatisations → <b>REST API</b>, adresse <code>${esc(HEALTH_URL)}</code>, en-tête <code>X-Health-Key</code> = ta clé, format <b>JSON</b>, données <i>Workouts</i> (+ <i>Step Count</i> et <i>Active Energy</i> si tu veux remplacer le Raccourci), agrégation <b>par jour</b>. Course, vélo, marche, natation, rameur… apparaissent alors dans ton historique Sport ; la muscu reste à noter dans Life.${key ? ` Ta clé seule : <code>${esc(key)}</code>` : ''}</div>
    </div>`);
}

Object.assign(actions, {
  healthConnect: async () => {
    if (state.settings.health && !await confirmSheet({ title: 'Créer une nouvelle clé ?', text: "L'ancienne clé ne marchera plus : il faudra la remplacer dans le Raccourci.", ok: 'Nouvelle clé' })) return;
    try {
      const { key } = await apiPost('health_key', {});
      try { localStorage.setItem(KEY_LS, key); } catch {}
      state.settings.health = true; save(); refresh();
      guideSheet(key);
    } catch { toast('Impossible de créer la clé, réessaie.'); }
  },
  healthGuide: () => guideSheet(savedKey()),
  healthFrom: el => { state.settings.healthFrom = el.dataset.v === 'kcal' ? 'kcal' : 'steps'; save(); refresh(); },
  healthBonus: () => { state.settings.healthBonus = state.settings.healthBonus === false; save(); refresh(); },
  healthCopy: async el => {
    const v = document.getElementById(el.dataset.id)?.value || '';
    try { await navigator.clipboard.writeText(v); toast('Copié', 'check'); }
    catch { const i = document.getElementById(el.dataset.id); i?.select(); toast('Sélectionné : copie-le'); }
  },
  healthRefresh: async () => {
    try { await pullHealth(); refresh(); toast(health.updated ? 'Données Santé à jour' : 'Rien reçu pour l\'instant', 'check'); }
    catch { toast('Serveur injoignable'); }
  },
  healthRevoke: async () => {
    if (!await confirmSheet({ title: 'Déconnecter Apple Santé ?', text: 'La clé est supprimée et le serveur efface les données Santé reçues. Les séances déjà importées restent dans Sport.', ok: 'Déconnecter', danger: true })) return;
    try { await apiPost('health_key', { revoke: true }); } catch { return toast('Serveur injoignable'); }
    try { localStorage.removeItem(KEY_LS); localStorage.removeItem('life.health'); } catch {}
    state.settings.health = false; save(); closeSheet(); refresh();
    toast('Apple Santé déconnecté');
  },
});
