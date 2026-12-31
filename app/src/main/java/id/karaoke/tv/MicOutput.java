package id.karaoke.tv;

import android.content.Context;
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

    /** Jalur yang dicoba saat aplikasi dibuka; tiap merek TV punya jalur tercepat yang berbeda. */
    private static final int[][] ROUTES = {
            {AudioAttributes.USAGE_MEDIA, AudioTrack.PERFORMANCE_MODE_LOW_LATENCY},
            {AudioAttributes.USAGE_GAME, AudioTrack.PERFORMANCE_MODE_LOW_LATENCY},
            {AudioAttributes.USAGE_MEDIA, AudioTrack.PERFORMANCE_MODE_NONE},
            {AudioAttributes.USAGE_GAME, AudioTrack.PERFORMANCE_MODE_NONE}};
    private static final String[] NAMES = {"M+", "G+", "M", "G"};
    private int route;
    private String tried = "";
    /** Mode suara langsung Android (AAudio MMAP): 2 atau 3 berarti TV mendukung. */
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

    @Override public void run() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        chooseRoute();
        while (!stopped) {
            try {
                if (mixer.idle()) {
                    Thread.sleep(50);
                    continue;
                }
                play(route, 0);
            } catch (InterruptedException e) {
                return;
            } catch (RuntimeException e) {
                e.printStackTrace();
                route = 0;
                try {
                    Thread.sleep(500);
                } catch (InterruptedException stop) {
                    return;
                }
            }
        }
    }

    /** Memutar hening sebentar di tiap jalur, mengukur delay-nya, lalu memilih yang terpendek. */
    private void chooseRoute() {
        int best = Integer.MAX_VALUE;
        for (int i = 0; i < ROUTES.length && !stopped && mixer.idle(); i++) {
            int ms;
            try {
                ms = play(i, 1500);
            } catch (RuntimeException e) {
                ms = -1;
            }
            tried += (i == 0 ? "" : " ") + NAMES[i] + ms;
            if (ms > 0 && ms < best - 4) {       // selisih kecil tidak berarti: utamakan yang lebih awal
                best = ms;
                route = i;
            }
        }
    }

    /** probeMs 0: mainkan mic sampai semua HP pergi. Selain itu: uji selama sekian ms. Hasilnya delay terakhir, -1 kalau tidak terukur. */
    private int play(int way, int probeMs) {
        int min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(ROUTES[way][0])
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
                .setPerformanceMode(ROUTES[way][1])
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(Math.max(min, burst * 4 * 4))
                .build();
        int measured = -1;
        try {
            track.setBufferSizeInFrames(burst * 2);
            int chunk = Math.min(burst, rate / 200);            // paling banyak 5 ms sekali olah
            float[] mix = new float[chunk * 2];
            short[] pcm = new short[chunk * 2];
            AudioTimestamp ts = new AudioTimestamp();
            long frames = 0, check = rate / 4, calm = 0, patience = 8L * rate;
            int underruns = -1;
            boolean shrunk = false;
            track.play();
            while (!stopped && (probeMs > 0 ? frames < (long) rate * probeMs / 1000 : !mixer.idle())) {
                if (probeMs == 0) {
                    mixer.render(mix, chunk);
                    for (int i = 0; i < pcm.length; i++) pcm[i] = (short) (mix[i] * 32767);
                }
                if (track.write(pcm, 0, pcm.length) < 0) return -1; // keluaran berganti (mis. HDMI): buat ulang
                frames += chunk;
                calm += chunk;
                if (frames < check) continue;
                check = frames + rate / 4;
                int now = track.getUnderrunCount(), size = track.getBufferSizeInFrames();
                // underrun saat baru mulai (underruns < 0) wajar, jangan dihitung
                if (underruns >= 0 && now > underruns) {
                    if (shrunk) patience = Math.min(300L * rate, patience * 2); // tadi kependekan: jangan cepat-cepat dicoba lagi
                    track.setBufferSizeInFrames(Math.min(track.getBufferCapacityInFrames(), size + burst / 2));
                    shrunk = false;
                    calm = 0;
                } else if (calm > patience && size > burst) {
                    track.setBufferSizeInFrames(size - burst / 2);
                    shrunk = true;
                    calm = 0;
                }
                underruns = now;
                if (track.getTimestamp(ts)) {
                    long heard = ts.framePosition + (System.nanoTime() - ts.nanoTime) * rate / 1_000_000_000L;
                    measured = (int) Math.max(0, Math.min(999, (frames - heard) * 1000 / rate));
                }
                if (probeMs > 0) continue;
                mixer.outputMs = measured >= 0 ? measured : track.getBufferSizeInFrames() * 1000 / rate;
                mixer.outputInfo = Build.MANUFACTURER + " " + Build.MODEL + " A" + Build.VERSION.RELEASE + ", " + NAMES[way]
                        + (track.getPerformanceMode() == AudioTrack.PERFORMANCE_MODE_LOW_LATENCY ? " cepat" : " biasa")
                        + ", antre " + track.getBufferSizeInFrames() * 1000 / rate + " ms, " + burst + "/" + rate
                        + ", putus " + now + ", uji " + tried + ", ke " + device(track.getRoutedDevice()) + ", mmap " + mmap;
            }
        } finally {
            track.release();
        }
        return measured;
    }
}
