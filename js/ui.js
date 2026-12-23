// Briques UI partagées : actions, sheet, toast, confirm, graphiques, formatage.
import { icon } from './icons.js';

export const actions = {};
export const hooks = { render: () => {} };
export const refresh = () => hooks.render();

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const r0 = n => Math.round(n || 0);
export const r1 = n => Math.round((n || 0) * 10) / 10;
export const fr = n => r1(n).toLocaleString('fr-FR');
export const fr0 = n => r0(n).toLocaleString('fr-FR');
// minuscules, sans accents, « œ » -> « oe » (pour que « oeuf » trouve « Œuf »)
// mini-markdown des réponses IA : **gras**, listes à tirets, titres « ## »
export const md = s => esc(s).replace(/^#{1,4} (.+)$/gm, '<b>$1</b>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] (.+)$/gm, '<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g, m => `<ul>${m}</ul>`).replace(/\n/g, '<br>').replace(/<\/li><br>/g, '</li>').replace(/<br><ul>/g, '<ul>');
export const norm = s => (s || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '');

export function relDay(ts) {
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const n = Math.round((t - d) / 864e5);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'hier';
  if (n < 7) return `il y a ${n} j`;
  return new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function dur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}

// ---------- Sheet (bottom sheet mobile / modal desktop) ----------
const root = () => document.getElementById('sheet-root');
let sheetRender = null, sheetMount = null, sheetClose = null;

export function openSheet(render, { onMount, onClose } = {}) {
  sheetRender = render; sheetMount = onMount; sheetClose = onClose;
  const r = root();
  r.innerHTML = `<div class="sheet-backdrop" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grip"></div><div class="sheet-body"></div></div>`;
  r.classList.add('open');
  document.body.classList.add('lock');
  refreshSheet();
  fitSheet();
}
export function refreshSheet() {
  if (!sheetRender) return;
  const body = root().querySelector('.sheet-body');
  body.innerHTML = sheetRender();
  sheetMount?.(body);
}
export function closeSheet() {
  const cb = sheetClose;
  sheetRender = sheetMount = sheetClose = null;
  root().classList.remove('open');
  root().innerHTML = '';
  document.body.classList.remove('lock');
  fitSheet();
  cb?.();
}
// Clavier mobile : iOS fait glisser l'écran sans réduire la page. La fenêtre suit donc la zone
// réellement visible (visualViewport), sinon elle passe derrière le clavier ou sort par le haut.
const vv = window.visualViewport;
let kbOn = false;
function fitSheet() {
  const r = root();
  if (!vv || !r) return;
  const kb = !!sheetRender && vv.scale < 1.05 && window.innerHeight - vv.height > 120;
  r.style.top = kb ? `${Math.round(vv.offsetTop)}px` : '';
  r.style.height = kb ? `${Math.round(vv.height)}px` : '';
  r.classList.toggle('kb', kb);
  if (kb && !kbOn) { const el = document.activeElement; if (r.contains(el)) el.scrollIntoView({ block: 'nearest' }); }
  kbOn = kb;
}
vv?.addEventListener('resize', fitSheet);
vv?.addEventListener('scroll', fitSheet);

export const sheetOpen = () => !!sheetRender;
actions.closeSheet = () => closeSheet();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetRender) closeSheet(); });

export const sheetHead = (title, sub = '') => `
  <div class="sheet-head"><div><h2>${title}</h2>${sub ? `<p class="muted small">${sub}</p>` : ''}</div>
  <button class="icon-btn" data-act="closeSheet" aria-label="Fermer">${icon('x')}</button></div>`;

export function confirmSheet({ title, text = '', ok = 'Confirmer', danger = false }) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; resolve(v); };
    actions._confirmOk = () => { finish(true); closeSheet(); };
    openSheet(() => `${sheetHead(esc(title))}${text ? `<p class="muted">${esc(text)}</p>` : ''}
      <div class="sheet-actions"><button class="btn" data-act="closeSheet">Annuler</button>
      <button class="btn ${danger ? 'danger solid' : 'primary'}" data-act="_confirmOk">${esc(ok)}</button></div>`,
    { onClose: () => finish(false) });
  });
}

// ---------- Toast ----------
let toastT;
export function toast(msg, ic = '') {
  const el = document.getElementById('toast');
  el.innerHTML = (ic ? icon(ic) : '') + `<span>${esc(msg)}</span>`;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- Graphiques SVG ----------
const W = 600;

export function lineChart(pts, { h = 200, fmt = v => fr(v) } = {}) {
  if (pts.length < 2) return `<div class="empty small">Ajoute au moins 2 valeurs pour voir la courbe.</div>`;
  const H = h, pl = 52, pr = 14, pt = 14, pb = 30;
  const vs = pts.map(p => p.v);
  let min = Math.min(...vs), max = Math.max(...vs);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.15; min -= pad; max += pad;
  const x = i => pl + (W - pl - pr) * i / (pts.length - 1);
  const y = v => pt + (H - pt - pb) * (1 - (v - min) / (max - min));
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = `${d}L${x(pts.length - 1).toFixed(1)},${H - pb}L${pl},${H - pb}Z`;
  const ticks = [0, 0.5, 1].map(t => min + (max - min) * t);
  const xl = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    ${ticks.map(t => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}"/><text x="${pl - 8}" y="${y(t) + 6}" text-anchor="end">${fmt(t)}</text>`).join('')}
    <path class="area" d="${area}"/><path class="line" d="${d}"/>
    ${pts.length <= 40 ? pts.map((p, i) => `<circle class="dot" cx="${x(i)}" cy="${y(p.v)}" r="${i === pts.length - 1 ? 6 : 3.5}"/>`).join('') : `<circle class="dot" cx="${x(pts.length - 1)}" cy="${y(pts.at(-1).v)}" r="6"/>`}
    ${[...new Set(xl)].map(i => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${esc(pts[i].label)}</text>`).join('')}
  </svg>`;
}

export function barChart(pts, { h = 200, goal = null, hiAbove = null, fmt = v => fr0(v) } = {}) {
  const H = h, pl = 52, pr = 14, pt = 14, pb = 30;
  const max = Math.max(1, goal || 0, ...pts.map(p => p.v)) * 1.1;
  const bw = (W - pl - pr) / pts.length;
  const y = v => pt + (H - pt - pb) * (1 - v / max);
  const ticks = [0, max / 2 / 1.1, max / 1.1].map(Math.round);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    ${ticks.map(t => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}"/><text x="${pl - 8}" y="${y(t) + 6}" text-anchor="end">${fmt(t)}</text>`).join('')}
    ${pts.map((p, i) => {
      const v = p.v, bh = Math.max(v > 0 ? 3 : 4, (H - pt - pb) - (y(v) - pt));
      const cls = v <= 0 ? 'zero' : (hiAbove && v > hiAbove ? 'hi' : '');
      return `<rect class="b ${cls}" x="${(pl + i * bw + bw * 0.18).toFixed(1)}" y="${(H - pb - bh).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${bh.toFixed(1)}" rx="4"><title>${esc(p.label)} : ${fmt(v)}</title></rect>
        <text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(p.label)}</text>`;
    }).join('')}
    ${goal ? `<line class="goal" x1="${pl}" x2="${W - pr}" y1="${y(goal)}" y2="${y(goal)}"/>` : ''}
  </svg>`;
}
