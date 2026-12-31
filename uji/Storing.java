package id.karaoke.tv;
import java.util.*;
/** Lingkaran tertutup: mic menangkap suara speaker (telat 150 ms) sekeras g kali. Dan nyanyian tidak boleh ikut terpotong. */
public class Storing {
    static double[] sing(int n) {
        double[] v = new double[n];
        double ph = 0;
        for (int i = 0; i < n; i++) {
            double t = i / 48000.0, f = 330 * Math.pow(2, Math.floor(t / 1.5) % 5 / 12) * (1 + .008 * Math.sin(2 * Math.PI * 5.5 * t));
            ph += 2 * Math.PI * f / 48000;
            for (int h = 1; h < 9; h++) v[i] += .06 / h * Math.sin(h * ph);
            if (t % 3 > 2.6) v[i] = 0;
        }
        return v;
    }
    public static void main(String[] a) {
        // nada lembut "uu" (harmonik lemah) dan nyanyian biasa: berapa yang hilang?
        for (double weak : new double[]{.5, .2, .1}) {
            Mixer m = new Mixer(48000);
            Mixer.Strip s = m.open("x");
            byte[] b = new byte[512]; float[] o = new float[512];
            double in = 0, out = 0, ph = 0;
            for (int k = 0; k < 48000 * 10; k += 256) {
                for (int i = 0; i < 256; i++) {
                    double t = (k + i) / 48000.0, f = 440 * Math.pow(2, Math.floor(t / 1.2) % 5 / 12) * (1 + .008 * Math.sin(2 * Math.PI * 5.5 * t));
                    ph += 2 * Math.PI * f / 48000;
                    double v = .15 * (Math.sin(ph) + weak * Math.sin(2 * ph) + weak * weak * Math.sin(3 * ph));
                    in += v * v; short q = (short) (v * 32767); b[i * 2] = (byte) q; b[i * 2 + 1] = (byte) (q >> 8);
                }
                s.push(b, 0, 512); m.render(o, 256);
                for (int i = 0; i < 256; i++) out += o[i * 2] * o[i * 2];
            }
            System.out.printf("nyanyian, harmonik ke-2 %.0f dB: berubah %.1f dB%n", 20 * Math.log10(weak), 10 * Math.log10(out / in));
        }
        for (double hz : new double[]{900, 2500}) for (double g : new double[]{.5, .8, 1.2, 1.6}) {
            Mixer m = new Mixer(48000);
            Mixer.Strip s = m.open("x");
            int n = 48000 * 20;
            double[] voice = sing(n), out = new double[n + 4096];
            float[] o = new float[512];
            byte[] b = new byte[512];
            double z1 = 0, z2 = 0, early = 0, late = 0, ref = 0;
            double w = 2 * Math.PI * hz / 48000, r = .97;
            for (int k = 0; k + 256 < n; k += 256) {
                for (int i = 0; i < 256; i++) {
                    double back = k + i > 7200 ? out[k + i - 7200] : 0;
                    double y = back * (1 - r) * 2 * Math.sin(w) + 2 * r * Math.cos(w) * z1 - r * r * z2; z2 = z1; z1 = y;
                    double x = voice[k + i] * (k + i < n / 2 ? 1 : 0) + g * y + 1e-4 * Math.random();
                    short v = (short) (Math.max(-1, Math.min(1, x)) * 32767);
                    b[i * 2] = (byte) v; b[i * 2 + 1] = (byte) (v >> 8);
                    if (k + i < n / 2) ref += voice[k + i] * voice[k + i];
                }
                s.push(b, 0, 512);
                m.render(o, 256);
                for (int i = 0; i < 256; i++) {
                    out[k + i] = o[i * 2];
                    double p = o[i * 2] * o[i * 2];
                    if (k < n / 2) early += p; else if (k > n * 3 / 4) late += p;
                }
            }
            System.out.printf("%.0f Hz, balik %.1f: saat menyanyi %.1f dB terhadap suara asli, sisa setelah diam %.1f dB%n", hz, g,
                    10 * Math.log10(early / ref), 10 * Math.log10(late / (n / 4) + 1e-12));
        }
    }
}
