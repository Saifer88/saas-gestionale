package com.pirris.service;

import java.util.UUID;

import com.pirris.dto.notification.PushEndpointDto;
import com.pirris.dto.notification.PushSubscriptionDraftDto;
import com.pirris.model.PushSubscriptionModel;
import com.pirris.push.VapidConfig;
import com.pirris.repository.PushSubscriptionRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.security.TenantContext;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Device subscriptions of the calling account. Upsert by endpoint: re-subscribing
 * never duplicates, and an endpoint bound to another account (or studio) is
 * rebound to the caller (the frontend re-POSTs the device after every login).
 */
@ApplicationScoped
public class PushSubscriptionService {

    @Inject
    PushSubscriptionRepository subscriptions;

    @Inject
    TenantContext tenant;

    @Inject
    VapidConfig config;

    @Transactional
    public PushEndpointDto subscribe(PushSubscriptionDraftDto draft) {
        if (!config.isAllowedEndpoint(draft.endpoint())) {
            throw new BusinessRuleException("Servizio di notifica non supportato.");
        }
        UUID accountId = tenant.accountId();
        PushSubscriptionModel row = subscriptions.findByEndpointForAccount(draft.endpoint(), accountId)
                .orElse(null);
        if (row == null) {
            // Rebind: the endpoint may belong to another account or studio; remove that row first.
            subscriptions.deleteByEndpoint(draft.endpoint());
            row = new PushSubscriptionModel();
            row.accountId = accountId;
            row.endpoint = draft.endpoint();
            apply(row, draft);
            subscriptions.persistForTenant(row);
        } else {
            apply(row, draft);
        }
        return new PushEndpointDto(row.endpoint);
    }

    /** Removes the caller's own subscription for this endpoint; idempotent. */
    @Transactional
    public void unsubscribe(String endpoint) {
        subscriptions.deleteByAccountAndEndpoint(tenant.accountId(), endpoint);
    }

    private static void apply(PushSubscriptionModel row, PushSubscriptionDraftDto draft) {
        row.p256dh = draft.keys().p256dh();
        row.auth = draft.keys().auth();
        row.userAgent = draft.userAgent() == null ? "" : draft.userAgent();
    }
}
