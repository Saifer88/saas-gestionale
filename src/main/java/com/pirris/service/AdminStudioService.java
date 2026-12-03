package com.pirris.service;

import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.pirris.dto.admin.AdminStudioDraftDto;
import com.pirris.dto.admin.AdminStudioDto;
import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;
import com.pirris.model.enums.AccountRole;
import com.pirris.model.enums.AdminAuditAction;
import com.pirris.model.enums.AdminAuditTarget;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.TypedQuery;
import jakarta.transaction.Transactional;

/**
 * Platform-admin management of studios (tenants): list, create, edit, deactivate,
 * reactivate. Identity layer, not tenant-scoped (see {@link AdminUserService}); never
 * call it from tenant-scoped resources. Deactivating a studio keeps all its data, makes
 * its accounts lose access immediately (checked on every request) and removes their
 * push subscriptions. It is refused when it contains the acting admin or would leave the
 * platform without an effective admin. Every mutation is audited.
 */
@ApplicationScoped
public class AdminStudioService {

    static final String DEFAULT_ZONE = "Europe/Rome";

    @Inject
    AdminAuditService audit;

    @Inject
    AdminUserService users;

    // ---- Reads ----

    public List<AdminStudioDto> list(String q, String status) {
        String st = parseStatus(status, "active");
        StringBuilder jpql = new StringBuilder("select s from StudioModel s where 1 = 1");
        if ("active".equals(st)) {
            jpql.append(" and s.active = true");
        } else if ("inactive".equals(st)) {
            jpql.append(" and s.active = false");
        }
        String like = likePattern(q);
        if (like != null) {
            jpql.append(" and lower(s.name) like :q escape '\\'");
        }
        jpql.append(" order by lower(s.name), s.id");
        TypedQuery<StudioModel> query = StudioModel.getEntityManager().createQuery(jpql.toString(), StudioModel.class);
        if (like != null) {
            query.setParameter("q", like);
        }
        Map<UUID, long[]> counts = counts();
        List<AdminStudioDto> out = new ArrayList<>();
        for (StudioModel s : query.getResultList()) {
            out.add(toDto(s, counts.get(s.id)));
        }
        return out;
    }

    public AdminStudioDto get(UUID id) {
        return toDto(load(id), counts().get(id));
    }

    // ---- Mutations ----

    @Transactional
    public AdminStudioDto create(UUID actorId, AdminStudioDraftDto req) {
        return createImported(actorId, null, req, null);
    }

    AdminStudioDto createImported(UUID actorId, UUID id, AdminStudioDraftDto req, String importHash) {
        StudioModel studio = new StudioModel();
        studio.id = id;
        studio.backupImportHash = importHash;
        studio.name = req.name().trim();
        studio.timeZone = validZone(req.timeZone(), DEFAULT_ZONE);
        studio.persist();
        audit.log(actorId, AdminAuditAction.STUDIO_CREATE, AdminAuditTarget.STUDIO, studio.id,
                importHash == null ? "name, timeZone" : "import Paola Gestionale");
        return toDto(studio, null);
    }

    @Transactional
    public AdminStudioDto update(UUID actorId, UUID id, AdminStudioDraftDto req) {
        StudioModel studio = load(id);
        String name = req.name().trim();
        String zone = validZone(req.timeZone(), studio.timeZone);
        List<String> changed = new ArrayList<>();
        if (!name.equals(studio.name)) {
            changed.add("name");
            studio.name = name;
        }
        if (!zone.equals(studio.timeZone)) {
            changed.add("timeZone");
            studio.timeZone = zone;
        }
        audit.log(actorId, AdminAuditAction.STUDIO_UPDATE, AdminAuditTarget.STUDIO, studio.id,
                changed.isEmpty() ? "no changes" : String.join(", ", changed));
        return toDto(studio, counts().get(id));
    }

    @Transactional
    public AdminStudioDto deactivate(UUID actorId, UUID id) {
        StudioModel studio = load(id);
        List<AccountModel> accounts = AccountModel.list("studioId", studio.id);
        if (accounts.stream().anyMatch(a -> a.id.equals(actorId))) {
            throw BusinessRuleException.conflict("SELF_DEACTIVATION",
                    "Non puoi disattivare lo studio a cui appartiene il tuo account.");
        }
        if (!studio.active) {
            return toDto(studio, counts().get(id));
        }
        List<UUID> ids = accounts.stream().map(a -> a.id).toList();
        boolean hasEffectiveAdmin = accounts.stream()
                .anyMatch(a -> a.active && a.role == AccountRole.ADMIN);
        if (hasEffectiveAdmin && users.effectiveAdminsExcluding(ids) == 0) {
            throw AdminUserService.lastAdminError();
        }
        studio.active = false;
        users.removePushSubscriptions(studio.id, ids);
        audit.log(actorId, AdminAuditAction.STUDIO_DEACTIVATE, AdminAuditTarget.STUDIO, studio.id, "active: true→false");
        return toDto(studio, counts().get(id));
    }

    @Transactional
    public AdminStudioDto reactivate(UUID actorId, UUID id) {
        StudioModel studio = load(id);
        if (!studio.active) {
            studio.active = true;
            audit.log(actorId, AdminAuditAction.STUDIO_REACTIVATE, AdminAuditTarget.STUDIO, studio.id, "active: false→true");
        }
        return toDto(studio, counts().get(id));
    }

    // ---- Helpers shared with AdminUserService ----

    /** "active" | "inactive" | "all"; blank gives the default, anything else is a 400. */
    static String parseStatus(String status, String fallback) {
        if (status == null || status.isBlank()) {
            return fallback;
        }
        String s = status.trim().toLowerCase();
        if (s.equals("active") || s.equals("inactive") || s.equals("all")) {
            return s;
        }
        throw new BusinessRuleException("Stato non valido: indicare active, inactive o all.");
    }

    /** Lower-cased {@code %q%} pattern with LIKE wildcards escaped by backslash; null when blank. */
    static String likePattern(String q) {
        if (q == null || q.isBlank()) {
            return null;
        }
        String escaped = q.trim().toLowerCase()
                .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return "%" + escaped + "%";
    }

    static String validZone(String zone, String fallback) {
        if (zone == null || zone.isBlank()) {
            return fallback;
        }
        try {
            return ZoneId.of(zone.trim()).getId();
        } catch (DateTimeException e) {
            throw new BusinessRuleException("Fuso orario non valido: " + zone);
        }
    }

    private StudioModel load(UUID id) {
        StudioModel studio = id == null ? null : StudioModel.findById(id);
        if (studio == null) {
            throw NotFoundException.of("Studio", id);
        }
        return studio;
    }

    /** studioId → {accounts, active accounts}. */
    private Map<UUID, long[]> counts() {
        List<Object[]> rows = AccountModel.getEntityManager().createQuery(
                "select a.studioId, count(a), sum(case when a.active = true then 1 else 0 end) "
                        + "from AccountModel a group by a.studioId", Object[].class).getResultList();
        Map<UUID, long[]> out = new HashMap<>();
        for (Object[] r : rows) {
            out.put((UUID) r[0], new long[] { ((Number) r[1]).longValue(), ((Number) r[2]).longValue() });
        }
        return out;
    }

    private static AdminStudioDto toDto(StudioModel s, long[] count) {
        return new AdminStudioDto(s.id, s.name, s.timeZone, s.active,
                count == null ? 0 : count[0], count == null ? 0 : count[1], s.createdAt);
    }
}
