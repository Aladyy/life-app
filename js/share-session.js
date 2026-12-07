// Image d'une séance à partager en story Instagram (même style que l'image de progression).
// Générée dans le téléphone, rien n'est envoyé au serveur.
import { state, sessionKcal } from './store.js';
import { icon } from './icons.js';
import { actions, esc, openSheet, refreshSheet, sheetHead, toast } from './ui.js';
import { C, logoReady, rr, text, fitText, logo } from './share.js';
import { exById, fmtSet, volume } from './views/gym.js';

const FORMATS = [['story', 'Story 9:16'], ['post', 'Post carré']];
let opt = { format: 'story', loads: true };
let cur = null, imgUrl = null, imgBlob = null;

const CHAMP = new Image();
const champReady = new Promise(r => { CHAMP.onload = CHAMP.onerror = r; CHAMP.src = 'assets/mascot-champion.png'; });
const f1 = n => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
const durTxt = min => min >= 60 ? `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.max(1, Math.round(min))} min`;
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

// meilleure série d'un exercice (charge estimée pour la muscu, reps/durée sinon)
const score = (ex, x) => ex.t === 'w' ? (+x.w || 0) * (1 + (+x.r || 0) / 30) : (+x.r || 0) * 1000 + (+x.w || 0);

function data(s) {
  const rows = s.items.map(it => {
    const ex = exById(it.exId);
    const work = it.sets.filter(x => x.type !== 'wu');
    const list = work.length ? work : it.sets;
    const best = list.reduce((b, x) => score(ex, x) > score(ex, b) ? x : b, list[0]);
    const n = list.length, pr = it.sets.some(x => x.pr);
    let detail;
    if (ex.t === 'cardio') detail = fmtSet(ex, { ...best, type: 'n' });
    else if (!opt.loads && (ex.t === 'w' || (ex.t === 'bw' && +best.w))) detail = plural(n, 'série', 'séries');
    else detail = `${plural(n, 'série', 'séries')} · ${ex.t === 'w' ? 'top ' : ''}${fmtSet(ex, { ...best, type: 'n' })}`;
    return { name: ex.n, detail, pr };
  }).filter(r => r.detail);
  const sets = s.items.reduce((n, it) => n + it.sets.filter(x => x.type !== 'wu').length, 0);
  const prs = s.items.reduce((n, it) => n + it.sets.filter(x => x.pr).length, 0);
  return {
    name: s.name || 'Séance', rows, sets, prs, vol: volume(s), kcal: sessionKcal(s),
    min: ((s.end || Date.now()) - s.start) / 6e4,
    date: new Date(s.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
  };
}

function draw(d) {
  const story = opt.format === 'story', W = 1080, H = story ? 1920 : 1080, P = 90;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, C.bg1); bg.addColorStop(1, C.bg2);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.7);
  glow.addColorStop(0, 'rgba(253,210,1,0.16)'); glow.addColorStop(1, 'rgba(253,210,1,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  // en-tête (story : on évite les ~250 px couverts par l'interface d'Instagram en haut et en bas)
  let y = story ? 250 : 90;
  logo(ctx, P, y, 84);
  fitText(ctx, d.name, P + 112, y + 38, 40, W - 2 * P - 112, C.text, 700);
  text(ctx, `${d.date.replace(/^./, m => m.toUpperCase())} · séance terminée`, P + 112, y + 80, 30, C.muted, 500);

  // mascotte championne dans un disque crème (le fond de l'app)
  const mr = story ? 170 : 115, mx = W - P - mr, my = story ? 520 : 300;
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fillStyle = C.text; ctx.fill();
  if (CHAMP.naturalWidth) {
    const h = mr * 1.6, w = h * CHAMP.naturalWidth / CHAMP.naturalHeight;
    ctx.save(); ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(CHAMP, mx - w / 2, my - h / 2 + mr * 0.08, w, h); ctx.restore();
  }

  // chiffre principal : tonnage si on affiche les charges, sinon séries
  const showVol = opt.loads && d.vol > 0;
  const big = showVol ? (d.vol >= 1000 ? `${f1(d.vol / 1000)} t` : `${Math.round(d.vol)} kg`) : String(d.sets);
  const label = showVol ? (d.vol >= 1000 ? 'soulevées' : 'soulevés') : (d.sets > 1 ? 'séries validées' : 'série validée');
  y += story ? 330 : 220;
  fitText(ctx, big, P - 6, y, story ? 200 : 140, W - 2 * P - 2 * mr - 40, C.accent, 800);
  y += story ? 76 : 56;
  text(ctx, label, P, y, story ? 46 : 36, C.muted, 500);

  // tuiles
  const tl = [[durTxt(d.min), 'durée'], showVol ? [String(d.sets), d.sets > 1 ? 'séries' : 'série'] : [String(d.rows.length), d.rows.length > 1 ? 'exercices' : 'exercice']];
  if (d.kcal) tl.push([`≈ ${d.kcal}`, 'kcal']);
  if (!story && d.prs) tl.push([String(d.prs), d.prs > 1 ? 'records' : 'record']);
  const gap = 24, tw = (W - 2 * P - gap * (tl.length - 1)) / tl.length, th = story ? 180 : 140;
  const ty = story ? 720 : 430;
  tl.forEach(([v, l], i) => {
    const cx = P + i * (tw + gap);
    rr(ctx, cx, ty, tw, th, 32); ctx.fillStyle = C.card; ctx.fill();
    const pad = story ? 32 : 24;
    fitText(ctx, v, cx + pad, ty + (story ? 98 : 76), story ? 66 : 50, tw - 2 * pad, C.text, 750);
    fitText(ctx, l, cx + pad, ty + (story ? 148 : 116), story ? 30 : 24, tw - 2 * pad, C.muted, 500);
  });
  let ly = ty + th + (story ? 30 : 24);

  // records : bandeau jaune
  if (story && d.prs) {
    rr(ctx, P, ly, W - 2 * P, 96, 48); ctx.fillStyle = C.accent; ctx.fill();
    text(ctx, `🏆 ${d.prs > 1 ? `${d.prs} nouveaux records` : 'Nouveau record'}`, W / 2, ly + 62, 40, '#0a0a0a', 800, 'center');
    ly += 96 + 30;
  }

  // exercices
  // les lignes rapetissent pour tout faire tenir (jusqu'à un minimum lisible), sinon « + N autres »
  const end = H - (story ? 340 : 130), pad = story ? 40 : 28, maxH = story ? 104 : 80, minH = story ? 74 : 60;
  const avail = end - ly - 2 * pad + 20;
  const room = Math.max(1, Math.floor(avail / minH));
  const rows = d.rows.length > room ? [...d.rows.slice(0, room - 1), { name: `+ ${d.rows.length - room + 1} autres exercices`, detail: '', more: true }] : d.rows;
  const rh = Math.min(maxH, Math.floor(avail / rows.length)), k = rh / maxH;
  const ch = rows.length * rh + 2 * pad - 20;
  rr(ctx, P, ly, W - 2 * P, ch, 36); ctx.fillStyle = C.card; ctx.fill();
  rows.forEach((r, i) => {
    const ry = ly + pad + i * rh;
    if (i) { ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(P + pad, ry - Math.round(rh * 0.1), W - 2 * P - 2 * pad, 2); }
    const iw = W - 2 * P - 2 * pad;
    const fs = n => Math.round(n * (0.4 + 0.6 * k));
    if (r.more) { text(ctx, r.name, P + pad, ry + rh * 0.42, fs(story ? 32 : 26), C.muted, 600); return; }
    fitText(ctx, r.name, P + pad, ry + rh * 0.4, fs(story ? 38 : 30), iw, C.text, 700);
    fitText(ctx, (r.pr ? '🏆 ' : '') + r.detail, P + pad, ry + rh * 0.77, fs(story ? 30 : 24), iw, r.pr ? C.accent : C.muted, r.pr ? 650 : 500);
  });

  // pied (identique à l'image de progression)
  const fy = H - (story ? 300 : 110);
  ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(P, fy); ctx.lineTo(W - P, fy); ctx.stroke();
  text(ctx, 'Suivi nutrition & muscu', P, fy + 65, 30, C.muted, 500);
  text(ctx, 'Life', W - P, fy + 65, 34, C.accent, 800, 'right');
  return c;
}

async function render() {
  await Promise.all([logoReady, champReady]);
  const c = draw(data(cur));
  imgBlob = await new Promise(r => c.toBlob(r, 'image/png'));
  if (imgUrl) URL.revokeObjectURL(imgUrl);
  imgUrl = URL.createObjectURL(imgBlob);
  const el = document.getElementById('share-img');
  if (el) { el.src = imgUrl; el.className = `share-img ${opt.format}`; }
}

const fileName = () => `seance-${new Date(cur.start).toISOString().slice(0, 10)}.png`;

function shareHtml() {
  return `${sheetHead('Partager ma séance', 'Image prête pour ta story Instagram')}
    <div class="stack">
      <div class="share-preview"><img id="share-img" class="share-img ${opt.format}" alt="Aperçu de l'image" src="${imgUrl ? esc(imgUrl) : ''}"></div>
      <div class="seg">${FORMATS.map(([v, l]) => `<button class="${opt.format === v ? 'on' : ''}" data-act="ssFormat" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="share-toggles"><button class="toggle ${opt.loads ? 'on' : ''}" data-act="ssLoads"><i></i>Afficher les charges (sinon seulement les séries)</button></div>
      <p class="muted small">Sur iPhone : Partager → Instagram → Story. Rien n'est publié sans que tu le choisisses.</p>
    </div>
    <div class="sheet-actions">
      <button class="btn" data-act="ssDownload">${icon('download')} Enregistrer</button>
      <button class="btn primary" data-act="ssShare">${icon('upload')} Partager</button>
    </div>`;
}

Object.assign(actions, {
  shareSession: async el => {
    cur = state.sessions.find(x => x.id === el.dataset.id);
    if (!cur) return;
    openSheet(shareHtml, { onClose: () => { if (imgUrl) URL.revokeObjectURL(imgUrl); imgUrl = null; imgBlob = null; } });
    await render();
  },
  ssFormat: async el => { opt.format = el.dataset.v; refreshSheet(); await render(); },
  ssLoads: async () => { opt.loads = !opt.loads; refreshSheet(); await render(); },
  ssDownload: () => {
    if (!imgUrl) return;
    const a = document.createElement('a');
    a.href = imgUrl; a.download = fileName();
    document.body.append(a); a.click(); a.remove();
  },
  ssShare: async () => {
    if (!imgBlob) return;
    const file = new File([imgBlob], fileName(), { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Partage impossible, enregistre l’image'); }
    } else {
      actions.ssDownload();
      toast('Image enregistrée : publie-la depuis ta galerie');
    }
  },
});
