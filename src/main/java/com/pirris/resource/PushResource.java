package com.pirris.resource;

import com.pirris.dto.notification.PushEndpointDto;
import com.pirris.dto.notification.PushPayloadDto;
import com.pirris.dto.notification.PushSubscriptionDraftDto;
import com.pirris.dto.notification.PushTestDraftDto;
import com.pirris.dto.notification.VapidKeyDto;

import jakarta.annotation.security.RolesAllowed;
import jakarta.validation.Valid;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

/**
 * Web Push device registration and the configurable test push. Implemented by
 * {@code PushResourceImpl}.
 */
@Path("/push")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@RolesAllowed({ "admin", "user" })
public interface PushResource {

    /** Public VAPID key; 503 when Web Push is not configured. */
    @GET
    @Path("/vapid-public-key")
    VapidKeyDto vapidPublicKey();

    /**
     * Registers the device of the caller (upsert by endpoint; an endpoint bound
     * to another account is rebound to the caller). Responds 201.
     */
    @POST
    @Path("/subscriptions")
    Response subscribe(@Valid PushSubscriptionDraftDto subscription);

    /** Removes the caller's subscription for the endpoint; always 204. */
    @DELETE
    @Path("/subscriptions")
    Response unsubscribe(@Valid PushEndpointDto endpoint);

    /**
     * Sends a real notification of the given type to the caller's devices and
     * returns its payload. 404 unless {@code gestionale.push.test-endpoint-enabled}.
     */
    @POST
    @Path("/test")
    PushPayloadDto test(@Valid PushTestDraftDto draft);
}
