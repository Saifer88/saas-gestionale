package com.pirris.dto.admin;

import java.util.UUID;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** Payload of {@code PUT /api/admin/accounts/{id}}. */
public record AdminAccountUpdateDto(
        @NotBlank String displayName,
        @Email @NotBlank String email,
        /** "admin" or "user". */
        @NotBlank String role,
        @NotNull UUID studioId) {
}
