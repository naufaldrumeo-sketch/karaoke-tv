package id.karaoke.tv;

import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.BindException;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Base64;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/**
 * Dua pintu: HTTPS di WiFi untuk HP, dan HTTP khusus localhost untuk halaman TV.
 * Tidak memakai kelas Android supaya bisa diuji di komputer biasa.
 */
final class Server {
    static final String REPO = "naufaldrumeo-sketch/karaoke-tv";

    interface Host {
        /** null kalau berkas tidak ada. */
        InputStream asset(String name) throws IOException;
        String get(String key);
        void put(String key, String value);
        int version();
        void install(String url);
        Mixer mixer();
    }

    private static final int MAX_BODY = 256 * 1024;
    private static final int CACHE_MAX = 200;

    private final Host host;
    private final int localPort, lanPort;
    private final ExecutorService pool =
            new ThreadPoolExecutor(2, 64, 30, TimeUnit.SECONDS, new SynchronousQueue<Runnable>());
    private final AtomicInteger ids = new AtomicInteger(), polls = new AtomicInteger();
    private final LinkedBlockingQueue<String> joins = new LinkedBlockingQueue<>(16);
    private final Map<String, SynchronousQueue<String>> waiting = new ConcurrentHashMap<>();
    private final Map<String, String> cache = Collections.synchronizedMap(new LinkedHashMap<String, String>(64, .75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, String> e) { return size() > CACHE_MAX; }
    });
    private final String code;
    private ServerSocket local, lan;
    private volatile String ip = "", problem = "";
    private volatile int openPort;
    private volatile boolean closed;
    private int wrongCodes;
    private long lockedUntil;

    Server(Host host, int localPort, int lanPort) {
        this.host = host;
        this.localPort = localPort;
        this.lanPort = lanPort;
        String saved = host.get("code");
        if (saved == null) {
            saved = String.valueOf(1000 + new SecureRandom().nextInt(9000));
            host.put("code", saved);
        }
        code = saved;
    }

    void start() throws IOException {
        local = new ServerSocket(localPort, 32, InetAddress.getByName("127.0.0.1"));
        listen(local, true);
    }

    synchronized void stop() {
        closed = true;
        close(local);
        close(lan);
        pool.shutdownNow();
    }

    private static void close(ServerSocket s) {
        if (s != null) try { s.close(); } catch (IOException ignored) { }
    }

    private void listen(final ServerSocket server, final boolean isLocal) {
        Thread t = new Thread(() -> {
            while (!closed && !server.isClosed()) {
                try {
                    final Socket s = server.accept();
                    try {
                        pool.execute(() -> serve(s, isLocal));
                    } catch (RuntimeException full) {
                        s.close();
                    }
                } catch (IOException e) {
                    if (server.isClosed()) return;
                }
            }
        }, isLocal ? "tv-http" : "hp-https");
        t.setDaemon(true);
        t.start();
    }

    /** Alamat WiFi bisa berganti; sertifikat dan pintu HTTPS mengikuti. */
    private synchronized void ensureLan() {
        if (closed) return; // server lama tidak boleh membuka pintu lagi dan merebut port
        String now = lanIp();
        if (now.equals(ip) && (now.isEmpty() || lan != null)) return;
        close(lan);
        lan = null;
        ip = now;
        problem = "";
        if (now.isEmpty()) return;
        try {
            KeyStore store = identity(now);
            KeyManagerFactory kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            kmf.init(store, new char[0]);
            SSLContext tls = SSLContext.getInstance("TLS");
            tls.init(kmf.getKeyManagers(), null, null);
            lan = open(tls);
            openPort = lan.getLocalPort();
            listen(lan, false);
        } catch (Exception e) {
            e.printStackTrace();
            lan = null;
            problem = String.valueOf(e.getMessage());
        }
    }

    /** Port biasa masih dipakai (sesi lama atau aplikasi lain): pakai port berikutnya, QR ikut menyesuaikan. */
    private ServerSocket open(SSLContext tls) throws IOException {
        for (int port = lanPort; ; port++) {
            try {
                return tls.getServerSocketFactory().createServerSocket(port, 32);
            } catch (BindException busy) {
                if (port == lanPort + 5) throw busy;
            }
        }
    }

    /** Kunci dan sertifikat disimpan, supaya HP tidak diperingatkan lagi tiap TV dinyalakan. */
    private KeyStore identity(String address) throws Exception {
        CertificateFactory x509 = CertificateFactory.getInstance("X.509");
        PrivateKey key = null;
        X509Certificate cert = null;
        if (address.equals(host.get("tlsIp"))) try {
            key = KeyFactory.getInstance("RSA").generatePrivate(
                    new PKCS8EncodedKeySpec(Base64.getDecoder().decode(host.get("tlsKey"))));
            cert = (X509Certificate) x509.generateCertificate(
                    new ByteArrayInputStream(Base64.getDecoder().decode(host.get("tlsCert"))));
            cert.checkValidity(new Date(System.currentTimeMillis() + 7 * 86_400_000L));
        } catch (Exception stale) {
            key = null;
        }
        if (key == null) {
            KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
            gen.initialize(2048);
            KeyPair pair = gen.generateKeyPair();
            key = pair.getPrivate();
            cert = Cert.create(pair, address);
            host.put("tlsKey", Base64.getEncoder().encodeToString(key.getEncoded()));
            host.put("tlsCert", Base64.getEncoder().encodeToString(cert.getEncoded()));
            host.put("tlsIp", address);
        }
        KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
        store.load(null, null);
        store.setKeyEntry("tv", key, new char[0], new Certificate[]{cert});
        return store;
    }

    static String lanIp() {
        String found = "";
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                try {
                    if (!n.isUp() || n.isLoopback() || n.isPointToPoint()) continue;
                } catch (IOException gone) {
                    continue; // satu antarmuka bermasalah tidak boleh menggagalkan yang lain
                }
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLinkLocalAddress()) continue;
                    if (n.getName().startsWith("wlan") || n.getName().startsWith("eth")) return a.getHostAddress();
                    if (found.isEmpty()) found = a.getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        if (!found.isEmpty()) return found;
        // Cadangan: tanya sistem alamat mana yang dipakai ke internet (UDP connect tidak mengirim apa pun)
        try (DatagramSocket s = new DatagramSocket()) {
            s.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[]{8, 8, 8, 8}), 53));
            InetAddress a = s.getLocalAddress();
            if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
        } catch (Exception ignored) { }
        return "";
    }

    // ---------- HTTP ----------

    private static final class Req {
        String method = "", path = "", body = "";
        final Map<String, String> query = new HashMap<>(), head = new HashMap<>();
    }

    private static final class Fail extends Exception {
        final int status;
        Fail(int status, String reason) { super(reason); this.status = status; }
    }

    private void serve(Socket socket, boolean isLocal) {
        try (Socket s = socket) {
            s.setSoTimeout(15_000);
            s.setTcpNoDelay(true);
            InputStream in = new BufferedInputStream(s.getInputStream());
            Req r = read(in);
            if (r == null) return;
            OutputStream out = s.getOutputStream();
            try {
                if (!isLocal && r.path.equals("/mic")) {
                    mic(s, in, out, r);
                    return;
                }
                if (r.method.equals("GET") && !r.path.startsWith("/api/")) {
                    file(out, r.path, isLocal);
                } else {
                    String json = isLocal ? local(r) : phone(r);
                    send(out, 200, "application/json", json.getBytes("UTF-8"), false);
                }
            } catch (Fail f) {
                send(out, f.status, "application/json", ("{\"error\":" + quote(f.getMessage()) + "}").getBytes("UTF-8"), false);
            }
        } catch (IOException | InterruptedException ignored) {
            // sambungan putus atau browser menolak sertifikat: tidak ada yang perlu dilakukan
        }
    }

    private static Req read(InputStream in) throws IOException {
        String line = line(in);
        if (line == null) return null;
        String[] p = line.split(" ");
        if (p.length < 2) return null;
        Req r = new Req();
        r.method = p[0];
        int q = p[1].indexOf('?');
        r.path = q < 0 ? p[1] : p[1].substring(0, q);
        try {
            if (q >= 0) for (String kv : p[1].substring(q + 1).split("&")) {
                int e = kv.indexOf('=');
                if (e > 0) r.query.put(kv.substring(0, e), URLDecoder.decode(kv.substring(e + 1), "UTF-8"));
            }
            for (int i = 0; i < 100 && (line = line(in)) != null && !line.isEmpty(); i++) {
                int c = line.indexOf(':');
                if (c > 0) r.head.put(line.substring(0, c).toLowerCase(Locale.ROOT), line.substring(c + 1).trim());
            }
            String len = r.head.get("content-length");
            int n = len == null ? 0 : Integer.parseInt(len);
            if (n < 0 || n > MAX_BODY) return null;
            byte[] b = new byte[n];
            for (int got = 0; got < n; ) {
                int k = in.read(b, got, n - got);
                if (k < 0) return null;
                got += k;
            }
            r.body = new String(b, "UTF-8");
        } catch (IllegalArgumentException bad) {
            return null;
        }
        return r;
    }

    private static String line(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        for (int c; (c = in.read()) >= 0; ) {
            if (c == '\n') return b.toString("UTF-8").trim();
            if (b.size() > 8192) return null;
            b.write(c);
        }
        return null;
    }

    private static void send(OutputStream out, int status, String type, byte[] body, boolean cacheable) throws IOException {
        out.write(("HTTP/1.1 " + status + " OK\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
                + "\r\nCache-Control: " + (cacheable ? "max-age=86400" : "no-store")
                + "\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY"
                + "\r\nReferrer-Policy: strict-origin-when-cross-origin\r\nConnection: close\r\n\r\n").getBytes("US-ASCII"));
        out.write(body);
        out.flush();
    }

    private void file(OutputStream out, String path, boolean isLocal) throws IOException, Fail {
        String name = path.equals("/") ? (isLocal ? "tv.html" : "hp.html") : path.substring(1);
        InputStream in = name.matches("[a-z0-9-]+\\.[a-z0-9]+") ? host.asset(name) : null;
        if (in == null) throw new Fail(404, "notfound");
        String ext = name.substring(name.indexOf('.') + 1);
        String type = ext.equals("html") ? "text/html; charset=utf-8" : ext.equals("css") ? "text/css; charset=utf-8"
                : ext.equals("js") ? "text/javascript; charset=utf-8" : ext.equals("woff2") ? "font/woff2" : ext.equals("png") ? "image/png" : "application/octet-stream";
        send(out, 200, type, all(in), ext.equals("woff2"));
    }

    private static byte[] all(InputStream src) throws IOException {
        try (InputStream in = src) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            return b.toByteArray();
        }
    }

    // ---------- API untuk HP ----------

    private String phone(Req r) throws IOException, Fail, InterruptedException {
        checkCode(r.head.get("x-kode"));
        switch (r.method + " " + r.path) {
            case "POST /api/join": return join(r.body);
            case "GET /api/search": return search(r.query.get("q"), "1".equals(r.query.get("asli")));
            case "GET /api/video": return video(r.query.get("id"));
            case "GET /api/info": return "{\"key\":" + (host.get("key") != null) + "}";
            case "POST /api/key":
                String key = r.body.trim();
                if (!key.matches("[A-Za-z0-9_-]{20,80}")) throw new Fail(400, "badkey");
                host.put("key", key);
                return "{}";
            default: throw new Fail(404, "notfound");
        }
    }

    private synchronized void checkCode(String given) throws Fail {
        long now = System.currentTimeMillis();
        if (now < lockedUntil) throw new Fail(429, "locked");
        if (code.equals(given)) {
            wrongCodes = 0;
            return;
        }
        if (++wrongCodes >= 10) {
            wrongCodes = 0;
            lockedUntil = now + 60_000;
        }
        throw new Fail(401, "code");
    }

    private String join(String body) throws Fail, InterruptedException {
        String id = String.valueOf(ids.incrementAndGet());
        SynchronousQueue<String> slot = new SynchronousQueue<>();
        waiting.put(id, slot);
        try {
            if (!joins.offer("{\"id\":" + id + ",\"req\":" + quote(body) + "}")) throw new Fail(503, "busy");
            String answer = slot.poll(12, TimeUnit.SECONDS);
            if (answer == null) throw new Fail(504, "tv");
            // WebView menyamarkan alamat lokal sebagai xxx.local; HP lebih mudah memakai IP aslinya
            return answer.replaceAll("[0-9a-f-]{36}\\.local", ip);
        } finally {
            waiting.remove(id);
        }
    }

    /** WebSocket berisi PCM 16-bit mono 48 kHz dari HP, langsung ke pencampur suara. */
    private void mic(Socket s, InputStream in, OutputStream out, Req r) throws IOException, Fail {
        checkCode(r.query.get("k"));
        String key = r.head.get("sec-websocket-key"), id = r.query.get("id");
        if (key == null || id == null || !id.matches("[0-9a-f]{8,40}")) throw new Fail(400, "ws");
        String accept;
        try {
            accept = Base64.getEncoder().encodeToString(java.security.MessageDigest.getInstance("SHA-1")
                    .digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes("US-ASCII")));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new Fail(500, "ws");
        }
        out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
                + accept + "\r\n\r\n").getBytes("US-ASCII"));
        out.flush();
        s.setSoTimeout(4000);
        Thread.currentThread().setPriority(Thread.MAX_PRIORITY);
        Mixer mixer = host.mixer();
        Mixer.Strip strip = mixer.open(id);
        byte[] b = new byte[16384];
        try {
            while (!closed) {
                fill(in, b, 2);
                int op = b[0] & 15, len = b[1] & 127;
                if ((b[1] & 128) == 0 || op == 8) return;
                if (len == 126) {
                    fill(in, b, 2);
                    len = (b[0] & 255) << 8 | b[1] & 255;
                }
                if (len > b.length - 4) return;
                fill(in, b, len + 4);
                for (int i = 0; i < len; i++) b[i + 4] ^= b[i & 3];
                if (op == 2) strip.push(b, 4, len);
            }
        } finally {
            mixer.close(id, strip);
            Thread.currentThread().setPriority(Thread.NORM_PRIORITY);
        }
    }

    private static void fill(InputStream in, byte[] b, int n) throws IOException {
        for (int got = 0; got < n; ) {
            int k = in.read(b, got, n - got);
            if (k < 0) throw new IOException("putus");
            got += k;
        }
    }

    // ---------- API untuk halaman TV ----------

    private String local(Req r) throws IOException, Fail, InterruptedException {
        // Header khusus + Host menahan situs lain (mis. iframe) agar tidak memanggil API ini
        String h = r.head.get("host");
        if (r.head.get("x-tv") == null || h == null || !h.startsWith("localhost:")) throw new Fail(403, "forbidden");
        switch (r.method + " " + r.path) {
            case "GET /api/info":
                ensureLan();
                return "{\"ip\":" + quote(ip) + ",\"port\":" + openPort + ",\"problem\":" + quote(problem) + ",\"code\":" + quote(code)
                        + ",\"version\":" + host.version() + ",\"ready\":" + (lan != null) + ",\"native\":" + (host.mixer() != null)
                        + ",\"direct\":" + !"0".equals(host.get("langsung")) + "}";
            case "GET /api/mics": return host.mixer().stats();
            case "POST /api/fx":
                host.mixer().fx(r.query.get("id"), r.body.split(","));
                return "{}";
            case "GET /api/next":
                int turn = polls.incrementAndGet();
                String j = joins.poll(10, TimeUnit.SECONDS);
                // halaman TV sudah dimuat ulang: serahkan permintaan ini ke halaman yang baru
                if (j != null && turn != polls.get()) {
                    joins.offer(j);
                    j = null;
                }
                return j == null ? "null" : j;
            case "POST /api/answer":
                SynchronousQueue<String> slot = waiting.get(r.query.get("id"));
                if (slot != null) slot.offer(r.body, 2, TimeUnit.SECONDS);
                return "{}";
            case "GET /api/search": return search(r.query.get("q"), "1".equals(r.query.get("asli")));
            case "GET /api/release":
                return fetch("https://api.github.com/repos/" + REPO + "/releases/latest");
            case "POST /api/direct":
                host.put("langsung", r.body.equals("0") ? "0" : "1");
                return "{}";
            case "POST /api/install":
                if (!r.body.startsWith("https://github.com/" + REPO + "/releases/download/")) throw new Fail(400, "url");
                host.install(r.body);
                return "{}";
            default: throw new Fail(404, "notfound");
        }
    }

    // ---------- YouTube ----------

    private String search(String q, boolean asli) throws IOException, Fail {
        q = q == null ? "" : q.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
        if (q.isEmpty() || q.length() > 100) throw new Fail(400, "query");
        String ck = (asli ? "asli:" : "") + q;
        String hit = cache.get(ck);
        if (hit != null) return hit;
        String key = host.get("key");
        if (key == null) throw new Fail(428, "nokey");
        String words = asli || q.contains("karaoke") ? q : q + " karaoke";
        String json = fetch("https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true"
                + "&maxResults=20&fields=items(id/videoId,snippet(title,channelTitle))"
                + "&q=" + URLEncoder.encode(words, "UTF-8") + "&key=" + key);
        cache.put(ck, json);
        return json;
    }

    private String video(String id) throws IOException, Fail {
        if (id == null || !id.matches("[A-Za-z0-9_-]{11}")) throw new Fail(400, "id");
        return fetch("https://www.youtube.com/oembed?format=json&url=https://youtu.be/" + id);
    }

    private static String fetch(String url) throws IOException, Fail {
        HttpURLConnection c;
        int status;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            c.setRequestProperty("User-Agent", "karaoke-tv");
            status = c.getResponseCode();
        } catch (IOException e) {
            throw new Fail(502, "offline");
        }
        if (status == 200) return new String(all(c.getInputStream()), "UTF-8");
        InputStream err = c.getErrorStream();
        String text = err == null ? "" : new String(all(err), "UTF-8");
        if (text.contains("quotaExceeded") || text.contains("rateLimitExceeded")) throw new Fail(429, "quota");
        if (text.contains("API key") || text.contains("API_KEY")) throw new Fail(400, "badkey");
        throw new Fail(502, "remote" + status);
    }

    static String quote(String s) {
        StringBuilder b = new StringBuilder(s.length() + 16).append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 32) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }
}
