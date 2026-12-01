package com.pirris.push;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.jboss.logging.Logger;

import com.pirris.model.StudioModel;
import com.pirris.security.TenantRunner;
import com.pirris.service.NotificationService;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Periodic notification job. It runs without an authenticated request, so it
 * lists the active studios explicitly and processes each one inside
 * {@link TenantRunner}: all data access stays tenant-scoped and a failure in one
 * studio does not stop the others.
 */
@ApplicationScoped
public class NotificationScheduler {

    private static final Logger LOG = Logger.getLogger(NotificationScheduler.class);

    @Inject
    VapidConfig config;

    @Inject
    TenantRunner runner;

    @Inject
    NotificationService notifications;

    @Scheduled(every = "{gestionale.push.scheduler.every}", concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    void tick() {
        if (!config.enabled()) {
            return;
        }
        runOnce(Instant.now());
    }

    /** One pass over every active studio at the given instant (tests drive time through this). */
    public void runOnce(Instant now) {
        List<UUID> studioIds = QuarkusTransaction.requiringNew().call(() ->
                StudioModel.<StudioModel>list("active = true").stream().map(s -> s.id).toList());
        for (UUID studioId : studioIds) {
            try {
                runner.run(studioId, () -> notifications.dispatch(now));
            } catch (RuntimeException e) {
                LOG.errorf(e, "Notification pass failed for studio %s", studioId);
            }
        }
    }
}
