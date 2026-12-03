package com.pirris.backup;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import java.util.Base64;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

import com.fasterxml.jackson.core.StreamReadConstraints;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Reads version 1 of the encrypted Paola Gestionale backup envelope.
 * The decrypted snapshot must still be validated before it is imported.
 */
public final class PaolaBackupCipher {

    public static final int MAX_ARCHIVE_BYTES = 100_000_000;
    private static final int MAX_PAYLOAD_BYTES = 64_000_000;
    private static final int MAX_PASSWORD_BYTES = 2_048;
    private static final int SALT_BYTES = 32;
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BYTES = 16;
    private static final int ITERATIONS = 600_000;
    private static final byte[] AAD_PREFIX = "PaolaGestionale.BackupCipher.v1\0"
            .getBytes(StandardCharsets.UTF_8);
    private static final ObjectMapper MAPPER = new ObjectMapper()
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS, DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY);

    static {
        MAPPER.getFactory().setStreamReadConstraints(StreamReadConstraints.builder()
                .maxStringLength(MAX_ARCHIVE_BYTES).build());
    }

    private PaolaBackupCipher() {
    }

    public static byte[] decrypt(byte[] archive, char[] password) throws BackupException {
        if (archive == null || archive.length == 0 || archive.length > MAX_ARCHIVE_BYTES) {
            throw new BackupException("Backup vuoto o troppo grande.");
        }
        if (password == null || password.length == 0 || password.length > MAX_PASSWORD_BYTES) {
            throw new BackupException("Password del backup mancante o troppo lunga.");
        }
        try {
            ByteBuffer encoded = StandardCharsets.UTF_8.newEncoder().encode(CharBuffer.wrap(password));
            int length = encoded.remaining();
            Arrays.fill(encoded.array(), (byte) 0);
            if (length > MAX_PASSWORD_BYTES) {
                throw new BackupException("Password del backup mancante o troppo lunga.");
            }
        } catch (CharacterCodingException e) {
            throw new BackupException("Password del backup non valida.", e);
        }

        JsonNode envelope;
        try {
            envelope = MAPPER.readTree(archive);
        } catch (IOException e) {
            throw new BackupException("Formato del backup non valido.", e);
        }
        if (envelope == null || !envelope.isObject()
                || !envelope.path("version").isIntegralNumber()
                || !envelope.path("version").canConvertToInt()
                || envelope.path("version").intValue() != 1
                || !envelope.path("saltData").isTextual()
                || !envelope.path("combinedData").isTextual()) {
            throw new BackupException("Formato o versione del backup non supportati.");
        }
        JsonNode createdAt = envelope.get("createdAt");
        if (createdAt != null && !createdAt.isNull()
                && (!createdAt.isIntegralNumber() || !createdAt.canConvertToLong())) {
            throw new BackupException("Data del backup non valida.");
        }

        byte[] salt;
        byte[] combined;
        try {
            salt = Base64.getDecoder().decode(envelope.path("saltData").textValue());
            combined = Base64.getDecoder().decode(envelope.path("combinedData").textValue());
        } catch (IllegalArgumentException e) {
            throw new BackupException("Formato del backup non valido.", e);
        }
        if (salt.length != SALT_BYTES || combined.length < NONCE_BYTES + TAG_BYTES
                || combined.length > MAX_PAYLOAD_BYTES + NONCE_BYTES + TAG_BYTES) {
            throw new BackupException("Dimensione del backup non valida.");
        }

        String encodedSalt = Base64.getEncoder().encodeToString(salt).replace("/", "\\/");
        String metadata = (createdAt == null || createdAt.isNull()
                ? "{\"saltData\":\""
                : "{\"createdAt\":" + createdAt.longValue() + ",\"saltData\":\"")
                + encodedSalt + "\",\"version\":1}";
        PBEKeySpec spec = new PBEKeySpec(password, salt, ITERATIONS, 256);
        byte[] key = null;
        try {
            key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"),
                    new GCMParameterSpec(TAG_BYTES * 8, combined, 0, NONCE_BYTES));
            cipher.updateAAD(AAD_PREFIX);
            cipher.updateAAD(metadata.getBytes(StandardCharsets.UTF_8));
            return cipher.doFinal(combined, NONCE_BYTES, combined.length - NONCE_BYTES);
        } catch (AEADBadTagException e) {
            throw new BackupException("Password errata o backup danneggiato.", e);
        } catch (GeneralSecurityException e) {
            throw new BackupException("Impossibile decifrare il backup.", e);
        } finally {
            spec.clearPassword();
            if (key != null) {
                Arrays.fill(key, (byte) 0);
            }
        }
    }

    public static final class BackupException extends Exception {
        public BackupException(String message) {
            super(message);
        }

        public BackupException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
