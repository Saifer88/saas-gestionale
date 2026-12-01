package com.pirris.resource.impl;

import com.pirris.dto.notification.PushEndpointDto;
import com.pirris.dto.notification.PushPayloadDto;
import com.pirris.dto.notification.PushSubscriptionDraftDto;
import com.pirris.dto.notification.PushTestDraftDto;
import com.pirris.dto.notification.VapidKeyDto;
import com.pirris.push.VapidConfig;
import com.pirris.resource.PushResource;
import com.pirris.resource.error.NotFoundException;
import com.pirris.service.PushSubscriptionService;
import com.pirris.service.PushTestService;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.ServiceUnavailableException;
import jakarta.ws.rs.core.Response;

/**
 * Implementation of {@link PushResource}. The class-level {@code @Path} is
 * repeated because Quarkus REST registers the root resource from the concrete class.
 */
@Path("/push")
@ApplicationScoped
public class PushResourceImpl implements PushResource {

    @Inject
    VapidConfig config;

    @Inject
    PushSubscriptionService subscriptions;

    @Inject
    PushTestService testService;

    @Override
    public VapidKeyDto vapidPublicKey() {
        if (!config.enabled()) {
            throw new ServiceUnavailableException("Notifiche push non configurate sul server.");
        }
        return new VapidKeyDto(config.vapid().publicKey().orElseThrow(), config.testEndpointEnabled());
    }

    @Override
    public Response subscribe(PushSubscriptionDraftDto subscription) {
        PushEndpointDto saved = subscriptions.subscribe(subscription);
        return Response.status(Response.Status.CREATED).entity(saved).build();
    }

    @Override
    public Response unsubscribe(PushEndpointDto endpoint) {
        subscriptions.unsubscribe(endpoint.endpoint());
        return Response.noContent().build();
    }

    @Override
    public PushPayloadDto test(PushTestDraftDto draft) {
        if (!config.testEndpointEnabled()) {
            throw new NotFoundException("Risorsa non disponibile.");
        }
        if (!config.enabled()) {
            throw new ServiceUnavailableException("Notifiche push non configurate sul server.");
        }
        return testService.send(draft.type());
    }
}
