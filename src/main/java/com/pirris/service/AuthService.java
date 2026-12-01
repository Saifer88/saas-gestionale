package com.pirris.service;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Set;
import java.util.UUID;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import com.pirris.dto.auth.ChangePasswordRequest;
import com.pirris.dto.auth.LoginRequest;
import com.pirris.dto.auth.TokenResponse;
import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.security.TenantContext;

import io.quarkus.elytron.security.common.BcryptUtil;
import io.smallrye.jwt.build.Jwt;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.NotAuthorizedException;
import jakarta.ws.rs.core.Response;

/**
 * Authentication.
 *
 * <p>{@link AccountModel}/{@link StudioModel} are the identity layer and are not
 * tenant-scoped, so these operations run without a resolved tenant (login must
 * work before a studio is known). Passwords are stored only as BCrypt hashes;
 * tokens are signed JWTs carrying the studio id, role, the account's token
 * version ({@code tv}, revocation) and the must-change-password flag
 * ({@code mcp}). Accounts are provisioned by {@link AdminUserService}.</p>
 */
@ApplicationScoped
public class AuthService {

    /** JWT claim: account token version; a different value in the DB revokes the token. */
    public static final String TOKEN_VERSION_CLAIM = "tv";
    /** JWT claim: the account must change its (temporary) password before anything else. */
    public static final String MUST_CHANGE_CLAIM = "mcp";

    @ConfigProperty(name = "gestionale.jwt.duration-seconds", defaultValue = "28800")
    long tokenDurationSeconds;

    @ConfigProperty(name = "mp.jwt.verify.issuer")
    String issuer;

    /** Verifies credentials and issues a token; generic error to avoid user enumeration. */
    public TokenResponse login(LoginRequest req) {
        AccountModel account = AccountModel.find("email", normalizeEmail(req.email())).firstResult();
        StudioModel studio = account == null ? null : StudioModel.findById(account.studioId);
        if (account == null || !account.active || studio == null || !studio.active
                || !BcryptUtil.matches(req.password(), account.passwordHash)) {
            throw new NotAuthorizedException("Credenziali non valide.");
        }
        // Only after the password matched, so an expired temporary password does not
        // reveal which emails exist.
        if (account.mustChangePassword && account.tempPasswordExpiresAt != null
                && account.tempPasswordExpiresAt.isBefore(LocalDateTime.now())) {
            throw new BusinessRuleException(Response.Status.UNAUTHORIZED, "TEMP_PASSWORD_EXPIRED",
                    "Password temporanea scaduta: chiedi all'amministratore di reimpostarla.");
        }
        return issueToken(account);
    }

    /**
     * Changes the authenticated account's own password after re-checking the current
     * one, clears the temporary-password state and revokes every older token (other
     * devices); returns a fresh token for the caller.
     */
    @Transactional
    public TokenResponse changePassword(UUID accountId, ChangePasswordRequest req) {
        AccountModel account = AccountModel.findById(accountId);
        if (account == null) {
            throw new NotAuthorizedException("Account non trovato.");
        }
        if (!BcryptUtil.matches(req.currentPassword(), account.passwordHash)) {
            throw new BadRequestException("La password attuale non è corretta.");
        }
        if (BcryptUtil.matches(req.newPassword(), account.passwordHash)) {
            throw new BadRequestException("La nuova password deve essere diversa da quella attuale.");
        }
        account.passwordHash = BcryptUtil.bcryptHash(req.newPassword());
        account.mustChangePassword = false;
        account.tempPasswordExpiresAt = null;
        account.tokenVersion++;
        return issueToken(account);
    }

    private TokenResponse issueToken(AccountModel account) {
        String role = account.role.raw();
        String token = Jwt.issuer(issuer)
                .upn(account.email)
                .subject(account.id.toString())
                .groups(Set.of(role))
                .claim(TenantContext.STUDIO_CLAIM, account.studioId.toString())
                .claim("name", account.displayName)
                .claim(TOKEN_VERSION_CLAIM, account.tokenVersion)
                .claim(MUST_CHANGE_CLAIM, account.mustChangePassword)
                .expiresIn(Duration.ofSeconds(tokenDurationSeconds))
                .sign();
        return new TokenResponse(token, tokenDurationSeconds,
                account.studioId.toString(), role, account.displayName, account.mustChangePassword);
    }

    private static String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase();
    }
}
