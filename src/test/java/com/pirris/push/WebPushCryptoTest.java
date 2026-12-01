package com.pirris.push;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

import org.junit.jupiter.api.Test;

/** RFC 8291 appendix A vector (exact ciphertext) and the RFC 8292 VAPID JWT. */
class WebPushCryptoTest {

    private static final String UA_PUBLIC =
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String AS_PUBLIC =
            "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    private static final String AS_PRIVATE = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
    private static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";
    private static final String SALT = "DGv6ra1nlYgDCS1FRnbzlw";
    private static final String EXPECTED = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml"
            + "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT"
            + "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";

    @Test
    void matchesRfc8291Vector() throws Exception {
        KeyPair as = new KeyPair(WebPushCrypto.decodePublicKey(WebPushCrypto.fromBase64Url(AS_PUBLIC)),
                WebPushCrypto.decodePrivateKey(WebPushCrypto.fromBase64Url(AS_PRIVATE)));
        byte[] body = WebPushCrypto.encrypt("When I grow up, I want to be a watermelon".getBytes(StandardCharsets.UTF_8),
                WebPushCrypto.fromBase64Url(UA_PUBLIC), WebPushCrypto.fromBase64Url(AUTH), as,
                WebPushCrypto.fromBase64Url(SALT));
        assertEquals(EXPECTED, WebPushCrypto.base64Url(body));
    }

    @Test
    void randomEncryptionHasHeaderAndFreshKeys() throws Exception {
        byte[] ua = WebPushCrypto.fromBase64Url(UA_PUBLIC);
        byte[] a = WebPushCrypto.encrypt(new byte[] { 1, 2, 3 }, ua, WebPushCrypto.fromBase64Url(AUTH));
        byte[] b = WebPushCrypto.encrypt(new byte[] { 1, 2, 3 }, ua, WebPushCrypto.fromBase64Url(AUTH));
        // salt(16) + rs(4) + idlen(1) + key(65) + payload(3) + delimiter(1) + tag(16)
        assertEquals(16 + 4 + 1 + 65 + 3 + 1 + 16, a.length);
        assertEquals(65, a[20]);
        assertTrue(!java.util.Arrays.equals(a, b));
    }

    @Test
    void rejectsPointOffCurve() {
        byte[] bad = WebPushCrypto.fromBase64Url(UA_PUBLIC);
        bad[64] ^= 1;
        org.junit.jupiter.api.Assertions.assertThrows(java.security.GeneralSecurityException.class,
                () -> WebPushCrypto.encrypt(new byte[] { 1 }, bad, new byte[16]));
    }

    /**
     * The %test pair was produced with the openssl recipe used by dev.sh,
     * stack.env.example and native-smoke.sh: its private scalar must sign what
     * its public point verifies.
     */
    @Test
    void opensslRecipeProducesAMatchingPair() throws Exception {
        String publicKey = "BK77n3yu8YdqmKiCKyGW7xjhArATf0uy6tT7d0B478U9OjDw92H9wg4PIOzJPKhBilRm5XQm71QBq8uRda8OxQg";
        var privateKey = WebPushCrypto.decodePrivateKey(
                WebPushCrypto.fromBase64Url("3CcXT5VnaQeaLASyvLEIXP2A4MqF-VWA_M5GTgsCS5s"));
        String jwt = WebPushCrypto.vapidJwt("https://push.example.net", "mailto:a@b.it", 1, privateKey);
        String[] parts = jwt.split("\\.");
        Signature verify = Signature.getInstance("SHA256withECDSAinP1363Format");
        verify.initVerify(WebPushCrypto.decodePublicKey(WebPushCrypto.fromBase64Url(publicKey)));
        verify.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        assertTrue(verify.verify(WebPushCrypto.fromBase64Url(parts[2])));
    }

    @Test
    void vapidJwtIsVerifiable() throws Exception {
        KeyPair pair = WebPushCrypto.generateKeyPair();
        String header = WebPushCrypto.vapidHeader("https://push.example.net/abc?x=1", "mailto:a@b.it", 1000,
                WebPushCrypto.base64Url(WebPushCrypto.encodePublicKey(pair.getPublic())), pair.getPrivate());
        assertTrue(header.startsWith("vapid t="));
        String jwt = header.substring("vapid t=".length(), header.indexOf(", k="));
        String[] parts = jwt.split("\\.");
        assertEquals(3, parts.length);
        String claims = new String(WebPushCrypto.fromBase64Url(parts[1]), StandardCharsets.UTF_8);
        assertTrue(claims.contains("\"aud\":\"https://push.example.net\""), claims);
        assertTrue(claims.contains("\"exp\":" + (1000 + 12 * 3600)), claims);
        assertTrue(claims.contains("\"sub\":\"mailto:a@b.it\""), claims);
        byte[] sig = WebPushCrypto.fromBase64Url(parts[2]);
        assertEquals(64, sig.length);
        Signature verify = Signature.getInstance("SHA256withECDSAinP1363Format");
        PublicKey pub = KeyFactory.getInstance("EC")
                .generatePublic(new X509EncodedKeySpec(pair.getPublic().getEncoded()));
        verify.initVerify(pub);
        verify.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        assertTrue(verify.verify(sig));
        assertTrue(Base64.getUrlDecoder().decode(parts[0]).length > 0);
    }
}
