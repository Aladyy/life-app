// Image d'une séance à partager en story Instagram (même style que l'image de progression).
// En grand : le record ou la progression par rapport à la dernière séance du même type.
// Générée dans le téléphone, rien n'est envoyé au serveur.
import { state, sessionKcal } from './store.js';
import { icon } from './icons.js';
import { actions, esc, norm, openSheet, refreshSheet, sheetHead, toast } from './ui.js';
import { C, logoReady, rr, text, fitText, logo } from './share.js';
import { exById, fmtSet, volume, absVolume, setScore, e1rm } from './views/gym.js';

const FORMATS = [['story', 'Story 9:16'], ['post', 'Post carré']];
let opt = { format: 'story', loads: true, rm: false };
let cur = null, imgUrl = null, imgBlob = null;

const CHAMP = new Image();
const champReady = new Promise(r => { CHAMP.onload = CHAMP.onerror = r; CHAMP.src = 'assets/mascot-champion.png'; });
const UP = '#7ee08a', DOWN = '#ff8f7f';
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
  const parts = [];
  if (w !== pw && opt.loads && ex.t !== 'time') parts.push(signed(w - pw, ' kg'));
  if (r !== pr) parts.push(signed(r - pr, unit));
  return { dir, txt: parts.join(' / ') };
}

function data(s) {
  const rows = s.items.map(it => {
    const ex = exById(it.exId), list = workSets(it), best = topSet(ex, it);
    const n = list.length, pr = it.sets.some(x => x.pr);
    let detail;
    if (ex.t === 'cardio') detail = fmtSet(ex, { ...best, type: 'n' });
    else if (!opt.loads && (ex.t === 'w' || (ex.t === 'bw' && +best.w))) detail = plural(n, 'série', 'séries');
    else {
      detail = `${plural(n, 'série', 'séries')} · ${ex.t === 'w' ? 'top ' : ''}${fmtSet(ex, { ...best, type: 'n' })}`;
      if (opt.rm && ex.t === 'w' && +best.r > 1) detail += ` · 1RM ≈ ${Math.round(e1rm(+best.w, +best.r))} kg`;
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

// texte en plusieurs couleurs sur une ligne, réduit pour tenir dans la largeur
function segs(ctx, parts, x, y, size, maxW) {
  let sz = size;
  const width = () => parts.reduce((w, p) => { ctx.font = `${p.weight || 500} ${sz}px ${FONT()}`; return w + ctx.measureText(p.t).width; }, 0);
  while (width() > maxW && sz > 16) sz -= 1;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  for (const p of parts) { ctx.font = `${p.weight || 500} ${sz}px ${FONT()}`; ctx.fillStyle = p.c; ctx.fillText(p.t, x, y); x += ctx.measureText(p.t).width; }
}
const FONT = () => '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, system-ui, sans-serif';
const arrow = d => d > 0 ? '▲' : d < 0 ? '▼' : '=';
const dirColor = d => d > 0 ? UP : d < 0 ? DOWN : C.muted;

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
  const mr = story ? 160 : 110, mx = W - P - mr, my = story ? 520 : 290;
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fillStyle = C.text; ctx.fill();
  if (CHAMP.naturalWidth) {
    const h = mr * 1.6, w = h * CHAMP.naturalWidth / CHAMP.naturalHeight;
    ctx.save(); ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(CHAMP, mx - w / 2, my - h / 2 + mr * 0.08, w, h); ctx.restore();
  }

  // chiffre principal : record > progression vs la dernière séance du même type > tonnage / séries
  const bw = W - 2 * P - 2 * mr - 40;
  const progLine = p => `vs ton dernier ${d.name}`;
  let big, l1, l2, bigColor = C.accent, pill = null;
  if (d.record) {
    big = d.prs > 1 ? `${d.prs} records` : 'Record';
    l1 = d.record.ex.n;
    l2 = opt.loads || d.record.ex.t !== 'w' ? fmtSet(d.record.ex, { ...d.record.set, type: 'n' }) : 'nouvelle meilleure série';
    if (d.prog) pill = { t: `${d.prog.pct >= 0 ? '▲ +' : '▼ −'}${Math.abs(d.prog.pct)} % ${progLine()}`, up: d.prog.pct >= 0 };
  } else if (d.prog) {
    big = `${d.prog.pct > 0 ? '+' : d.prog.pct < 0 ? '−' : '±'}${Math.abs(d.prog.pct)} %`;
    if (d.prog.pct < 0) bigColor = C.text;
    l1 = progLine();
    l2 = opt.loads ? `${d.prog.from} → ${d.prog.to}` : null;
  } else if (opt.loads && d.vol > 0) {
    big = tons(d.vol); l1 = d.vol >= 1000 ? 'soulevées' : 'soulevés'; l2 = 'première séance de ce type';
  } else {
    big = String(d.sets); l1 = d.sets > 1 ? 'séries validées' : 'série validée'; l2 = null;
  }
  y += story ? 310 : 200;
  fitText(ctx, big, P - 6, y, story ? 190 : 130, bw, bigColor, 800);
  y += story ? 70 : 52;
  fitText(ctx, l1, P, y, story ? 44 : 34, bw, C.text, 650);
  if (l2) { y += story ? 52 : 40; fitText(ctx, l2, P, y, story ? 36 : 28, bw, C.muted, 500); }

  // petits chiffres : durée, séries, kcal, tonnage (hors abdos)
  const tl = [[durTxt(d.min), 'durée'], [String(d.sets), d.sets > 1 ? 'séries' : 'série']];
  if (d.kcal) tl.push([`≈ ${d.kcal}`, 'kcal']);
  if (opt.loads && d.vol > 0) tl.push([tons(d.vol), d.abs > 0 ? 'hors abdos' : 'tonnage']);
  const gap = story ? 20 : 18, tw = (W - 2 * P - gap * (tl.length - 1)) / tl.length, th = story ? 170 : 130;
  const ty = Math.max(y + (story ? 50 : 34), story ? 740 : 430);
  tl.forEach(([v, l], i) => {
    const cx = P + i * (tw + gap);
    rr(ctx, cx, ty, tw, th, 30); ctx.fillStyle = C.card; ctx.fill();
    const pad = story ? 28 : 20;
    fitText(ctx, v, cx + pad, ty + (story ? 92 : 70), story ? 60 : 46, tw - 2 * pad, C.text, 750);
    fitText(ctx, l, cx + pad, ty + (story ? 140 : 108), story ? 28 : 22, tw - 2 * pad, C.muted, 500);
  });
  let ly = ty + th + (story ? 28 : 22);

  // bandeau : la progression quand le record est en grand
  if (story && pill) {
    rr(ctx, P, ly, W - 2 * P, 88, 44); ctx.fillStyle = pill.up ? C.accent : C.card; ctx.fill();
    ctx.font = `800 36px ${FONT()}`;
    fitText(ctx, pill.t, P + 40, ly + 57, 36, W - 2 * P - 80, pill.up ? '#0a0a0a' : C.text, 800);
    ly += 88 + 28;
  }

  // exercices : les lignes rapetissent pour tout faire tenir, sinon « + N autres »
  const end = H - (story ? 340 : 130), pad = story ? 40 : 28, maxH = story ? 104 : 80, minH = story ? 74 : 60;
  const avail = end - ly - 2 * pad + 20;
  const room = Math.max(1, Math.floor(avail / minH));
  const rows = d.rows.length > room ? [...d.rows.slice(0, room - 1), { name: `+ ${d.rows.length - room + 1} autres exercices`, more: true }] : d.rows;
  const rh = Math.min(maxH, Math.floor(avail / rows.length)), k = rh / maxH;
  const ch = rows.length * rh + 2 * pad - 20;
  rr(ctx, P, ly, W - 2 * P, ch, 36); ctx.fillStyle = C.card; ctx.fill();
  const iw = W - 2 * P - 2 * pad, fs = n => Math.round(n * (0.4 + 0.6 * k));
  rows.forEach((r, i) => {
    const ry = ly + pad + i * rh;
    if (i) { ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(P + pad, ry - Math.round(rh * 0.1), iw, 2); }
    if (r.more) { text(ctx, r.name, P + pad, ry + rh * 0.42, fs(story ? 32 : 26), C.muted, 600); return; }
    fitText(ctx, r.name, P + pad, ry + rh * 0.4, fs(story ? 38 : 30), iw, C.text, 700);
    const parts = [{ t: (r.pr ? '🏆 ' : '') + r.detail, c: r.pr ? C.accent : C.muted, weight: r.pr ? 650 : 500 }];
    if (r.evo) parts.push(r.evo.isNew
      ? { t: '  ·  nouveau', c: C.muted, weight: 600 }
      : { t: `  ${arrow(r.evo.dir)}${r.evo.txt ? ' ' + r.evo.txt : ''}`, c: dirColor(r.evo.dir), weight: 700 });
    segs(ctx, parts, P + pad, ry + rh * 0.77, fs(story ? 30 : 24), iw);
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
