package com.pirris.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.Set;
import java.util.UUID;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import com.pirris.dto.auth.ChangePasswordRequest;
import com.pirris.dto.auth.LoginRequest;
import com.pirris.dto.auth.TokenResponse;
import com.pirris.model.AccountModel;
import com.pirris.model.AuthSessionModel;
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
 * Authentication. Remembered logins use a revocable per-device refresh session;
 * the database stores only its SHA-256 hash.
 */
@ApplicationScoped
public class AuthService {

    public static final String SESSION_ID_CLAIM = "sid";
    public static final String TOKEN_VERSION_CLAIM = "tv";
    public static final String MUST_CHANGE_CLAIM = "mcp";

    private static final SecureRandom RANDOM = new SecureRandom();

    @ConfigProperty(name = "gestionale.jwt.duration-seconds", defaultValue = "28800")
    long tokenDurationSeconds;

    @ConfigProperty(name = "mp.jwt.verify.issuer")
    String issuer;

    /** Verifies credentials and issues a token; generic error to avoid user enumeration. */
    @Transactional
    public TokenResponse login(LoginRequest req) {
        AccountModel account = AccountModel.find("email", normalizeEmail(req.email())).firstResult();
        StudioModel studio = account == null ? null : StudioModel.findById(account.studioId);
        if (account == null || !account.active || studio == null || !studio.active
                || !BcryptUtil.matches(req.password(), account.passwordHash)) {
            throw new NotAuthorizedException("Credenziali non valide.");
        }
        if (account.mustChangePassword && account.tempPasswordExpiresAt != null
                && account.tempPasswordExpiresAt.isBefore(LocalDateTime.now())) {
            throw new BusinessRuleException(Response.Status.UNAUTHORIZED, "TEMP_PASSWORD_EXPIRED",
                    "Password temporanea scaduta: chiedi all'amministratore di reimpostarla.");
        }

        AuthSessionModel session = null;
        String refreshToken = null;
        if (req.rememberMe()) {
            session = new AuthSessionModel();
            session.id = UUID.randomUUID();
            refreshToken = newRefreshToken(session.id);
            session.accountId = account.id;
            session.refreshTokenHash = hashRefreshToken(refreshToken);
            session.tokenVersion = account.tokenVersion;
            session.lastUsedAt = LocalDateTime.now();
            session.persist();
        }
        return issueToken(account, session, refreshToken);
    }

    /** Password changes invalidate all other sessions but keep this remembered device. */
    @Transactional
    public TokenResponse changePassword(UUID accountId, ChangePasswordRequest req) {
        return changePassword(accountId, req, null);
    }

    @Transactional
    public TokenResponse changePassword(UUID accountId, ChangePasswordRequest req, UUID sessionId) {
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

        AuthSessionModel session = null;
        if (sessionId != null && req.refreshToken() != null) {
            AuthSessionModel candidate = AuthSessionModel.find(
                    "id = ?1 and accountId = ?2", sessionId, accountId).firstResult();
            if (candidate != null && candidate.revokedAt == null
                    && candidate.tokenVersion == account.tokenVersion - 1
                    && matchesRefreshToken(req.refreshToken(), candidate)) {
                candidate.tokenVersion = account.tokenVersion;
                candidate.lastUsedAt = LocalDateTime.now();
                session = candidate;
            }
        }
        return issueToken(account, session, session == null ? null : req.refreshToken());
    }

    @Transactional
    public TokenResponse refresh(String rawRefreshToken) {
        ParsedRefreshToken parsed = parseRefreshToken(rawRefreshToken);
        AuthSessionModel session = parsed == null ? null : AuthSessionModel.findById(parsed.sessionId());
        if (session == null || session.revokedAt != null || !matchesRefreshToken(rawRefreshToken, session)) {
            throw new NotAuthorizedException("Sessione non valida o revocata.");
        }
        AccountModel account = AccountModel.findById(session.accountId);
        StudioModel studio = account == null ? null : StudioModel.findById(account.studioId);
        if (account == null || !account.active || studio == null || !studio.active
                || session.tokenVersion != account.tokenVersion) {
            throw new NotAuthorizedException("Sessione non valida o revocata.");
        }
        session.lastUsedAt = LocalDateTime.now();
        return issueToken(account, session, rawRefreshToken);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        ParsedRefreshToken parsed = parseRefreshToken(rawRefreshToken);
        AuthSessionModel session = parsed == null ? null : AuthSessionModel.findById(parsed.sessionId());
        if (session != null && session.revokedAt == null && matchesRefreshToken(rawRefreshToken, session)) {
            session.revokedAt = LocalDateTime.now();
        }
    }

    private TokenResponse issueToken(AccountModel account, AuthSessionModel session, String refreshToken) {
        String role = account.role.raw();
        var claims = Jwt.issuer(issuer)
                .upn(account.email)
                .subject(account.id.toString())
                .groups(Set.of(role))
                .claim(TenantContext.STUDIO_CLAIM, account.studioId.toString())
                .claim("name", account.displayName)
                .claim(TOKEN_VERSION_CLAIM, account.tokenVersion)
                .claim(MUST_CHANGE_CLAIM, account.mustChangePassword)
                .expiresIn(Duration.ofSeconds(tokenDurationSeconds));
        if (session != null) {
            claims.claim(SESSION_ID_CLAIM, session.id.toString());
        }
        String token = claims.sign();
        return new TokenResponse(token, tokenDurationSeconds, refreshToken,
                account.studioId.toString(), role, account.displayName, account.mustChangePassword);
    }

    public static UUID sessionId(Object claim) {
        if (claim == null) return null;
        try {
            return UUID.fromString(claim.toString());
        } catch (IllegalArgumentException e) {
            throw new NotAuthorizedException("Sessione non valida.");
        }
    }

    private static String newRefreshToken(UUID sessionId) {
        byte[] secret = new byte[32];
        RANDOM.nextBytes(secret);
        return sessionId + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
    }

    private static ParsedRefreshToken parseRefreshToken(String token) {
        if (token == null) return null;
        int separator = token.indexOf('.');
        if (separator <= 0 || separator == token.length() - 1 || token.indexOf('.', separator + 1) >= 0) {
            return null;
        }
        try {
            return new ParsedRefreshToken(UUID.fromString(token.substring(0, separator)));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static boolean matchesRefreshToken(String rawToken, AuthSessionModel session) {
        return MessageDigest.isEqual(
                hashRefreshToken(rawToken).getBytes(StandardCharsets.US_ASCII),
                session.refreshTokenHash.getBytes(StandardCharsets.US_ASCII));
    }

    private static String hashRefreshToken(String rawToken) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable.", e);
        }
    }

    private record ParsedRefreshToken(UUID sessionId) {
    }

    private static String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase();
    }
}
