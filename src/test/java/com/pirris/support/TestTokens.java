package com.pirris.support;

import java.util.Set;
import java.util.UUID;

import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;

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
        UUID accountId = QuarkusTransaction.requiringNew().call(() -> {
            AccountModel account = new AccountModel();
            account.studioId = studioId;
            account.email = UUID.randomUUID() + "@test.local";
            account.passwordHash = "x";
            account.displayName = "Test";
            account.persist();
            return account.id;
        });
        return new Identity(studioId, accountId, bearer(studioId.toString(), accountId.toString()));
    }

    public static Identity newStudioAccount() {
        return newAccount(newStudio("Europe/Rome"));
    }

    public static String token(String studioId, String accountId) {
        return Jwt.issuer("https://gestionale.pirris.com")
                .subject(accountId)
                .upn(accountId + "@test")
                .groups(Set.of("user"))
                .claim("studio_id", studioId)
                .expiresIn(3600)
                .sign();
    }

    public static String bearer(String studioId, String accountId) {
        return "Bearer " + token(studioId, accountId);
    }
}
