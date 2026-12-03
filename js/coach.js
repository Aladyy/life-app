// Bilan IA : croise ce que tu manges, tes pas, tes séances, tes pesées et tes mensurations,
// puis un coach (Claude, côté serveur) explique ce qui va et ce qui coince.
import { state, dk, addDays, parseDk, dayTotals, hasEntries, targets, healthDay, trainingKcal, microTargets } from './store.js';
import { icon } from './icons.js';
import { actions, esc, md, openSheet, refreshSheet, sheetHead, toast, refresh } from './ui.js';
import { sync, apiPost } from './sync.js';
import { exById, setScore } from './views/gym.js';
import { MEASURES, weightTrend, adaptiveTdee, rateOf } from './body.js';

const WEEKS = 8;
const LAST_KEY = 'life.coachLast';
const r = (n, d = 0) => { const k = 10 ** d; return Math.round((n || 0) * k) / k; };
const short = k => parseDk(k).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// lundi de la semaine du jour k
function monday(k) { const d = parseDk(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dk(d); }

// ---------- Résumé chiffré envoyé au coach ----------
export function coachContext() {
  const p = state.profile, t = targets(p);
  const L = [];
  const goal = p.goal === 'lose' ? `perdre ${rateOf(p)} kg/semaine` : p.goal === 'gain' ? `prendre ${rateOf(p)} kg/semaine` : 'maintenir son poids';
  L.push(`Aujourd'hui : ${dk()}.`);
  const lastW = [...state.weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  L.push(`PROFIL : ${p.sex === 'f' ? 'femme' : 'homme'}, ${p.age} ans, ${p.height} cm, ${lastW ? `${lastW.kg} kg (pesée du ${lastW.date})` : `${p.weight} kg`}. Objectif : ${goal}, et gagner du muscle.`);
  L.push(`Objectif calorique de base : ${t.goal} kcal/j (${p.macroMode === 'grams' ? 'macros fixées par un plan diet' : p.kcalOverride ? 'fixé à la main' : 'calculé par la formule'}) ; protéines ${t.p} g (${r(t.p / p.weight, 1)} g/kg), glucides ${t.c} g, lipides ${t.f} g. Repères : fibres ≥ ${microTargets(t.goal).fib} g, sucres < 100 g, saturés < ${microTargets(t.goal).sat} g, sel < 5 g.`);
  if (state.settings.health) L.push(`Apple Santé connecté : l'objectif du jour augmente avec l'activité (pas ${state.settings.healthFrom === 'kcal' ? 'non, énergie active de la montre' : 'convertis en kcal + séances Sport estimées'}). Base les jours avec données : métabolisme × 1,2.`);
  else L.push(`Apple Santé non connecté : niveau d'activité estimé × ${p.activity}.`);

  // Poids
  const w = [...state.weights].sort((a, b) => a.date.localeCompare(b.date)).filter(x => x.date >= addDays(dk(), -WEEKS * 7 - 28));
  L.push('', `PESÉES (kg) : ${w.length ? w.map(x => `${x.date} ${x.kg}`).join(' ; ') : 'aucune'}`);
  const tr = weightTrend();
  if (tr) L.push(`Tendance (régression sur ${Math.round(tr.span / 7)} sem., ${tr.n} pesées) : ${tr.perWeek > 0 ? '+' : ''}${r(tr.perWeek, 2)} kg/semaine.`);
  const a = adaptiveTdee();
  if (a.ready) L.push(`Dépense réelle estimée (apport moyen corrigé par le poids) : ${r(a.tdee)} kcal/j, apport moyen ${r(a.intake)} kcal sur ${a.logged}/${a.days} jours notés, fiabilité ${a.conf}.`);

  // Mensurations
  const m = [...(state.measures || [])].sort((x, y) => x.date.localeCompare(y.date)).slice(-8);
  if (m.length) L.push('', 'MENSURATIONS (cm) :', ...m.map(x => `- ${x.date} : ${MEASURES.filter(([k]) => x[k] > 0).map(([k, l]) => `${l} ${x[k]}`).join(', ')}`));
  else L.push('', 'MENSURATIONS : aucune.');

  // Semaines
  L.push('', `SEMAINE PAR SEMAINE (moyennes par jour noté ; « objectif » = objectif du jour activité comprise) :`);
  const thisMon = monday(dk());
  let started = false;
  for (let i = WEEKS - 1; i >= 0; i--) {
    const from = addDays(thisMon, -7 * i);
    const days = Array.from({ length: 7 }, (_, j) => addDays(from, j)).filter(k => k <= dk());
    const logged = days.filter(hasEntries);
    // on saute les semaines vides d'avant le début du suivi
    if (!started && !logged.length && !days.some(k => healthDay(k)) && !state.sessions.some(x => x.start >= parseDk(from).getTime() && x.start < parseDk(from).getTime() + 7 * 864e5)) continue;
    started = true;
    const tots = logged.map(dayTotals);
    const avg = key => tots.length ? tots.reduce((s, x) => s + x[key], 0) / tots.length : 0;
    const goalAvg = logged.length ? logged.reduce((s, k) => s + targets(p, k).kcal, 0) / logged.length : 0;
    const steps = days.map(k => healthDay(k)?.steps).filter(v => v != null);
    const t0 = parseDk(from).getTime(), t1 = t0 + 7 * 864e5;
    const sess = state.sessions.filter(s => s.start >= t0 && s.start < t1);
    const gym = sess.filter(s => s.src !== 'sante');
    const vol = gym.reduce((s, x) => s + x.items.reduce((a2, it) => a2 + it.sets.filter(st => st.type !== 'wu').reduce((a3, st) => a3 + (+st.w || 0) * (+st.r || 0), 0), 0), 0);
    const trainK = days.reduce((s, k) => s + trainingKcal(k).total, 0);
    const water = logged.length ? logged.reduce((s, k) => s + (state.diary[k]?.water || 0), 0) / logged.length : 0;
    const missing = tots.reduce((s, x) => s + x.missing, 0);
    const weekend = logged.filter(k => [0, 6].includes(parseDk(k).getDay())).map(dayTotals);
    const parts = [
      `Semaine du ${short(from)}${i === 0 ? ' (en cours)' : ''} : repas notés ${logged.length}/${days.length} j`,
      logged.length ? `${r(avg('kcal'))} kcal (objectif ≈ ${r(goalAvg)})` : null,
      logged.length ? `P ${r(avg('p'))} g, G ${r(avg('c'))} g, L ${r(avg('f'))} g` : null,
      logged.length ? `fibres ${r(avg('fib'))} g, sucres ${r(avg('sug'))} g, saturés ${r(avg('sat'))} g, sel ${r(avg('salt'), 1)} g${missing ? ` (${missing} aliments sans ces valeurs)` : ''}` : null,
      weekend.length && logged.length > weekend.length ? `week-end ${r(weekend.reduce((s, x) => s + x.kcal, 0) / weekend.length)} kcal/j` : null,
      water ? `eau ${r(water / 1000, 1)} L` : null,
      steps.length ? `pas ${r(steps.reduce((s, v) => s + v, 0) / steps.length)} /j (${steps.length} j)` : null,
      `séances muscu/Sport ${gym.length}${gym.length ? ` (${gym.map(s => `${s.name} ${Math.round(((s.end || s.start) - s.start) / 6e4)} min`).join(', ')}), volume ${r(vol)} kg, ≈ ${r(trainK)} kcal` : ''}`,
      sess.length > gym.length ? `cardio Santé ${sess.length - gym.length}` : null,
    ].filter(Boolean);
    L.push('- ' + parts.join(' ; '));
  }

  // Progression des charges : exercices les plus faits sur la période
  const since = parseDk(addDays(thisMon, -7 * (WEEKS - 1))).getTime();
  const byEx = new Map();
  for (const s of [...state.sessions].filter(x => x.start >= since && x.src !== 'sante').sort((x, y) => x.start - y.start)) for (const it of s.items) {
    const ex = exById(it.exId);
    if (ex.t !== 'w' && ex.t !== 'bw') continue;
    const best = it.sets.reduce((b, st) => Math.max(b, setScore(ex, st)), 0);
    if (!best) continue;
    const e = byEx.get(it.exId) || { ex, pts: [] };
    e.pts.push({ d: dk(new Date(s.start)), v: best });
    byEx.set(it.exId, e);
  }
  const top = [...byEx.values()].filter(e => e.pts.length >= 2).sort((x, y) => y.pts.length - x.pts.length).slice(0, 8);
  if (top.length) {
    L.push('', `PROGRESSION (meilleure série par séance : 1RM estimé en kg pour les charges, reps pour le poids du corps) :`);
    for (const e of top) L.push(`- ${e.ex.n} : ${e.pts.length} séances, ${short(e.pts[0].d)} ${r(e.pts[0].v)} → ${short(e.pts.at(-1).d)} ${r(e.pts.at(-1).v)}`);
  }

  // Aliments qui pèsent le plus (14 derniers jours)
  const foods = new Map();
  for (let k = addDays(dk(), -13); k <= dk(); k = addDays(k, 1)) {
    for (const list of Object.values(state.diary[k]?.meals || {})) for (const e of list) {
      const key = e.name;
      const kcal = (e.per100?.kcal || 0) * e.grams / 100;
      const f = foods.get(key) || { kcal: 0, n: 0, p: 0 };
      f.kcal += kcal; f.n++; f.p += (e.per100?.p || 0) * e.grams / 100;
      foods.set(key, f);
    }
  }
  const tf = [...foods.entries()].sort((x, y) => y[1].kcal - x[1].kcal).slice(0, 12);
  if (tf.length) L.push('', 'ALIMENTS LES PLUS CALORIQUES SUR 14 JOURS (total) :', ...tf.map(([n, f]) => `- ${n} : ${r(f.kcal)} kcal, ${r(f.p)} g prot., ${f.n} fois`));
  return L.join('\n').slice(0, 28000);
}

// ---------- Interface ----------
let chat = { msgs: [], loading: false };
const lastBilan = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY)); } catch { return null; } };

export function coachCard() {
  if (!sync.available) return '';
  const last = lastBilan();
  return `<div class="card coach-card">
    <div class="card-head"><h2>${icon('sparkle')} Bilan IA</h2>${last ? `<span class="sub">dernier : ${new Date(last.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>` : ''}</div>
    <p class="muted small" style="margin-bottom:12px">Le coach croise tes repas (calories, protéines, fibres…), tes pas, tes séances, tes pesées et tes mensurations des 8 dernières semaines, puis te dit ce qui marche, ce qui coince et quoi changer.</p>
    <div class="row-actions">
      <button class="btn primary" data-act="coachOpen" data-q="bilan">${icon('sparkle')} Faire mon bilan</button>
      ${last ? `<button class="btn" data-act="coachOpen">Revoir le dernier</button>` : ''}
    </div>
    <div class="chips" style="margin-top:10px">
      ${['Pourquoi mon poids stagne ?', 'Je mange assez de protéines ?', 'Je perds du gras ou du muscle ?'].map(q => `<button class="chip" data-act="coachOpen" data-q="${esc(q)}">${esc(q)}</button>`).join('')}
    </div>
  </div>`;
}

const BILAN_Q = 'Fais mon bilan : ce qui va, ce qui ne va pas, et quoi changer cette semaine.';

function chatHtml() {
  return `${sheetHead(`${icon('sparkle')} Coach Life`, 'Bilan nutrition, sport et corps')}
    <div class="chat" id="chat">
      ${chat.msgs.length ? chat.msgs.map(m => `<div class="msg ${m.role}">${m.role === 'assistant' ? md(m.content) : esc(m.content)}</div>`).join('')
        : `<p class="muted small">Demande ton bilan, ou pose une question : « Pourquoi je stagne ? », « Combien de protéines viser ? », « Mon tour de taille baisse mais pas mon poids, c'est normal ? »</p>`}
      ${chat.loading ? `<div class="msg assistant"><span class="spinner" style="margin:0;width:18px;height:18px"></span> <span class="muted small">Le coach analyse tes 8 dernières semaines…</span></div>` : ''}
    </div>
    <form class="chat-in" data-coach-form>
      <input id="coach-q" class="input" placeholder="Ta question…" autocomplete="off" maxlength="500" ${chat.loading ? 'disabled' : ''}>
      <button class="btn primary icon" data-act="coachSend" aria-label="Envoyer" ${chat.loading ? 'disabled' : ''}>${icon('right')}</button>
    </form>
    <p class="muted small" style="margin-top:8px">Le coach reçoit un résumé chiffré de ton suivi (profil, repas, pas, séances, pesées, mensurations), sans ton nom ni ton e-mail. Ce sont des conseils généraux, pas un avis médical.</p>`;
}

const ERR = { photo_quota: 'Limite de bilans atteinte pour aujourd’hui, réessaie demain.', photo_not_configured: 'Le coach n’est pas configuré sur le serveur (clé API).', sdk_missing: 'Bibliothèque Anthropic manquante sur le serveur.', unauthorized: 'Session expirée : reconnecte-toi dans Profil.' };

async function send(q) {
  q = q.trim();
  if (!q || chat.loading) return;
  if (!sync.available || !sync.loggedIn) return toast('Connecte-toi d’abord (Profil → Compte & synchro)');
  const isBilan = q === BILAN_Q;
  chat.msgs.push({ role: 'user', content: q });
  chat.loading = true; refreshSheet(); scrollChat();
  try {
    const res = await apiPost('coach_chat', { messages: chat.msgs.slice(-12), context: coachContext() }, 120000);
    chat.msgs.push({ role: 'assistant', content: res.text || '…' });
    if (isBilan) { try { localStorage.setItem(LAST_KEY, JSON.stringify({ at: Date.now(), msgs: chat.msgs.slice(-2) })); } catch {} }
  } catch (e) {
    chat.msgs.push({ role: 'assistant', content: ERR[e?.message] || (navigator.onLine ? 'Je n’ai pas pu répondre pour le moment, réessaie dans un instant.' : 'Pas de connexion internet.') });
  }
  chat.loading = false; refreshSheet(); scrollChat(); refresh();
}
const scrollChat = () => requestAnimationFrame(() => { const c = document.getElementById('chat'); if (c) c.scrollTop = c.scrollHeight; });

Object.assign(actions, {
  coachOpen: el => {
    const q = el.dataset.q;
    if (!q && !chat.msgs.length) chat.msgs = lastBilan()?.msgs || [];
    openSheet(chatHtml, { onMount: () => scrollChat() });
    if (q) send(q === 'bilan' ? BILAN_Q : q);
  },
  coachSend: () => { const i = document.getElementById('coach-q'); const q = i.value; i.value = ''; send(q); },
});
document.addEventListener('submit', e => { if (e.target.matches('[data-coach-form]')) { e.preventDefault(); actions.coachSend(); } });
