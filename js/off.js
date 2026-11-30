// Open Food Facts : recherche, fiche produit, scanner de code-barres.
const SEARCH_FIELDS = 'code,product_name,product_name_fr,brands,serving_quantity,nutriscore_data,image_front_small_url,quantity';
const PRODUCT_FIELDS = 'code,product_name,product_name_fr,brands,nutriments,serving_quantity,image_front_small_url,quantity';

const cleanBrand = b => (Array.isArray(b) ? b[0] : String(b || '').split(',')[0] || '').replace(/^[a-z]{2}:/, '').trim();
const n = v => { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(x * 10) / 10 : 0; };

let ctrl = null;

// Résultats de recherche : nom, marque et kcal estimées (les macros complètes sont chargées au clic).
export async function searchOFF(q) {
  ctrl?.abort();
  ctrl = new AbortController();
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=30&langs=fr,en&fields=${SEARCH_FIELDS}`;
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
  }).filter(Boolean);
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
    img: p.image_front_small_url || null,
    per100: {
      kcal: Math.round(kcal), p: n(x.proteins_100g), c: n(x.carbohydrates_100g), f: n(x.fat_100g),
      fib: n(x.fiber_100g), sug: n(x.sugars_100g), sat: n(x['saturated-fat_100g']), salt: n(x.salt_100g),
    },
  };
}

// ---------- Scanner ----------
function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = rej;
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
          await loadScript('https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js');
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
