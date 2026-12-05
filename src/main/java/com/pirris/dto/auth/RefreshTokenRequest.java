package com.pirris.dto.auth;

import jakarta.validation.constraints.NotBlank;

/** Opaque per-device credential used to refresh or revoke a remembered session. */
public record RefreshTokenRequest(@NotBlank String refreshToken) {
}
