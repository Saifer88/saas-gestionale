package com.pirris.service;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.UUID;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import com.pirris.model.StudioModel;
import com.pirris.security.TenantContext;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Time zone of a studio. {@code LocalDateTime} columns hold the studio's local
 * wall time; this maps real instants onto them. A null or invalid
 * {@code studio.time_zone} falls back to {@code gestionale.studio.default-time-zone}.
 */
@ApplicationScoped
public class StudioTime {

    @ConfigProperty(name = "gestionale.studio.default-time-zone", defaultValue = "Europe/Rome")
    String defaultZone;

    @Inject
    TenantContext tenant;

    public ZoneId zoneOf(StudioModel studio) {
        return resolve(studio == null ? null : studio.timeZone);
    }

    public ZoneId zoneOf(UUID studioId) {
        StudioModel studio = studioId == null ? null : StudioModel.findById(studioId);
        return zoneOf(studio);
    }

    /** Zone of the studio of the current request / background job. */
    public ZoneId currentZone() {
        return zoneOf(tenant.currentStudioId());
    }

    /** Today's date in the studio of the current request / background job. */
    public LocalDate today() {
        return LocalDate.now(currentZone());
    }

    public static LocalDateTime toLocal(Instant instant, ZoneId zone) {
        return LocalDateTime.ofInstant(instant, zone);
    }

    ZoneId resolve(String id) {
        if (id != null && !id.isBlank()) {
            try {
                return ZoneId.of(id.trim());
            } catch (DateTimeException ignored) {
                // fall through to the default
            }
        }
        try {
            return ZoneId.of(defaultZone);
        } catch (DateTimeException e) {
            return ZoneId.of("Europe/Rome");
        }
    }
}
