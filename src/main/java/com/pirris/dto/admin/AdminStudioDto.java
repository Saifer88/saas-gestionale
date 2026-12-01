package com.pirris.dto.admin;

import java.time.LocalDateTime;
import java.util.UUID;

/** A studio as seen by the platform admin, with its account counts. */
public record AdminStudioDto(
        UUID id,
        String name,
        String timeZone,
        boolean active,
        long accountCount,
        long activeAccountCount,
        LocalDateTime createdAt) {
}
