package id.karaoke.tv;

import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pencampur suara mic: menerima PCM 48 kHz dari HP, memberi efek, menghasilkan suara stereo.
 * Penyangganya sengaja pendek: lebih baik sesekali terputus sekejap daripada terus-menerus telat.
 */
final class Mixer {
    static final int IN_RATE = 48000;
    private final Map<String, Strip> strips = new ConcurrentHashMap<>();
    private final Reverb reverb;
    private float lim = 1;                                  // pembatas keluaran
    private final int rate;
    /** Diisi pemutar suara: berapa ms dari pencampur sampai speaker. */
    volatile int outputMs;
    volatile String outputInfo = "";

    Mixer(int rate) {
        this.rate = rate;
        reverb = new Reverb(rate);
    }

    Strip open(String id) {
        Strip s = new Strip(rate);
        strips.put(id, s);
        return s;
    }

    void close(String id, Strip s) { strips.remove(id, s); }

    boolean idle() { return strips.isEmpty(); }

    void fx(String id, String[] p) {
        Strip s = strips.get(id);
        if (s != null) s.fx(p);
    }

    String stats() {
        StringBuilder b = new StringBuilder("{\"out\":").append(outputMs).append(",\"mics\":{");
        String sep = "";
        for (Map.Entry<String, Strip> e : strips.entrySet()) {
            Strip s = e.getValue();
            b.append(sep).append(Server.quote(e.getKey())).append(":[")
                    .append(Math.round(s.takePeak() * 1000) / 1000.0).append(',').append(s.fillMs()).append(',').append(s.gaps)
                    .append(',').append(s.guard.cuts).append(']');
            sep = ",";
        }
        return b.append("},\"info\":").append(Server.quote(outputInfo)).append('}').toString();
    }

    /** Mengisi out dengan frame stereo selang-seling. Dipanggil dari utas suara saja. */
    void render(float[] out, int frames) {
        Arrays.fill(out, 0, frames * 2, 0f);
        for (Strip s : strips.values()) s.mix(out, reverb.in, frames);
        reverb.mix(out, frames);
        for (int i = 0; i < frames * 2; i++) {
            float x = out[i], a = Math.abs(x);
            if (a * lim > .85f) lim = .85f / a;
            else lim += (1 - lim) * .000025f;
            out[i] = x * lim;
        }
    }

    /** Satu HP. push() dari utas jaringan, mix() dari utas suara. */
    static final class Strip {
        private static final int SIZE = 1 << 15, MASK = SIZE - 1;
        private static final int MARGIN = 5 * 48;            // sisa minimal yang dijaga: 5 ms
        private static final int MAX_FILL = 90 * 48;         // lebih dari ini langsung dipotong
        private final float[] ring = new float[SIZE];
        private volatile long written;
        private double read;
        private volatile long readPublic;
        private boolean playing;
        private float fade;
        private final int rate;
        private final double[] mins = new double[20];        // sisa terkecil tiap 0,25 detik, jadi mengingat 5 detik
        private int minSlot, minCount;
        private double minNow = 1e9;
        private double cushion;                              // tambahan kalau WiFi sering tersendat, paling banyak 45 ms
        private float tail, lim = 1;
        volatile int gaps;
        private volatile float peak;

        private volatile float[] set;                        // gain, bass, treble, echo, delay, reverb
        private volatile int mode;                           // 0 biasa, 1 radio, 2 robot
        private final float[] cur = new float[6];
        private final Biquad bass = new Biquad(), treble = new Biquad(), hp = new Biquad(), lp = new Biquad();
        private final Guard guard;
        private float bassSet = 1e9f, trebleSet = 1e9f;
        private double saw;
        private final float[] echo;
        private int echoAt;

        Strip(int rate) {
            this.rate = rate;
            echo = new float[rate];
            guard = new Guard(rate);
            Arrays.fill(mins, 1e9);
            hp.pass(true, 500, rate);
            lp.pass(false, 2800, rate);
            fx(new String[]{"Asli", "75", "0", "0", "0", "50", "50"});
            System.arraycopy(set, 0, cur, 0, cur.length);
        }

        void push(byte[] pcm, int off, int len) {
            long w = written;
            for (int i = 0; i + 1 < len; i += 2) ring[(int) (w++ & MASK)] = (short) ((pcm[off + i] & 255) | (pcm[off + i + 1] << 8)) / 32768f;
            written = w;
        }

        /** Urutan: preset, volume, echo, delay, gema, bass, treble (0..100), peredam kuat (0/1). */
        void fx(String[] p) {
            float[] v = new float[7];
            for (int i = 1; i < 7; i++) {
                try {
                    v[i] = Math.max(0, Math.min(100, Float.parseFloat(p[i]))) / 100f;
                } catch (RuntimeException e) {
                    return;
                }
            }
            float g = v[1] <= .75f ? (v[1] / .75f) * (v[1] / .75f) : 1 + (v[1] - .75f) * 12;
            guard.strong = p.length > 7 && p[7].trim().equals("1");
            mode = p[0].equals("Radio") ? 1 : p[0].equals("Robot") ? 2 : 0;
            set = new float[]{g, (v[5] - .5f) * 24, (v[6] - .5f) * 24, v[2] * .6f, .08f + v[3] * .52f, v[4] * .5f};
        }

        int fillMs() { return (int) Math.max(0, Math.min(999, (written - readPublic) / 48)); }

        float takePeak() {
            float p = peak;
            peak = 0;
            return p;
        }

        void mix(float[] out, float[] send, int frames) {
            float[] to = set;
            if (to[1] != bassSet) bass.shelf(false, 220, bassSet = to[1], rate);
            if (to[2] != trebleSet) treble.shelf(true, 3500, trebleSet = to[2], rate);
            long w = written;
            double fill = w - read;
            double step = (double) IN_RATE / rate;
            cushion = Math.max(0, cushion - frames * step * .001);   // menyusut 1 ms tiap detik
            if (!playing && fill >= MARGIN + cushion + frames * step) {
                read = Math.max(read, w - MARGIN - cushion - frames * step); // mulai sedekat mungkin dengan suara terbaru
                playing = true;
                Arrays.fill(mins, 1e9);
                minNow = 1e9;
                fill = w - read;
            }
            if (fill > MAX_FILL) {
                read = w - MARGIN - cushion - frames * step;
                fade = 0;
                fill = w - read;
            }
            // Sisa terkecil belakangan ini = kelebihan yang tidak pernah terpakai. Dibuang pelan-pelan (putar 1,2% lebih cepat).
            double least = minNow;
            for (double m : mins) least = Math.min(least, m);
            if (least < 1e8 && least > MARGIN + 96) step *= least > MARGIN + 960 ? 1.03 : 1.012;

            int m = mode;
            for (int i = 0; i < frames; i++) {
                float x = 0;
                if (playing && read + 1 < w) {
                    long k = (long) read;
                    float f = (float) (read - k), a = ring[(int) (k & MASK)], b = ring[(int) ((k + 1) & MASK)];
                    if (fade < 1) fade = Math.min(1, fade + 1f / 96);
                    tail = x = (a + (b - a) * f) * fade + tail * (1 - fade);
                    read += step;
                } else if (playing) {
                    playing = false;                          // kehabisan: diam sebentar, lanjut begitu ada lagi
                    fade = 0;
                    gaps++;
                    cushion = Math.min(45 * 48, cushion + 10 * 48);
                }
                if (!playing) x = tail *= .985f;                // meredup, bukan terputus mendadak
                for (int c = 0; c < 6; c++) cur[c] += (to[c] - cur[c]) * .002f;
                x = treble.run(bass.run(guard.run(x)));
                if (m == 1) x = lp.run(hp.run(x)) * 1.8f;
                else if (m == 2) {
                    saw += 55.0 / rate;
                    if (saw >= 1) saw--;
                    x *= (float) (saw * 2 - 1) * 1.4f;
                }
                x *= cur[0];
                float a0 = Math.abs(x);                       // pembatas: volume tinggi tidak pecah
                if (a0 * lim > .8f) lim = .8f / a0;          // turun seketika, pulih pelan: gelombang tidak dipotong
                else lim += (1 - lim) * .00005f;
                x *= lim;
                peak = Math.max(peak, Math.abs(x));
                float back = echoAt - cur[4] * rate;
                if (back < 0) back += echo.length;
                int e0 = (int) back;
                float ef = back - e0, wet = echo[e0 % echo.length] * (1 - ef) + echo[(e0 + 1) % echo.length] * ef;
                echo[echoAt] = x * cur[3] + wet * Math.min(.6f, cur[3]);
                if (++echoAt == echo.length) echoAt = 0;
                out[i * 2] += x + wet;
                out[i * 2 + 1] += x + wet;
                send[i] += x * cur[5];
            }
            readPublic = (long) read;
            if (playing) minNow = Math.min(minNow, w - read);
            minCount += frames;
            if (minCount > rate / 4) {
                minCount = 0;
                mins[minSlot] = minNow;
                minSlot = (minSlot + 1) % mins.length;
                minNow = 1e9;
            }
        }
    }

    /** Penahan storing: menutup desis saat tidak bernyanyi, dan memotong nada dengung balik dari speaker. */
    private static final class Guard {
        private static final int N = 2048;
        private final int rate;
        private final Biquad rumble = new Biquad();
        private final Biquad[] notch = new Biquad[5];
        private final double[] at = new double[notch.length];
        private final int[] left = new int[notch.length];       // sisa umur tiap pemotong, dalam blok analisis
        private final float[] block = new float[N];
        private final double[] re = new double[N], im = new double[N], window = new double[N];
        private int fill, next;
        private int same;                                       // sudah berapa blok nada murni ini bertahan
        private double last;
        private float env, gate = 1, duck = 1;
        // penggeser frekuensi 4 Hz (anti-feedback panggung): dua rantai all-pass berbeda fase 90 derajat
        private static final double[][] HILBERT = {{.6923878, .9360654322959, .9882295226860, .9987488452737},
                {.4021921162426, .8561710882420, .9722909545651, .9952884791278}};
        private final double[][][] hx = new double[2][4][2], hy = new double[2][4][2];
        private double real, phase;

        private float shift(float in) {
            double[] v = {in, in};
            for (int s = 0; s < 2; s++)
                for (int i = 0; i < 4; i++) {
                    double y = HILBERT[s][i] * HILBERT[s][i] * (v[s] + hy[s][i][1]) - hx[s][i][1] + 1e-20;
                    hx[s][i][1] = hx[s][i][0];
                    hx[s][i][0] = v[s];
                    hy[s][i][1] = hy[s][i][0];
                    hy[s][i][0] = y;
                    v[s] = y;
                }
            double out = real * Math.cos(phase) + v[1] * Math.sin(phase);
            real = v[0];
            phase += 2 * Math.PI * 4 / rate;
            if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
            return (float) out;
        }
        private int hold;
        volatile boolean strong;                                 // hanya suara dekat mic yang lolos
        volatile int cuts;                                      // berapa kali dengung dipotong, untuk diagnosis

        Guard(int rate) {
            this.rate = rate;
            rumble.pass(true, 80, rate);
            for (int i = 0; i < N; i++) window[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
        }

        float run(float x) {
            x = rumble.run(x);
            block[fill] = x;
            if (++fill == N) {
                fill = 0;
                analyse();
            }
            for (int i = 0; i < notch.length; i++) if (left[i] > 0) x = notch[i].run(x);
            float a = Math.abs(x);
            env = a > env ? a : env * .9995f;
            if (env > (strong ? (hold > 0 ? .011f : .022f) : .006f)) hold = rate / 4;
            else if (hold > 0) hold--;
            gate += hold > 0 ? (1 - gate) * .02f : ((strong ? .02f : .06f) - gate) * (strong ? .0006f : .0003f);   // buka 1 ms, tutup pelan
            x *= gate * duck;
            return strong ? shift(x) : x;
        }

        /** Dengung = satu nada murni yang diam di tempat. Suara orang selalu punya nada tambahan dan bergerak. */
        private void analyse() {
            for (int i = 0; i < notch.length; i++) if (left[i] > 0) left[i]--;
            duck = Math.min(1, duck * 1.001f);                               // pulih kira-kira 0,2 dB tiap detik
            for (int i = 0; i < N; i++) {
                re[i] = block[i] * window[i];
                im[i] = 0;
            }
            fft(re, im);
            double total = 0, top = 0;
            int k = 0;
            for (int i = 4; i < N / 2 - 4; i++) {
                double p = re[i] * re[i] + im[i] * im[i];
                total += p;
                if (p > top) {
                    top = p;
                    k = i;
                }
            }
            double near = 0, centre = 0;
            int wide = Math.max(3, k / 20);                                   // dengung terdiri dari beberapa nada yang sangat berdekatan
            for (int i = Math.max(1, k - wide); i <= k + wide && i < N / 2; i++) {
                double p = re[i] * re[i] + im[i] * im[i];
                near += p;
                centre += p * i;
            }
            double f = near > 0 ? centre / near * rate / N : 0;
            boolean pure = near > 9 && total - near < near * .2;
            if (pure) {
                if (same > 0 && Math.abs(f - last) < f * .05) same++;
                else {
                    same = 1;
                    last = f;
                }
            } else if (same > 0) same--;
            // di wilayah suara orang: volume diturunkan sedikit dulu, dipotong hanya kalau tetap bertahan
            if (pure && f <= 1200 && (same == 32 || same == 42)) duck = Math.max(.4f, duck * .8f);
            if (!pure || same < (f > 1200 ? 6 : 50)) return;   // 0,25 detik; di wilayah suara orang 2 detik, supaya nada panjang aman
            same = 0;
            cuts++;
            int slot = -1;
            for (int i = 0; i < notch.length; i++) if (left[i] > 0 && Math.abs(at[i] - f) < f * .04) slot = i;
            if (slot < 0) slot = next++ % notch.length;
            if (left[slot] == 0 || at[slot] != f) {
                notch[slot] = new Biquad();
                notch[slot].notch(f, 4, rate);
            }
            at[slot] = f;
            left[slot] = 30 * rate / N;
            duck = Math.max(.4f, duck * .8f);
        }

        private static void fft(double[] re, double[] im) {
            int n = re.length;
            for (int i = 1, j = 0; i < n; i++) {
                int bit = n >> 1;
                for (; (j & bit) != 0; bit >>= 1) j ^= bit;
                j ^= bit;
                if (i < j) {
                    double t = re[i]; re[i] = re[j]; re[j] = t;
                    t = im[i]; im[i] = im[j]; im[j] = t;
                }
            }
            for (int len = 2; len <= n; len <<= 1) {
                double cr = Math.cos(-2 * Math.PI / len), ci = Math.sin(-2 * Math.PI / len);
                for (int i = 0; i < n; i += len) {
                    double wr = 1, wi = 0;
                    for (int a = i, b = i + len / 2; a < i + len / 2; a++, b++) {
                        double xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
                        re[b] = re[a] - xr; im[b] = im[a] - xi;
                        re[a] += xr; im[a] += xi;
                        double t = wr * cr - wi * ci;
                        wi = wr * ci + wi * cr;
                        wr = t;
                    }
                }
            }
        }
    }

    private static final class Biquad {
        private float b0 = 1, b1, b2, a1, a2, z1, z2;

        float run(float x) {
            float y = b0 * x + z1;
            z1 = b1 * x - a1 * y + z2 + 1e-20f;
            z2 = b2 * x - a2 * y;
            return y;
        }

        void shelf(boolean high, double f, double db, int rate) {
            double a = Math.pow(10, db / 40), w = 2 * Math.PI * f / rate, c = Math.cos(w), s = high ? -1 : 1;
            double k = 2 * Math.sqrt(a) * Math.sin(w) / 2 * Math.sqrt(2);
            double n0 = a * ((a + 1) - s * (a - 1) * c + k), n1 = s * 2 * a * ((a - 1) - s * (a + 1) * c);
            double n2 = a * ((a + 1) - s * (a - 1) * c - k), d0 = (a + 1) + s * (a - 1) * c + k;
            double d1 = -s * 2 * ((a - 1) + s * (a + 1) * c), d2 = (a + 1) + s * (a - 1) * c - k;
            set(n0, n1, n2, d0, d1, d2);
        }

        void pass(boolean high, double f, int rate) {
            double w = 2 * Math.PI * f / rate, c = Math.cos(w), al = Math.sin(w) / Math.sqrt(2), g = high ? 1 + c : 1 - c;
            set(g / 2, high ? -g : g, g / 2, 1 + al, -2 * c, 1 - al);
        }

        void notch(double f, double q, int rate) {
            double w = 2 * Math.PI * f / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q);
            set(1, -2 * c, 1, 1 + al, -2 * c, 1 - al);
        }

        private void set(double n0, double n1, double n2, double d0, double d1, double d2) {
            b0 = (float) (n0 / d0);
            b1 = (float) (n1 / d0);
            b2 = (float) (n2 / d0);
            a1 = (float) (d1 / d0);
            a2 = (float) (d2 / d0);
        }
    }

    /** Gema ruangan model Freeverb yang diperkecil: 6 sisir dan 2 all-pass per sisi. */
    private static final class Reverb {
        private static final int[] COMB = {1116, 1188, 1277, 1356, 1422, 1491}, ALL = {556, 341};
        final float[] in = new float[8192];
        private final float[][][] comb = new float[2][COMB.length][], all = new float[2][ALL.length][];
        private final int[][] ci = new int[2][COMB.length], ai = new int[2][ALL.length];
        private final float[][] low = new float[2][COMB.length];

        Reverb(int rate) {
            for (int s = 0; s < 2; s++) {
                for (int i = 0; i < COMB.length; i++) comb[s][i] = new float[(int) ((COMB[i] + s * 23L) * rate / 44100)];
                for (int i = 0; i < ALL.length; i++) all[s][i] = new float[(int) ((ALL[i] + s * 23L) * rate / 44100)];
            }
        }

        void mix(float[] out, int frames) {
            for (int s = 0; s < 2; s++) {
                for (int n = 0; n < frames; n++) {
                    float x = in[n] * .12f + 1e-20f, y = 0;
                    for (int i = 0; i < COMB.length; i++) {
                        float[] c = comb[s][i];
                        int k = ci[s][i];
                        float v = c[k];
                        y += v;
                        low[s][i] = v * .7f + low[s][i] * .3f;
                        c[k] = x + low[s][i] * .84f;
                        ci[s][i] = ++k == c.length ? 0 : k;
                    }
                    for (int i = 0; i < ALL.length; i++) {
                        float[] a = all[s][i];
                        int k = ai[s][i];
                        float v = a[k];
                        a[k] = y + v * .5f;
                        y = v - y;
                        ai[s][i] = ++k == a.length ? 0 : k;
                    }
                    out[n * 2 + s] += y;
                }
            }
            Arrays.fill(in, 0, frames, 0f);
        }
    }
}
