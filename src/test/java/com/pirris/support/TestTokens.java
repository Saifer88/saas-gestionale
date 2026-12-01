package com.pirris.support;

import java.util.Set;
import java.util.UUID;

import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;
import com.pirris.model.enums.AccountRole;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.smallrye.jwt.build.Jwt;

/**
 * Real studios/accounts and signed JWTs (test key pair in config/jwt) for tests
 * that need an account id (JWT subject) or several identities in one method.
 */
public final class TestTokens {

    private TestTokens() {
    }

    /** A persisted studio + account and its bearer token. */
    public record Identity(UUID studioId, UUID accountId, String bearer) {
    }

    public static UUID newStudio(String timeZone) {
        return QuarkusTransaction.requiringNew().call(() -> {
            StudioModel studio = new StudioModel();
            studio.name = "Studio " + UUID.randomUUID();
            studio.timeZone = timeZone;
            studio.persist();
            return studio.id;
        });
    }

    public static Identity newAccount(UUID studioId) {
        return newAccount(studioId, AccountRole.USER);
    }

    public static Identity newAccount(UUID studioId, AccountRole role) {
        UUID accountId = QuarkusTransaction.requiringNew().call(() -> {
            AccountModel account = new AccountModel();
            account.studioId = studioId;
            account.email = UUID.randomUUID() + "@test.local";
            account.passwordHash = "x";
            account.displayName = "Test";
            account.role = role;
            account.persist();
            return account.id;
        });
        return new Identity(studioId, accountId, bearer(studioId.toString(), accountId.toString(), role));
    }

    public static Identity newStudioAccount() {
        return newAccount(newStudio("Europe/Rome"));
    }

    /** A fresh studio with an admin account. */
    public static Identity newAdmin() {
        return newAccount(newStudio("Europe/Rome"), AccountRole.ADMIN);
    }

    /** Token with the account's current token version, role user, no forced change. */
    public static String token(String studioId, String accountId) {
        return token(studioId, accountId, AccountRole.USER);
    }

    public static String token(String studioId, String accountId, AccountRole role) {
        return token(studioId, accountId, role, currentTokenVersion(accountId), false);
    }

    /** Fully explicit token, to prove revocation ({@code tv}) and forced change ({@code mcp}). */
    public static String token(String studioId, String accountId, AccountRole role, int tokenVersion,
            boolean mustChangePassword) {
        return Jwt.issuer("https://gestionale.pirris.com")
                .subject(accountId)
                .upn(accountId + "@test")
                .groups(Set.of(role.raw()))
                .claim("studio_id", studioId)
                .claim("tv", tokenVersion)
                .claim("mcp", mustChangePassword)
                .expiresIn(3600)
                .sign();
    }

    public static String bearer(String studioId, String accountId) {
        return "Bearer " + token(studioId, accountId);
    }

    public static String bearer(String studioId, String accountId, AccountRole role) {
        return "Bearer " + token(studioId, accountId, role);
    }

    public static int currentTokenVersion(String accountId) {
        return QuarkusTransaction.requiringNew().call(() -> {
            AccountModel account = AccountModel.findById(UUID.fromString(accountId));
            return account == null ? 0 : account.tokenVersion;
        });
    }
}
