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

// ---------- Dessin ----------
const C = { bg1: '#0b0d10', bg2: '#141a12', text: '#f2f5f0', muted: '#9aa3a0', accent: '#a3e635', card: 'rgba(255,255,255,0.06)', line: 'rgba(255,255,255,0.10)' };
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, system-ui, sans-serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(ctx, s, x, y, size, color, weight = 600, align = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}
// réduit la police jusqu'à ce que le texte tienne dans la largeur disponible
function fitText(ctx, s, x, y, size, maxW, color, weight = 700) {
  let sz = size;
  do { ctx.font = `${weight} ${sz}px ${FONT}`; sz -= 2; } while (ctx.measureText(s).width > maxW && sz > 20);
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y);
}
function logo(ctx, x, y, s) {
  rr(ctx, x, y, s, s, s * 0.22); ctx.fillStyle = '#1a1f16'; ctx.fill();
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 512, s / 512);
  ctx.beginPath(); ctx.moveTo(96, 268); ctx.lineTo(172, 268); ctx.lineTo(212, 176); ctx.lineTo(276, 356); ctx.lineTo(320, 236); ctx.lineTo(346, 268); ctx.lineTo(416, 268);
  ctx.strokeStyle = C.accent; ctx.lineWidth = 40; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
}
function chartLine(ctx, pts, x, y, w, h) {
  if (pts.length < 2) return;
  let min = Math.min(...pts), max = Math.max(...pts);
  if (max - min < 0.5) { min -= 0.5; max += 0.5; }
  const px = i => x + w * i / (pts.length - 1), py = v => y + h - (v - min) / (max - min) * h;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(163,230,53,0.35)'); g.addColorStop(1, 'rgba(163,230,53,0)');
  ctx.beginPath(); pts.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)));
  ctx.lineTo(px(pts.length - 1), y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  ctx.beginPath(); pts.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)));
  ctx.strokeStyle = C.accent; ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(px(pts.length - 1), py(pts.at(-1)), 14, 0, Math.PI * 2); ctx.fillStyle = C.accent; ctx.fill();
}

function tiles(s) {
  const t = [];
  if (opt.showWaist && s.waist != null) t.push([`${sign(s.waist)} cm`, 'tour de taille']);
  if (opt.showGym) t.push([String(s.sessions), s.sessions > 1 ? 'séances' : 'séance']);
  if (opt.showGym && s.prs) t.push([String(s.prs), s.prs > 1 ? 'records battus' : 'record battu']);
  if (opt.showGym && s.vol >= 1000) t.push([`${f1(s.vol / 1000)} t`, 'soulevées']);
  t.push([`${s.logged}/${s.days}`, 'jours suivis']);
  return t.slice(0, 4);
}

function draw(s) {
  const story = opt.format === 'story', W = 1080, H = story ? 1920 : 1080, P = 90;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  // fond
  const bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, C.bg1); bg.addColorStop(1, C.bg2);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.7);
  glow.addColorStop(0, 'rgba(163,230,53,0.18)'); glow.addColorStop(1, 'rgba(163,230,53,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  // en-tête
  // story : on évite les zones couvertes par l'interface d'Instagram (~250 px en haut et en bas)
  let y = story ? 250 : 90;
  logo(ctx, P, y, 84);
  text(ctx, 'Ma progression', P + 112, y + 38, 40, C.text, 700);
  const per = opt.period === 'week' ? 'cette semaine' : opt.period === 'month' ? 'sur 4 semaines' : `sur ${Math.max(1, Math.round(s.days / 7))} semaine${s.days > 13 ? 's' : ''}`;
  text(ctx, `${longDate(s.start)} → ${longDate(s.end)} · ${per}`, P + 112, y + 80, 30, C.muted, 500);

  // chiffre principal
  y += story ? 300 : 230;
  if (s.weight) {
    const big = `${sign(s.weight.delta)} kg`;
    text(ctx, big, P - 6, y, story ? 220 : 170, s.weight.delta <= 0 ? C.accent : C.text, 800);
    y += story ? 80 : 64;
    text(ctx, opt.showWeight ? `de ${f1(s.weight.from)} à ${f1(s.weight.to)} kg` : (s.weight.delta <= 0 ? 'perdus' : 'pris'), P, y, story ? 46 : 38, C.muted, 500);
  } else {
    text(ctx, `${s.sessions}`, P - 6, y, story ? 220 : 170, C.accent, 800);
    y += story ? 80 : 64;
    text(ctx, s.sessions > 1 ? 'séances de sport' : 'séance de sport', P, y, story ? 46 : 38, C.muted, 500);
  }

  // courbe
  if (s.weight && s.chart.length >= 2) {
    const ch = story ? 380 : 210, cy = y + (story ? 80 : 50);
    rr(ctx, P, cy, W - 2 * P, ch, 36); ctx.fillStyle = C.card; ctx.fill();
    chartLine(ctx, s.chart, P + 50, cy + 60, W - 2 * P - 100, ch - 120);
    y = cy + ch;
  }

  // tuiles
  const tl = tiles(s), cols = story ? 2 : 4, gap = 24;
  const tw = (W - 2 * P - gap * (cols - 1)) / cols, th = story ? 210 : 170;
  let ty = y + (story ? 70 : 50);
  tl.forEach(([v, l], i) => {
    const cx = P + (i % cols) * (tw + gap), cy = ty + Math.floor(i / cols) * (th + gap);
    rr(ctx, cx, cy, tw, th, 32); ctx.fillStyle = C.card; ctx.fill();
    const pad = story ? 36 : 24;
    fitText(ctx, v, cx + pad, cy + (story ? 110 : 90), story ? 76 : 54, tw - 2 * pad, C.text, 750);
    fitText(ctx, l, cx + pad, cy + (story ? 162 : 135), story ? 32 : 26, tw - 2 * pad, C.muted, 500);
  });

  // pied
  const fy = H - (story ? 300 : 110);
  ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(P, fy); ctx.lineTo(W - P, fy); ctx.stroke();
  text(ctx, 'Suivi nutrition & muscu', P, fy + 65, 30, C.muted, 500);
  text(ctx, 'Life', W - P, fy + 65, 34, C.accent, 800, 'right');
  return c;
}

async function render() {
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
