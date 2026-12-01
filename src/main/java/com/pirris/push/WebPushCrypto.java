package com.pirris.push;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Web Push cryptography with the JDK only (no BouncyCastle, so the native image
 * needs no extra security provider): RFC 8291 message encryption
 * ({@code aes128gcm}) and the RFC 8292 VAPID JWT (ES256).
 *
 * <p>Uses the standard {@code EC} key pair generator / key agreement,
 * {@code HmacSHA256} (HKDF), {@code AES/GCM/NoPadding} and
 * {@code SHA256withECDSAinP1363Format}.</p>
 */
public final class WebPushCrypto {

    private static final String CURVE = "secp256r1";
    private static final int RECORD_SIZE = 4096;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();

    private WebPushCrypto() {
    }

    // ---- Encoding helpers ----

    public static String base64Url(byte[] data) {
        return B64.encodeToString(data);
    }

    public static byte[] fromBase64Url(String value) {
        return Base64.getUrlDecoder().decode(value.trim());
    }

    // ---- Keys ----

    private static ECParameterSpec curve() throws GeneralSecurityException {
        AlgorithmParameters params = AlgorithmParameters.getInstance("EC");
        params.init(new ECGenParameterSpec(CURVE));
        return params.getParameterSpec(ECParameterSpec.class);
    }

    /** Uncompressed 65-byte point ({@code 0x04 || X || Y}) of a P-256 public key. */
    public static byte[] encodePublicKey(PublicKey key) {
        ECPoint point = ((ECPublicKey) key).getW();
        byte[] out = new byte[65];
        out[0] = 0x04;
        System.arraycopy(fixed32(point.getAffineX()), 0, out, 1, 32);
        System.arraycopy(fixed32(point.getAffineY()), 0, out, 33, 32);
        return out;
    }

    /** Parses an uncompressed P-256 point; rejects anything that is not on the curve. */
    public static PublicKey decodePublicKey(byte[] point) throws GeneralSecurityException {
        if (point == null || point.length != 65 || point[0] != 0x04) {
            throw new GeneralSecurityException("Chiave pubblica P-256 non valida.");
        }
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(point, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(point, 33, 65));
        // KeyFactory validates the point against the curve when the key is used for agreement
        // (SunEC rejects points off the curve); check explicitly as well (RFC 8291 section 7).
        ECParameterSpec spec = curve();
        BigInteger p = ((java.security.spec.ECFieldFp) spec.getCurve().getField()).getP();
        BigInteger lhs = y.multiply(y).mod(p);
        BigInteger rhs = x.pow(3).add(spec.getCurve().getA().multiply(x)).add(spec.getCurve().getB()).mod(p);
        if (!lhs.equals(rhs)) {
            throw new GeneralSecurityException("Punto non sulla curva P-256.");
        }
        return KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x, y), spec));
    }

    /** Private key from the raw 32-byte scalar. */
    public static PrivateKey decodePrivateKey(byte[] scalar) throws GeneralSecurityException {
        return KeyFactory.getInstance("EC")
                .generatePrivate(new ECPrivateKeySpec(new BigInteger(1, scalar), curve()));
    }

    public static KeyPair generateKeyPair() throws GeneralSecurityException {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec(CURVE), RANDOM);
        return generator.generateKeyPair();
    }

    private static byte[] fixed32(BigInteger value) {
        byte[] raw = value.toByteArray();
        byte[] out = new byte[32];
        if (raw.length > 32) {
            System.arraycopy(raw, raw.length - 32, out, 0, 32);
        } else {
            System.arraycopy(raw, 0, out, 32 - raw.length, raw.length);
        }
        return out;
    }

    // ---- RFC 8291 encryption ----

    /** Encrypts with a fresh ephemeral key and random salt. */
    public static byte[] encrypt(byte[] payload, byte[] uaPublic, byte[] authSecret)
            throws GeneralSecurityException {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        return encrypt(payload, uaPublic, authSecret, generateKeyPair(), salt);
    }

    /**
     * Encrypts one message into a single {@code aes128gcm} record (RFC 8188 header
     * included). Deterministic given the sender key pair and salt (test vector).
     */
    static byte[] encrypt(byte[] payload, byte[] uaPublic, byte[] authSecret, KeyPair asKeyPair, byte[] salt)
            throws GeneralSecurityException {
        if (payload.length > RECORD_SIZE - 17) {
            throw new GeneralSecurityException("Payload troppo grande per un record.");
        }
        PublicKey uaKey = decodePublicKey(uaPublic);
        byte[] asPublic = encodePublicKey(asKeyPair.getPublic());

        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(asKeyPair.getPrivate());
        agreement.doPhase(uaKey, true);
        byte[] ecdhSecret = agreement.generateSecret();

        byte[] keyInfo = concat("WebPush: info\0".getBytes(StandardCharsets.US_ASCII), uaPublic, asPublic);
        byte[] prkKey = hmac(authSecret, ecdhSecret);
        byte[] ikm = hmac(prkKey, concat(keyInfo, new byte[] { 1 }));
        byte[] prk = hmac(salt, ikm);
        byte[] cek = Arrays.copyOf(hmac(prk,
                concat("Content-Encoding: aes128gcm\0".getBytes(StandardCharsets.US_ASCII), new byte[] { 1 })), 16);
        byte[] nonce = Arrays.copyOf(hmac(prk,
                concat("Content-Encoding: nonce\0".getBytes(StandardCharsets.US_ASCII), new byte[] { 1 })), 12);

        byte[] plaintext = concat(payload, new byte[] { 2 }); // 0x02 = last record delimiter
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] ciphertext = cipher.doFinal(plaintext);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(salt);
        out.writeBytes(new byte[] { 0, 0, (byte) (RECORD_SIZE >> 8), (byte) RECORD_SIZE });
        out.write(asPublic.length);
        out.writeBytes(asPublic);
        out.writeBytes(ciphertext);
        return out.toByteArray();
    }

    private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }

    private static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) {
            out.writeBytes(part);
        }
        return out.toByteArray();
    }

    // ---- RFC 8292 VAPID ----

    /** ES256 JWT for the push service origin {@code audience}, valid until {@code expEpochSeconds}. */
    public static String vapidJwt(String audience, String subject, long expEpochSeconds, PrivateKey privateKey)
            throws GeneralSecurityException {
        try {
            String header = base64Url(JSON.writeValueAsBytes(Map.of("typ", "JWT", "alg", "ES256")));
            Map<String, Object> claims = new LinkedHashMap<>();
            claims.put("aud", audience);
            claims.put("exp", expEpochSeconds);
            claims.put("sub", subject);
            String signingInput = header + "." + base64Url(JSON.writeValueAsBytes(claims));
            Signature signature = Signature.getInstance("SHA256withECDSAinP1363Format");
            signature.initSign(privateKey);
            signature.update(signingInput.getBytes(StandardCharsets.US_ASCII));
            return signingInput + "." + base64Url(signature.sign());
        } catch (JsonProcessingException e) {
            throw new GeneralSecurityException(e);
        }
    }

    /** {@code Authorization} header value: {@code vapid t=<jwt>, k=<public key>}. */
    public static String vapidHeader(String endpoint, String subject, long nowEpochSeconds, String publicKeyB64,
            PrivateKey privateKey) throws GeneralSecurityException {
        String jwt = vapidJwt(audience(endpoint), subject, nowEpochSeconds + 12 * 3600, privateKey);
        return "vapid t=" + jwt + ", k=" + publicKeyB64;
    }

    /** Origin of the push service ({@code scheme://host[:port]}), the JWT audience. */
    static String audience(String endpoint) {
        URI uri = URI.create(endpoint);
        return uri.getScheme() + "://" + uri.getHost() + (uri.getPort() > 0 ? ":" + uri.getPort() : "");
    }
}
