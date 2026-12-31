package id.karaoke.tv;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTimestamp;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Process;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;

/** Memutar hasil Mixer lewat jalur suara latensi rendah milik Android. */
final class MicOutput extends Thread {
    final Mixer mixer;
    private final int rate, burst;
    private volatile boolean stopped;

    MicOutput(Context context) {
        super("mic-output");
        AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        rate = number(am.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE), 48000);
        burst = Math.max(96, Math.min(2048, number(am.getProperty(AudioManager.PROPERTY_OUTPUT_FRAMES_PER_BUFFER), 256)));
        mixer = new Mixer(rate);
        prefs = context.getSharedPreferences("karaoke", Context.MODE_PRIVATE);
    }

    private static int number(String s, int fallback) {
        try {
            return Integer.parseInt(s);
        } catch (RuntimeException e) {
            return fallback;
        }
    }

    void finish() {
        stopped = true;
        interrupt();
    }

    /** Pilihan user di HP: "0" berarti jangan pakai jalur langsung (mis. di TV-nya tidak bersuara). */
    static final String DIRECT = "langsung";
    private static final String TESTING = "langsungUji";
    private final SharedPreferences prefs;
    private boolean direct;
    private String tried = "";
    /** Mode suara langsung Android (AAudio MMAP): 2 atau 3 berarti TV mengaku mendukung. */
    private final String mmap = property("aaudio.mmap_policy") + "/" + property("aaudio.mmap_exclusive_policy");

    private static String property(String name) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(
                Runtime.getRuntime().exec(new String[]{"getprop", name}).getInputStream()))) {
            String v = r.readLine();
            return v == null || v.isEmpty() ? "-" : v;
        } catch (IOException e) {
            return "?";
        }
    }

    private static String device(AudioDeviceInfo d) {
        if (d == null) return "?";
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER: return "speaker TV";
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
            case AudioDeviceInfo.TYPE_LINE_ANALOG: return "colokan 3,5 mm";
            case AudioDeviceInfo.TYPE_LINE_DIGITAL: return "optik";
            case AudioDeviceInfo.TYPE_HDMI:
            case AudioDeviceInfo.TYPE_HDMI_ARC: return "HDMI";
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET: return "USB";
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: return "Bluetooth";
            default: return "keluaran " + d.getType();
        }
    }

    private boolean allowed() { return !"0".equals(prefs.getString(DIRECT, "1")); }

    @Override public void run() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        probeDirect();
        while (!stopped) {
            try {
                if (mixer.idle()) {
                    Thread.sleep(50);
                    continue;
                }
                long began = System.nanoTime();
                boolean viaDirect = direct && allowed();
                play(viaDirect ? new DirectSink() : new TrackSink(), 0);
                // langsung berhenti padahal baru mulai: jalur ini tidak bisa diandalkan selagi video diputar
                if (viaDirect && allowed() && !mixer.idle() && System.nanoTime() - began < 1_000_000_000L) direct = false;
            } catch (InterruptedException e) {
                return;
            } catch (RuntimeException e) {
                e.printStackTrace();
                direct = false;
                try {
                    Thread.sleep(500);
                } catch (InterruptedException stop) {
                    return;
                }
            }
        }
    }

    /** Memutar hening sebentar lewat jalur langsung. Kalau dua kali aplikasi sampai tertutup di sini, jangan dicoba lagi. */
    private void probeDirect() {
        if (!Direct.READY || prefs.getInt(TESTING, 0) >= 2) {
            tried = Direct.READY ? "dilewati" : "tidak ada";
            return;
        }
        prefs.edit().putInt(TESTING, prefs.getInt(TESTING, 0) + 1).commit();
        try {
            DirectSink sink = new DirectSink();
            tried = sink.name();
            int ms = play(sink, 1500);
            tried += " " + ms;
            direct = sink.mmapUsed && ms >= 0;
        } catch (RuntimeException e) {
            tried = e.getMessage();
        }
        prefs.edit().putInt(TESTING, 0).commit();
    }

    /** Satu cara mengeluarkan suara. */
    private interface Sink {
        boolean write(short[] pcm, int frames);
        int burst();
        int floor();
        int capacity();
        int size();
        void resize(int frames);
        int underruns();
        /** ms sampai terdengar, -1 kalau belum diketahui. */
        int latency();
        String name();
        void close();
    }

    private final class DirectSink implements Sink {
        final boolean mmapUsed;
        private final int[] info = new int[4];
        private final long h;

        DirectSink() {
            h = Direct.open(rate, info);
            if (h == 0) throw new IllegalStateException("galat " + info[0]);
            mmapUsed = info[0] == 1;
            resize(burst() * 2);
        }

        public boolean write(short[] pcm, int frames) { return allowed() && Direct.write(h, pcm, frames); }
        public int burst() { return Math.max(48, info[2]); }
        public int floor() { return Math.max(burst(), rate / 250); }
        public int capacity() { return info[3]; }
        public int size() { return Direct.size(h); }
        public void resize(int frames) { Direct.resize(h, frames); }
        public int underruns() { return Direct.underruns(h); }
        public int latency() { return Direct.latency(h); }
        public String name() { return mmapUsed ? info[1] == 1 ? "langsung" : "langsung berbagi" : "AAudio biasa"; }
        public void close() { Direct.close(h); }
    }

    private final class TrackSink implements Sink {
        private final AudioTrack track;
        private final AudioTimestamp ts = new AudioTimestamp();
        private long frames;

        TrackSink() {
            int min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT);
            track = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
                    .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .setBufferSizeInBytes(Math.max(min, burst * 4 * 4))
                    .build();
            resize(burst * 2);
            track.play();
        }

        public boolean write(short[] pcm, int n) {
            frames += n;
            return track.write(pcm, 0, n * 2) >= 0; // gagal kalau keluaran berganti, mis. HDMI
        }
        public int burst() { return burst; }
        public int floor() { return burst * 3 / 2; }
        public int capacity() { return track.getBufferCapacityInFrames(); }
        public int size() { return track.getBufferSizeInFrames(); }
        public void resize(int n) { track.setBufferSizeInFrames(n); }
        public int underruns() { return track.getUnderrunCount(); }
        public int latency() {
            if (!track.getTimestamp(ts)) return -1;
            long heard = ts.framePosition + (System.nanoTime() - ts.nanoTime) * rate / 1_000_000_000L;
            return (int) Math.max(0, Math.min(999, (frames - heard) * 1000 / rate));
        }
        public String name() {
            return (track.getPerformanceMode() == AudioTrack.PERFORMANCE_MODE_LOW_LATENCY ? "cepat" : "biasa")
                    + " ke " + device(track.getRoutedDevice());
        }
        public void close() { track.release(); }
    }

    /** probeMs 0: mainkan mic sampai semua HP pergi. Selain itu: hening selama sekian ms. Hasilnya delay terakhir, -1 kalau gagal. */
    private int play(Sink out, int probeMs) {
        int measured = -1;
        try {
            int burst = out.burst(), chunk = Math.min(burst, rate / 200);     // paling banyak 5 ms sekali olah
            float[] mix = new float[chunk * 2];
            short[] pcm = new short[chunk * 2];
            long frames = 0, check = rate / 4, calm = 0, patience = 8L * rate;
            int underruns = -1;
            boolean shrunk = false;
            while (!stopped && (probeMs > 0 ? frames < (long) rate * probeMs / 1000 : !mixer.idle())) {
                if (probeMs == 0) {
                    mixer.render(mix, chunk);
                    for (int i = 0; i < pcm.length; i++) pcm[i] = (short) (mix[i] * 32767);
                }
                if (!out.write(pcm, chunk)) return -1;
                frames += chunk;
                calm += chunk;
                if (frames < check) continue;
                check = frames + rate / 4;
                int now = out.underruns(), size = out.size();
                // underrun saat baru mulai (underruns < 0) wajar, jangan dihitung
                if (underruns >= 0 && now > underruns) {
                    if (shrunk) patience = Math.min(300L * rate, patience * 4); // tadi kependekan: jangan cepat-cepat dicoba lagi
                    out.resize(Math.min(out.capacity(), size + Math.max(burst / 2, rate / 500)));
                    shrunk = false;
                    calm = 0;
                } else if (calm > patience && size > out.floor()) {
                    out.resize(Math.max(out.floor(), size - burst / 2));
                    shrunk = true;
                    calm = 0;
                }
                underruns = now;
                int ms = out.latency();
                if (ms >= 0) measured = ms;
                if (probeMs > 0) continue;
                mixer.outputMs = measured >= 0 ? measured : out.size() * 1000 / rate;
                mixer.outputInfo = Build.MODEL + " A" + Build.VERSION.RELEASE + ", " + out.name()
                        + ", antre " + out.size() * 1000 / rate + " ms, " + burst + "/" + rate
                        + ", putus " + now + ", uji " + tried + ", mmap " + mmap;
            }
        } finally {
            out.close();
        }
        return measured;
    }
}
