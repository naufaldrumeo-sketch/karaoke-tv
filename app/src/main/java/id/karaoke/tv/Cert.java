package id.karaoke.tv;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.net.InetAddress;
import java.security.KeyPair;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** Sertifikat X.509 buatan sendiri. HTTPS wajib agar browser HP mengizinkan mikrofon. */
final class Cert {
    private static final long DAY = 86_400_000L;
    private static final byte[] SHA256_RSA = tlv(0x30, tlv(0x06, hex("2a864886f70d01010b")), tlv(0x05));

    private Cert() {}

    static X509Certificate create(KeyPair keys, String ip) throws Exception {
        byte[] name = tlv(0x30, tlv(0x31, tlv(0x30, tlv(0x06, hex("550403")), tlv(0x0c, "Karaoke TV".getBytes("UTF-8")))));
        byte[] san = tlv(0x30, tlv(0x87, InetAddress.getByName(ip).getAddress()));
        byte[] serverAuth = tlv(0x30, tlv(0x06, hex("2b06010505070301")));
        byte[] extensions = tlv(0xa3, tlv(0x30,
                tlv(0x30, tlv(0x06, hex("551d11")), tlv(0x04, san)),
                tlv(0x30, tlv(0x06, hex("551d25")), tlv(0x04, serverAuth))));
        long now = System.currentTimeMillis();
        byte[] tbs = tlv(0x30,
                tlv(0xa0, tlv(0x02, new byte[]{2})),
                tlv(0x02, new BigInteger(64, new SecureRandom()).add(BigInteger.ONE).toByteArray()),
                SHA256_RSA, name,
                tlv(0x30, time(now - 2 * DAY), time(now + 395 * DAY)),
                name, keys.getPublic().getEncoded(), extensions);
        Signature signer = Signature.getInstance("SHA256withRSA");
        signer.initSign(keys.getPrivate());
        signer.update(tbs);
        byte[] der = tlv(0x30, tbs, SHA256_RSA, tlv(0x03, new byte[]{0}, signer.sign()));
        return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
    }

    private static byte[] time(long ms) throws Exception {
        SimpleDateFormat f = new SimpleDateFormat("yyyyMMddHHmmss'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        String s = f.format(new Date(ms));
        // RFC 5280: UTCTime sampai 2049, GeneralizedTime sesudahnya
        return s.compareTo("2050") < 0 ? tlv(0x17, s.substring(2).getBytes("US-ASCII")) : tlv(0x18, s.getBytes("US-ASCII"));
    }

    private static byte[] tlv(int tag, byte[]... parts) {
        int n = 0;
        for (byte[] p : parts) n += p.length;
        ByteArrayOutputStream out = new ByteArrayOutputStream(n + 5);
        out.write(tag);
        if (n < 128) {
            out.write(n);
        } else {
            byte[] len = BigInteger.valueOf(n).toByteArray();
            int skip = len[0] == 0 ? 1 : 0;
            out.write(0x80 | (len.length - skip));
            out.write(len, skip, len.length - skip);
        }
        for (byte[] p : parts) out.write(p, 0, p.length);
        return out.toByteArray();
    }

    private static byte[] hex(String s) {
        byte[] out = new byte[s.length() / 2];
        for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16);
        return out;
    }
}
