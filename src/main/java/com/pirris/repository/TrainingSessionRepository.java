package com.pirris.repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;

/**
 * Tenant-scoped data access for {@link TrainingSessionModel}. All reads are
 * confined to the current studio and all writes are stamped with it (see
 * {@link TenantRepository}).
 */
@ApplicationScoped
public class TrainingSessionRepository extends TenantRepository<TrainingSessionModel> {

    @Override
    protected void setStudioId(TrainingSessionModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    /** Non-cancelled sessions starting in {@code [start, end)}, by start time. */
    public List<TrainingSessionModel> listNotCancelledBetween(LocalDateTime start, LocalDateTime end) {
        return queryForTenant("status <> :cancelled and startDate >= :start and startDate < :end",
                Sort.by("startDate"),
                Map.of("cancelled", SessionStatus.CANCELLED, "start", start, "end", end)).list();
    }

    /** Earliest matching start without loading the entire lesson day. */
    public Optional<LocalDateTime> firstStartBetween(Collection<SessionStatus> statuses,
            LocalDateTime from, LocalDateTime to) {
        return queryForTenant("status in :statuses and startDate >= :from and startDate < :to",
                Sort.by("startDate"), Map.of("statuses", statuses, "from", from, "to", to))
                .firstResultOptional().map(s -> s.startDate);
    }

    /** Earliest non-cancelled session before the end of the given period. */
    public Optional<LocalDateTime> firstNotCancelledBefore(LocalDateTime end) {
        return queryForTenant("status <> :cancelled and startDate < :end", Sort.by("startDate"),
                Map.of("cancelled", SessionStatus.CANCELLED, "end", end))
                .firstResultOptional().map(s -> s.startDate);
    }

    /** Sessions with the given status starting in {@code [from, to)}, by start time. */
    public List<TrainingSessionModel> listByStatusStartingBetween(SessionStatus status, LocalDateTime from,
            LocalDateTime to) {
        return queryForTenant("status = :status and startDate >= :from and startDate < :to",
                Sort.by("startDate"),
                Map.of("status", status, "from", from, "to", to)).list();
    }

    /** All sessions of the studio with the given status, by start time. */
    public List<TrainingSessionModel> listByStatus(SessionStatus status) {
        return queryForTenant("status = :status", Sort.by("startDate"), Map.of("status", status)).list();
    }

    /** Sessions of the studio with the given status starting at or after {@code from}. */
    public List<TrainingSessionModel> listByStatusStartingFrom(SessionStatus status, LocalDateTime from) {
        return queryForTenant("status = :status and startDate >= :from",
                Sort.by("startDate"),
                Map.of("status", status, "from", from)).list();
    }

    /** Sessions of the course (any status) starting in {@code [from, to)}, by start time. */
    public List<TrainingSessionModel> listByCourseStartingBetween(UUID courseId, LocalDateTime from,
            LocalDateTime to) {
        return queryForTenant("courseId = :courseId and startDate >= :from and startDate < :to",
                Sort.by("startDate"),
                Map.of("courseId", courseId, "from", from, "to", to)).list();
    }

    /** Sessions of the course with the given status starting after {@code after}, by start time. */
    public List<TrainingSessionModel> listByCourseStatusStartingAfter(UUID courseId, SessionStatus status,
            LocalDateTime after) {
        return queryForTenant("courseId = :courseId and status = :status and startDate > :after",
                Sort.by("startDate"),
                Map.of("courseId", courseId, "status", status, "after", after)).list();
    }

    /**
     * Sessions matching every given filter (each nullable = not applied), newest
     * first. {@code clientId}/{@code packageId} match any participant of the
     * session; {@code from}/{@code to} bound the start as {@code [from, to)}.
     */
    public List<TrainingSessionModel> search(UUID clientId, UUID packageId, UUID courseId,
            LocalDateTime from, LocalDateTime to, SessionStatus status) {
        StringBuilder hql = new StringBuilder("1 = 1");
        Map<String, Object> params = new HashMap<>();
        if (clientId != null) {
            hql.append(" and id in (select p.sessionId from SessionParticipantModel p"
                    + " where p.studioId = :sid and p.clientId = :clientId)");
            params.put("clientId", clientId);
        }
        if (packageId != null) {
            hql.append(" and id in (select p.sessionId from SessionParticipantModel p"
                    + " where p.studioId = :sid and p.packageId = :packageId)");
            params.put("packageId", packageId);
        }
        if (courseId != null) {
            hql.append(" and courseId = :courseId");
            params.put("courseId", courseId);
        }
        if (from != null) {
            hql.append(" and startDate >= :from");
            params.put("from", from);
        }
        if (to != null) {
            hql.append(" and startDate < :to");
            params.put("to", to);
        }
        if (status != null) {
            hql.append(" and status = :status");
            params.put("status", status);
        }
        return queryForTenant(hql.toString(), Sort.descending("startDate"), params).list();
    }

    /** Sessions with the given ids (one query). Empty when no id is given. */
    public List<TrainingSessionModel> listByIds(Collection<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return queryForTenant("id in :ids", null, Map.of("ids", ids)).list();
    }
}
