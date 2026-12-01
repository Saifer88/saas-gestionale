package com.pirris.repository;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.pirris.model.NotificationPreferenceModel;

import jakarta.enterprise.context.ApplicationScoped;

/** Tenant-scoped data access for {@link NotificationPreferenceModel}. */
@ApplicationScoped
public class NotificationPreferenceRepository extends TenantRepository<NotificationPreferenceModel> {

    @Override
    protected void setStudioId(NotificationPreferenceModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    public Optional<NotificationPreferenceModel> findByAccount(UUID accountId) {
        return queryForTenant("accountId = :accountId", null, Map.of("accountId", accountId))
                .firstResultOptional();
    }

    public List<NotificationPreferenceModel> listByAccounts(Collection<UUID> accountIds) {
        if (accountIds == null || accountIds.isEmpty()) {
            return List.of();
        }
        return queryForTenant("accountId in :ids", null, Map.of("ids", accountIds)).list();
    }
}
