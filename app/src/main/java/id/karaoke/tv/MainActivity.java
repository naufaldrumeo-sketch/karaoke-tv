package id.karaoke.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public final class MainActivity extends Activity implements Server.Host {
    private static final int LOCAL_PORT = 8080, LAN_PORT = 8443;
    private static final String HOME = "http://localhost:" + LOCAL_PORT + "/";

    private static Server live;
    private WebView web;
    private Server server;
    private MicOutput mics;
    private SharedPreferences prefs;
    private WifiManager.WifiLock wifi;
    private volatile boolean installing;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("karaoke", MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Tanpa ini WiFi TV tidur sebentar-sebentar dan suara mic datang bergerombol (delay naik)
        WifiManager manager = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (manager != null) {
            wifi = manager.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "karaoke:mic");
            wifi.acquire();
        }
        mics = new MicOutput(this);
        mics.start();
        // Dibuka lagi sebelum layar lama selesai ditutup: lepaskan dulu port miliknya
        if (live != null) live.stop();
        server = live = new Server(this, LOCAL_PORT, LAN_PORT);
        try {
            server.start();
        } catch (IOException e) {
            Toast.makeText(this, "Port 8080 sedang dipakai aplikasi lain", Toast.LENGTH_LONG).show();
        }
        web = new WebView(this);
        web.setBackgroundColor(0xFF2A0C17);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return r.isForMainFrame() && !r.getUrl().toString().startsWith(HOME);
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate();
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(HOME);
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    /** Semua tombol remote diteruskan ke halaman, supaya fokus tidak tersangkut di pemutar YouTube. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        String key = name(e.getKeyCode());
        if (key == null) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            web.evaluateJavascript("window.tvKey?tvKey('" + key + "'):'exit'", result -> {
                if ("\"exit\"".equals(result)) finish();
            });
        }
        return true;
    }

    private static String name(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_BUTTON_A: return "ok";
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE: return "back";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return "play";
            case KeyEvent.KEYCODE_MEDIA_NEXT: return "next";
            default: return null;
        }
    }

    @Override protected void onDestroy() {
        if (wifi != null && wifi.isHeld()) wifi.release();
        server.stop();
        if (live == server) live = null;
        mics.finish();
        web.destroy();
        super.onDestroy();
    }

    // ---------- Server.Host ----------

    @Override public InputStream asset(String name) {
        try {
            return getAssets().open("web/" + name);
        } catch (IOException e) {
            return null;
        }
    }

    @Override public Mixer mixer() { return mics.mixer; }

    @Override public String get(String key) { return prefs.getString(key, null); }

    @Override public void put(String key, String value) { prefs.edit().putString(key, value).apply(); }

    @Override public int version() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    @Override public void install(final String url) {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            say("Izinkan Karaoke TV memasang aplikasi, lalu coba lagi");
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            } catch (Exception e) {
                startActivity(new Intent(Settings.ACTION_SETTINGS));
            }
            return;
        }
        if (installing) return;
        installing = true;
        say("Mengunduh versi baru");
        new Thread(() -> {
            try {
                download(url);
            } catch (Exception e) {
                say("Gagal mengunduh versi baru. Coba lagi nanti.");
            } finally {
                installing = false;
            }
        }).start();
    }

    private void download(String url) throws IOException {
        PackageInstaller installer = getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getPackageName());
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(15_000);
            c.setReadTimeout(30_000);
            try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite("app", 0, -1)) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                session.fsync(out);
            }
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast((Context) this, id, new Intent(this, InstallReceiver.class), flags).getIntentSender());
        }
    }

    private void say(final String text) {
        runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show());
    }
}
