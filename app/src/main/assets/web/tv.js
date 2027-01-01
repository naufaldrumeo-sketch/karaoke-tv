'use strict';
const TV = { 'X-TV': '1' };
const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const MAX_PEERS = 8;
const S = { now: null, queue: [], playing: false, theme: store.get('theme', 'beludru'), music: store.get('music', 60), subtitle: store.get('subtitle', 'mati'), lamp: { model: 'teater', gerak: 'acak', laju: 'sedang', ...store.get('lampu', {}) }, wave: store.get('wave', 'garis') };
const cari = { open: false, q: '', zone: 'keys', x: 0, y: 0, i: 0, list: [], note: '' };
const peers = new Map();
const menu = { open: false, i: 0 };
let info = null, release = null, seq = 0, progress = 0;

// ---------- layar ----------
// Ukuran diambil dari kotak yang menempel di layar: innerWidth di WebView TV bisa ikut melebar mengikuti isi
function fit() {
  const { clientWidth: w, clientHeight: h } = $('layar'), k = Math.min(w / 1920, h / 1080);
  if (k > 0) $('stage').style.transform = `translate(${(w - 1920 * k) / 2}px,${(h - 1080 * k) / 2}px) scale(${k})`;
}
new ResizeObserver(fit).observe($('layar'));
fit();

let toastTimer;
function toast(text, ms = 4000) {
  if (S.full) return; // pesan penting tetap sampai ke HP
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms);
}

function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  const box = document.createElement('div');
  box.innerHTML = `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="Kode QR untuk masuk"><path d="${d}"/></svg>`;
  return box.firstChild;
}

const singerVar = (c) => `var(--s${c})`;

function render() {
  document.documentElement.dataset.theme = S.theme;
  drawLamps();
  if (!S.now) S.full = false;
  $('stage').className = cari.open ? (S.now ? 'cari' : 'cari idle') : !S.now ? 'idle' : S.full ? 'penuh' : '';
  $('idle').hidden = cari.open || !!S.now;
  $('main').hidden = cari.open || !S.now;
  $('cari').hidden = !cari.open;

  const people = [...peers.values()].filter((p) => p.ready).concat(ext.on ? [ext] : []);
  $('siap').textContent = S.queue.length ? `${S.queue.length} lagu di antrean. Tekan panah atas untuk memutar, OK untuk cari lagu.` : people.length ? 'Ketuk di sini atau tekan OK untuk cari lagu. Sudah bergabung:' : 'Belum ada HP yang bergabung. Ketuk di sini atau tekan OK untuk cari lagu.';
  $('names').replaceChildren(...people.map((p) => el('span', { style: 'color:' + singerVar(p.color) }, p.name)));

  if (S.now) {
    const t = S.now.title;
    const size = 1392 / (t.length * 0.54);
    $('jt').style.fontSize = Math.max(92, Math.min(120, size)) + 'px';
    runText($('jt'), t, 'sweep');
    $('ja').textContent = S.now.sub || '';
    const n = S.queue[0];
    if (n) runText(nextTitle, n.title);
    $('next').replaceChildren(...(n ? [
      el('div', { class: 'mut clip' }, 'Berikutnya, ', el('span', { style: n.color == null ? 'color:var(--ink)' : 'color:' + singerVar(n.color) }, n.by)),
      el('div', { class: 'isi' }, thumb(n.id), nextTitle)
    ] : [el('div', { class: 'mut' }, 'Antrean kosong')]));
  }
  renderMenu();
  $('v-txt').textContent = 'Musik ' + S.music;
  $('singers').className = people.length > 3 ? 'rapat' : '';
  $('singers').replaceChildren(...people.map((p) => el('div', null, el('div', { class: 'serif n clip', style: 'color:' + singerVar(p.color) }, p.name), p.strip ? p.canvas : null)));
  if (cari.open) renderCari();
  broadcast();
}

// ---------- lampu di sekeliling video: lapisan dasar redup + lapisan yang menyala ----------
const NEON = ['#ff2bd6', '#22d3ee'], WARNA = ['#ff5a5a', '#ffd23f', '#4ade80', '#60a5fa'];
let lampKey;
function drawLamps() {
  const { model, gerak, laju } = S.lamp, box = $('lampu');
  Object.assign(box.dataset, { model, gerak, laju });
  if (lampKey === model + gerak) return;
  lampKey = model + gerak;
  const W = 1392, H = 783, J = 28, at = [];
  const line = (n, x0, y0, x1, y1, side) => { for (let i = 0; i < n; i++) at.push([x0 + (x1 - x0) * (i + 0.5) / n, y0 + (y1 - y0) * (i + 0.5) / n, side]); };
  line(26, -J, -J, W + J, -J, 0); line(15, W + J, -J, W + J, H + J, 1);
  line(26, W + J, H + J, -J, H + J, 0); line(15, -J, H + J, -J, -J, 1);
  const layers = [[], [], [], []];
  at.forEach(([x, y, side], i) => {
    const color = model === 'neon' ? `color:${NEON[side]};width:${side ? 8 : 57}px;height:${side ? 57 : 8}px;margin:${side ? '-28px -4px' : '-4px -28px'}`
      : model === 'warna' ? 'color:' + WARNA[i % 4] : '';
    const dot = `<i style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;${color}"></i>`;
    layers[0].push(dot);
    layers[1 + (gerak === 'jalan' ? i % 3 : gerak === 'ganti' ? i % 2 : Math.floor(Math.random() * 3))].push(dot);
  });
  box.innerHTML = layers.map((l) => `<div>${l.join('')}</div>`).join('');
}

const nextTitle = el('div', { class: 'serif t run' });
/** Teks bawaan YouTube: modulnya dilepas atau dimuat lagi. */
function subtitle() {
  if (!playerReady) return;
  if (S.subtitle === 'nyala') player.loadModule('captions');
  else player.unloadModule('captions');
}
// ---------- menu pemutar ----------
const MENU = [
  ['pause', 'Jeda', () => togglePlay()],
  ['skip', 'Lewati', () => next()],
  ['again', 'Ulangi', () => again()],
  ['stop', 'Stop', () => stop()],
  ['full', 'Layar penuh', () => setFull(true)],
  ['find', 'Cari lagu', () => openSearch()],
  ['invite', 'Tambah orang', () => invite(true)]
];
/** Video memenuhi layar, tanpa apa pun di atasnya. */
function setFull(on) {
  S.full = !!(on && S.now);
  if (S.full) {
    cari.open = menu.open = false;
    invite(false);
    $('toast').hidden = true;
  }
  render();
}

let inviteTimer;
function invite(on) {
  $('ajak').hidden = !on;
  clearTimeout(inviteTimer);
  if (on) inviteTimer = setTimeout(() => invite(false), 90000);
  broadcast();
}

let menuTimer;
function renderMenu() {
  if (!S.now) menu.open = false;
  $('menu').hidden = !menu.open;
  $('judul').style.visibility = menu.open ? 'hidden' : '';
  if (!menu.open) return;
  $('menu').replaceChildren(...MENU.map(([ic, name], i) => {
    const paused = i === 0 && !S.playing;
    return el('div', { class: i === menu.i ? 'f' : '', onclick: () => { menu.i = i; tvKey('ok'); } }, icon(paused ? 'play' : ic), paused ? (S.stopped ? 'Putar' : 'Lanjutkan') : name);
  }));
}
function menuKey(k) {
  if (k === 'left') menu.i = (menu.i + MENU.length - 1) % MENU.length;
  if (k === 'right') menu.i = (menu.i + 1) % MENU.length;
  if (k === 'back') menu.open = false;
  if (k === 'ok') {
    MENU[menu.i][2]();
    if (menu.i > 0) menu.open = false;
  }
}
function openSearch() {
  Object.assign(cari, { open: true, q: '', zone: 'keys', x: 0, y: 0, i: 0, list: [], note: '' });
}

function renderCari() {
  $('q').firstChild.textContent = cari.q || '\u00a0';
  const f = (x, y) => (cari.zone === 'keys' && cari.x === x && cari.y === y ? 'f' : '');
  const wide = (x) => cari.zone === 'keys' && cari.y === 6 && Math.floor(cari.x / 2) === x;
  $('keys').replaceChildren(
    ...[...KEYS].map((k, i) => el('div', { class: f(i % 6, Math.floor(i / 6)), onclick: () => tapKey(i % 6, Math.floor(i / 6)) }, k)),
    ...['Spasi', 'Hapus', 'Cari'].map((k, i) => el('div', { class: 'w' + (i === 2 ? ' go' : '') + (wide(i) ? ' f' : ''), onclick: () => tapKey(i * 2, 6) }, k)));
  $('ket').textContent = cari.note || (cari.list.length ? 'Versi karaoke di YouTube' : 'Hasil pencarian muncul di sini');
  const from = Math.max(0, Math.min(cari.i - 2, cari.list.length - 5));
  $('hasil').replaceChildren(...cari.list.slice(from, from + 5).map((s, k) => {
    const on = cari.zone === 'list' && from + k === cari.i;
    const queued = S.queue.some((q) => q.id === s.id) || (S.now && S.now.id === s.id);
    return el('div', { class: on ? 'f' : '', onclick: () => { Object.assign(cari, { zone: 'list', i: from + k }); tvKey('ok'); } },
      thumb(s.id),
      el('div', { class: 'l' }, on ? runText(el('div', { class: 'serif t run' }), s.title) : el('div', { class: 'serif t clip' }, s.title), el('div', { class: 's clip' }, tag(s), s.sub)),
      queued ? el('div', { class: 'o' }, 'Dipilih') : on ? el('div', { class: 'o' }, 'OK untuk pilih') : null);
  }));
  $('sedang').replaceChildren(...(S.now ? [el('div', { class: 'mut' }, 'Sedang diputar'), runText(el('div', { class: 'serif t run' }), S.now.title)] : []));
}

// ---------- pemutar YouTube ----------
let player = null, playerReady = false, watchdog;
function loadApi() {
  if (window.YT && YT.Player) return Promise.resolve();
  return loadApi.job ||= new Promise((ok, no) => {
    window.onYouTubeIframeAPIReady = ok;
    document.head.append(el('script', { src: 'https://www.youtube.com/iframe_api', onerror: () => { loadApi.job = null; no(new Error('offline')); } }));
  });
}

async function play(song) {
  S.now = song;
  S.playing = true;
  S.stopped = false;
  setProgress(0);
  render();
  clearTimeout(watchdog);
  watchdog = setTimeout(() => S.now === song && !progress && tell('Video belum mulai. Periksa internet TV, atau tekan Lewati.'), 15000);
  try {
    await loadApi();
  } catch (e) {
    return tell(REASONS.offline);
  }
  if (S.now !== song) return;
  if (!player) {
    player = new YT.Player('yt', {
      width: '100%', height: '100%', videoId: song.id,
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: () => { playerReady = true; player.setVolume(S.music); if (S.now) player.loadVideoById(S.now.id); },
        onStateChange: ({ data }) => {
          if (data === YT.PlayerState.PLAYING) subtitle();
          if (data === YT.PlayerState.ENDED) next();
          if (data === YT.PlayerState.PLAYING || data === YT.PlayerState.PAUSED) {
            const on = data === YT.PlayerState.PLAYING;
            if (on) S.stopped = false;
            if (on !== S.playing) { S.playing = on; renderMenu(); broadcast(); }
          }
        },
        onError: () => { if (S.now) { tell(`“${S.now.title}” tidak bisa diputar di sini. Coba versi lain.`); next(); } }
      }
    });
  } else if (playerReady) {
    player.loadVideoById(song.id);
  }
}

function next() {
  const song = S.queue.shift();
  if (song) play(song); else home();
}

/** Lagu berhenti dan kembali ke awal lagu, tetapi tetap di layar bernyanyi. */
function stop() {
  if (!S.now) return;
  S.playing = false;
  S.stopped = true;
  clearTimeout(watchdog);
  if (playerReady) { player.pauseVideo(); player.seekTo(0, true); }
  setProgress(0);
  render();
}

/** Kembali ke layar awal. Antrean tetap ada dan bisa diputar lagi. */
function home() {
  S.now = null;
  S.playing = false;
  clearTimeout(watchdog);
  if (playerReady) player.stopVideo();
  render();
}

function addSong(s, by, color, cid) {
  if (!/^[\w-]{11}$/.test(s.id) || S.queue.length >= 100) return;
  const song = { qid: ++seq, id: s.id, title: String(s.title).slice(0, 90), sub: String(s.sub || '').slice(0, 60), by, color, cid };
  if (S.now && !S.stopped) { S.queue.push(song); render(); } else play(song);
}

function again() {
  if (!playerReady || !S.now) return;
  player.seekTo(0, true);
  player.playVideo();
}

function togglePlay() {
  if (!S.now) { if (S.queue.length) next(); return; }
  if (!playerReady) return;
  if (S.playing) player.pauseVideo(); else player.playVideo();
}

function setProgress(p) {
  progress = p;
  $('jt').style.setProperty('--p', p + '%');
}
setInterval(() => {
  if (!playerReady || !S.now || !player.getDuration) return;
  const d = player.getDuration();
  if (d > 0) setProgress(Math.min(100, (player.getCurrentTime() / d) * 100));
}, 250);

// ---------- HP ----------
const send = (p, m) => { if (p.dc && p.dc.readyState === 'open') p.dc.send(JSON.stringify(m)); };
const tell = (text) => { toast(text, 6000); peers.forEach((p) => send(p, { t: 'msg', text })); };
function broadcast() {
  const m = { t: 'state', now: S.now, queue: S.queue, playing: S.playing, stopped: S.stopped, full: S.full, invite: !$('ajak').hidden, theme: S.theme, windows: !!(info && info.windows), subtitle: S.subtitle, ext: info && info.windows ? { ...S.ext, on: ext.on, list: ext.list, error: ext.error } : null, lamp: S.lamp, wave: S.wave, music: S.music, p: progress, update: !!release, version: info ? info.version : 0, direct: !info || info.direct };
  peers.forEach((p) => send(p, m));
}

function drop(p) {
  if (peers.get(p.cid) === p) peers.delete(p.cid);
  clearTimeout(p.bye);
  p.strip && p.strip.close();
  p.audio && (p.audio.srcObject = null);
  p.pc.close();
  render();
}

async function join({ id, req }) {
  const answer = (o) => api('/api/answer?id=' + id, TV, JSON.stringify(o));
  let r;
  try { r = JSON.parse(req); } catch (e) { return answer({ error: 'tv' }); }
  const cid = String(r.cid).slice(0, 40), old = peers.get(cid);
  if (old) {
    if (r.tab !== old.tab) {
      // Tab lain dari HP yang sama. Yang menyambung sendiri (atau halaman versi lama, tanpa tanda tab) tidak
      // boleh merebut; hanya orang yang menekan Nyalakan mic yang boleh pindah tab.
      const alive = old.dc && old.dc.readyState === 'open' && old.pc.connectionState === 'connected';
      if (alive && (r.auto || !r.tab)) return answer({ error: 'ganti' });
      send(old, { t: 'ganti' });
    }
    drop(old);
  }
  if (peers.size >= MAX_PEERS) return answer({ error: 'full' });

  const pc = new RTCPeerConnection();
  const p = { cid, pc, tab: r.tab, name: 'Tamu', color: 0, fx: {}, canvas: el('canvas', { width: 344, height: 110 }), hist: new Array(36).fill(0) };
  setPerson(p, r);
  peers.set(cid, p);
  pc.ontrack = ({ streams, track, receiver }) => {
    if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 0;
    else if ('playoutDelayHint' in receiver) receiver.playoutDelayHint = 0;
    const stream = streams[0] || new MediaStream([track]);
    // Chromium baru mengalirkan suara WebRTC ke Web Audio kalau juga terpasang di elemen audio
    p.audio = el('audio', { muted: '' });
    p.audio.muted = true;
    p.audio.srcObject = stream;
    p.audio.play().catch(() => {});
    p.strip = Mixer.strip(stream);
    applyFx(p);
    if (p.ready) render();
    Mixer.ctx.resume();
  };
  pc.ondatachannel = ({ channel }) => {
    p.dc = channel;
    channel.onopen = () => { p.ready = true; render(); };
    channel.onmessage = ({ data }) => { try { command(p, JSON.parse(data)); } catch (e) { console.warn(e); } };
    if (channel.readyState === 'open') channel.onopen();
  };
  pc.onconnectionstatechange = () => {
    clearTimeout(p.bye);
    if (pc.connectionState === 'failed') drop(p);
    if (pc.connectionState === 'disconnected') p.bye = setTimeout(() => drop(p), 5000);
  };
  setTimeout(() => { if (!p.ready && peers.get(cid) === p) drop(p); }, 20000);

  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: r.sdp });
    const a = await pc.createAnswer();
    // Opus mono, paket pendek 10 ms, bitrate cukup untuk vokal
    a.sdp = a.sdp.replace(/(a=fmtp:111 [^\r\n]*)/, '$1;stereo=0;maxaveragebitrate=96000;usedtx=0\r\na=ptime:10');
    await pc.setLocalDescription(a);
    await gathered(pc, 1000);
    await answer({ sdp: pc.localDescription.sdp });
  } catch (e) {
    console.warn(e);
    drop(p);
    answer({ error: 'tv' }).catch(() => {});
  }
}

/** Efek dikerjakan mesin suara Android kalau HP memakai jalur cepat; jalur browser dibisukan. */
function applyFx(p) {
  if (p.strip) p.strip.fx(p.native ? { ...p.fx, volume: 0 } : p.fx);
  if (!p.native) return;
  const f = p.fx, d = { volume: 75, echo: 0, delay: 0, gema: 0, bass: 50, treble: 50, kuat: 0, cepat: 0 };
  const v = [f.preset || 'Asli', ...Object.keys(d).map((k) => Number(f[k] ?? d[k]) || 0)];
  api('/api/fx?id=' + p.cid, TV, v.join(',')).catch(() => {});
}

function setPerson(p, m) {
  p.name = String(m.name || 'Tamu').trim().slice(0, 12) || 'Tamu';
  p.color = [0, 1, 2, 3].includes(m.color) ? m.color : 0;
  if (m.fx) p.fx = m.fx;
}

function command(p, m) {
  switch (m.t) {
    case 'fx': p.fx = m.fx; applyFx(p); break;
    case 'native': p.native = !!m.on && info.native; applyFx(p); break;
    case 'add': addSong(m.song, p.name, p.color, p.cid); break;
    case 'del': S.queue = S.queue.filter((s) => s.qid !== m.qid); render(); break;
    case 'now':
    case 'first': {
      const s = S.queue.find((q) => q.qid === m.qid);
      if (!s) break;
      S.queue = S.queue.filter((q) => q !== s);
      if (m.t === 'now') play(s); else { S.queue.unshift(s); render(); }
      break;
    }
    case 'play': togglePlay(); break;
    case 'again': again(); break;
    case 'full': setFull(m.on); break;
    case 'stop': if (S.now) stop(); break;
    case 'skip': if (S.now) next(); break;
    case 'update': install(); break;
    case 'direct':
      if (info) info.direct = !!m.on;
      api('/api/direct', TV, m.on ? '1' : '0').catch(() => {});
      broadcast();
      break;
    case 'theme': setTheme(m.theme); break;
    case 'invite': if (S.now) { if (m.on) setFull(false); invite(!!m.on); } break;
    case 'lamp': if (m.k in S.lamp) { S.lamp[m.k] = String(m.v); store.set('lampu', S.lamp); render(); } break;
    case 'ext': for (const [k, v] of Object.entries(m.set || {})) if (k in S.ext) S.ext[k] = v; store.set('ext', S.ext); setExt(); break;
    case 'subtitle': S.subtitle = m.v === 'nyala' ? 'nyala' : 'mati'; store.set('subtitle', S.subtitle); subtitle(); render(); break;
    case 'wave': S.wave = String(m.v); store.set('wave', S.wave); render(); break;
    case 'music':
      setMusic(m.v | 0);
      break;
    case 'bye': drop(p); break;
  }
}

let musicTimer;
function setMusic(v) {
  S.music = Math.min(100, Math.max(0, v));
  store.set('music', S.music);
  if (playerReady) player.setVolume(S.music);
  clearTimeout(musicTimer);
  musicTimer = setTimeout(broadcast, 150);
}

function setTheme(id) {
  if (!THEMES.some((t) => t[0] === id)) return;
  S.theme = id;
  store.set('theme', id);
  render();
}

// mic/receiver yang dicolok ke laptop: tampil seperti satu peserta
const ext = { cid: 'laptop', name: 'Mic laptop', color: 2, native: true, strip: true, on: false, list: [], error: '', level: 0, hist: new Array(36).fill(0), canvas: el('canvas', { width: 344, height: 110 }) };
S.ext = { dev: '', preset: 'Asli', volume: 75, echo: 0, gema: 0, bass: 50, treble: 50, ...store.get('ext', {}) };
async function setExt() {
  const x = S.ext;
  try {
    const r = await api('/api/ext', TV, JSON.stringify({ dev: x.dev, fx: [x.preset, x.volume, x.echo, 35, x.gema, x.bass, x.treble] }));
    Object.assign(ext, { on: !!r.dev, list: r.list, error: r.error });
  } catch (e) { ext.error = 'Mic laptop belum bisa diatur, coba lagi.'; }
  render();
}

// gelombang suara penyanyi: hist berisi level 0..1, lebar kanvas 344
const WAVES = {
  garis: (g, h, H) => h.forEach((v, i) => { const t = Math.max(4, v * H); g.fillRect(i * 9.6, (H - t) / 2, 3, t); }),
  balok: (g, h, H) => h.slice(-16).forEach((v, i) => { for (let n = 0; n <= v * (H - 6) / 9; n++) g.fillRect(i * 21.6, H - 6 - n * 9, 16, 6); }),
  gelombang: (g, h, H) => {
    const x = (i) => i * 344 / (h.length - 1);
    g.beginPath();
    h.forEach((v, i) => g.lineTo(x(i), H / 2 - Math.max(2, v * H / 2)));
    for (let i = h.length - 1; i >= 0; i--) g.lineTo(x(i), H / 2 + Math.max(2, h[i] * H / 2));
    g.fill();
  },
  titik: (g, h, H) => h.forEach((v, i) => { if (i % 2) return; g.beginPath(); g.arc(i * 9.6 + 5, H / 2, 3 + v * Math.min(H / 2 - 3, 8), 0, 7); g.fill(); })
};
let ink = {};
function waves() {
  if ($('main').hidden) return;
  if (ink.theme !== S.theme) {
    const css = getComputedStyle(document.documentElement);
    ink = { theme: S.theme, c: [0, 1, 2, 3].map((i) => css.getPropertyValue('--s' + i)) };
  }
  [...peers.values(), ...(ext.on ? [ext] : [])].forEach((p) => {
    p.hist.shift();
    p.hist.push(p.native ? p.level || 0 : p.strip ? p.strip.level() : 0);
    const g = p.canvas.getContext('2d'), H = p.canvas.height;
    g.clearRect(0, 0, 344, H);
    g.fillStyle = ink.c[p.color];
    WAVES[S.wave in WAVES ? S.wave : 'garis'](g, p.hist, H);
  });
}
setInterval(waves, 50);
let mics = { out: 0, mics: {} };
(async function meter() {
  if (ext.on || [...peers.values()].some((p) => p.native)) {
    try {
      mics = await api('/api/mics', TV);
      [...peers.values(), ext].forEach((p) => { const m = mics.mics[p.cid]; p.level = m ? Math.min(1, m[0] * 1.3) : 0; if (m) p.diag = `, jaringan putus ${m[2]}, dengung ${m[3]}`; if (m) p.fill = p.fill ? p.fill * 0.9 + m[1] * 0.1 : m[1]; });
    } catch (e) { /* dicoba lagi */ }
  }
  setTimeout(meter, 100);
})();

// perkiraan delay suara, dikirim ke HP masing-masing
setInterval(async () => {
  for (const p of peers.values()) {
    if (!p.ready) continue;
    let rtt = 0, buf = 0;
    (await p.pc.getStats()).forEach((s) => {
      if (s.type === 'candidate-pair' && s.nominated && s.currentRoundTripTime) rtt = s.currentRoundTripTime * 1000;
      if (s.type === 'inbound-rtp' && s.jitterBufferEmittedCount) {
        const o = p.jb || [0, 0];
        p.jb = [s.jitterBufferDelay, s.jitterBufferEmittedCount];
        if (p.jb[1] > o[1]) buf = ((p.jb[0] - o[0]) / (p.jb[1] - o[1])) * 1000;
      }
    });
    send(p, { t: 'lat', p: progress, d: p.native ? [rtt / 2, (p.fill || 0) + 20, mics.out].map(Math.round) : p.strip ? [rtt / 2, buf + 30, Mixer.latency()].map(Math.round) : null, fast: !!p.native, o: p.native ? mics.info + (p.diag || '') : '' });
  }
}, 2000);

// ---------- remote ----------
async function doSearch() {
  const q = cari.q.trim();
  if (!q) return;
  cari.note = 'Mencari…';
  cari.list = [];
  render();
  try {
    const list = parseSearch(await api('/api/search?q=' + encodeURIComponent(q), TV));
    if (cari.q.trim() !== q) return;
    cari.list = list;
    cari.note = list.length ? '' : 'Tidak ada hasil. Coba kata lain.';
    if (list.length) { cari.zone = 'list'; cari.i = 0; }
  } catch (e) {
    cari.note = e.message === 'nokey' ? 'API key YouTube belum diisi. Isi lewat Cari lagu di HP.' : reason(e);
  }
  render();
}

const tapKey = (x, y) => { Object.assign(cari, { zone: 'keys', x, y }); tvKey('ok'); };
function searchKey(k) {
  const c = cari;
  if (k === 'back') { c.open = false; return; }
  if (c.zone === 'list') {
    if (k === 'up') c.i = Math.max(0, c.i - 1);
    if (k === 'down') c.i = Math.min(c.list.length - 1, c.i + 1);
    if (k === 'left') c.zone = 'keys';
    if (k === 'ok') {
      const s = c.list[c.i];
      if (!S.queue.some((q) => q.id === s.id)) { toast(S.now && !S.stopped ? 'Masuk antrean' : 'Diputar sekarang', 2000); addSong(s, 'TV', null); }
    }
    return;
  }
  if (k === 'up') c.y = Math.max(0, c.y - 1);
  if (k === 'down') c.y = Math.min(6, c.y + 1);
  if (k === 'left') c.x = Math.max(0, c.y === 6 ? (Math.floor(c.x / 2) - 1) * 2 : c.x - 1);
  if (k === 'right') {
    const last = c.y === 6 ? c.x >= 4 : c.x === 5;
    if (last) { if (c.list.length) c.zone = 'list'; } else c.x = c.y === 6 ? (Math.floor(c.x / 2) + 1) * 2 : c.x + 1;
  }
  if (k === 'ok') {
    if (c.y < 6) c.q = (c.q + KEYS[c.y * 6 + c.x]).slice(0, 40);
    else if (c.x < 2) c.q = c.q && !c.q.endsWith(' ') ? c.q + ' ' : c.q;
    else if (c.x < 4) c.q = c.q.slice(0, -1);
    else doSearch();
  }
}

let backAt = 0;
window.tvKey = (k) => {
  Mixer.ctx.resume();
  if (k === 'play') { togglePlay(); return ''; }
  if (k === 'next') { if (S.now) next(); return ''; }
  if (cari.open) { searchKey(k); render(); return ''; }
  if (S.full) {
    if (k === 'up' || k === 'down') setMusic(S.music + (k === 'up' ? 5 : -5));
    if (k === 'back' || k === 'ok') setFull(false);
    if (k !== 'ok') return '';
  }
  if (!$('ajak').hidden && (k === 'back' || k === 'ok')) { invite(false); return ''; }
  if (S.now && (k === 'ok' || menu.open)) {
    clearTimeout(menuTimer);
    menuTimer = setTimeout(() => { menu.open = false; renderMenu(); }, 8000);
    if (!menu.open) Object.assign(menu, { open: true, i: 0 });
    else if (k !== 'up' && k !== 'down') menuKey(k);
    if (k !== 'up' && k !== 'down') { render(); return ''; }
  } else if (k === 'ok') openSearch();
  if (k === 'up' && !S.now && S.queue.length) next();
  if (k === 'left' || k === 'right') {
    const i = THEMES.findIndex((t) => t[0] === S.theme), t = THEMES[(i + (k === 'left' ? THEMES.length - 1 : 1)) % THEMES.length];
    setTheme(t[0]);
    toast('Tema ' + t[1], 1800);
  }
  else if (S.now && (k === 'up' || k === 'down')) {
    setMusic(S.music + (k === 'up' ? 5 : -5));
    toast('Volume musik ' + S.music, 1500);
  }
  if (k === 'down' && !S.now) install();
  if (k === 'back') {
    if (S.now && S.stopped) { home(); return ''; }
    if (!S.now || Date.now() - backAt < 3000) return 'exit';
    backAt = Date.now();
    toast('Tekan Kembali sekali lagi untuk keluar', 3000);
  }
  render();
  return '';
};
addEventListener('keydown', (e) => {
  const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back' }[e.key];
  if (k) { e.preventDefault(); tvKey(k); }
});

// laptop tanpa remote: bisa diklik
$('h-menu').onclick = () => tvKey('ok');
$('v-min').onclick = () => { setMusic(S.music - 5); render(); };
$('v-plus').onclick = () => { setMusic(S.music + 5); render(); };
$('ajak').onclick = () => invite(false);

// layar sentuh (tablet)
$('siap').onclick = () => tvKey(S.queue.length ? 'up' : 'ok');
$('tutup').onclick = () => tvKey('back');

// ---------- mulai ----------
async function refreshInfo() {
  try {
    const i = await api('/api/info', TV);
    if (!info || i.ip !== info.ip || i.ready !== info.ready || i.port !== info.port || i.problem !== info.problem) {
      info = i;
      if (i.windows) setExt();  // mic laptop hanya ada di versi Windows
      else $('h-menu').textContent = 'OK: menu & tambah orang';
      $('versi').textContent = 'Versi 1.' + i.version;
      if (i.ready) {
        const url = `https://${i.ip}:${i.port}`;
        $('qr').replaceChildren(qrSvg(url + '/#' + i.code));
        $('qr2').replaceChildren(qrSvg(url + '/#' + i.code));
        $('qr3').replaceChildren(qrSvg(url + '/#' + i.code));
        $('alamat2').textContent = `${url.slice(8)}, kode ${i.code}`;
        $('alamat').textContent = `${url.slice(8)}, kode ${i.code}`;
      } else {
        $('qr').replaceChildren();
        $('qr2').replaceChildren();
        $('qr3').replaceChildren();
        $('alamat').textContent = i.ip ? `WiFi tersambung (${i.ip}), tapi HP belum bisa masuk. ${i.problem}` : 'Alamat WiFi TV belum terbaca. Mencoba lagi…';
      }
    }
  } catch (e) { /* dicoba lagi pada putaran berikutnya */ }
}

function install() {
  if (release) api('/api/install', TV, release).catch(() => toast('Pembaruan gagal dimulai.'));
}

async function checkRelease() {
  try {
    const r = await api('/api/release', TV);
    const apk = (r.assets || []).find((a) => a.name.endsWith('.apk'));
    release = apk && info && Number(String(r.tag_name).replace(/\D/g, '')) > info.version ? apk.browser_download_url : null;
    $('baru').hidden = !release;
    broadcast();
  } catch (e) { /* tanpa internet: lewati */ }
}

(async () => {
  render();
  await refreshInfo();
  (async function again() { await refreshInfo(); setTimeout(again, info && info.ready ? 10000 : 2000); })();
  checkRelease();
  setInterval(checkRelease, 30 * 60 * 1000);
  for (;;) {
    try {
      const j = await api('/api/next', TV);
      if (j) join(j).catch(console.warn);
    } catch (e) {
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  }
})();

