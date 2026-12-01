package com.pirris.security;

import java.util.UUID;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.context.control.ActivateRequestContext;
import jakarta.inject.Inject;

/**
 * Runs background work (no HTTP request, no JWT) on behalf of ONE studio.
 *
 * <p>It activates a request context and binds {@link TenantContext} to the given
 * studio for the duration of the call, so every {@code TenantRepository} call
 * inside is filtered/stamped with that studio exactly as in a request. Outside
 * {@code run} the binding is gone and data access is refused again (deny by
 * default). The previous binding is restored on exit, so nesting is safe.</p>
 */
@ApplicationScoped
public class TenantRunner {

    @Inject
    TenantContext tenant;

    @ActivateRequestContext
    public void run(UUID studioId, Runnable work) {
        if (studioId == null) {
            throw new IllegalArgumentException("studioId richiesto");
        }
        UUID previous = tenant.boundStudio();
        tenant.bindForBackgroundJob(studioId);
        try {
            work.run();
        } finally {
            tenant.bindForBackgroundJob(previous);
        }
    }
}
