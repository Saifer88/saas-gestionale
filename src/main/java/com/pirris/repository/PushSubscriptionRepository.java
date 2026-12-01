package com.pirris.repository;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.pirris.model.PushSubscriptionModel;

import jakarta.enterprise.context.ApplicationScoped;

/**
 * Tenant-scoped data access for {@link PushSubscriptionModel}.
 *
 * <p>{@link #deleteByEndpoint(String)} is the single documented cross-tenant
 * statement: the endpoint is unique across studios and a device that logs into
 * another account must be rebound, so the previous row (whatever its studio) is
 * removed. It returns only a count, never data of the other studio.</p>
 */
@ApplicationScoped
public class PushSubscriptionRepository extends TenantRepository<PushSubscriptionModel> {

    @Override
    protected void setStudioId(PushSubscriptionModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    /** The subscription with this endpoint when it belongs to the account (and the current studio). */
    public Optional<PushSubscriptionModel> findByEndpointForAccount(String endpoint, UUID accountId) {
        return queryForTenant("endpoint = :endpoint and accountId = :accountId", null,
                Map.of("endpoint", endpoint, "accountId", accountId)).firstResultOptional();
    }

    public List<PushSubscriptionModel> listByAccount(UUID accountId) {
        return queryForTenant("accountId = :accountId", null, Map.of("accountId", accountId)).list();
    }

    public List<PushSubscriptionModel> listByAccounts(Collection<UUID> accountIds) {
        if (accountIds == null || accountIds.isEmpty()) {
            return List.of();
        }
        return queryForTenant("accountId in :ids", null, Map.of("ids", accountIds)).list();
    }

    /** Removes every subscription of the given accounts in the current studio. */
    public long deleteByAccounts(Collection<UUID> accountIds) {
        if (accountIds == null || accountIds.isEmpty()) {
            return 0;
        }
        return delete("studioId = :sid and accountId in :ids",
                Map.of("sid", tenant.currentStudioId(), "ids", accountIds));
    }

    /** Removes the subscription with this endpoint in ANY studio (rebind); requires an authenticated tenant. */
    public long deleteByEndpoint(String endpoint) {
        tenant.currentStudioId();
        return delete("endpoint", endpoint);
    }

    /** Removes the endpoint only when it belongs to the account (and the current studio). */
    public long deleteByAccountAndEndpoint(UUID accountId, String endpoint) {
        return delete("studioId = :sid and accountId = :accountId and endpoint = :endpoint",
                Map.of("sid", tenant.currentStudioId(), "accountId", accountId, "endpoint", endpoint));
    }
}
