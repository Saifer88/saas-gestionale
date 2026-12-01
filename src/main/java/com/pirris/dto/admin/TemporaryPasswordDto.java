package com.pirris.dto.admin;

import java.time.LocalDateTime;

/** A freshly generated temporary password. Shown once; only its BCrypt hash is stored. */
public record TemporaryPasswordDto(
        String temporaryPassword,
        LocalDateTime temporaryPasswordExpiresAt) {
}
