// Image d'une séance à partager en story Instagram (même style que l'image de progression).
// En grand : le record ou la progression par rapport à la dernière séance du même type.
// Générée dans le téléphone, rien n'est envoyé au serveur.
import { state, sessionKcal } from './store.js';
import { icon } from './icons.js';
import { actions, esc, norm, openSheet, refreshSheet, sheetHead, toast } from './ui.js';
import { logoReady, rr, logo } from './share.js';
import { exById, fmtSet, volume, absVolume, setScore, e1rm } from './views/gym.js';

const FORMATS = [['story', 'Story 9:16'], ['post', 'Post carré']];
let opt = { format: 'story', loads: true, rm: false };
let cur = null, imgUrl = null, imgBlob = null;

const CHAMP = new Image();
const champReady = new Promise(r => { CHAMP.onload = CHAMP.onerror = r; CHAMP.src = 'assets/mascot-champion.png'; });
const f1 = n => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
const nb = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR');
const durTxt = min => min >= 60 ? `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.max(1, Math.round(min))} min`;
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const tons = v => v >= 1000 ? `${f1(v / 1000)} t` : `${Math.round(v)} kg`;
const signed = (n, unit) => `${n > 0 ? '+' : '−'}${nb(Math.abs(n))}${unit}`;

const workSets = it => { const w = it.sets.filter(x => x.type !== 'wu'); return w.length ? w : it.sets; };
const topSet = (ex, it) => workSets(it).reduce((b, x) => setScore(ex, x) > setScore(ex, b) ? x : b, workSets(it)[0]);
const totalReps = s => s.items.reduce((n, it) => n + (['w', 'bw'].includes(exById(it.exId).t) ? workSets(it).reduce((m, x) => m + (+x.r || 0), 0) : 0), 0);
const before = s => state.sessions.filter(x => x !== s && x.id !== s.id && x.src !== 'sante' && x.start < s.start).sort((a, b) => b.start - a.start);

// dernière séance du même type : même routine, sinon même nom
function lastSame(s) {
  const n = norm(s.name || '');
  return before(s).find(x => s.routineId ? x.routineId === s.routineId : n && norm(x.name || '') === n) || null;
}

// évolution de la meilleure série depuis la dernière fois qu'on a fait l'exercice
function evolution(ex, it, s) {
  if (ex.t === 'cardio') return null;
  const prevS = before(s).find(x => x.items.some(i => i.exId === it.exId));
  if (!prevS) return { dir: 0, txt: 'nouveau', isNew: true };
  const a = topSet(ex, it), b = topSet(ex, prevS.items.find(i => i.exId === it.exId));
  const w = +a.w || 0, pw = +b.w || 0, r = +a.r || 0, pr = +b.r || 0;
  const d = setScore(ex, a) - setScore(ex, b), ref = setScore(ex, b) || 1;
  const dir = Math.abs(d) / ref < 0.005 ? 0 : Math.sign(d);
  const unit = ex.t === 'time' ? ' s' : r - pr === 1 || r - pr === -1 ? ' rep' : ' reps';
  // un seul écart, le plus parlant : la charge si elle a changé, sinon les reps (ou secondes)
  const txt = w !== pw && ex.t !== 'time' ? (opt.loads ? signed(w - pw, ' kg') : '') : r !== pr ? signed(r - pr, unit) : '';
  return { dir, txt };
}

function data(s) {
  const rows = s.items.map(it => {
    const ex = exById(it.exId), list = workSets(it), best = topSet(ex, it);
    const n = list.length, pr = it.sets.some(x => x.pr);
    let detail;
    if (ex.t === 'cardio') detail = fmtSet(ex, { ...best, type: 'n' });
    else if (!opt.loads && (ex.t === 'w' || (ex.t === 'bw' && +best.w))) detail = plural(n, 'série', 'séries');
    else {
      detail = fmtSet(ex, { ...best, type: 'n' });
      if (opt.rm && ex.t === 'w' && +best.r > 1) detail += ` · 1RM ${Math.round(e1rm(+best.w, +best.r))}`;
    }
    return { name: ex.n, detail, pr, evo: evolution(ex, it, s) };
  });

  // record : la meilleure série battue (la plus lourde en 1RM estimé)
  let record = null;
  for (const it of s.items) {
    const ex = exById(it.exId);
    for (const x of it.sets) if (x.pr) {
      const sc = ex.t === 'w' ? e1rm(+x.w, +x.r) : setScore(ex, x);
      if (!record || sc > record.sc) record = { sc, ex, set: x };
    }
  }

  // progression vs la dernière séance du même type : tonnage, sinon total de reps (poids du corps)
  const prev = lastSame(s);
  let prog = null;
  if (prev) {
    const v = volume(s), pv = volume(prev), r = totalReps(s), pr = totalReps(prev);
    if (v > 0 && pv > 0) prog = { pct: Math.round((v / pv - 1) * 100), from: tons(pv), to: tons(v) };
    else if (r > 0 && pr > 0) prog = { pct: Math.round((r / pr - 1) * 100), from: `${pr}`, to: `${r} reps` };
  }

  return {
    name: s.name || 'Séance', rows, record, prog, prs: s.items.reduce((n, it) => n + it.sets.filter(x => x.pr).length, 0),
    sets: s.items.reduce((n, it) => n + workSets(it).length, 0),
    vol: volume(s), abs: absVolume(s), kcal: sessionKcal(s),
    min: ((s.end || Date.now()) - s.start) / 6e4,
    date: new Date(s.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
  };
}

// ---------- Dessin, dans le style de l'app : aplat jaune, fond crème, contours noirs, ombres dures ----------
const K = { yellow: '#fdd201', cream: '#fffaeb', card: '#ffffff', ink: '#0a0a0a', ink2: 'rgba(10,10,10,0.62)', muted: '#6b6553' };
const FONT = 'ui-rounded, "SF Pro Rounded", Nunito, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
const setFont = (ctx, w, sz) => { ctx.font = `${w} ${sz}px ${FONT}`; };
// texte réduit jusqu'à tenir dans la largeur ; renvoie la largeur dessinée
function put(ctx, s, x, y, size, maxW, color, weight = 700, align = 'left') {
  let sz = size;
  setFont(ctx, weight, sz);
  while (ctx.measureText(s).width > maxW && sz > 14) setFont(ctx, weight, --sz);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}
// plusieurs morceaux sur une ligne (poids / couleurs différents), même taille
function partsWidth(ctx, parts, sz) { return parts.reduce((w, p) => { setFont(ctx, p.w, sz); return w + ctx.measureText(p.t).width; }, 0); }
function drawParts(ctx, parts, x, y, sz) {
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  for (const p of parts) { setFont(ctx, p.w, sz); ctx.fillStyle = p.c; ctx.fillText(p.t, x, y); x += ctx.measureText(p.t).width; }
}
// carte de l'app : fond blanc, contour noir, ombre décalée pleine
function card(ctx, x, y, w, h, r, stroke) {
  rr(ctx, x, y + stroke * 2, w, h, r); ctx.fillStyle = K.ink; ctx.fill();
  rr(ctx, x, y, w, h, r); ctx.fillStyle = K.card; ctx.fill();
  ctx.lineWidth = stroke; ctx.strokeStyle = K.ink; ctx.stroke();
}
// icône trophée de l'app (mêmes tracés que l'interface)
const TROPHY = [...icon('trophy').matchAll(/d="([^"]+)"/g)].map(m => new Path2D(m[1]));
function trophy(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24);
  ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = K.ink;
  TROPHY.forEach(p => ctx.stroke(p)); ctx.restore();
}
const arrow = d => d > 0 ? '▲' : d < 0 ? '▼' : '=';

function draw(d) {
  const story = opt.format === 'story', W = 1080, H = story ? 1920 : 1080, P = 90;
  // story : rien d'important dans les ~250 px du haut et du bas (interface d'Instagram)
  const L = story
    ? { top: 250, logo: 84, name: 44, small: 34, yellow: 1000, mascot: 440, big: 300, bigY: 650, l1: 44, l2: 36, figs: 36, figY: 1082, cardY: 1130, cardEnd: 1600, row: 66, rowSz: 36, foot: 1668, footSz: 30, stroke: 5, radius: 48 }
    : { top: 70, logo: 72, name: 40, small: 30, yellow: 560, mascot: 330, big: 210, bigY: 370, l1: 36, l2: 30, figs: 32, figY: 622, cardY: 660, cardEnd: 985, row: 56, rowSz: 30, foot: 1042, footSz: 26, stroke: 4, radius: 40 };
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = K.cream; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = K.yellow; ctx.fillRect(0, 0, W, L.yellow);

  // en-tête : logo, nom de la séance, date
  logo(ctx, P, L.top, L.logo);
  const hx = P + L.logo + 24;
  put(ctx, d.name, hx, L.top + L.logo * 0.46, L.name, W - P - hx, K.ink, 850);
  put(ctx, d.date.replace(/^./, m => m.toUpperCase()), hx, L.top + L.logo * 0.96, L.small, W - P - hx, K.ink2, 600);

  // mascotte championne debout sur la limite jaune / crème
  let mx = W - P;
  if (CHAMP.naturalWidth) {
    const h = L.mascot, w = h * CHAMP.naturalWidth / CHAMP.naturalHeight;
    mx = W - P - w + 24;
    ctx.drawImage(CHAMP, mx, L.yellow - h, w, h);
  }
  const bw = mx - P - 30;

  // en grand : le record, sinon la progression vs la dernière séance du même type
  let big, l1, l2 = null;
  const vs = `vs ton dernier ${d.name}`;
  if (d.record) {
    big = d.prs > 1 ? `${d.prs} records` : 'Record';
    const set = opt.loads || d.record.ex.t !== 'w' ? ` · ${fmtSet(d.record.ex, { ...d.record.set, type: 'n' })}` : '';
    l1 = d.record.ex.n + set;
    if (d.prog) l2 = `${d.prog.pct >= 0 ? '+' : '−'}${Math.abs(d.prog.pct)} % ${vs}`;
  } else if (d.prog) {
    big = `${d.prog.pct > 0 ? '+' : d.prog.pct < 0 ? '−' : '±'}${Math.abs(d.prog.pct)} %`;
    l1 = vs;
    if (opt.loads) l2 = `${d.prog.from} → ${d.prog.to}`;
  } else if (opt.loads && d.vol > 0) {
    big = tons(d.vol); l1 = d.vol >= 1000 ? 'soulevées' : 'soulevés'; l2 = 'Première séance de ce type';
  } else {
    big = String(d.sets); l1 = d.sets > 1 ? 'séries validées' : 'série validée';
  }
  put(ctx, big, P - 8, L.bigY, L.big, bw, K.ink, 900);
  put(ctx, l1, P, L.bigY + L.l1 * 1.75, L.l1, bw, K.ink, 800);
  if (l2) put(ctx, l2, P, L.bigY + L.l1 * 1.75 + L.l2 * 1.5, L.l2, bw, K.ink2, 650);

  // les chiffres de la séance, en une ligne
  const figs = [durTxt(d.min), plural(d.sets, 'série', 'séries')];
  if (d.kcal) figs.push(`≈ ${d.kcal} kcal`);
  if (opt.loads && d.vol > 0) figs.push(`${tons(d.vol)}${d.abs > 0 ? ' hors abdos' : ''}`);
  const fp = figs.flatMap((f, i) => i ? [{ t: '  ·  ', w: 700, c: K.muted }, { t: f, w: 800, c: K.ink }] : [{ t: f, w: 800, c: K.ink }]);
  let fsz = L.figs; while (partsWidth(ctx, fp, fsz) > W - 2 * P && fsz > 16) fsz--;
  drawParts(ctx, fp, P, L.figY, fsz);

  // la liste des exercices dans une carte de l'app
  const pad = story ? 34 : 26, iw = W - 2 * P - 2 * pad;
  const room = Math.max(1, Math.floor((L.cardEnd - L.cardY - 2 * pad) / L.row));
  // trop d'exercices : on garde ceux avec un record, puis les premiers, dans l'ordre de la séance
  let rows = d.rows;
  if (d.rows.length > room) {
    const keep = new Set(d.rows.filter(r => r.pr).slice(0, room - 1));
    for (const r of d.rows) if (keep.size < room - 1) keep.add(r);
    rows = [...d.rows.filter(r => keep.has(r)), { name: `+ ${d.rows.length - room + 1} autres exercices`, more: true }];
  }
  const ch = rows.length * L.row + 2 * pad;
  card(ctx, P, L.cardY, W - 2 * P, ch, L.radius, L.stroke);
  // colonne des évolutions alignée à droite, valeurs alignées juste avant
  const evoOf = r => r.evo ? (r.evo.isNew ? { t: 'nouveau', w: 700, c: r.pr ? K.ink : K.muted } : { t: `${arrow(r.evo.dir)}${r.evo.txt ? ' ' + r.evo.txt : ''}`, w: 850, c: K.ink }) : null;
  let rs = L.rowSz;
  const colW = () => Math.max(0, ...rows.filter(r => !r.more).map(r => { const e = evoOf(r); return e ? partsWidth(ctx, [e], rs) : 0; }));
  const valW = () => Math.max(0, ...rows.filter(r => !r.more).map(r => partsWidth(ctx, [{ t: r.detail, w: 650 }], rs)));
  // une seule taille pour toute la liste : la ligne la plus longue doit tenir
  const nameW = r => partsWidth(ctx, [{ t: r.name, w: 800 }], rs) + (r.pr ? rs + 12 : 0);
  const fits = () => rows.filter(r => !r.more).every(r => nameW(r) + 24 + valW() + 28 + colW() <= iw);
  while (!fits() && rs > Math.round(L.rowSz * 0.72)) rs--;
  const ew = colW(), gapE = ew ? 28 : 0;
  rows.forEach((r, i) => {
    const ry = L.cardY + pad + i * L.row, base = ry + L.row * 0.64;
    let x = P + pad;
    if (r.more) { put(ctx, r.name, x, base, L.rowSz, iw, K.muted, 700); return; }
    if (r.pr) {
      rr(ctx, P + pad * 0.45, ry + 4, W - 2 * P - pad * 0.9, L.row - 8, L.row / 2); ctx.fillStyle = K.yellow; ctx.fill();
      trophy(ctx, x, base - rs * 0.82, rs); x += rs + 12;
    }
    const e = evoOf(r), xr = P + pad + iw;
    if (e) drawParts(ctx, [e], xr - ew, base, rs);
    const vw = partsWidth(ctx, [{ t: r.detail, w: 650 }], rs);
    drawParts(ctx, [{ t: r.detail, w: 650, c: K.ink }], xr - ew - gapE - vw, base, rs);
    // nom à la taille de la liste, coupé avec « … » s'il ne tient vraiment pas
    let nm = r.name; const maxN = xr - ew - gapE - vw - 24 - x;
    setFont(ctx, 800, rs);
    while (ctx.measureText(nm).width > maxN && nm.length > 4) nm = nm.slice(0, -2).trimEnd() + '…';
    drawParts(ctx, [{ t: nm, w: 800, c: K.ink }], x, base, rs);
  });

  // pied : le nom de l'app, sans filet
  logo(ctx, P, L.foot - L.footSz * 1.25, L.footSz * 1.6);
  put(ctx, 'Life', P + L.footSz * 1.6 + 14, L.foot, L.footSz * 1.2, 200, K.ink, 900);
  put(ctx, 'Suivi nutrition & muscu', W - P, L.foot, L.footSz, 560, K.muted, 600, 'right');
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
const tog = (k, l) => `<button class="toggle ${opt[k] ? 'on' : ''}" data-act="ssTog" data-k="${k}"><i></i>${l}</button>`;

function shareHtml() {
  return `${sheetHead('Partager ma séance', 'Image prête pour ta story Instagram')}
    <div class="stack">
      <div class="share-preview"><img id="share-img" class="share-img ${opt.format}" alt="Aperçu de l'image" src="${imgUrl ? esc(imgUrl) : ''}"></div>
      <div class="seg">${FORMATS.map(([v, l]) => `<button class="${opt.format === v ? 'on' : ''}" data-act="ssFormat" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="share-toggles">
        ${tog('loads', 'Afficher les charges (sinon seulement séries et progression)')}
        ${opt.loads ? tog('rm', '1RM estimé sur chaque exercice (charge × (1 + reps / 30))') : ''}
      </div>
      <p class="muted small">Le gros chiffre compare avec ta dernière séance du même type. Sur iPhone : Partager → Instagram → Story.</p>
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
  ssTog: async el => { opt[el.dataset.k] = !opt[el.dataset.k]; refreshSheet(); await render(); },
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
