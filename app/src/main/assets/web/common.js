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

const ICONS = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 6v12M15.5 6v12" stroke-width="3.4"/>',
  skip: '<path d="M6 6v12l9-6z" fill="currentColor"/><path d="M18 6v12" stroke-width="2.6"/>',
  again: '<path d="M5.5 12a6.5 6.5 0 1 0 2.2-4.9M8 3.5v4h4" stroke-width="2"/>',
  stop: '<path d="M7 7h10v10H7z" fill="currentColor"/>',
  invite: '<circle cx="10" cy="8.5" r="3.5" stroke-width="2"/><path d="M4 19c.6-3.6 2.9-5.5 6-5.5 1.6 0 2.9.5 4 1.4M18 13v6M15 16h6" stroke-width="2"/>',
  full: '<path d="M5 9.5V5h4.5M14.5 5H19v4.5M19 14.5V19h-4.5M9.5 19H5v-4.5" stroke-width="2"/>',
  find: '<circle cx="10.5" cy="10.5" r="5.5" stroke-width="2"/><path d="M15 15l4.5 4.5" stroke-width="2"/>'
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}

/** Menulis teks satu baris; kalau lebih lebar dari kotaknya, teksnya berjalan. */
function runText(box, text, cls = '') {
  if (box.dataset.t === text) return box;
  box.dataset.t = text;
  const s = el('span', { class: cls }, text);
  box.replaceChildren(s);
  requestAnimationFrame(() => {
    if (!box.clientWidth) { delete box.dataset.t; return; } // sedang tersembunyi: hitung lagi nanti
    const d = s.offsetWidth - box.clientWidth;
    if (d <= 2) return;
    s.style.setProperty('--d', -d - 6 + 'px');
    s.style.animationDuration = 2.5 + d / 70 + 's';
    s.classList.add('jalan');
  });
  return box;
}

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* penyimpanan mati: lanjut tanpa menyimpan */ } }
};

async function api(path, headers, body, ms = 20000) {
  let r;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
  try {
    r = await fetch(path, { method: body == null ? 'GET' : 'POST', headers, body, signal: stop.signal });
  } catch (e) {
    throw new Error('putus');
  } finally {
    clearTimeout(timer);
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

/** Judul asli menyebut karaoke? Kata itu dibuang dari judul, jadi ditampilkan sebagai label. */
const isKaraoke = (raw) => /karaoke|instrumental|minus one|tanpa vo[ck]al|no vocal/i.test(raw);
const toSong = (id, title, channel) => ({ id, title: cleanTitle(title), sub: decode(channel), ok: isKaraoke(title) });
const parseSearch = (j) => (j.items || []).filter((i) => i.id && i.id.videoId)
  .map((i) => toSong(i.id.videoId, i.snippet.title, i.snippet.channelTitle));
const thumb = (id, size = 'mqdefault') => el('img', { class: 'th', src: `https://i.ytimg.com/vi/${id}/${size}.jpg`, alt: '', onerror: (e) => { e.target.style.visibility = 'hidden'; } });
const tag = (s) => el('span', { class: s.ok ? 'tag' : 'tag ragu' }, s.ok ? 'Karaoke' : 'Belum tentu karaoke');

/** Menunggu alamat jaringan terkumpul, supaya cukup sekali bertukar pesan. */
const gathered = (pc, ms) => new Promise((ok) => {
  if (pc.iceGatheringState === 'complete') return ok();
  setTimeout(ok, ms);
  pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && ok());
});
