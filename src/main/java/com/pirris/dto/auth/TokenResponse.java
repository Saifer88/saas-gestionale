package com.pirris.dto.auth;

/**
 * Issued access token and the essentials the client needs after login.
 *
 * @param accessToken  signed JWT (Bearer)
 * @param expiresInSeconds access-token lifetime
 * @param refreshToken per-device refresh credential, or {@code null} for ordinary logins
 * @param studioId     tenant the token is scoped to
 * @param role         role of the authenticated account ("admin"/"user")
 * @param displayName  human-readable account name
 * @param mustChangePassword true while the account still has an admin-issued temporary
 *                     password: the token only works for {@code POST /api/auth/change-password}
 */
public record TokenResponse(
        String accessToken,
        long expiresInSeconds,
        String refreshToken,
        String studioId,
        String role,
        String displayName,
        boolean mustChangePassword) {
}
