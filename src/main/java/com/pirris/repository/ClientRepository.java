package com.pirris.repository;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.pirris.dto.client.ClientStatusFilter;
import com.pirris.model.ClientModel;
import com.pirris.model.enums.SessionStatus;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.Tuple;

/**
 * Tenant-scoped data access for {@link ClientModel}. All reads are confined to
 * the current studio and all writes are stamped with it (see
 * {@link TenantRepository}).
 */
@ApplicationScoped
public class ClientRepository extends TenantRepository<ClientModel> {

    @Override
    protected void setStudioId(ClientModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    /** Active (non-archived) clients of the current studio, ordered by name. */
    public List<ClientModel> listActive() {
        return queryForTenant("archived = false",
                Sort.by("lastName").and("firstName"), null).list();
    }

    /** Clients of the current studio filtered by archive state, ordered by name. */
    public List<ClientModel> listByStatus(ClientStatusFilter status) {
        return queryForTenant(statusClause(status),
                Sort.by("lastName").and("firstName"), null).list();
    }

    public Map<UUID, LocalDateTime> latestLessonEnds(LocalDateTime asOf) {
        var rows = getEntityManager().createQuery("""
                select c.id, max(timestampadd(minute, s.durationMinutes, s.startDate))
                from SessionParticipantModel p
                join TrainingSessionModel s on s.id = p.sessionId and s.studioId = :sid
                join ClientModel c on c.id = p.clientId and c.studioId = :sid
                where p.studioId = :sid and s.startDate <= :asOf and s.status not in :excluded
                group by c.id
                """, Tuple.class)
                .setParameter("sid", tenant.currentStudioId())
                .setParameter("asOf", asOf)
                .setParameter("excluded", List.of(SessionStatus.CANCELLED, SessionStatus.NO_SHOW))
                .getResultList();
        Map<UUID, LocalDateTime> latest = new HashMap<>();
        rows.forEach(row -> latest.put(row.get(0, UUID.class), row.get(1, LocalDateTime.class)));
        return latest;
    }

    /** Case-insensitive search within the current studio over name, phone, email (active clients). */
    public List<ClientModel> search(String term) {
        return search(term, ClientStatusFilter.ACTIVE);
    }

    /** Case-insensitive search over name, phone, email, restricted by archive state. */
    public List<ClientModel> search(String term, ClientStatusFilter status) {
        String like = "%" + term.trim().toLowerCase() + "%";
        return queryForTenant(
                statusClause(status) + " and ("
                        + "lower(firstName) like :like or lower(lastName) like :like "
                        + "or lower(phone) like :like or lower(email) like :like)",
                Sort.by("lastName").and("firstName"),
                Map.of("like", like)).list();
    }

    /** Clears the appointment-snapshot package of every client of the studio pointing to it. */
    public long clearPreferredPackage(UUID packageId) {
        return update("preferredPackageId = null where studioId = :sid and preferredPackageId = :pid",
                Map.of("sid", tenant.currentStudioId(), "pid", packageId));
    }

    private static String statusClause(ClientStatusFilter status) {
        return switch (status == null ? ClientStatusFilter.ACTIVE : status) {
            case ACTIVE -> "archived = false";
            case ARCHIVED -> "archived = true";
            case ALL -> "1 = 1";
        };
    }
}
