package id.karaoke.tv;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTimestamp;
import android.media.AudioTrack;
import android.os.Process;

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

    @Override public void run() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        while (!stopped) {
            try {
                if (mixer.idle()) {
                    Thread.sleep(50);
                    continue;
                }
                play();
            } catch (InterruptedException e) {
                return;
            } catch (RuntimeException e) {
                e.printStackTrace();
                try {
                    Thread.sleep(500);
                } catch (InterruptedException stop) {
                    return;
                }
            }
        }
    }

    private void play() {
        int min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
                .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(Math.max(min, burst * 4 * 4))
                .build();
        try {
            track.setBufferSizeInFrames(burst * 2);
            float[] mix = new float[burst * 2];
            short[] pcm = new short[burst * 2];
            AudioTimestamp ts = new AudioTimestamp();
            long frames = 0;
            int underruns = -1, blocks = 0, calm = 0;
            track.play();
            while (!stopped && !mixer.idle()) {
                mixer.render(mix, burst);
                for (int i = 0; i < pcm.length; i++) pcm[i] = (short) (mix[i] * 32767);
                if (track.write(pcm, 0, pcm.length) < 0) return; // keluaran berganti (mis. HDMI): buat ulang
                frames += burst;
                if (++blocks % 64 != 0) continue;
                int now = track.getUnderrunCount();
                // perangkat tidak sanggup sependek ini: tambah satu langkah saja
                // underrun saat baru mulai (underruns < 0) wajar, jangan dihitung
                int size = track.getBufferSizeInFrames();
                if (underruns >= 0 && now > underruns) {
                    track.setBufferSizeInFrames(Math.min(track.getBufferCapacityInFrames(), size + burst));
                    calm = 0;
                } else if (++calm * 64L * burst > 20L * rate && size > burst * 2) {
                    track.setBufferSizeInFrames(size - burst);  // 20 detik mulus: coba pendekkan lagi
                    calm = 0;
                }
                underruns = now;
                mixer.outputInfo = "penyangga " + track.getBufferSizeInFrames() * 1000 / rate + " ms, " + burst + "/" + rate
                        + (track.getPerformanceMode() == AudioTrack.PERFORMANCE_MODE_LOW_LATENCY ? ", cepat" : ", biasa");
                if (track.getTimestamp(ts)) {
                    long heard = ts.framePosition + (System.nanoTime() - ts.nanoTime) * rate / 1_000_000_000L;
                    mixer.outputMs = (int) Math.max(0, Math.min(999, (frames - heard) * 1000 / rate));
                } else {
                    mixer.outputMs = track.getBufferSizeInFrames() * 1000 / rate;
                }
            }
        } finally {
            track.release();
        }
    }
}
