package com.pirris.resource;

import com.pirris.dto.notification.NotificationPreferencesDto;

import jakarta.annotation.security.RolesAllowed;
import jakarta.validation.Valid;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

/**
 * Notification settings of the calling account (Impostazioni → Notifiche).
 * Implemented by {@code NotificationResourceImpl}.
 */
@Path("/notifications")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@RolesAllowed({ "admin", "user" })
public interface NotificationResource {

    /** Preferences of the caller; the defaults when none were saved. */
    @GET
    @Path("/preferences")
    NotificationPreferencesDto preferences();

    /** Replaces the preferences of the caller with the full object. */
    @PUT
    @Path("/preferences")
    NotificationPreferencesDto updatePreferences(@Valid NotificationPreferencesDto preferences);
}
