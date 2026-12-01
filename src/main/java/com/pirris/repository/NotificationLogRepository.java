package com.pirris.repository;

import java.util.Map;
import java.util.UUID;

import com.pirris.model.NotificationLogModel;
import com.pirris.model.enums.NotificationType;

import jakarta.enterprise.context.ApplicationScoped;

/** Tenant-scoped data access for {@link NotificationLogModel}. */
@ApplicationScoped
public class NotificationLogRepository extends TenantRepository<NotificationLogModel> {

    @Override
    protected void setStudioId(NotificationLogModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    public boolean exists(UUID accountId, NotificationType type, String refKey) {
        return queryForTenant("accountId = :accountId and type = :type and refKey = :refKey", null,
                Map.of("accountId", accountId, "type", type, "refKey", refKey)).count() > 0;
    }
}
