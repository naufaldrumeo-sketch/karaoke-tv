'use strict';
const COLORS = ['Mawar', 'Giok', 'Champagne', 'Safir'];
const SLIDERS = [['volume', 'Mic'], ['music', 'Musik'], ['echo', 'Echo'], ['delay', 'Jeda echo'], ['gema', 'Gema'], ['bass', 'Bass'], ['treble', 'Treble']];
const PRESETS = {
  Asli: { echo: 0, delay: 0, gema: 0, bass: 50, treble: 50 },
  Studio: { echo: 15, delay: 20, gema: 25, bass: 55, treble: 60 },
  Konser: { echo: 45, delay: 40, gema: 60, bass: 50, treble: 55 },
  Radio: { echo: 10, delay: 15, gema: 5, bass: 15, treble: 80 },
  Robot: { echo: 30, delay: 10, gema: 20, bass: 60, treble: 45 }
};
const me = Object.assign({ cid: Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''), name: '', color: 0, fx: { preset: 'Asli', volume: 75, ...PRESETS.Asli, kuat: 1, cepat: 1 } }, store.get('me', {}));
const TAB = Math.random().toString(36).slice(2);
if (me.fx.preset === 'Sendiri') Object.assign(me.fx, { preset: 'Asli', custom: 1 });
// Sekali saja: setelan lama kembali ke Asli murni (tanpa echo, gema, bass, treble), volume tetap
if (me.asli !== 1) { Object.assign(me.fx, PRESETS.Asli, { preset: 'Asli' }); me.asli = 1; store.set('me', me); }
// Sekali saja: setelan baku paling aman dari delay dan dengung (tanpa efek, Mic 75, peredam kuat, delay rendah)
if (me.std !== 1) { Object.assign(me.fx, PRESETS.Asli, { preset: 'Asli', custom: 0, volume: 75, kuat: 1, cepat: 1 }); me.std = 1; store.set('me', me); }
const save = () => store.set('me', me);
let code = /^#\d{4}$/.test(location.hash) ? location.hash.slice(1) : store.get('code', '');
let S = { now: null, queue: [], playing: false, theme: 'beludru', music: 60, p: 0 };
let tab = 'mic', micOn = true, stream = null, pc = null, dc = null, online = false, inside = false, latency = null, fast = false, results = [], retry = 0, wake = null;

const head = () => ({ 'X-Kode': code });
const send = (m) => { if (dc && dc.readyState === 'open') dc.send(JSON.stringify(m)); else say('Belum tersambung ke TV.'); };
let sayTimer;
function say(text, ms = 4000) {
  $('pesan').textContent = text;
  $('pesan').hidden = false;
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { $('pesan').hidden = true; }, ms);
}

// ---------- masuk ----------
function renderJoin() {
  $('masuk').style.setProperty('--me', `var(--s${me.color})`);
  $('nama').style.color = `var(--s${me.color})`;
  $('warna').replaceChildren(...COLORS.map((n, i) => el('button', { type: 'button', 'aria-label': n, 'aria-pressed': String(i === me.color), onclick: () => { me.color = i; renderJoin(); } }, el('span', { style: `background:var(--s${i})` }))));
}
$('nama').value = me.name;
$('kotakkode').hidden = !!code;
renderJoin();

function fail(text) { $('err').textContent = text; $('err').hidden = !text; }

async function getMic() {
  if (!navigator.mediaDevices) throw new Error('Browser ini tidak mengizinkan mikrofon. Buka lewat Chrome (Android) atau Safari (iPhone).');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000, latency: { ideal: 0.01 } } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Izin mikrofon ditolak. Buka pengaturan situs di browser, izinkan Mikrofon, lalu coba lagi.' : 'Mikrofon tidak bisa dipakai. Tutup aplikasi lain yang memakai mikrofon, lalu coba lagi.');
  }
  watchLevel();
}

async function enter(withMic) {
  if (!$('form').reportValidity()) return;
  me.name = $('nama').value.trim();
  if (!me.name) return fail('Isi nama dulu.');
  if (!$('kotakkode').hidden) code = $('kode').value.trim();
  if (!/^\d{4}$/.test(code)) { $('kotakkode').hidden = false; return fail('Isi kode 4 angka yang ada di layar TV.'); }
  fail('');
  $('mulai').disabled = $('tanpa').disabled = true;
  $('mulai').textContent = 'Menyambung…';
  try {
    if (withMic) await getMic();
    await connect();
    save();
    store.set('code', code);
    inside = true;
    $('masuk').hidden = true;
    $('app').hidden = false;
    keepAwake();
    render();
  } catch (e) {
    if (e.message === 'code') { $('kotakkode').hidden = false; $('kode').value = ''; fail('Kode tidak cocok. Lihat kode 4 angka di layar TV.'); }
    else if (e.message === 'locked') fail('Terlalu banyak kode salah. Tunggu 1 menit.');
    else fail(REASONS[e.message] || (e.message.length > 12 ? e.message : REASONS.putus));
  }
  $('mulai').disabled = $('tanpa').disabled = false;
  $('mulai').textContent = 'Nyalakan mic';
}
$('form').onsubmit = (e) => { e.preventDefault(); enter(true); };
$('tanpa').onclick = () => enter(false);

// ---------- sambungan ----------
async function connect(auto = false) {
  if (pc) { pc.onconnectionstatechange = null; pc.close(); }
  const c = pc = new RTCPeerConnection();
  const ch = c.createDataChannel('ctl');
  if (stream) {
    const track = stream.getAudioTracks()[0];
    track.enabled = micOn;
    const sender = c.addTrack(track, stream), prm = sender.getParameters();
    if (prm.encodings && prm.encodings[0]) {
      prm.encodings[0].networkPriority = 'high';
      sender.setParameters(prm).catch(() => {});
    }
  }
  const opened = new Promise((ok, no) => { ch.onopen = ok; setTimeout(() => no(new Error('putus')), 9000); });
  opened.catch(() => {});
  ch.onmessage = ({ data }) => receive(JSON.parse(data));
  await c.setLocalDescription(await c.createOffer());
  await gathered(c, 1500);
  const a = await api('/api/join', head(), JSON.stringify({ sdp: c.localDescription.sdp, cid: me.cid, tab: TAB, auto, name: me.name, color: me.color, fx: me.fx }), 6000);
  if (a.error) throw new Error(a.error);
  await c.setRemoteDescription({ type: 'answer', sdp: a.sdp });
  await opened;
  dc = ch;
  micSender = stream ? c.getSenders().find((x) => x.track) : null;
  online = true;
  startNative();
  retry = 0;
  const lost = () => { if (pc === c && inside && online) { online = false; render(); reconnect(); } };
  ch.onclose = lost;
  c.onconnectionstatechange = () => { if (c.connectionState === 'failed') lost(); };
}

/** Karaoke dipakai di tab lain pada HP ini: berhenti, jangan saling berebut sambungan. */
function kicked() {
  inside = online = false;
  stopNative();
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  sick = false;
  $('app').hidden = true;
  $('masuk').hidden = false;
  fail('Karaoke sedang dipakai di tab lain. Tutup tab ini, atau tekan Nyalakan mic untuk pindah ke sini.');
}

let why = '', wakeUp = () => {};
// ---------- jalur cepat: suara langsung ke mesin suara Android di TV ----------
let audio = null;
/** Satu AudioContext untuk semuanya; iPhone sering memutus salah satunya kalau ada dua. */
function audioCtx() {
  if (!audio || audio.state === 'closed') {
    audio = new AudioContext({ sampleRate: 48000, latencyHint: 0 });
    audio.siap = audio.audioWorklet ? audio.audioWorklet.addModule('mic-worklet.js') : Promise.resolve();
    audio.siap.catch(() => {});
  }
  return audio;
}
let micSender = null, worker = null, micNode = null, fastFails = 0;
async function startNative() {
  stopNative();
  if (!stream || !micSender || fastFails >= 3 || !window.AudioWorkletNode) return;
  const w = worker = new Worker('mic-worker.js'), sender = micSender;
  try {
    const ctx = audioCtx();
    await ctx.siap;
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((ok) => setTimeout(ok, 1500))]);
    if (worker !== w) return;
    const link = new MessageChannel();
    micNode = new AudioWorkletNode(ctx, 'mic', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    ctx.createMediaStreamSource(stream).connect(micNode);
    micNode.port.postMessage(link.port1, [link.port1]);
    w.onmessage = ({ data }) => {
      if (worker !== w) return;
      if (data === 'open') {
        fastFails = 0;
        sender.replaceTrack(null).catch(() => {}); // jalur WebRTC berhenti, supaya suara tidak dobel
        send({ t: 'native', on: true });
      } else {
        // browser menolak atau putus: kembali ke jalur WebRTC, coba lagi nanti
        fastFails++;
        stopNative();
        if (online && stream) {
          sender.replaceTrack(stream.getAudioTracks()[0]).catch(() => {});
          send({ t: 'native', on: false });
          setTimeout(() => { if (online && !worker) startNative(); }, 4000);
        }
      }
    };
    w.postMessage({ port: link.port2, url: `wss://${location.host}/mic?k=${code}&id=${me.cid}` }, [link.port2]);
  } catch (e) {
    console.warn(e);
    fastFails = 3;
    stopNative();
  }
}
function stopNative() {
  if (micNode) micNode.disconnect();
  micNode = null;
  if (worker) worker.postMessage({ stop: true });
  worker = null;
}

async function reconnect() {
  if (reconnect.busy) return;
  reconnect.busy = true;
  while (inside && !online) {
    try {
      await connect(true);
      why = '';
    } catch (e) {
      if (e.message === 'ganti') { kicked(); break; }
      why = REASONS[e.message] || '';
      renderMic();
      retry++;
      await new Promise((ok) => { wakeUp = ok; setTimeout(ok, Math.min(2500, 500 * retry)); });
    }
  }
  reconnect.busy = false;
  render();
}

function receive(m) {
  if (m.t === 'state') { S = m; render(); }
  if (m.t === 'msg') say(m.text, 6000);
  if (m.t === 'ganti') kicked();
  if (m.t === 'lat') { latency = m.d; fast = m.fast; $('m-out').textContent = m.o || ''; S.p = m.p; renderMic(); $('a-now').style.setProperty('--p', S.p + '%'); }
}

async function keepAwake() {
  try { wake = await navigator.wakeLock.request('screen'); } catch (e) { /* tidak didukung: layar bisa mati sendiri */ }
}
document.addEventListener('visibilitychange', () => { if (inside && document.visibilityState === 'visible') { keepAwake(); wakeUp(); } });
addEventListener('online', () => wakeUp());

// ---------- layar penuh & kunci zoom ----------
// Browser baru mengizinkan layar penuh setelah ada ketukan, jadi dipasang di ketukan pertama (dan sesudah keluar dari layar penuh).
const root = document.documentElement;
const canFull = !!root.requestFullscreen;
root.classList.toggle('gulir', !canFull);
let wantFull = store.get('penuh', true);
function goFull() {
  if (canFull && wantFull && !document.fullscreenElement) root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}
function renderFull() {
  $('penuh').hidden = !canFull;
  $('penuh').textContent = wantFull ? 'Matikan layar penuh di HP ini' : 'Layar penuh di HP ini';
}
// kolom teks dilewati supaya keyboard tidak tertutup lagi saat layar berubah ukuran
document.addEventListener('click', (e) => { if (!e.target.closest('input,#penuh')) goFull(); }, true);
$('penuh').onclick = () => {
  store.set('penuh', wantFull = !wantFull);
  if (wantFull) goFull(); else if (document.fullscreenElement) document.exitFullscreen();
  renderFull();
};
renderFull();
// Safari mengabaikan user-scalable=no
['gesturestart', 'gesturechange'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

// ---------- tampilan ----------
const PILIHAN = [
  ['Subtitle YouTube', 'subtitle', 'subtitle', [['mati', 'Mati'], ['nyala', 'Nyala']]],
  ['Lampu', 'lamp', 'model', [['teater', 'Teater'], ['warna', 'Warna-warni'], ['neon', 'Neon'], ['mati', 'Mati']]],
  ['Gerak lampu', 'lamp', 'gerak', [['acak', 'Kerlip acak'], ['jalan', 'Berjalan'], ['ganti', 'Bergantian']]],
  ['Kecepatan', 'lamp', 'laju', [['sedang', 'Sedang'], ['lambat', 'Lambat'], ['cepat', 'Cepat']]],
  ['Equalizer mic', 'wave', 'wave', [['garis', 'Garis'], ['balok', 'Balok'], ['gelombang', 'Gelombang'], ['titik', 'Titik']]]
];
const kirimExt = (k, v) => send({ t: 'ext', set: k === 'preset' ? { preset: v, ...PRESETS[v] } : { [k]: v } });
const EXT_SL = [['volume', 'Mic'], ['echo', 'Echo'], ['gema', 'Gema'], ['bass', 'Bass'], ['treble', 'Treble']].map(([k, n]) => {
  const input = el('input', { type: 'range', min: 0, max: 100, 'aria-label': n, oninput: () => input.style.setProperty('--v', input.value + '%'), onchange: () => kirimExt(k, +input.value) });
  return { k, input, row: el('div', { class: 'sl' }, el('label', null, n), input) };
});
function renderExt() {
  $('laptop').hidden = !S.ext;
  const x = S.ext || { list: [] };
  const pill = (on, label, k, v) => el('button', { class: on ? 'pill on' : 'pill', onclick: () => kirimExt(k, v) }, label);
  $('x-err').textContent = x.error || '';
  $('x-dev').replaceChildren(pill(!x.on, 'Mati', 'dev', ''), ...x.list.map((n) => pill(x.on && x.dev === n, n, 'dev', n)));
  $('x-atur').hidden = !x.on;
  $('x-preset').replaceChildren(...['Asli', 'Studio', 'Konser', 'Radio', 'Robot'].map((n) => pill(x.preset === n, n, 'preset', n)));
  if (!$('x-sl').firstChild) $('x-sl').append(...EXT_SL.map((s) => s.row));
  for (const s of EXT_SL) if (document.activeElement !== s.input) { s.input.value = x[s.k] ?? 0; s.input.style.setProperty('--v', s.input.value + '%'); }
}
const TABS = [['mic', 'Mic', 'mic'], ['cari', 'Cari lagu', 'find'], ['antre', 'Antrean', 'list'], ['tema', 'Tema', 'theme']];
function render() {
  document.documentElement.dataset.theme = S.theme;
  $('app').style.setProperty('--me', `var(--s${me.color})`);
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg');
  TABS.forEach(([id]) => { $('t-' + id).hidden = id !== tab; });
  $('nav').replaceChildren(...TABS.map(([id, n, ic]) => el('button', { 'aria-current': id === tab ? 'page' : null, onclick: () => { tab = id; render(); scrollTo(0, 0); if (id === 'cari') checkKey(); } }, el('i', null, icon(ic)), n)));
  $('langsung').textContent = S.direct === false ? 'Pakai suara langsung di TV (delay lebih pendek)' : 'Mic tidak bersuara di TV? Pakai suara biasa';
  $('perbarui').hidden = !S.update;
  $('versi').textContent = S.version ? `Versi 1.${S.version} terpasang di TV. ${S.update ? 'Ada versi baru, pasang lewat tombol di atas.' : ''}` : '';
  renderMic();
  renderExt();
  if (S.windows !== ekstraWindows) { ekstraWindows = S.windows; renderFx(); }
  renderResults();
  renderQueue();
  $('pilihan').replaceChildren(...PILIHAN.flatMap(([judul, t, k, opsi]) => {
    const now = (t === 'lamp' ? (S.lamp || {})[k] : S[t]) || opsi[0][0];
    return [el('div', { class: 'lbl' }, judul), el('div', { class: 'opsi' }, ...opsi.map(([v, n]) => el('button', { class: v === now ? 'pill on' : 'pill', onclick: () => send({ t, k, v }) }, n)))];
  }));
  $('temas').replaceChildren(...THEMES.map(([id, n]) => el('button', { class: 'tema backdrop', 'data-theme': id, 'aria-pressed': String(id === S.theme), onclick: () => send({ t: 'theme', theme: id }) }, el('span', { class: 'serif' }, n), id === S.theme ? el('span', { class: 'd' }, 'Dipakai') : null)));
}

function renderMic() {
  runText($('m-now'), S.now ? S.now.title : 'Halo, ' + me.name);
  $('m-sub').textContent = S.now ? S.now.sub : 'Belum ada lagu diputar';
  $('m-play').hidden = $('m-skip').hidden = !S.now;
  $('m-play').replaceChildren(icon(S.playing ? 'pause' : 'play'));
  $('m-play').setAttribute('aria-label', S.playing ? 'Jeda' : 'Lanjutkan');
  $('orb').setAttribute('aria-pressed', String(!!stream && micOn && !sick));
  $('m-title').textContent = !online ? 'Terputus' : !stream ? 'Tanpa mic' : sick ? 'Mic terputus' : micOn ? 'Mic nyala' : 'Mic mati';
  $('m-hint').textContent = !online ? (why || 'Menyambung lagi ke TV…') : !stream ? 'Ketuk untuk memakai mic' : sick ? (heals < 3 ? 'Menyalakan ulang mic…' : 'Diputus oleh HP. Ketuk untuk menyalakan lagi') : micOn ? 'Ketuk untuk mematikan' : 'Ketuk untuk menyalakan';
  $('m-lat').textContent = online && stream && !sick && latency ? `Delay ${latency[0] + latency[1] + latency[2]} ms: WiFi ${latency[0]}, proses ${latency[1]}, TV ${latency[2]}${fast ? ', jalur cepat' : ''}` : '';
}

$('orb').onclick = async () => {
  if (!online) { wakeUp(); return; }
  if (stream && sick) { heal(true); return; }
  if (!stream) {
    try { await getMic(); online = false; await connect(); } catch (e) { say(REASONS[e.message] || e.message, 6000); if (inside && !online) reconnect(); }
  } else {
    micOn = !micOn;
    stream.getAudioTracks()[0].enabled = micOn;
  }
  renderMic();
};

/** Volume musik berlaku untuk semua orang, jadi nilainya mengikuti TV. */
function musicSlider(id) {
  const i = $(id) || el('input', { id, type: 'range', min: 0, max: 100 });
  i.oninput = () => { S.music = Number(i.value); send({ t: 'music', v: S.music }); syncMusic(i); };
  i.onchange = () => i.blur();
  return i;
}
function syncMusic(from) {
  ['music', 'music2'].forEach((id) => {
    const i = $(id);
    if (!i) return;
    if (i !== from && document.activeElement !== i) i.value = S.music;
    i.style.setProperty('--v', i.value + '%');
  });
}

let fxTimer = 0, ekstraWindows;
function pushFx() {
  if (!fxTimer) fxTimer = setTimeout(() => { fxTimer = 0; save(); send({ t: 'fx', fx: me.fx }); }, 60);
}
function renderFx() {
  // me.fx.preset tetap menentukan karakter suara (Radio/Robot); me.fx.custom hanya menandai slider sudah diubah
  const tabFx = (n, on, set) => el('button', { 'data-fx': n, 'aria-pressed': String(!!on), onclick: () => { Object.assign(me.fx, set()); renderFx(); pushFx(); } }, n);
  $('preset').replaceChildren(
    ...Object.keys(PRESETS).map((n) => tabFx(n, !me.fx.custom && n === me.fx.preset, () => ({ ...PRESETS[n], preset: n, custom: 0 }))),
    tabFx('Custom', me.fx.custom, () => ({ ...me.custom, custom: 1 })));
  $('sliders').replaceChildren(...SLIDERS.map(([k, n]) => {
    if (k === 'music') return el('div', { class: 'sl' }, el('label', { for: 'music2' }, n), musicSlider('music2'));
    const i = el('input', { id: 'fx-' + k, type: 'range', min: 0, max: 100, value: me.fx[k], style: `--v:${me.fx[k]}%` });
    i.oninput = () => {
      me.fx[k] = Number(i.value);
      // begitu efek digeser, pindah ke Custom; nilai template tidak pernah ikut berubah
      if (k !== 'volume') {
        me.fx.custom = 1;
        me.custom = Object.fromEntries(['preset', ...Object.keys(PRESETS.Asli)].map((x) => [x, me.fx[x]]));
        $('preset').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fx === 'Custom')));
      }
      i.style.setProperty('--v', i.value + '%'); pushFx(); };
    return el('div', { class: 'sl' }, el('label', { for: 'fx-' + k }, n), i);
  }));
  $('ekstra').replaceChildren(...[['kuat', 'Peredam dengung kuat'], ...(S.windows ? [['cepat', 'Delay rendah']] : [])].map(([k, n]) =>
    el('button', { class: me.fx[k] ? 'pill on' : 'pill', 'aria-pressed': String(!!me.fx[k]), onclick: () => { me.fx[k] = me.fx[k] ? 0 : 1; renderFx(); pushFx(); } }, n)));
}
renderFx();

// ---------- tingkat suara & penjaga mic ----------
// iPhone memutus mic diam-diam (telepon, Siri, pindah aplikasi, layar mati): datanya jadi nol persis, tanpa pemberitahuan.
let meterNode = null, analyser = null, riwayat = null, heard = 0, sick = false, heals = 0, healing = false;
const samples = new Float32Array(512), past = new Float32Array(32768); // past: 0,7 detik terakhir, jadi tidak ada celah di antara pemeriksaan
function watchLevel() {
  if (meterNode) meterNode.disconnect();
  const ctx = audioCtx();
  analyser = new AnalyserNode(ctx, { fftSize: 512 });
  meterNode = ctx.createMediaStreamSource(stream);
  riwayat = new AnalyserNode(ctx, { fftSize: past.length });
  meterNode.connect(analyser);
  meterNode.connect(riwayat);
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  heard = performance.now();
}
{
  const rings = [...$('orb').querySelectorAll('i')];
  let v = 0;
  (function loop() {
    requestAnimationFrame(loop);
    if (tab !== 'mic' || !inside || !analyser) return;
    analyser.getFloatTimeDomainData(samples);
    let s = 0;
    for (const x of samples) s += x * x;
    v = Math.max(micOn && !sick ? Math.min(1, Math.sqrt(s / samples.length) * 5) : 0, v * 0.88);
    rings.forEach((r, i) => { r.style.transform = `scale(${1 + v * 0.13 * (i + 1)})`; });
  })();
}
function checkMic() {
  if (!inside || !stream || !analyser || !micOn || healing || document.visibilityState !== 'visible') { heard = performance.now(); return; }
  const track = stream.getAudioTracks()[0];
  riwayat.getFloatTimeDomainData(past);
  if (audio.state === 'running' && track.readyState === 'live' && !track.muted && past.some((x) => x !== 0)) {
    heard = performance.now();
    if (sick) { sick = false; renderMic(); }
    if (heals && performance.now() - healedAt > 20000) heals = 0;
  } else if (performance.now() - heard > 2000) {
    if (!sick) { sick = true; renderMic(); }
    if (heals < 3) heal();
  }
}
setInterval(checkMic, 400);
let healedAt = 0;
/** Menyalakan ulang mic. Setelah 3 kali gagal sendiri, menunggu ketukan karena iPhone kadang mewajibkannya. */
async function heal(tapped = false) {
  if (healing) return;
  healing = true;
  heals = tapped ? 0 : heals + 1;
  healedAt = performance.now();
  try {
    stopNative();
    if (meterNode) meterNode.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    if (audio) audio.close().catch(() => {});
    audio = null;
    audioCtx().resume().catch(() => {});   // dibuat sebelum menunggu apa pun, selagi ketukan masih berlaku
    await getMic();
    const track = stream.getAudioTracks()[0];
    track.enabled = micOn;
    fastFails = 0;
    if (online && micSender) {
      await micSender.replaceTrack(track).catch(() => {});
      startNative();
    }
  } catch (e) {
    if (tapped) say(REASONS[e.message] || e.message, 6000);
  }
  heard = performance.now();
  healing = false;
}

// ---------- cari ----------
function videoId(text) {
  const m = text.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/);
  return m && m[1];
}
async function checkKey() {
  try { const i = await api('/api/info', head()); $('kform').hidden = i.key; $('kbtn').hidden = !i.key; if (!i.key && !results.length) $('cnote').textContent = 'Pencarian butuh API key YouTube. Tanpa itu, tempel link YouTube di kolom atas.'; } catch (e) { say(reason(e)); }
}
$('kbtn').onclick = () => { $('kform').hidden = false; $('kbtn').hidden = true; $('key').focus(); };
$('kform').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/key', head(), $('key').value.trim());
    $('key').value = '';
    $('cnote').textContent = '';
    say('API key tersimpan di TV.');
    checkKey();
  } catch (x) { say(x.message === 'badkey' ? 'API key tidak sesuai. Salin utuh tanpa spasi.' : reason(x)); }
};
let asli = false; // false: cari versi karaoke
[...$('jenis').children].forEach((b, i, all) => {
  b.onclick = () => {
    if (asli === !!i) return;
    asli = !!i;
    all.forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    if ($('q').value.trim()) $('cform').requestSubmit();
  };
});
$('cform').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('q').value.trim();
  if (!q) return;
  $('q').blur();
  results = [];
  renderResults();
  $('cnote').textContent = 'Mencari…';
  try {
    const id = videoId(q);
    if (id) {
      const v = await api('/api/video?id=' + id, head());
      results = [toSong(id, v.title, v.author_name)];
    } else {
      const mode = asli, list = parseSearch(await api('/api/search?q=' + encodeURIComponent(q) + (mode ? '&asli=1' : ''), head()));
      if (mode !== asli) return; // pilihan sudah diganti, hasil lama dibuang
      results = list.map((s) => ({ ...s, asli: mode }));
    }
    $('cnote').textContent = results.length ? '' : 'Tidak ada hasil. Coba kata lain.';
  } catch (x) {
    $('cnote').textContent = reason(x);
    if (x.message === 'nokey' || x.message === 'badkey') { $('kform').hidden = false; $('kbtn').hidden = true; }
  }
  renderResults();
};
/** Gambar besar, supaya terlihat jelas apakah ini video karaoke sebelum dipilih. */
function openBig(s, fromQueue) {
  const close = () => { $('besar').hidden = true; };
  const act = (t) => () => { send({ t, qid: s.qid }); close(); };
  const queued = (S.now && S.now.id === s.id) || S.queue.some((q) => q.id === s.id);
  $('besar').replaceChildren(
    thumb(s.id, 'hqdefault'),
    el('div', { class: 'serif', style: 'font-size:28px' }, s.title),
    el('div', { class: 'lbl' }, tag(s), s.sub),
    ...(fromQueue ? [
      el('button', { class: 'pill on', onclick: act('now') }, 'Putar sekarang'),
      S.queue[0] && S.queue[0].qid !== s.qid ? el('button', { class: 'pill', onclick: act('first') }, 'Jadikan berikutnya') : null,
      el('button', { class: 'pill', onclick: act('del') }, 'Hapus dari antrean')
    ].filter(Boolean) : [queued ? el('div', { class: 'lbl' }, 'Sudah dipilih') : el('button', { class: 'pill on', onclick: () => { send({ t: 'add', song: s }); close(); } }, 'Pilih lagu ini')]),
    el('button', { class: 'pill', onclick: close }, 'Kembali'));
  $('besar').hidden = false;
}
let shown = '';
function renderResults() {
  // jangan digambar ulang kalau tidak berubah, supaya teks berjalan tidak mengulang dari awal
  const key = JSON.stringify([results.map((s) => s.id), S.now && S.now.id, S.queue.map((q) => q.id), tab === 'cari']);
  if (key === shown) return;
  shown = key;
  $('hasil').replaceChildren(...results.map((s) => {
    const playing = S.now && S.now.id === s.id, q = S.queue.find((x) => x.id === s.id);
    return el('div', { class: 'row' },
      el('button', { class: 'lihat', 'aria-label': 'Perbesar gambar ' + s.title, onclick: () => openBig(s) }, thumb(s.id)),
      el('div', null, runText(el('div', { class: 'serif t run' }), s.title), el('div', { class: 's clip' }, tag(s), s.sub)),
      playing ? el('span', { class: 'lbl', style: 'font-size:16px' }, 'Diputar')
        : el('button', { class: 'pill' + (q ? ' on' : ''), 'aria-label': (q ? 'Batalkan ' : 'Pilih ') + s.title, onclick: () => send(q ? { t: 'del', qid: q.qid } : { t: 'add', song: s }) }, q ? 'Dipilih' : 'Pilih'));
  }));
}

// ---------- antrean ----------
let queueShown = '';
function renderQueue() {
  $('a-lbl').textContent = S.now ? (S.stopped ? 'Berhenti' : 'Sedang diputar di TV') : 'Belum ada lagu diputar';
  runText($('a-now'), S.now ? S.now.title : '', 'sweep');
  $('a-now').style.setProperty('--p', S.p + '%');
  $('a-btn').hidden = !S.now && !S.queue.length;
  $('b-again').hidden = $('b-skip').hidden = $('b-stop').hidden = $('b-full').hidden = $('b-qr').hidden = !S.now;
  $('b-qr').textContent = S.invite ? 'Tutup QR' : 'Tambah penyanyi';
  $('b-full').textContent = S.full ? 'Keluar dari layar penuh' : 'Layar penuh di TV';
  $('b-play').style.gridColumn = S.now ? '' : '1/-1';
  const main = !S.now ? 'Putar antrean' : S.playing ? 'Jeda' : S.stopped ? 'Putar' : 'Lanjut';
  $('b-play').replaceChildren(icon(S.playing ? 'pause' : 'play'));
  $('b-play').setAttribute('aria-label', main);
  syncMusic();
  $('a-q').textContent = S.queue.length ? 'Berikutnya' : 'Antrean kosong. Buka Cari lagu untuk menambah.';
  // gambar ulang hanya kalau isinya berubah, supaya thumbnail tidak berkedip
  const key = JSON.stringify([S.queue.map((s) => s.qid), tab === 'antre']);
  if (key === queueShown) return;
  queueShown = key;
  $('antre').replaceChildren(...S.queue.map((s) => el('div', { class: 'row' },
    el('button', { class: 'buka', 'aria-label': 'Buka ' + s.title, onclick: () => openBig(s, true) }, thumb(s.id), el('div', null, runText(el('div', { class: 'serif t run' }), s.title), el('div', { class: 's clip' }, el('span', { style: `font-weight:500;color:var(--${s.color == null ? 'ink' : 's' + s.color});margin-right:12px` }, s.by), s.sub))),
    (() => { const b = el('button', { class: 'x', 'aria-label': 'Hapus ' + s.title, onclick: () => send({ t: 'del', qid: s.qid }) }); b.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M4 4l12 12M16 4L4 16"/></svg>'; return b; })())));
}
$('b-play').onclick = () => send({ t: 'play' });
$('b-again').onclick = () => send({ t: 'again' });
$('m-play').onclick = () => send({ t: 'play' });
$('b-skip').onclick = $('m-skip').onclick = () => send({ t: 'skip' });
$('b-full').onclick = () => send({ t: 'full', on: !S.full });
$('b-qr').onclick = () => {
  if (S.invite) return history.state === 'qr' ? history.back() : send({ t: 'invite', on: false });
  if (history.state !== 'qr') history.pushState('qr', '');
  send({ t: 'invite', on: true });
};
// tombol Kembali di HP menutup QR, bukan keluar dari halaman
addEventListener('popstate', () => { if (S.invite) send({ t: 'invite', on: false }); });
$('b-stop').onclick = () => send({ t: 'stop' });
$('m-skip').append(icon('skip'));
for (const n of ['again', 'skip', 'stop']) $('b-' + n).append(icon(n));
musicSlider('music');
$('langsung').onclick = () => send({ t: 'direct', on: S.direct === false });
$('perbarui').onclick = () => { send({ t: 'update' }); say('TV mengunduh versi baru. Setelah itu, konfirmasi pemasangan dengan remote.', 8000); };
$('keluar').onclick = () => { inside = false; send({ t: 'bye' }); setTimeout(() => location.reload(), 200); };
