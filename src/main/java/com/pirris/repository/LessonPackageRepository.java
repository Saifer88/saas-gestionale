package com.pirris.repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.pirris.model.LessonPackageModel;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;

/**
 * Tenant-scoped data access for {@link LessonPackageModel}. All reads are
 * confined to the current studio and all writes are stamped with it (see
 * {@link TenantRepository}).
 */
@ApplicationScoped
public class LessonPackageRepository extends TenantRepository<LessonPackageModel> {

    @Override
    protected void setStudioId(LessonPackageModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    /** Packages of one client, most recent purchase first. */
    public List<LessonPackageModel> listByClient(UUID clientId) {
        return queryForTenant("clientId = :cid", Sort.descending("purchasedOn"),
                Map.of("cid", clientId)).list();
    }

    public List<LessonPackageModel> listUnpaid(UUID clientId) {
        return queryForTenant(clientId == null ? "paid = false" : "paid = false and clientId = :cid",
                null, clientId == null ? Map.of() : Map.of("cid", clientId)).list();
    }

    /** Packages purchased in {@code [from, to)}, by purchase date. */
    public List<LessonPackageModel> listPurchasedBetween(LocalDateTime from, LocalDateTime to) {
        return queryForTenant("purchasedOn >= :from and purchasedOn < :to", Sort.by("purchasedOn"),
                Map.of("from", from, "to", to)).list();
    }

    /** All packages of the studio, most recent purchase first. */
    public List<LessonPackageModel> listAllSorted() {
        return listAllForTenant(Sort.descending("purchasedOn"));
    }

    /**
     * Finds a package of the current studio and locks its row for the rest of the
     * transaction, so concurrent completions are serialized on the credit check.
     */
    public Optional<LessonPackageModel> findByIdForTenantForUpdate(UUID id) {
        return queryForTenant("id = :id", null, Map.of("id", id))
                .withLock(LockModeType.PESSIMISTIC_WRITE)
                .firstResultOptional();
    }
}
