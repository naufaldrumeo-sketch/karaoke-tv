package id.karaoke.tv;

/** Pintu ke keluaran.c (AAudio). */
final class Direct {
    static final boolean READY = load();

    private static boolean load() {
        try {
            System.loadLibrary("keluaran");
            return true;
        } catch (Throwable e) {
            return false;
        }
    }

    static native long open(int rate, int[] info);
    static native boolean write(long handle, short[] pcm, int frames);
    static native int underruns(long handle);
    static native int size(long handle);
    static native int resize(long handle, int frames);
    static native int latency(long handle);
    static native void close(long handle);

    private Direct() { }
}
