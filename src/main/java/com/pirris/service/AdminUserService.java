package com.pirris.service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import com.pirris.dto.admin.AdminAccountCreateDto;
import com.pirris.dto.admin.AdminAccountCreatedDto;
import com.pirris.dto.admin.AdminAccountDto;
import com.pirris.dto.admin.AdminAccountUpdateDto;
import com.pirris.dto.admin.TemporaryPasswordDto;
import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;
import com.pirris.model.enums.AccountRole;
import com.pirris.model.enums.AdminAuditAction;
import com.pirris.model.enums.AdminAuditTarget;
import com.pirris.repository.PushSubscriptionRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;
import com.pirris.security.TenantRunner;

import io.quarkus.elytron.security.common.BcryptUtil;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.TypedQuery;
import jakarta.transaction.Transactional;

/**
 * Platform-admin management of accounts: list, create, edit, deactivate, reactivate and
 * temporary-password reset. An admin sees every studio and account, so this works on the
 * identity layer ({@link AccountModel}/{@link StudioModel}, not tenant-scoped, like
 * {@link AuthService}) and must never be called from tenant-scoped resources. Push
 * subscriptions, which are tenant data, are removed through {@link TenantRunner} and the
 * tenant-aware repository. Every mutation is audited in the same transaction.
 *
 * <p>Rules: unique email, active target studio, an admin cannot deactivate, demote or
 * reset themselves, and the last effective admin (active admin of an active studio) can
 * never be deactivated or demoted. Reset, deactivation, role change and studio move bump
 * {@code tokenVersion}, which revokes every token issued before.</p>
 */
@ApplicationScoped
public class AdminUserService {

    @ConfigProperty(name = "gestionale.auth.temp-password-hours", defaultValue = "72")
    long tempPasswordHours;

    @Inject
    AdminAuditService audit;

    @Inject
    TenantRunner tenantRunner;

    @Inject
    PushSubscriptionRepository pushSubscriptions;

    // ---- Reads ----

    public List<AdminAccountDto> list(String q, String status, UUID studioId, String role) {
        String st = AdminStudioService.parseStatus(status, "all");
        StringBuilder jpql = new StringBuilder(
                "select a, s from AccountModel a, StudioModel s where s.id = a.studioId");
        if ("active".equals(st)) {
            jpql.append(" and a.active = true");
        } else if ("inactive".equals(st)) {
            jpql.append(" and a.active = false");
        }
        if (studioId != null) {
            jpql.append(" and a.studioId = :studioId");
        }
        AccountRole roleFilter = role == null || role.isBlank() ? null : parseRole(role, null);
        if (roleFilter != null) {
            jpql.append(" and a.role = :role");
        }
        String like = AdminStudioService.likePattern(q);
        if (like != null) {
            jpql.append(" and (lower(a.email) like :q escape '\\' or lower(a.displayName) like :q escape '\\'"
                    + " or lower(s.name) like :q escape '\\')");
        }
        jpql.append(" order by lower(a.displayName), a.email");
        TypedQuery<Object[]> query = AccountModel.getEntityManager().createQuery(jpql.toString(), Object[].class);
        if (studioId != null) {
            query.setParameter("studioId", studioId);
        }
        if (roleFilter != null) {
            query.setParameter("role", roleFilter);
        }
        if (like != null) {
            query.setParameter("q", like);
        }
        List<AdminAccountDto> out = new ArrayList<>();
        for (Object[] row : query.getResultList()) {
            out.add(toDto((AccountModel) row[0], (StudioModel) row[1]));
        }
        return out;
    }

    public AdminAccountDto get(UUID id) {
        return toDto(load(id));
    }

    // ---- Mutations ----

    @Transactional
    public AdminAccountCreatedDto create(UUID actorId, AdminAccountCreateDto req) {
        String email = normalizeEmail(req.email());
        if (emailTaken(email, null)) {
            throw emailTakenError();
        }
        boolean hasId = req.studioId() != null;
        boolean hasName = req.studioName() != null && !req.studioName().isBlank();
        if (hasId == hasName) {
            throw new BusinessRuleException("Indicare esattamente uno tra studioId e studioName.");
        }
        AccountRole role = parseRole(req.role(), AccountRole.USER);
        StudioModel studio;
        if (hasId) {
            studio = activeStudio(req.studioId());
        } else {
            studio = new StudioModel();
            studio.name = req.studioName().trim();
            studio.persist();
            audit.log(actorId, AdminAuditAction.STUDIO_CREATE, AdminAuditTarget.STUDIO, studio.id, "name");
        }
        AccountModel account = new AccountModel();
        account.studioId = studio.id;
        account.email = email;
        account.displayName = req.displayName().trim();
        account.role = role;
        String temporary = applyTemporaryPassword(account);
        account.persist();
        audit.log(actorId, AdminAuditAction.ACCOUNT_CREATE, AdminAuditTarget.ACCOUNT, account.id,
                "role: " + role.raw() + ", studio: " + studio.id);
        return new AdminAccountCreatedDto(toDto(account, studio), temporary, account.tempPasswordExpiresAt);
    }

    @Transactional
    public AdminAccountDto update(UUID actorId, UUID id, AdminAccountUpdateDto req) {
        AccountModel account = load(id);
        AccountRole newRole = parseRole(req.role(), null);
        String email = normalizeEmail(req.email());
        String displayName = req.displayName().trim();
        boolean emailChanged = !email.equals(account.email);
        boolean roleChanged = newRole != account.role;
        boolean studioChanged = !req.studioId().equals(account.studioId);
        if (emailChanged && emailTaken(email, account.id)) {
            throw emailTakenError();
        }
        if (roleChanged && account.role == AccountRole.ADMIN) {
            if (account.id.equals(actorId)) {
                throw BusinessRuleException.conflict("SELF_DEMOTION",
                        "Non puoi togliere a te stesso il ruolo di amministratore.");
            }
            if (isEffectiveAdmin(account) && effectiveAdminsExcluding(List.of(account.id)) == 0) {
                throw lastAdminError();
            }
        }
        StudioModel studio = studioChanged ? activeStudio(req.studioId()) : load(account.studioId, StudioModel.class);
        List<String> changed = new ArrayList<>();
        if (!displayName.equals(account.displayName)) {
            changed.add("displayName");
            account.displayName = displayName;
        }
        if (emailChanged) {
            changed.add("email");
            account.email = email;
        }
        if (roleChanged) {
            changed.add("role: " + account.role.raw() + "→" + newRole.raw());
            account.role = newRole;
        }
        if (studioChanged) {
            changed.add("studio: " + account.studioId + "→" + studio.id);
            // Subscriptions belong to the studio the device was registered in.
            removePushSubscriptions(account.studioId, List.of(account.id));
            account.studioId = studio.id;
        }
        if (roleChanged || studioChanged) {
            account.tokenVersion++;
        }
        audit.log(actorId, AdminAuditAction.ACCOUNT_UPDATE, AdminAuditTarget.ACCOUNT, account.id,
                changed.isEmpty() ? "no changes" : String.join(", ", changed));
        return toDto(account, studio);
    }

    @Transactional
    public AdminAccountDto deactivate(UUID actorId, UUID id) {
        AccountModel account = load(id);
        if (account.id.equals(actorId)) {
            throw BusinessRuleException.conflict("SELF_DEACTIVATION",
                    "Non puoi disattivare il tuo stesso account.");
        }
        if (!account.active) {
            return toDto(account);
        }
        if (isEffectiveAdmin(account) && effectiveAdminsExcluding(List.of(account.id)) == 0) {
            throw lastAdminError();
        }
        account.active = false;
        account.tokenVersion++;
        removePushSubscriptions(account.studioId, List.of(account.id));
        audit.log(actorId, AdminAuditAction.ACCOUNT_DEACTIVATE, AdminAuditTarget.ACCOUNT, account.id, "active: true→false");
        return toDto(account);
    }

    @Transactional
    public AdminAccountDto reactivate(UUID actorId, UUID id) {
        AccountModel account = load(id);
        if (account.active) {
            return toDto(account);
        }
        StudioModel studio = load(account.studioId, StudioModel.class);
        if (!studio.active) {
            throw BusinessRuleException.conflict("STUDIO_INACTIVE",
                    "Lo studio dell'account è disattivato: riattivalo prima.");
        }
        account.active = true;
        audit.log(actorId, AdminAuditAction.ACCOUNT_REACTIVATE, AdminAuditTarget.ACCOUNT, account.id, "active: false→true");
        return toDto(account, studio);
    }

    @Transactional
    public TemporaryPasswordDto resetPassword(UUID actorId, UUID id) {
        AccountModel account = load(id);
        if (account.id.equals(actorId)) {
            throw BusinessRuleException.conflict("SELF_RESET",
                    "Non puoi reimpostare la tua password: usa il cambio password.");
        }
        if (!account.active) {
            throw BusinessRuleException.conflict("ACCOUNT_INACTIVE",
                    "L'account è disattivato: riattivalo prima di reimpostare la password.");
        }
        String temporary = applyTemporaryPassword(account);
        account.tokenVersion++;
        audit.log(actorId, AdminAuditAction.ACCOUNT_RESET_PASSWORD, AdminAuditTarget.ACCOUNT, account.id,
                "mustChangePassword: true");
        return new TemporaryPasswordDto(temporary, account.tempPasswordExpiresAt);
    }

    // ---- Shared with AdminStudioService ----

    /** Active admin accounts of active studios, not counting the given accounts. {@code excluded} must be non-empty. */
    long effectiveAdminsExcluding(Collection<UUID> excluded) {
        return AccountModel.getEntityManager().createQuery(
                "select count(a) from AccountModel a, StudioModel s where s.id = a.studioId "
                        + "and a.role = :role and a.active = true and s.active = true and a.id not in :ex",
                Long.class)
                .setParameter("role", AccountRole.ADMIN)
                .setParameter("ex", excluded)
                .getSingleResult();
    }

    /** Removes the push subscriptions of these accounts, in the studio they were registered in. */
    void removePushSubscriptions(UUID studioId, Collection<UUID> accountIds) {
        if (accountIds.isEmpty()) {
            return;
        }
        tenantRunner.run(studioId, () -> pushSubscriptions.deleteByAccounts(accountIds));
    }

    static BusinessRuleException lastAdminError() {
        return BusinessRuleException.conflict("LAST_ADMIN",
                "Deve restare almeno un amministratore attivo.");
    }

    // ---- Helpers ----

    private boolean isEffectiveAdmin(AccountModel account) {
        if (!account.active || account.role != AccountRole.ADMIN) {
            return false;
        }
        StudioModel studio = StudioModel.findById(account.studioId);
        return studio != null && studio.active;
    }

    private StudioModel activeStudio(UUID studioId) {
        StudioModel studio = StudioModel.findById(studioId);
        if (studio == null) {
            throw new BusinessRuleException("Studio inesistente: " + studioId);
        }
        if (!studio.active) {
            throw BusinessRuleException.conflict("STUDIO_INACTIVE",
                    "Lo studio è disattivato: non si possono assegnare account.");
        }
        return studio;
    }

    /** Sets a fresh generated temporary password (hash only) on the account; returns the plaintext. */
    private String applyTemporaryPassword(AccountModel account) {
        String temporary = TemporaryPasswordGenerator.generate();
        account.passwordHash = BcryptUtil.bcryptHash(temporary);
        account.mustChangePassword = true;
        account.tempPasswordExpiresAt = LocalDateTime.now().plusHours(tempPasswordHours);
        return temporary;
    }

    private boolean emailTaken(String email, UUID exceptId) {
        AccountModel other = AccountModel.find("email", email).firstResult();
        return other != null && !other.id.equals(exceptId);
    }

    private static BusinessRuleException emailTakenError() {
        return BusinessRuleException.conflict("EMAIL_TAKEN", "Esiste già un account con questa email.");
    }

    static AccountRole parseRole(String raw, AccountRole fallback) {
        if (raw == null || raw.isBlank()) {
            if (fallback != null) {
                return fallback;
            }
            throw new BusinessRuleException("Ruolo non valido: indicare admin o user.");
        }
        for (AccountRole candidate : AccountRole.values()) {
            if (candidate.raw().equalsIgnoreCase(raw.trim())) {
                return candidate;
            }
        }
        throw new BusinessRuleException("Ruolo non valido: indicare admin o user.");
    }

    private static String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase();
    }

    private AccountModel load(UUID id) {
        return load(id, AccountModel.class);
    }

    private static <T extends com.pirris.model.BaseModel> T load(UUID id, Class<T> type) {
        T entity = id == null ? null : AccountModel.getEntityManager().find(type, id);
        if (entity == null) {
            throw NotFoundException.of(type == AccountModel.class ? "Account" : "Studio", id);
        }
        return entity;
    }

    private AdminAccountDto toDto(AccountModel account) {
        return toDto(account, load(account.studioId, StudioModel.class));
    }

    private AdminAccountDto toDto(AccountModel a, StudioModel s) {
        return new AdminAccountDto(a.id, a.studioId, s.name, s.active, a.email, a.displayName,
                a.role.raw(), a.active, a.mustChangePassword, a.tempPasswordExpiresAt, a.createdAt);
    }
}
