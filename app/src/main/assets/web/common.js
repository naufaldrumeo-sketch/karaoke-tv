'use strict';
const $ = (id) => document.getElementById(id);
const THEMES = [['beludru', 'Beludru'], ['zamrud', 'Zamrud'], ['samudra', 'Samudra'], ['kawung', 'Kawung'], ['gading', 'Gading']];

function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on') || k === 'disabled' || k === 'hidden') n[k] = v;
    else if (v != null) n.setAttribute(k, v);
  }
  n.append(...kids.filter((x) => x != null));
  return n;
}

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* penyimpanan mati: lanjut tanpa menyimpan */ } }
};

async function api(path, headers, body) {
  let r;
  try {
    r = await fetch(path, { method: body == null ? 'GET' : 'POST', headers, body });
  } catch (e) {
    throw new Error('putus');
  }
  const j = await r.json().catch(() => ({ error: 'putus' }));
  if (!r.ok) throw new Error(j.error);
  return j;
}

const REASONS = {
  nokey: 'API key YouTube belum diisi.',
  badkey: 'API key YouTube ditolak. Periksa lagi, lalu simpan ulang.',
  quota: 'Jatah pencarian YouTube hari ini habis. Lagu masih bisa ditambah dengan menempel link YouTube.',
  offline: 'TV tidak tersambung ke internet.',
  putus: 'Tidak bisa menghubungi TV. Pastikan HP dan TV di WiFi yang sama.',
  busy: 'TV sedang sibuk. Coba lagi.',
  full: 'Sudah ada 8 HP tersambung. Keluarkan satu dulu.',
  tv: 'TV tidak menjawab. Pastikan Karaoke TV terbuka di TV.'
};
const reason = (e) => REASONS[e.message] || 'YouTube tidak bisa dihubungi. Coba lagi.';

const decode = (raw) => new DOMParser().parseFromString(raw, 'text/html').documentElement.textContent.trim();

/** "DEWA 19 - KANGEN (Karaoke HD)" menjadi "DEWA 19 - KANGEN" */
function cleanTitle(raw) {
  const text = decode(raw);
  const noise = /karaoke|instrumental|tanpa vo[ck]al|no vocal|minus one|lirik|lyrics?|original key|\bh[dq]\b/i;
  const out = text
    .replace(/[([{【][^)\]}】]*[)\]}】]/g, (m) => (noise.test(m) ? ' ' : m))
    .replace(/\b(karaoke( version| versi)?|tanpa vo[ck]al|no vocal|minus one|lirik|lyrics?|h[dq])\b/gi, ' ')
    .replace(/\s+/g, ' ').replace(/^[\s\-–|:•,.]+|[\s\-–|:•,.]+$/g, '').replace(/\s([-–|])(\s[-–|])+/g, ' $1');
  return (out.length > 1 ? out : text).slice(0, 90);
}

const parseSearch = (j) => (j.items || []).filter((i) => i.id && i.id.videoId).map((i) => ({
  id: i.id.videoId, title: cleanTitle(i.snippet.title), sub: decode(i.snippet.channelTitle)
}));

/** Menunggu alamat jaringan terkumpul, supaya cukup sekali bertukar pesan. */
const gathered = (pc, ms) => new Promise((ok) => {
  if (pc.iceGatheringState === 'complete') return ok();
  setTimeout(ok, ms);
  pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && ok());
});
