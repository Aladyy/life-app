// Image de progression à partager (Instagram, WhatsApp…). Générée dans le téléphone, rien n'est envoyé au serveur.
import { state, dk, addDays, parseDk, hasEntries } from './store.js';
import { icon } from './icons.js';
import { actions, esc, openSheet, refreshSheet, sheetHead, toast } from './ui.js';
import { volume } from './views/gym.js';

const PERIODS = [['week', '7 jours'], ['month', '4 semaines'], ['all', 'Depuis le début']];
const FORMATS = [['story', 'Story 9:16'], ['post', 'Post carré']];
let opt = { period: 'month', format: 'story', showWeight: false, showWaist: true, showGym: true };
let imgUrl = null, imgBlob = null;

const f1 = n => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + f1(Math.abs(n));
const longDate = k => parseDk(k).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// ---------- Statistiques de la période ----------
function stats() {
  const today = dk();
  const ws = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
  const firstData = [ws[0]?.date, ...Object.keys(state.diary).sort().slice(0, 1), state.sessions.length ? dk(new Date(Math.min(...state.sessions.map(s => s.start)))) : null].filter(Boolean).sort()[0] || today;
  const start = opt.period === 'week' ? addDays(today, -6) : opt.period === 'month' ? addDays(today, -27) : firstData;
  const days = Math.max(1, Math.round((parseDk(today) - parseDk(start)) / 864e5) + 1);

  // poids : dernière pesée avant/au début de la période (sinon la 1re dedans) -> dernière pesée
  const inRange = ws.filter(w => w.date >= start);
  const from = ws.filter(w => w.date <= start).at(-1) || inRange[0];
  const to = ws.at(-1);
  const weight = from && to && from !== to && to.date >= start ? { from: from.kg, to: to.kg, delta: to.kg - from.kg } : null;
  const chart = [...(ws.filter(w => w.date < start).slice(-1)), ...inRange].map(w => w.kg);

  const ms = [...(state.measures || [])].filter(m => m.waist > 0).sort((a, b) => a.date.localeCompare(b.date));
  const mFrom = ms.filter(m => m.date <= start).at(-1) || ms.find(m => m.date >= start), mTo = ms.at(-1);
  const waist = mFrom && mTo && mFrom !== mTo ? mTo.waist - mFrom.waist : null;

  const t0 = parseDk(start).getTime();
  const sess = state.sessions.filter(s => s.start >= t0);
  const prs = sess.reduce((n, s) => n + s.items.reduce((m, it) => m + it.sets.filter(x => x.pr).length, 0), 0);
  const vol = sess.reduce((v, s) => v + volume(s), 0);

  let logged = 0;
  for (let k = start; k <= today; k = addDays(k, 1)) if (hasEntries(k)) logged++;
  return { start, end: today, days, weight, chart, waist, sessions: sess.length, prs, vol, logged };
}

// ---------- Dessin, dans le style de l'app (commun aux images de progression et de séance) ----------
// aplat jaune, fond crème, cartes blanches à contour noir et ombre décalée pleine, police arrondie
export const K = { yellow: '#fdd201', cream: '#fffaeb', card: '#ffffff', ink: '#0a0a0a', ink2: 'rgba(10,10,10,0.62)', muted: '#6b6553' };
const FONT = 'ui-rounded, "SF Pro Rounded", Nunito, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
export const setFont = (ctx, w, sz) => { ctx.font = `${w} ${sz}px ${FONT}`; };
const img = src => { const i = new Image(); const ready = new Promise(r => { i.onload = i.onerror = r; }); i.src = src; return [i, ready]; };
// logo étoile (même fichier que l'icône de l'app)
const [LOGO, logoLoad] = img('assets/icon.svg');
export const logoReady = logoLoad;
export const MASCOTS = { base: img('assets/mascot.png'), champion: img('assets/mascot-champion.png') };

export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function logo(ctx, x, y, s) {
  if (LOGO.naturalWidth) { ctx.drawImage(LOGO, x, y, s, s); return; }
  rr(ctx, x, y, s, s, s * 0.22); ctx.fillStyle = K.ink; ctx.fill();
}
// texte réduit jusqu'à tenir dans la largeur
export function put(ctx, s, x, y, size, maxW, color, weight = 700, align = 'left') {
  let sz = size;
  setFont(ctx, weight, sz);
  while (ctx.measureText(s).width > maxW && sz > 14) setFont(ctx, weight, --sz);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}
// plusieurs morceaux sur une ligne (poids / couleurs différents), même taille
export function partsWidth(ctx, parts, sz) { return parts.reduce((w, p) => { setFont(ctx, p.w, sz); return w + ctx.measureText(p.t).width; }, 0); }
export function drawParts(ctx, parts, x, y, sz) {
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  for (const p of parts) { setFont(ctx, p.w, sz); ctx.fillStyle = p.c; ctx.fillText(p.t, x, y); x += ctx.measureText(p.t).width; }
}
// carte de l'app : fond blanc, contour noir, ombre décalée pleine
export function card(ctx, x, y, w, h, r, stroke) {
  rr(ctx, x, y + stroke * 2, w, h, r); ctx.fillStyle = K.ink; ctx.fill();
  rr(ctx, x, y, w, h, r); ctx.fillStyle = K.card; ctx.fill();
  ctx.lineWidth = stroke; ctx.strokeStyle = K.ink; ctx.stroke();
}
// icône trophée de l'app (mêmes tracés que l'interface)
const TROPHY = [...icon('trophy').matchAll(/d="([^"]+)"/g)].map(m => new Path2D(m[1]));
export function trophy(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24);
  ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = K.ink;
  TROPHY.forEach(p => ctx.stroke(p)); ctx.restore();
}
// mesures communes : story 9:16 (rien d'important dans les ~250 px du haut et du bas, couverts par Instagram) ou post carré
export const layout = story => story
  ? { W: 1080, H: 1920, P: 90, top: 250, logo: 84, name: 44, small: 34, yellow: 1000, mascot: 440, big: 300, bigY: 650, l1: 44, l2: 36, figs: 36, figY: 1082, cardY: 1130, cardEnd: 1600, row: 66, rowSz: 36, foot: 1668, footSz: 30, stroke: 5, radius: 48 }
  : { W: 1080, H: 1080, P: 90, top: 70, logo: 72, name: 40, small: 30, yellow: 560, mascot: 330, big: 210, bigY: 370, l1: 36, l2: 30, figs: 32, figY: 622, cardY: 660, cardEnd: 985, row: 56, rowSz: 30, foot: 1042, footSz: 26, stroke: 4, radius: 40 };
// fond, en-tête, mascotte sur la limite jaune / crème, chiffre principal ; renvoie le contexte et les mesures
export function poster(story, { title, sub, big, l1, l2, mascot = 'champion' }) {
  const L = layout(story), { W, H, P } = L;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = K.cream; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = K.yellow; ctx.fillRect(0, 0, W, L.yellow);
  logo(ctx, P, L.top, L.logo);
  const hx = P + L.logo + 24;
  put(ctx, title, hx, L.top + L.logo * 0.46, L.name, W - P - hx, K.ink, 850);
  put(ctx, sub, hx, L.top + L.logo * 0.96, L.small, W - P - hx, K.ink2, 600);
  let mx = W - P;
  const [M] = MASCOTS[mascot] || MASCOTS.base;
  if (M.naturalWidth) {
    const h = L.mascot, w = h * M.naturalWidth / M.naturalHeight;
    mx = W - P - w + 24;
    ctx.drawImage(M, mx, L.yellow - h, w, h);
  }
  const bw = mx - P - 30;
  put(ctx, big, P - 8, L.bigY, L.big, bw, K.ink, 900);
  put(ctx, l1, P, L.bigY + L.l1 * 1.75, L.l1, bw, K.ink, 800);
  if (l2) put(ctx, l2, P, L.bigY + L.l1 * 1.75 + L.l2 * 1.5, L.l2, bw, K.ink2, 650);
  return { c, ctx, L };
}
// chiffres en ligne(s) séparés par « · », coupés en lignes si besoin ; renvoie la ligne de base de la dernière
export function figuresLine(ctx, L, items, maxLines = 1) {
  const W = L.W - 2 * L.P, sep = { t: '  ·  ', w: 700, c: K.muted };
  const lines = [[]];
  for (const f of items) {
    const cand = [...lines.at(-1), ...(lines.at(-1).length ? [sep] : []), { t: f, w: 800, c: K.ink }];
    if (lines.at(-1).length && partsWidth(ctx, cand, L.figs) > W && lines.length < maxLines) lines.push([{ t: f, w: 800, c: K.ink }]);
    else lines[lines.length - 1] = cand;
  }
  let y = L.figY;
  lines.forEach((ln, i) => {
    let sz = L.figs; while (partsWidth(ctx, ln, sz) > W && sz > 16) sz--;
    drawParts(ctx, ln, L.P, y, sz);
    if (i < lines.length - 1) y += L.figs * 1.45;
  });
  return y;
}
// pied : le nom de l'app, sans filet
export function footer(ctx, L) {
  logo(ctx, L.P, L.foot - L.footSz * 1.25, L.footSz * 1.6);
  put(ctx, 'Life', L.P + L.footSz * 1.6 + 14, L.foot, L.footSz * 1.2, 200, K.ink, 900);
  put(ctx, 'Suivi nutrition & muscu', L.W - L.P, L.foot, L.footSz, 560, K.muted, 600, 'right');
}

// courbe du poids dans une carte : aire jaune, trait noir, dernier point jaune cerclé de noir
function chartCard(ctx, L, pts, y, labels) {
  const { W, P } = L, h = L.cardEnd - y;
  card(ctx, P, y, W - 2 * P, h, L.radius, L.stroke);
  const pad = L.W === L.H ? 40 : 56, lab = L.rowSz * 1.6;
  const x0 = P + pad, x1 = W - P - pad, y0 = y + pad + 20, y1 = y + h - pad - lab;
  let min = Math.min(...pts), max = Math.max(...pts);
  if (max - min < 0.5) { min -= 0.5; max += 0.5; }
  const px = i => x0 + (x1 - x0) * i / (pts.length - 1), py = v => y1 - (v - min) / (max - min) * (y1 - y0);
  ctx.beginPath(); pts.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)));
  ctx.lineTo(x1, y1); ctx.lineTo(x0, y1); ctx.closePath(); ctx.fillStyle = K.yellow; ctx.fill();
  ctx.beginPath(); pts.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)));
  ctx.strokeStyle = K.ink; ctx.lineWidth = L.stroke + 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
  ctx.fillStyle = K.ink; ctx.fillRect(x0, y1, x1 - x0, L.stroke - 1);
  const r = L.stroke * 3;
  ctx.beginPath(); ctx.arc(px(pts.length - 1), py(pts.at(-1)), r, 0, Math.PI * 2);
  ctx.fillStyle = K.yellow; ctx.fill(); ctx.lineWidth = L.stroke; ctx.strokeStyle = K.ink; ctx.stroke();
  put(ctx, labels[0], x0, y + h - pad, L.rowSz * 0.85, (x1 - x0) / 2 - 10, K.muted, 650);
  put(ctx, labels[1], x1, y + h - pad, L.rowSz * 0.85, (x1 - x0) / 2 - 10, K.ink, 800, 'right');
}
// liste « libellé … valeur » dans une carte (quand il n'y a pas de courbe)
function listCard(ctx, L, rows, y) {
  const { W, P } = L, pad = L.W === L.H ? 26 : 34, iw = W - 2 * P - 2 * pad;
  card(ctx, P, y, W - 2 * P, rows.length * L.row + 2 * pad, L.radius, L.stroke);
  rows.forEach(([v, l], i) => {
    const base = y + pad + i * L.row + L.row * 0.64;
    const vw = put(ctx, v, P + pad + iw, base, L.rowSz, iw * 0.45, K.ink, 850, 'right');
    put(ctx, l.replace(/^./, m => m.toUpperCase()), P + pad, base, L.rowSz, iw - vw - 24, K.ink, 650);
  });
}

function tiles(s) {
  const t = [];
  if (opt.showWaist && s.waist != null) t.push([`${sign(s.waist)} cm`, 'de tour de taille']);
  if (opt.showGym && s.weight) t.push([String(s.sessions), s.sessions > 1 ? 'séances' : 'séance']);
  if (opt.showGym && s.prs) t.push([String(s.prs), s.prs > 1 ? 'records' : 'record']);
  if (opt.showGym && s.vol >= 1000) t.push([`${f1(s.vol / 1000)} t`, 'soulevées']);
  t.push([`${s.logged}/${s.days}`, 'jours suivis']);
  return t;
}

function draw(s) {
  const story = opt.format === 'story';
  const per = opt.period === 'week' ? 'cette semaine' : opt.period === 'month' ? 'en 4 semaines' : `en ${Math.max(1, Math.round(s.days / 7))} semaine${s.days > 13 ? 's' : ''}`;
  const w = s.weight;
  const { c, ctx, L } = poster(story, {
    title: 'Ma progression',
    sub: `${longDate(s.start)} → ${longDate(s.end)}`,
    big: w ? `${sign(w.delta)} kg` : String(s.sessions),
    l1: w ? `${w.delta <= 0 ? 'perdus' : 'pris'} ${per}` : `${s.sessions > 1 ? 'séances' : 'séance'} de sport ${per}`,
    l2: w && opt.showWeight ? `de ${f1(w.from)} à ${f1(w.to)} kg` : null,
    mascot: w ? (w.delta <= 0 ? 'champion' : 'base') : 'champion',
  });
  const t = tiles(s);
  if (w && s.chart.length >= 2) {
    const y = figuresLine(ctx, L, t.map(([v, l]) => `${v} ${l}`), 2);
    const lab = opt.showWeight ? [`${f1(s.chart[0])} kg`, `${f1(s.chart.at(-1))} kg`] : [longDate(s.start), longDate(s.end)];
    chartCard(ctx, L, s.chart, y + (story ? 48 : 34), lab);
  } else {
    listCard(ctx, L, t.slice(0, Math.floor((L.cardEnd - L.figY + L.figs) / L.row) - 1), L.figY - L.figs);
  }
  footer(ctx, L);
  return c;
}

async function render() {
  await Promise.all([logoReady, MASCOTS.base[1], MASCOTS.champion[1]]);
  const c = draw(stats());
  imgBlob = await new Promise(r => c.toBlob(r, 'image/png'));
  if (imgUrl) URL.revokeObjectURL(imgUrl);
  imgUrl = URL.createObjectURL(imgBlob);
  const el = document.getElementById('share-img');
  if (el) { el.src = imgUrl; el.className = `share-img ${opt.format}`; }
}

// ---------- Fenêtre ----------
const seg = (k, list) => `<div class="seg">${list.map(([v, l]) => `<button class="${opt[k] === v ? 'on' : ''}" data-act="shOpt" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
const tog = (k, l) => `<button class="toggle ${opt[k] ? 'on' : ''}" data-act="shTog" data-k="${k}"><i></i>${l}</button>`;

function shareHtml() {
  return `${sheetHead('Partager ma progression', 'Image prête pour Instagram, WhatsApp…')}
    <div class="stack">
      <div class="share-preview"><img id="share-img" class="share-img ${opt.format}" alt="Aperçu de l'image" src="${imgUrl ? esc(imgUrl) : ''}"></div>
      ${seg('period', PERIODS)}
      ${seg('format', FORMATS)}
      <div class="share-toggles">
        ${tog('showWeight', 'Afficher mon poids (sinon seulement la variation)')}
        ${tog('showWaist', 'Tour de taille')}
        ${tog('showGym', 'Séances et records')}
      </div>
      <p class="muted small">L'image est créée sur ton téléphone. Rien n'est publié sans que tu le choisisses.</p>
    </div>
    <div class="sheet-actions">
      <button class="btn" data-act="shDownload">${icon('download')} Enregistrer</button>
      <button class="btn primary" data-act="shShare">${icon('upload')} Partager</button>
    </div>`;
}

Object.assign(actions, {
  shareProgress: async () => {
    openSheet(shareHtml, { onClose: () => { if (imgUrl) URL.revokeObjectURL(imgUrl); imgUrl = null; imgBlob = null; } });
    await render();
  },
  shOpt: async el => { opt[el.dataset.k] = el.dataset.v; refreshSheet(); await render(); },
  shTog: async el => { opt[el.dataset.k] = !opt[el.dataset.k]; refreshSheet(); await render(); },
  shDownload: () => {
    if (!imgUrl) return;
    const a = document.createElement('a');
    a.href = imgUrl; a.download = `ma-progression-${dk()}.png`;
    document.body.append(a); a.click(); a.remove();
  },
  shShare: async () => {
    if (!imgBlob) return;
    const file = new File([imgBlob], `ma-progression-${dk()}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Partage impossible, enregistre l’image'); }
    } else {
      actions.shDownload();
      toast('Image enregistrée : publie-la depuis ta galerie');
    }
  },
});
