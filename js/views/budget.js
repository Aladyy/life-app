// Onglet Budget : import du relevé, dépenses par catégorie, budgets et écarts, abonnements, assistant IA.
import { state, save, tomb } from '../store.js';
import { icon } from '../icons.js';
import { mascotImg, mascotEmpty } from '../mascot.js';
import { actions, refresh, refreshSheet, esc, fr0, openSheet, closeSheet, sheetHead, toast, confirmSheet, barChart, norm } from '../ui.js';
import { sync, apiPost } from '../sync.js';
import {
  CATS, catById, isSpendCat, merchantKey, readText, parseOFX, analyzeCSV, csvToTx, prepareImport,
  monthOf, addMonths, monthLabel, monthStats, avgPrev, subscriptions, assistantContext, newRule, txOfMonth,
} from '../fin.js';

const F = () => (state.finance ||= { tx: [], rules: [], budgets: {}, pin: null });
const eur = v => `${(Math.round(v * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: Math.abs(v) < 100 && v % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
const eur0 = v => `${fr0(v)} €`;
const dot = c => `<i class="cat-dot" style="background:${catById(c)[2]}"></i>`;
const shortDate = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

let month = null;            // mois affiché (AAAA-MM)
let unlocked = false;        // code saisi pendant cette session

const latestMonth = () => (F().tx.map(t => monthOf(t.date)).sort().at(-1)) || new Date().toISOString().slice(0, 7);

// ---------- Vue ----------
export function budgetView() {
  const f = F();
  if (f.pin && !unlocked) return lockView();
  month ||= latestMonth();
  if (!f.tx.length) return `
    <div class="page-head"><h1>Budget</h1>
      <button class="btn sm" data-act="finSettings" aria-label="Code d'accès et réglages du budget">${icon('lock')} Code</button></div>
    ${mascotEmpty('tirelire', '', 'hello')}
    <div class="card hero">
      <div class="eyebrow">Pour commencer</div>
      <h2>Importe ton relevé bancaire</h2>
      <p class="muted small" style="margin:6px 0 14px">Sur le site ou l'appli de ta banque, exporte tes opérations au format <b>CSV</b> ou <b>OFX</b> (Banque Populaire : Comptes → Télécharger les opérations). Puis importe le fichier ici. Rien n'est relié à ta banque : tu gardes la main.</p>
      <button class="btn primary" data-act="finImport">${icon('upload')} Importer un relevé</button>
    </div>
    <p class="muted small" style="margin-top:12px">Les numéros de compte, IBAN et numéros de carte sont retirés à l'import. Tes opérations sont stockées sur ton serveur, comme le reste de l'app.</p>`;

  const s = monthStats(month), avg = avgPrev(month), budgets = f.budgets || {};
  const cats = CATS.filter(([c]) => isSpendCat(c) && ((s.byCat[c] || 0) > 0.5 || budgets[c])).map(([c]) => c)
    .sort((a, b) => (s.byCat[b] || 0) - (s.byCat[a] || 0));
  const subs = subscriptions();
  const months6 = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
  const spendPts = months6.map(m => ({ label: monthLabel(m).slice(0, 3), v: monthStats(m).spend }));
  const vsAvg = avg ? s.spend - avg.spend : null;

  return `
  <div class="page-head"><h1>Budget</h1>
    <div style="display:flex;gap:6px">
      <button class="btn sm" data-act="finImport">${icon('upload')} Importer</button>
      <button class="btn sm" data-act="finSettings" aria-label="Code d'accès et réglages du budget">${icon('lock')} Code</button>
    </div></div>
  <div class="day-switch" style="margin-bottom:14px;width:fit-content">
    <button class="icon-btn" data-act="finMonth" data-d="-1" aria-label="Mois précédent">${icon('left')}</button>
    <b style="min-width:150px;text-align:center">${monthLabel(month)}</b>
    <button class="icon-btn" data-act="finMonth" data-d="1" aria-label="Mois suivant">${icon('right')}</button>
  </div>
  <div class="grid-2">
    <div class="stack sticky-col">
      <div class="card budget-sum">
        <div class="target">
          <div class="main"><b class="tnum">${eur0(s.spend)}</b><span>dépenses</span></div>
          <div><b class="tnum">${eur0(s.income)}</b><span>revenus</span></div>
          <div><b class="tnum ${s.net < 0 ? 'neg' : 'pos'}">${s.net >= 0 ? '+' : ''}${eur0(s.net)}</b><span>solde du mois</span></div>
        </div>
        ${vsAvg != null ? `<p class="muted small" style="margin-top:12px">${Math.abs(vsAvg) < 10 ? 'Comme d’habitude' : `${vsAvg > 0 ? '<b class="neg">' + eur0(vsAvg) + ' de plus</b>' : '<b class="pos">' + eur0(-vsAvg) + ' de moins</b>'} que ta moyenne des ${avg.months} derniers mois`} (${eur0(avg.spend)}).</p>` : ''}
        <div style="margin-top:12px">${barChart(spendPts, { h: 160, fmt: v => fr0(v) })}</div>
      </div>
      <div class="card ai-card">
        <div class="card-head"><h2>${icon('sparkle')} Assistant</h2></div>
        <p class="muted small" style="margin-bottom:10px">Pose une question sur tes dépenses, ou demande une analyse du mois.</p>
        <div class="chips" style="flex-wrap:wrap">${['Analyse mon mois', 'Où je peux économiser ?', 'Mes abonnements', 'Écarts vs le mois dernier'].map(q => `<button class="chip" data-act="finAsk" data-q="${esc(q)}">${q}</button>`).join('')}</div>
        <button class="btn block" style="margin-top:10px" data-act="finAsk">${icon('sparkle')} Ouvrir l'assistant</button>
      </div>
    </div>

    <div class="stack">
      <div class="card">
        <div class="card-head"><h2>Par catégorie</h2><span class="sub">touche pour fixer un budget</span></div>
        ${cats.length ? `<div class="list">${cats.map(c => {
          const v = s.byCat[c] || 0, b = budgets[c], a = avg?.byCat[c];
          const ref = b || a, pct = ref ? Math.min(100, v / ref * 100) : 0;
          const over = b && v > b;
          const ecart = b ? (over ? `<span class="neg">+${eur0(v - b)} au-dessus du budget</span>` : `reste ${eur0(b - v)} sur ${eur0(b)}`)
            : a ? (Math.abs(v - a) < 5 ? 'dans ta moyenne' : `${v > a ? '<span class="neg">+' : '<span class="pos">−'}${eur0(Math.abs(v - a))}</span> vs moyenne`) : '';
          return `<button class="item cat-row" data-act="finCat" data-c="${c}">
            ${dot(c)}<div class="main"><div class="name">${catById(c)[1]}</div>
            <div class="bar ${over ? 'over' : ''}"><i style="width:${pct}%;background:${catById(c)[2]}"></i></div>
            <div class="meta">${ecart}</div></div>
            <div class="end tnum">${eur0(v)}</div></button>`;
        }).join('')}</div>` : `<div class="empty small">Aucune dépense ce mois-ci.</div>`}
      </div>

      ${subs.length ? `<div class="card">
        <div class="card-head"><h2>Abonnements</h2><span class="sub">${eur(subs.reduce((a, x) => a + x.amount, 0))}/mois · ${eur0(subs.reduce((a, x) => a + x.amount, 0) * 12)}/an</span></div>
        <div class="list">${subs.map(x => `<div class="item">${dot(x.cat)}<div class="main"><div class="name">${esc(x.key)}</div>
          <div class="meta">${x.count} prélèvements · dernier le ${shortDate(x.last)}</div></div><div class="end tnum">${eur(x.amount)}<small>/mois</small></div></div>`).join('')}</div>
      </div>` : ''}

      <div class="card">
        <div class="card-head"><h2>Opérations</h2><span class="sub">${s.tx.length} ce mois</span></div>
        ${s.tx.length ? `<div class="list">${s.tx.slice().sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount).map(txRow).join('')}</div>` : `<div class="empty small">Aucune opération importée pour ce mois.</div>`}
      </div>
    </div>
  </div>`;
}

const txRow = t => `<button class="item" data-act="finTx" data-id="${esc(t.id)}">
  ${dot(t.cat)}<div class="main"><div class="name">${esc(t.label)}</div><div class="meta">${shortDate(t.date)} · ${catById(t.cat)[1]}</div></div>
  <div class="end tnum ${t.amount > 0 ? 'pos' : ''}">${t.amount > 0 ? '+' : ''}${eur(t.amount)}</div></button>`;

// ---------- Code d'accès ----------
function lockView() {
  return `<div class="page-head"><h1>Budget</h1></div>
    <div class="card lock">
      ${mascotImg('videur', 'lock-mascot')}
      <h2>Code d'accès</h2>
      <p class="muted small">Entre ton code pour voir ton budget.</p>
      <input id="pin-in" class="input tnum pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" data-input="pinTry" aria-label="Code d'accès">
    </div>`;
}
async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// ---------- Import ----------
let imp = null;
function importHtml() {
  if (imp.step === 'map') {
    const { header, data, map } = imp.csv;
    const sel = (k, l, opt = false) => `<label class="field"><span>${l}</span><select class="input" data-change="impMap" data-k="${k}">
      ${opt ? `<option value="-1" ${map[k] < 0 ? 'selected' : ''}>—</option>` : ''}${header.map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${esc(h || `Colonne ${i + 1}`)}</option>`).join('')}</select></label>`;
    const preview = csvToTx(imp.csv).slice(0, 4);
    return `${sheetHead('Vérifier les colonnes', `${esc(imp.name)} · ${data.length} lignes`)}
      <div class="stack">
        <div class="form-grid">${sel('date', 'Date')}${sel('label', 'Libellé')}${sel('amount', 'Montant', true)}${sel('debit', 'Débit', true)}${sel('credit', 'Crédit', true)}</div>
        <div class="list-label">Aperçu</div>
        ${preview.length ? `<div class="list">${preview.map(r => `<div class="item"><div class="main"><div class="name">${esc(r.label)}</div><div class="meta">${r.date}</div></div><div class="end tnum">${eur(r.amount)}</div></div>`).join('')}</div>`
          : `<p class="warn-text">Aucune opération lisible avec ces colonnes : vérifie la date et le montant.</p>`}
      </div>
      <div class="sheet-actions"><button class="btn" data-act="closeSheet">Annuler</button><button class="btn primary" data-act="impGo" ${preview.length ? '' : 'disabled'}>Importer</button></div>`;
  }
  return `${sheetHead('Importer un relevé')}
    <div class="stack">
      <p class="muted small">Exporte tes opérations depuis ta banque au format <b>CSV</b> ou <b>OFX</b>, puis choisis le fichier. Tu peux réimporter une période déjà importée : les doublons sont ignorés.</p>
      <label class="btn primary block" style="cursor:pointer">${icon('upload')} Choisir le fichier<input type="file" accept=".csv,.ofx,.qfx,.txt,text/csv" data-change="impFile" hidden></label>
      <p class="muted small">Banque Populaire : sur le site, Comptes → ton compte → Télécharger / Exporter les opérations, format CSV (ou OFX), sur la période voulue.</p>
    </div>`;
}

function doImport(rows) {
  const { fresh, skipped } = prepareImport(rows);
  F().tx.push(...fresh);
  save();
  month = latestMonth();
  closeSheet(); refresh();
  toast(`${fresh.length} opération${fresh.length > 1 ? 's' : ''} importée${fresh.length > 1 ? 's' : ''}${skipped ? ` · ${skipped} déjà présente${skipped > 1 ? 's' : ''}` : ''}`, 'check');
}

// ---------- Assistant ----------
let chat = { msgs: [], loading: false };
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] (.+)$/gm, '<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g, m => `<ul>${m}</ul>`).replace(/\n/g, '<br>').replace(/<\/li><br>/g, '</li>').replace(/<br><ul>/g, '<ul>');

function chatHtml() {
  return `${sheetHead(`${icon('sparkle')} Assistant budget`, monthLabel(month))}
    <div class="chat" id="chat">
      ${chat.msgs.length ? chat.msgs.map(m => `<div class="msg ${m.role}">${m.role === 'assistant' ? md(m.content) : esc(m.content)}</div>`).join('')
        : `<p class="muted small">Exemples : « Combien j'ai dépensé en restos ? », « Quels abonnements je pourrais couper ? », « Pourquoi j'ai plus dépensé que le mois dernier ? »</p>`}
      ${chat.loading ? `<div class="msg assistant"><span class="spinner" style="margin:0;width:18px;height:18px"></span></div>` : ''}
    </div>
    <form class="chat-in" data-chat-form>
      <input id="chat-q" class="input" placeholder="Ta question…" autocomplete="off" maxlength="500" ${chat.loading ? 'disabled' : ''}>
      <button class="btn primary icon" data-act="finSend" aria-label="Envoyer" ${chat.loading ? 'disabled' : ''}>${icon('right')}</button>
    </form>
    <p class="muted small" style="margin-top:8px">L'assistant reçoit un résumé de tes opérations (sans IBAN ni numéro de compte). Il analyse ton budget ; il ne donne pas de conseil en placements et ne peut rien faire sur ton compte.</p>`;
}
const FIN_ERR = { photo_quota: 'Limite de questions atteinte pour aujourd’hui.', photo_not_configured: 'L’assistant n’est pas configuré sur le serveur (clé API).', sdk_missing: 'Bibliothèque Anthropic manquante sur le serveur.', unauthorized: 'Session expirée : reconnecte-toi dans Profil.' };

async function send(q) {
  q = q.trim();
  if (!q || chat.loading) return;
  if (!sync.available || !sync.loggedIn) return toast('Connecte-toi d’abord (Profil → Compte & synchro)');
  chat.msgs.push({ role: 'user', content: q });
  chat.loading = true; refreshSheet(); scrollChat();
  try {
    const r = await apiPost('finance_chat', { messages: chat.msgs.slice(-12), context: assistantContext(month) }, 100000);
    chat.msgs.push({ role: 'assistant', content: r.text || '…' });
  } catch (e) {
    chat.msgs.push({ role: 'assistant', content: FIN_ERR[e?.message] || 'Je n’ai pas pu répondre pour le moment, réessaie dans un instant.' });
  }
  chat.loading = false; refreshSheet(); scrollChat();
}
const scrollChat = () => requestAnimationFrame(() => { const c = document.getElementById('chat'); if (c) c.scrollTop = c.scrollHeight; document.getElementById('chat-q')?.focus(); });

// ---------- Actions ----------
Object.assign(actions, {
  pinTry: async el => {
    if (el.value.length < 4) return;
    if (await sha('life:' + el.value) === F().pin) { unlocked = true; refresh(); }
    else if (el.value.length >= 8) { el.value = ''; toast('Code incorrect'); }
  },
  finMonth: el => { month = addMonths(month, +el.dataset.d); refresh(); },
  finImport: () => { imp = { step: 'pick' }; openSheet(importHtml); },
  impFile: async el => {
    const file = el.files?.[0];
    if (!file) return;
    const text = await readText(file);
    if (/<OFX>|<STMTTRN>/i.test(text)) {
      const rows = parseOFX(text);
      if (!rows.length) return toast('Aucune opération trouvée dans ce fichier');
      return doImport(rows);
    }
    try { imp = { step: 'map', name: file.name, csv: analyzeCSV(text) }; openSheet(importHtml); }
    catch { toast('Fichier non reconnu : exporte en CSV ou OFX'); }
  },
  impMap: el => { imp.csv.map[el.dataset.k] = +el.value; refreshSheet(); },
  impGo: () => doImport(csvToTx(imp.csv)),

  finCat: el => {
    const c = el.dataset.c, list = txOfMonth(month).filter(t => t.cat === c);
    openSheet(() => `${sheetHead(`${dot(c)} ${catById(c)[1]}`, monthLabel(month))}
      <div class="stack">
        <label class="field"><span>Budget mensuel</span><div class="input-unit"><input id="bud-in" class="input tnum" inputmode="decimal" value="${F().budgets[c] || ''}" placeholder="aucun"><em>€</em></div></label>
        <button class="btn sm" data-act="finBudget" data-c="${c}">Enregistrer le budget</button>
        <div class="list">${list.sort((a, b) => b.date.localeCompare(a.date)).map(txRow).join('') || '<div class="empty small">Aucune opération.</div>'}</div>
      </div>`);
  },
  finBudget: el => {
    const v = parseFloat(String(document.getElementById('bud-in').value).replace(',', '.'));
    const b = F().budgets;
    if (v > 0) b[el.dataset.c] = Math.round(v); else delete b[el.dataset.c];
    save(); closeSheet(); refresh(); toast(v > 0 ? 'Budget enregistré' : 'Budget retiré', 'check');
  },
  finTx: el => {
    const t = F().tx.find(x => x.id === el.dataset.id);
    if (!t) return;
    const key = merchantKey(t.label);
    openSheet(() => `${sheetHead(esc(t.label), `${shortDate(t.date)} · ${eur(t.amount)}`)}
      <div class="stack">
        <div class="cat-grid">${CATS.map(([c, l]) => `<button class="chip ${t.cat === c ? 'on' : ''}" data-act="finSetCat" data-id="${esc(t.id)}" data-c="${c}">${dot(c)} ${l}</button>`).join('')}</div>
        ${key ? `<button class="toggle on" id="rule-tog" data-act="finRuleTog"><i></i>Appliquer à toutes les opérations « ${esc(key)} »</button>` : ''}
        <button class="btn sm ghost danger" data-act="finHide" data-id="${esc(t.id)}">${icon('trash')} Retirer cette opération</button>
      </div>`);
  },
  finRuleTog: el => el.classList.toggle('on'),
  finSetCat: el => {
    const f = F(), t = f.tx.find(x => x.id === el.dataset.id), c = el.dataset.c;
    const all = document.getElementById('rule-tog')?.classList.contains('on');
    t.cat = c;
    let n = 1;
    if (all) {
      const key = merchantKey(t.label);
      f.rules = (f.rules || []).filter(r => { if (r.match === key) { tomb(r.id); return false; } return true; });
      f.rules.push(newRule(key, c));
      for (const x of f.tx) if (x !== t && merchantKey(x.label).includes(key)) { x.cat = c; n++; }
    }
    save(); closeSheet(); refresh(); toast(n > 1 ? `${n} opérations classées en ${catById(c)[1]}` : 'Catégorie modifiée', 'check');
  },
  finHide: async el => {
    if (!await confirmSheet({ title: 'Retirer cette opération ?', text: 'Elle ne sera plus comptée. Un nouvel import de la même période ne la remettra pas.', ok: 'Retirer', danger: true })) return;
    const t = F().tx.find(x => x.id === el.dataset.id);
    if (t) t.hidden = true;
    save(); refresh();
  },

  finAsk: el => {
    openSheet(chatHtml, { onMount: () => scrollChat() });
    if (el.dataset.q) send(el.dataset.q);
  },
  finSend: () => { const i = document.getElementById('chat-q'); const q = i.value; i.value = ''; send(q); },

  finSettings: () => {
    const f = F();
    openSheet(() => `${sheetHead('Réglages du budget')}
      <div class="stack">
        <div class="card" style="box-shadow:none">
          <h3>Code d'accès</h3>
          <p class="muted small" style="margin:6px 0 10px">${f.pin ? 'Un code protège l’onglet Budget.' : 'Ajoute un code de 4 à 8 chiffres pour ouvrir l’onglet Budget.'} C'est un écran de confidentialité sur tes appareils : tes données restent protégées par ton compte et ton serveur.</p>
          <div style="display:flex;gap:8px"><input id="pin-new" class="input tnum" type="password" inputmode="numeric" maxlength="8" placeholder="${f.pin ? 'Nouveau code' : 'Code'}" autocomplete="new-password">
          <button class="btn primary" data-act="pinSet">${f.pin ? 'Changer' : 'Activer'}</button></div>
          ${f.pin ? `<div class="row-actions" style="margin-top:10px"><button class="btn sm" data-act="finLock">${icon('lock')} Verrouiller maintenant</button>
          <button class="btn sm ghost danger" data-act="pinOff">Retirer le code</button></div>` : ''}
        </div>
        <div class="card" style="box-shadow:none">
          <h3>Règles de catégorie</h3>
          ${(f.rules || []).length ? `<div class="list">${f.rules.map(r => `<div class="item">${dot(r.cat)}<div class="main"><div class="name">${esc(r.match)}</div><div class="meta">→ ${catById(r.cat)[1]}</div></div>
            <button class="icon-btn" data-act="ruleDel" data-id="${esc(r.id)}" aria-label="Supprimer la règle">${icon('x')}</button></div>`).join('')}</div>`
            : '<p class="muted small">Aucune règle. Change la catégorie d’une opération pour en créer une.</p>'}
        </div>
        <button class="btn ghost danger" data-act="finWipe">${icon('trash')} Effacer toutes les opérations</button>
      </div>`);
  },
  pinSet: async () => {
    const v = document.getElementById('pin-new').value;
    if (!/^\d{4,8}$/.test(v)) return toast('Le code doit faire 4 à 8 chiffres');
    F().pin = await sha('life:' + v); unlocked = true; save(); closeSheet(); toast('Code activé', 'check');
  },
  finLock: () => { unlocked = false; closeSheet(); refresh(); },
  pinOff: () => { F().pin = null; save(); closeSheet(); toast('Code retiré'); },
  ruleDel: el => { const f = F(); tomb(el.dataset.id); f.rules = f.rules.filter(r => r.id !== el.dataset.id); save(); actions.finSettings(); },
  finWipe: async () => {
    if (!await confirmSheet({ title: 'Effacer toutes les opérations ?', text: 'Les opérations importées seront supprimées de tous tes appareils. Tes budgets et règles sont gardés.', ok: 'Effacer', danger: true })) return;
    const f = F(); f.tx.forEach(t => tomb(t.id)); f.tx = []; month = null; save(); refresh();
  },
});

// « Entrée » dans le champ de l'assistant
document.addEventListener('submit', e => { if (e.target.matches('[data-chat-form]')) { e.preventDefault(); actions.finSend(); } });
