// Point d'entrée : navigation, délégation d'événements, horloge.
import { state } from './store.js';
import { actions, hooks, sheetOpen, closeSheet } from './ui.js';
import { icon } from './icons.js';
import { journalView } from './views/journal.js';
import { gymView, gymTick } from './views/gym.js';
import { progressView } from './views/progress.js';
import { profileView } from './views/profile.js';
import { budgetView } from './views/budget.js';
import { initSync, onSync } from './sync.js';
import { ROUTE_POSE, mascotSrc } from './mascot.js';

const ROUTES = {
  journal: { label: 'Journal', icon: 'food', view: journalView },
  sport: { label: 'Sport', icon: 'dumbbell', view: gymView },
  progres: { label: 'Progrès', icon: 'chart', view: progressView },
  budget: { label: 'Budget', icon: 'wallet', view: budgetView },
  profil: { label: 'Profil', icon: 'user', view: profileView },
};
const current = () => { const h = location.hash.slice(1); return ROUTES[h] ? h : 'journal'; };

function applyTheme() {
  const t = state.settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}

let navRoute = null;
function renderNav(r) {
  const keys = Object.keys(ROUTES), hop = navRoute !== null && navRoute !== r;
  navRoute = r;
  document.getElementById('nav').innerHTML = `<div class="brand"><img src="assets/icon.svg" alt="">Life</div>` +
    Object.entries(ROUTES).map(([k, v]) => `<a href="#${k}" class="${k === r ? 'on' : ''}" ${k === r ? 'aria-current="page"' : ''}>
      ${icon(v.icon)}<span>${v.label}</span>${k === 'sport' && state.active && r !== 'sport' ? '<i class="dot"></i>' : ''}</a>`).join('') +
    `<img class="nav-mascot${hop ? ' hop' : ''}" style="--i:${keys.indexOf(r)};--n:${keys.length}" src="${mascotSrc(ROUTE_POSE[r])}" alt="">`;
}

function render() {
  const r = current();
  applyTheme();
  renderNav(r);
  document.getElementById('view').innerHTML = ROUTES[r].view();
  document.title = `${ROUTES[r].label} · Life`;
}
hooks.render = render;

window.addEventListener('hashchange', () => { if (sheetOpen()) closeSheet(); render(); window.scrollTo(0, 0); });

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
// Aucun formulaire ne recharge la page ; « Entrée » dans le formulaire de compte = valider
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.matches('[data-auth-form]')) actions.authSubmit?.();
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]');
  if (el) actions[el.dataset.input]?.(el, e);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (el) actions[el.dataset.change]?.(el, e);
});
// Entrée dans un champ de série = passer au champ suivant
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.matches('.set-in')) return;
  e.preventDefault();
  const all = [...document.querySelectorAll('.set-in')];
  const next = all[all.indexOf(e.target) + 1];
  if (next) next.focus(); else e.target.blur();
});
// Sélectionne le contenu des champs numériques au focus (saisie plus rapide)
document.addEventListener('focusin', e => { if (e.target.matches('.set-in, .input[inputmode=decimal]')) setTimeout(() => e.target.select?.(), 0); });

matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

setInterval(gymTick, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) gymTick(); });

// Re-rendu quand on revient sur l'app un autre jour (le journal suit la date)
let lastDay = new Date().toDateString();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || sheetOpen()) return;
  if (new Date().toDateString() !== lastDay) { lastDay = new Date().toDateString(); location.reload(); }
});

// Synchro : re-rendu quand des données arrivent d'un autre appareil (jamais pendant une saisie)
let pendingRender = false;
const busyTyping = () => sheetOpen() || document.activeElement?.matches('input, select, textarea');
onSync(changed => {
  if (!changed && current() !== 'profil') return;
  if (busyTyping()) pendingRender = true; else render();
});
setInterval(() => { if (pendingRender && !busyTyping()) { pendingRender = false; render(); } }, 1500);

render();
gymTick();
initSync();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    // l'app reste ouverte en arrière-plan sur iPhone : on cherche une mise à jour à chaque retour au premier plan
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // nouvelle version installée : on recharge dès que rien n'est en cours (fenêtre ouverte, saisie, séance plein écran)
  let hadController = !!navigator.serviceWorker.controller, reloadPending = false;
  const safeReload = () => {
    if (!reloadPending) return;
    if (busyTyping() || document.documentElement.classList.contains('focus-open')) return;
    reloadPending = false; location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }  // première installation : rien à recharger
    reloadPending = true; safeReload();
  });
  setInterval(safeReload, 2000);
}
