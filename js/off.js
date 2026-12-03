// Open Food Facts : recherche, fiche produit, scanner de code-barres.
const SEARCH_FIELDS = 'code,product_name,product_name_fr,brands,serving_quantity,nutriscore_data,image_front_small_url,quantity';
const PRODUCT_FIELDS = 'code,product_name,product_name_fr,brands,nutriments,serving_quantity,serving_size,image_front_small_url,quantity,product_quantity_unit';

// Boisson ? (contenance en ml / cl / L) -> on affiche des ml (1 ml compté comme 1 g)
const isLiquid = p => p.product_quantity_unit === 'ml' || /\d\s*(ml|cl|l)\b/i.test(String(p.quantity || '')) || /\d\s*(ml|cl)\b/i.test(String(p.serving_size || ''));
// « 1 pot (125 g) » -> « pot » ; « 8,3 g (1 biscuit) » -> « biscuit » ; « 1 canette (33 cl) » -> « canette » ; sinon « portion »
function portionLabel(serving) {
  const s = String(serving || '');
  const m = s.match(/^\s*1\s+([a-zà-ÿœ' -]{2,25}?)\s*(\(|$)/i) || s.match(/\(\s*1\s+([a-zà-ÿœ' -]{2,25}?)\s*\)/i);
  return m && !/^(g|gr|ml|cl|l|portion)$/i.test(m[1].trim()) ? m[1].trim().toLowerCase() : 'portion';
}

// Contenance d'un paquet : « 100 g » -> 100 ; « 2 x 100 g » -> 100 (un paquet du lot) ; « 1,5 L » -> 1500
function packSize(quantity) {
  const s = String(quantity || '').replace(',', '.').toLowerCase();
  const m = s.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|g|ml|cl|l)\b/) || s.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|cl|l)\b/);
  if (!m) return null;
  const [val, unit] = m.length === 4 ? [+m[2], m[3]] : [+m[1], m[2]];
  const v = val * ({ kg: 1000, l: 1000, cl: 10 }[unit] || 1);
  return v > 0 && v <= 5000 ? Math.round(v) : null;
}

const cleanBrand = b => (Array.isArray(b) ? b[0] : String(b || '').split(',')[0] || '').replace(/^[a-z]{2}:/, '').trim();
const n = v => { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(x * 10) / 10 : 0; };
// valeur optionnelle : null si l'étiquette ne la donne pas (pour ne pas compter 0 g de fibres à tort)
const nOpt = v => { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(x * 100) / 100 : null; };

let ctrl = null;

// Résultats de recherche : nom, marque et kcal estimées (les macros complètes sont chargées au clic).
// Enseignes françaises : « skyr lidl » cherche les skyrs vendus chez Lidl (toutes marques : Milbona, Envia…),
// car le nom du magasin n'est souvent pas la marque (Leclerc = Marque Repère, Intermarché = Pâturages…).
const STORES = [
  [/(?<=\s)lidl(?=\s)/, ['Lidl']],
  [/(?<=\s)(e\.?\s?)?leclerc(?=\s)/, ['E.Leclerc', 'Leclerc', 'E. Leclerc']],
  [/(?<=\s)intermarch[eé](?=\s)/, ['Intermarché', 'Intermarche', 'INTERMARCHE FRANCE']],
  [/(?<=\s)carrefour( market| city| express)?(?=\s)/, ['Carrefour', 'Carrefour Market', 'Carrefour City']],
  [/(?<=\s)auchan(?=\s)/, ['Auchan']],
  [/(?<=\s)(super ?u|hyper ?u|magasins? u|syst[eè]me u)(?=\s)/, ['Magasins U', 'Super U', 'Hyper U', 'Système U']],
  [/(?<=\s)aldi(?=\s)/, ['Aldi', 'ALDI']],
  [/(?<=\s)netto(?=\s)/, ['Netto']],
  [/(?<=\s)casino(?=\s)/, ['Casino', 'Géant Casino']],
  [/(?<=\s)monoprix(?=\s)/, ['Monoprix']],
  [/(?<=\s)franprix(?=\s)/, ['Franprix']],
  [/(?<=\s)picard(?=\s)/, ['Picard']],
  [/(?<=\s)grand frais(?=\s)/, ['Grand Frais']],
  [/(?<=\s)biocoop(?=\s)/, ['Biocoop']],
];
const escQ = v => `"${v.replace(/"/g, '')}"`;
export function storeQuery(q) {
  let text = ' ' + q.toLowerCase() + ' ', names = null;
  for (const [re, list] of STORES) if (re.test(text)) { names = list; text = text.replace(re, ' '); break; }
  text = text.replace(/\s+/g, ' ').trim();
  if (!names || !text) return { q, store: null };
  return { q: `${text} (${names.map(n => `stores:${escQ(n)}`).join(' OR ')})`, store: names[0] };
}

export async function searchOFF(q) {
  ctrl?.abort();
  ctrl = new AbortController();
  const sq = storeQuery(q);
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(sq.q)}&page_size=30&langs=fr,en&fields=${SEARCH_FIELDS}`;
  const r = await fetch(url, { signal: ctrl.signal });
  if (!r.ok) throw new Error('search ' + r.status);
  const j = await r.json();
  return (j.hits || []).map(h => {
    const name = h.product_name_fr || h.product_name;
    if (!name || !h.code) return null;
    const kj = h.nutriscore_data?.components?.negative?.find(c => c.id === 'energy')?.value;
    return {
      id: 'off:' + h.code, code: h.code, name, brand: cleanBrand(h.brands),
      kcalHint: kj != null ? Math.round(kj / 4.184) : null,
      img: h.image_front_small_url || null, partial: true,
    };
  }).filter(Boolean)
    // les produits dont on connaît les calories d'abord (souvent mieux renseignés)
    .sort((a, b) => (a.kcalHint == null) - (b.kcalHint == null));
}

export async function fetchProduct(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${PRODUCT_FIELDS}`);
  if (!r.ok) return null;
  const j = await r.json();
  if (j.status !== 1 || !j.product) return null;
  const p = j.product, x = p.nutriments || {};
  let kcal = x['energy-kcal_100g'];
  if (kcal == null && x['energy_100g'] != null) kcal = x['energy_100g'] / 4.184;
  if (kcal == null) return { missing: true, name: p.product_name_fr || p.product_name || 'Produit', code };
  return {
    id: 'off:' + p.code, code: p.code,
    name: p.product_name_fr || p.product_name || 'Produit sans nom',
    brand: cleanBrand(p.brands),
    serving: n(p.serving_quantity) || null,
    portion: n(p.serving_quantity) ? portionLabel(p.serving_size) : null,
    unit: isLiquid(p) ? 'ml' : 'g',
    pack: packSize(p.quantity),
    img: p.image_front_small_url || null,
    per100: {
      kcal: Math.round(kcal), p: n(x.proteins_100g), c: n(x.carbohydrates_100g), f: n(x.fat_100g),
      fib: nOpt(x.fiber_100g), sug: nOpt(x.sugars_100g), sat: nOpt(x['saturated-fat_100g']), salt: nOpt(x.salt_100g ?? (x.sodium_100g != null ? x.sodium_100g * 2.5 : null)),
    },
  };
}

// ---------- Scanner ----------
// Bibliothèque de scan pour iPhone, vérifiée par empreinte (SRI) : si le fichier distant
// était modifié, le navigateur refuserait de l'exécuter.
const ZXING_URL = 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js';
const ZXING_SRI = 'sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB';

function loadScript(src, integrity) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = rej;
    if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
    document.head.append(s);
  });
}

export function scanBarcode() {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'scanner';
    ov.innerHTML = `<video playsinline muted autoplay></video><div class="scan-frame"></div><p class="scan-msg">Vise le code-barres</p>
      <div class="scan-bar"><form><input class="input" inputmode="numeric" placeholder="Ou tape le code-barres"><button class="btn primary">OK</button></form>
      <button class="btn" type="button" data-x>Fermer</button></div>`;
    document.body.append(ov);
    const video = ov.querySelector('video'), msg = ov.querySelector('.scan-msg');
    let stream = null, reader = null, stopped = false;

    const finish = code => {
      if (stopped) return;
      stopped = true;
      stream?.getTracks().forEach(t => t.stop());
      try { reader?.reset(); } catch {}
      ov.remove();
      resolve(code);
    };
    ov.querySelector('[data-x]').onclick = () => finish(null);
    ov.querySelector('form').onsubmit = e => { e.preventDefault(); const v = ov.querySelector('input').value.trim(); if (v) finish(v); };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
        let native = false;
        if ('BarcodeDetector' in window) {
          try { native = (await BarcodeDetector.getSupportedFormats()).includes('ean_13'); } catch {}
        }
        if (native) {
          const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          if (stopped) return stream.getTracks().forEach(t => t.stop());
          video.srcObject = stream;
          await video.play();
          const loop = async () => {
            if (stopped) return;
            try { const r = await det.detect(video); if (r[0]) return finish(r[0].rawValue); } catch {}
            setTimeout(loop, 180);
          };
          loop();
        } else {
          await loadScript(ZXING_URL, ZXING_SRI);
          if (stopped) return;
          reader = new window.ZXing.BrowserMultiFormatReader();
          await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video, res => { if (res) finish(res.getText()); });
        }
      } catch (e) {
        console.warn(e);
        msg.textContent = 'Caméra indisponible : tape le code-barres ci-dessous.';
      }
    })();
  });
}
