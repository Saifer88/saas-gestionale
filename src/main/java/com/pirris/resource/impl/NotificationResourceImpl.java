package com.pirris.resource.impl;

import com.pirris.dto.notification.NotificationPreferencesDto;
import com.pirris.resource.NotificationResource;
import com.pirris.service.NotificationPreferenceService;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Path;

/**
 * Implementation of {@link NotificationResource}. The class-level {@code @Path}
 * is repeated because Quarkus REST registers the root resource from the concrete class.
 */
@Path("/notifications")
@ApplicationScoped
public class NotificationResourceImpl implements NotificationResource {

    @Inject
    NotificationPreferenceService service;

    @Override
    public NotificationPreferencesDto preferences() {
        return service.get();
    }

    @Override
    public NotificationPreferencesDto updatePreferences(NotificationPreferencesDto preferences) {
        return service.update(preferences);
    }
}
