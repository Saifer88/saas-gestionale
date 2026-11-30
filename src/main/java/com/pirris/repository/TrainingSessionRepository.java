package com.pirris.repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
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

    /** Sessions with the given status starting in {@code [from, to)}, by start time. */
    public List<TrainingSessionModel> listByStatusStartingBetween(SessionStatus status, LocalDateTime from,
            LocalDateTime to) {
        return queryForTenant("status = :status and startDate >= :from and startDate < :to",
                Sort.by("startDate"),
                Map.of("status", status, "from", from, "to", to)).list();
    }

    /** Sessions with the given status starting at or after {@code from}, by start time. */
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

    /** Sessions with the given ids (one query). Empty when no id is given. */
    public List<TrainingSessionModel> listByIds(Collection<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return queryForTenant("id in :ids", null, Map.of("ids", ids)).list();
    }
}
