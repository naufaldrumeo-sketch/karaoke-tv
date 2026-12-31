'use strict';
/** Pencampur suara: tiap HP punya jalur efek sendiri, gema (reverb) dipakai bersama agar ringan. */
const Mixer = (() => {
  const ctx = new AudioContext({ latencyHint: 0, sampleRate: 48000 });
  const gain = (v = 1) => new GainNode(ctx, { gain: v });
  // Pembatas suara tanpa jeda (compressor bawaan menambah 6 ms)
  const curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i / 1024 - 1) * 4; return Math.tanh(x); });
  const master = new GainNode(ctx, { gain: 0.25 }), limit = new WaveShaperNode(ctx, { curve });
  master.connect(limit);
  limit.connect(ctx.destination);

  const room = new ConvolverNode(ctx, { buffer: impulse(1.8) });
  room.connect(master);

  function impulse(seconds) {
    const n = Math.round(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        low += (Math.random() * 2 - 1 - low) * (0.7 - 0.5 * t); // makin lama makin redup
        d[i] = low * Math.pow(1 - t, 3);
      }
    }
    return b;
  }

  function strip(stream) {
    const src = ctx.createMediaStreamSource(stream), nodes = [src];
    const add = (n) => { nodes.push(n); return n; };
    const bass = add(new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 220 }));
    const treble = add(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 3500 }));
    src.connect(bass).connect(treble);

    // tiga warna suara, hanya satu yang terbuka
    const plain = add(gain()), radio = add(gain(0)), robot = add(gain(0)), voice = add(gain());
    treble.connect(plain).connect(voice);
    const hp = add(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 500 }));
    const lp = add(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2800 }));
    treble.connect(hp).connect(lp).connect(radio).connect(voice);
    const ring = add(gain(0)), osc = add(new OscillatorNode(ctx, { type: 'sawtooth', frequency: 55 }));
    osc.connect(ring.gain);
    osc.start();
    treble.connect(ring).connect(robot).connect(voice);

    const out = add(gain()), echo = add(gain(0)), back = add(gain(0)), send = add(gain(0));
    const delay = add(new DelayNode(ctx, { maxDelayTime: 1 }));
    voice.connect(out).connect(master);
    out.connect(echo).connect(delay).connect(master);
    delay.connect(back).connect(delay);
    out.connect(send).connect(room);

    const meter = add(new AnalyserNode(ctx, { fftSize: 512, smoothingTimeConstant: 0 }));
    out.connect(meter);
    const buf = new Float32Array(meter.fftSize);
    const set = (p, v) => p.setTargetAtTime(v, ctx.currentTime, 0.03);

    return {
      fx(f) {
        const x = (k, d) => Math.min(100, Math.max(0, Number(f[k] ?? d) || 0)) / 100;
        const v = x('volume', 75);
        set(out.gain, v <= 0.75 ? Math.pow(v / 0.75, 2) : 1 + (v - 0.75) * 12); // di atas 75 dikuatkan sampai 4x
        set(bass.gain, (x('bass', 50) - 0.5) * 24);
        set(treble.gain, (x('treble', 50) - 0.5) * 24);
        set(echo.gain, x('echo', 0) * 0.6);
        set(back.gain, x('echo', 0) * 0.6);
        set(delay.delayTime, 0.08 + x('delay', 0) * 0.52);
        set(send.gain, x('gema', 0) * 0.5);
        set(plain.gain, f.preset === 'Radio' || f.preset === 'Robot' ? 0 : 1);
        set(radio.gain, f.preset === 'Radio' ? 1.8 : 0);
        set(robot.gain, f.preset === 'Robot' ? 1.4 : 0);
      },
      level() {
        meter.getFloatTimeDomainData(buf);
        let s = 0;
        for (const v of buf) s += v * v;
        return Math.min(1, Math.sqrt(s / buf.length) * 4);
      },
      close() { osc.stop(); nodes.forEach((n) => n.disconnect()); }
    };
  }

  return { ctx, strip, latency: () => ((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000 };
})();
