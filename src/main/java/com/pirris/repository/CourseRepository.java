package com.pirris.repository;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.pirris.model.CourseModel;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;

/**
 * Tenant-scoped data access for {@link CourseModel}. All reads are confined to
 * the current studio and all writes are stamped with it (see
 * {@link TenantRepository}).
 */
@ApplicationScoped
public class CourseRepository extends TenantRepository<CourseModel> {

    @Override
    protected void setStudioId(CourseModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    /** Courses of the current studio by weekday and time; inactive ones only on request. */
    public List<CourseModel> list(boolean includeInactive) {
        return queryForTenant(includeInactive ? null : "active = true",
                Sort.by("weekday").and("startTime"), null).list();
    }

    /**
     * Finds a course of the current studio and locks its row for the rest of the
     * transaction, so concurrent enrollments are serialized on the capacity check.
     */
    public Optional<CourseModel> findByIdForTenantForUpdate(UUID id) {
        return queryForTenant("id = :id", null, Map.of("id", id))
                .withLock(LockModeType.PESSIMISTIC_WRITE)
                .firstResultOptional();
    }
}
