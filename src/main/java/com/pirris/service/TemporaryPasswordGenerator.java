package com.pirris.service;

import java.security.SecureRandom;

/**
 * Generates the temporary passwords handed out by admins: 12 characters from an
 * alphabet without look-alike glyphs (no 0/O, 1/l/I). The value is returned once to
 * the admin and stored only as a BCrypt hash; it must never be logged.
 */
public final class TemporaryPasswordGenerator {

    public static final int LENGTH = 12;
    public static final String ALPHABET =
            "ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

    private static final SecureRandom RANDOM = new SecureRandom();

    private TemporaryPasswordGenerator() {
    }

    public static String generate() {
        StringBuilder sb = new StringBuilder(LENGTH);
        for (int i = 0; i < LENGTH; i++) {
            sb.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
        }
        return sb.toString();
    }
}
