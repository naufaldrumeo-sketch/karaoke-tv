// Keluaran suara AAudio. Di TV yang mendukung MMAP, suara ditulis langsung ke memori perangkat suara
// tanpa melewati antrean pencampur Android.
#include <aaudio/AAudio.h>
#include <dlfcn.h>
#include <jni.h>
#include <stdbool.h>
#include <stdint.h>
#include <time.h>

#define S(h) ((AAudioStream *) (intptr_t) (h))
#define F(ret, name) JNIEXPORT ret JNICALL Java_id_karaoke_tv_Direct_##name

/** info: [0] mmap dipakai, [1] eksklusif, [2] burst, [3] kapasitas. Hasil 0 = gagal, kode galat di info[0]. */
F(jlong, open)(JNIEnv *env, jclass c, jint rate, jintArray info) {
    AAudioStreamBuilder *b = NULL;
    AAudioStream *s = NULL;
    jint out[4] = {0, 0, 0, 0};
    aaudio_result_t r = AAudio_createStreamBuilder(&b);
    if (r == AAUDIO_OK) {
        AAudioStreamBuilder_setDirection(b, AAUDIO_DIRECTION_OUTPUT);
        AAudioStreamBuilder_setSharingMode(b, AAUDIO_SHARING_MODE_EXCLUSIVE);
        AAudioStreamBuilder_setPerformanceMode(b, AAUDIO_PERFORMANCE_MODE_LOW_LATENCY);
        AAudioStreamBuilder_setFormat(b, AAUDIO_FORMAT_PCM_I16);
        AAudioStreamBuilder_setChannelCount(b, 2);
        AAudioStreamBuilder_setSampleRate(b, rate);
        r = AAudioStreamBuilder_openStream(b, &s);
        AAudioStreamBuilder_delete(b);
    }
    if (r == AAUDIO_OK && (AAudioStream_getFormat(s) != AAUDIO_FORMAT_PCM_I16 || AAudioStream_getChannelCount(s) != 2
            || AAudioStream_getSampleRate(s) != rate)) r = AAUDIO_ERROR_INVALID_FORMAT;
    if (r == AAUDIO_OK) r = AAudioStream_requestStart(s);
    if (r != AAUDIO_OK) {
        if (s) AAudioStream_close(s);
        out[0] = r;
        (*env)->SetIntArrayRegion(env, info, 0, 4, out);
        return 0;
    }
    // fungsi ini ada di libaaudio, tetapi tidak dicantumkan di header NDK
    bool (*used)(AAudioStream *) = (bool (*)(AAudioStream *)) dlsym(RTLD_DEFAULT, "AAudioStream_isMMapUsed");
    out[0] = used && used(s);
    out[1] = AAudioStream_getSharingMode(s) == AAUDIO_SHARING_MODE_EXCLUSIVE;
    out[2] = AAudioStream_getFramesPerBurst(s);
    out[3] = AAudioStream_getBufferCapacityInFrames(s);
    (*env)->SetIntArrayRegion(env, info, 0, 4, out);
    return (jlong) (intptr_t) s;
}

/** Menunggu sampai semuanya masuk. false kalau perangkat suara berganti atau macet. */
F(jboolean, write)(JNIEnv *env, jclass c, jlong h, jshortArray pcm, jint frames) {
    int16_t buf[2048];
    if (frames > 1024) return JNI_FALSE;
    (*env)->GetShortArrayRegion(env, pcm, 0, frames * 2, buf);
    for (int done = 0, stuck = 0; done < frames;) {
        aaudio_result_t r = AAudioStream_write(S(h), buf + done * 2, frames - done, 100000000LL);
        if (r < 0 || (r == 0 && ++stuck > 5)) return JNI_FALSE;
        done += r;
    }
    return JNI_TRUE;
}

F(jint, underruns)(JNIEnv *env, jclass c, jlong h) { return AAudioStream_getXRunCount(S(h)); }
F(jint, size)(JNIEnv *env, jclass c, jlong h) { return AAudioStream_getBufferSizeInFrames(S(h)); }
F(jint, resize)(JNIEnv *env, jclass c, jlong h, jint n) { return AAudioStream_setBufferSizeInFrames(S(h), n); }

/** ms dari tulisan terakhir sampai terdengar, -1 kalau belum diketahui. */
F(jint, latency)(JNIEnv *env, jclass c, jlong h) {
    int64_t pos, at;
    if (AAudioStream_getTimestamp(S(h), CLOCK_MONOTONIC, &pos, &at) != AAUDIO_OK) return -1;
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    int64_t rate = AAudioStream_getSampleRate(S(h));
    int64_t heard = pos + (t.tv_sec * 1000000000LL + t.tv_nsec - at) * rate / 1000000000LL;
    int64_t ms = (AAudioStream_getFramesWritten(S(h)) - heard) * 1000 / rate;
    return ms < 0 ? 0 : ms > 999 ? 999 : (jint) ms;
}

F(void, close)(JNIEnv *env, jclass c, jlong h) {
    AAudioStream_requestStop(S(h));
    AAudioStream_close(S(h));
}
