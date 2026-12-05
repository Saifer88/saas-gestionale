package com.pirris.security;

import java.util.List;
import java.util.UUID;

import org.eclipse.microprofile.jwt.JsonWebToken;

import com.pirris.model.AccountModel;
import com.pirris.model.AuthSessionModel;
import com.pirris.service.AuthService;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.security.AuthenticationFailedException;
import io.quarkus.security.identity.AuthenticationRequestContext;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.identity.SecurityIdentityAugmentor;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;

/**
 * Immediate revocation: on every authenticated request carrying a JWT, the account
 * and its studio are read by primary key and the request is rejected (401) when the
 * account is missing or deactivated, its studio is deactivated, or the token's
 * {@code tv} claim differs from the account's current token version (password reset,
 * password change, role or studio change, deactivation). A token without {@code tv}
 * is rejected.
 *
 * <p>Identity layer, deliberately not a tenant repository: it runs before any tenant
 * exists and reads only flags of the caller's own account/studio. Principals that are
 * not JWTs (test security identities) are left alone.</p>
 */
@ApplicationScoped
public class AccountStatusAugmentor implements SecurityIdentityAugmentor {

    @Override
    public Uni<SecurityIdentity> augment(SecurityIdentity identity, AuthenticationRequestContext context) {
        if (identity.isAnonymous() || !(identity.getPrincipal() instanceof JsonWebToken jwt)) {
            return Uni.createFrom().item(identity);
        }
        return context.runBlocking(() -> {
            check(jwt);
            return identity;
        });
    }

    private static void check(JsonWebToken jwt) {
        UUID accountId;
        try {
            accountId = UUID.fromString(jwt.getSubject());
        } catch (RuntimeException e) {
            throw new AuthenticationFailedException("Token senza account valido.");
        }
        Integer tv = intClaim(jwt.getClaim(AuthService.TOKEN_VERSION_CLAIM));
        if (tv == null) {
            throw new AuthenticationFailedException("Token senza versione.");
        }
        List<Object[]> rows = QuarkusTransaction.requiringNew().call(() ->
                AccountModel.getEntityManager().createQuery(
                        "select a.active, a.tokenVersion, s.active from AccountModel a, StudioModel s "
                                + "where a.id = :id and s.id = a.studioId", Object[].class)
                        .setParameter("id", accountId)
                        .getResultList());
        if (rows.isEmpty()) {
            throw new AuthenticationFailedException("Account non trovato.");
        }
        Object[] row = rows.get(0);
        boolean accountActive = (Boolean) row[0];
        int version = ((Number) row[1]).intValue();
        boolean studioActive = (Boolean) row[2];
        if (!accountActive || !studioActive || version != tv) {
            throw new AuthenticationFailedException("Accesso revocato.");
        }
        UUID sessionId = AuthService.sessionId(jwt.getClaim(AuthService.SESSION_ID_CLAIM));
        if (sessionId != null) {
            List<AuthSessionModel> sessions = QuarkusTransaction.requiringNew().call(() ->
                    AuthSessionModel.find("id = ?1 and accountId = ?2", sessionId, accountId).list());
            if (sessions.isEmpty() || sessions.get(0).revokedAt != null
                    || sessions.get(0).tokenVersion != version) {
                throw new AuthenticationFailedException("Sessione revocata.");
            }
        }
    }

    /** Custom claims may surface as {@code Number} or {@code jakarta.json.JsonNumber}; null when absent/invalid. */
    static Integer intClaim(Object claim) {
        if (claim == null) {
            return null;
        }
        if (claim instanceof Number n) {
            return n.intValue();
        }
        try {
            return Integer.valueOf(claim.toString().trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** Boolean custom claim ({@code Boolean} or {@code JsonValue.TRUE}); false when absent. */
    public static boolean booleanClaim(Object claim) {
        return claim != null && "true".equalsIgnoreCase(claim.toString().trim());
    }
}
