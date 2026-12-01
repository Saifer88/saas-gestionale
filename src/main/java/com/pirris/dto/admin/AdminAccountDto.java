package com.pirris.dto.admin;

import java.time.LocalDateTime;
import java.util.UUID;

/** An account as seen by the platform admin. Never carries the password or its hash. */
public record AdminAccountDto(
        UUID id,
        UUID studioId,
        String studioName,
        boolean studioActive,
        String email,
        String displayName,
        /** "admin" or "user". */
        String role,
        boolean active,
        boolean mustChangePassword,
        LocalDateTime temporaryPasswordExpiresAt,
        LocalDateTime createdAt) {
}
