package com.pirris.repository;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.pirris.model.SessionParticipantModel;
import com.pirris.model.enums.SessionStatus;

import jakarta.enterprise.context.ApplicationScoped;

/**
 * Tenant-scoped data access for {@link SessionParticipantModel}. All reads are
 * confined to the current studio and all writes are stamped with it (see
 * {@link TenantRepository}).
 */
@ApplicationScoped
public class SessionParticipantRepository extends TenantRepository<SessionParticipantModel> {

    /** Restricts to participants whose session (same studio) is completed; {@code %s} adds extra session clauses. */
    private static final String COMPLETED_SESSION =
            "sessionId in (select s.id from TrainingSessionModel s"
                    + " where s.studioId = :sid and s.status = :completed%s)";

    @Override
    protected void setStudioId(SessionParticipantModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    /** Participants of the given sessions (one query). Empty when no session id is given. */
    public List<SessionParticipantModel> listBySessions(Collection<UUID> sessionIds) {
        if (sessionIds == null || sessionIds.isEmpty()) {
            return List.of();
        }
        return queryForTenant("sessionId in :ids", null, Map.of("ids", sessionIds)).list();
    }

    /** Participants of the current studio with the given ids (one query). */
    public List<SessionParticipantModel> listByIds(Collection<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return queryForTenant("id in :ids", null, Map.of("ids", ids)).list();
    }

    /** Deletes the participant rows of one client in the given sessions; returns the rows removed. */
    public long deleteByClientInSessions(UUID clientId, Collection<UUID> sessionIds) {
        if (sessionIds == null || sessionIds.isEmpty()) {
            return 0;
        }
        return delete("studioId = :sid and clientId = :clientId and sessionId in :ids",
                Map.of("sid", tenant.currentStudioId(), "clientId", clientId, "ids", sessionIds));
    }

    /** Number of participants (any session status) paying with the package. */
    public long countByPackage(UUID packageId) {
        return queryForTenant("packageId = :pid", null, Map.of("pid", packageId)).count();
    }

    /** Participants of one session. */
    public List<SessionParticipantModel> listBySession(UUID sessionId) {
        // ":sid" is reserved for the tenant parameter added by queryForTenant.
        return queryForTenant("sessionId = :sessionId", null, Map.of("sessionId", sessionId)).list();
    }

    /** Deletes every participant of one session in the current studio; returns the rows removed. */
    public long deleteBySession(UUID sessionId) {
        return delete("studioId = :sid and sessionId = :sessionId",
                Map.of("sid", tenant.currentStudioId(), "sessionId", sessionId));
    }

    /**
     * Participants using one of the given packages whose session has a matching status,
     * optionally excluding one session ({@code excludeSessionId} nullable).
     * Empty when no package id is given.
     */
    public List<SessionParticipantModel> listByPackagesAndStatuses(Collection<UUID> packageIds, Collection<SessionStatus> statuses,
            UUID excludeSessionId) {
        if (packageIds == null || packageIds.isEmpty()) {
            return List.of();
        }
        Map<String, Object> params = new HashMap<>();
        params.put("pids", packageIds);
        params.put("statuses", statuses);
        String extra = "";
        if (excludeSessionId != null) {
            extra = " and s.id <> :exclude";
            params.put("exclude", excludeSessionId);
        }
        return queryForTenant("packageId in :pids and sessionId in (select s.id from TrainingSessionModel s"
                + " where s.studioId = :sid and s.status in :statuses" + extra + ")", null, params)
                .list();
    }

    /**
     * Single lessons (participants without a package) whose session is completed,
     * optionally restricted to one client ({@code clientId} nullable = all clients)
     * and to a payment state ({@code paid} nullable = any).
     */
    public List<SessionParticipantModel> listCompletedSingleLessons(UUID clientId, Boolean paid) {
        Map<String, Object> params = new HashMap<>();
        params.put("completed", SessionStatus.COMPLETED);
        StringBuilder hql = new StringBuilder("packageId is null and ").append(COMPLETED_SESSION.formatted(""));
        if (clientId != null) {
            hql.append(" and clientId = :clientId");
            params.put("clientId", clientId);
        }
        if (paid != null) {
            hql.append(" and paid = :paid");
            params.put("paid", paid);
        }
        return queryForTenant(hql.toString(), null, params).list();
    }
}
