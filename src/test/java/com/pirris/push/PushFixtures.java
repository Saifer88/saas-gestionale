package com.pirris.push;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.NotificationPreferenceModel;
import com.pirris.model.PushSubscriptionModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;

import io.quarkus.narayana.jta.QuarkusTransaction;

/**
 * Direct inserts for scheduler tests (studio id set explicitly: these are
 * fixtures, not application data access).
 */
final class PushFixtures {

    private PushFixtures() {
    }

    static String subscribe(UUID studioId, UUID accountId) {
        String endpoint = "https://push.example.net/sched-" + UUID.randomUUID();
        QuarkusTransaction.requiringNew().run(() -> {
            PushSubscriptionModel s = new PushSubscriptionModel();
            s.studioId = studioId;
            s.accountId = accountId;
            s.endpoint = endpoint;
            s.p256dh = "p";
            s.auth = "a";
            s.persist();
        });
        return endpoint;
    }

    static void prefs(UUID studioId, UUID accountId, boolean lessonStart, int minutes, boolean summary,
            LocalTime time, boolean includeAmount) {
        QuarkusTransaction.requiringNew().run(() -> {
            NotificationPreferenceModel p = new NotificationPreferenceModel();
            p.studioId = studioId;
            p.accountId = accountId;
            p.lessonStartEnabled = lessonStart;
            p.lessonStartMinutesBefore = minutes;
            p.dailySummaryEnabled = summary;
            p.dailySummaryTime = time;
            p.dailySummaryIncludeAmount = includeAmount;
            p.persist();
        });
    }

    static UUID client(UUID studioId, String firstName, String lastName) {
        return QuarkusTransaction.requiringNew().call(() -> {
            ClientModel c = new ClientModel();
            c.studioId = studioId;
            c.firstName = firstName;
            c.lastName = lastName;
            c.joinedOn = LocalDateTime.now();
            c.persist();
            return c.id;
        });
    }

    static UUID lessonPackage(UUID studioId, UUID clientId) {
        return QuarkusTransaction.requiringNew().call(() -> {
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = studioId;
            service.name = "Svc";
            service.persist();
            LessonPackageModel p = new LessonPackageModel();
            p.studioId = studioId;
            p.clientId = clientId;
            p.serviceId = service.id;
            p.purchasedOn = LocalDateTime.now();
            p.priceCents = 10000;
            p.persist();
            return p.id;
        });
    }

    static UUID session(UUID studioId, LocalDateTime start, SessionStatus status) {
        return session(studioId, start, status, 60);
    }

    static UUID session(UUID studioId, LocalDateTime start, SessionStatus status, int durationMinutes) {
        return QuarkusTransaction.requiringNew().call(() -> {
            TrainingSessionModel s = new TrainingSessionModel();
            s.studioId = studioId;
            s.startDate = start;
            s.status = status;
            s.durationMinutes = durationMinutes;
            s.persist();
            return s.id;
        });
    }

    static void participant(UUID studioId, UUID sessionId, UUID clientId, long priceCents, UUID packageId) {
        QuarkusTransaction.requiringNew().run(() -> {
            SessionParticipantModel p = new SessionParticipantModel();
            p.studioId = studioId;
            p.sessionId = sessionId;
            p.clientId = clientId;
            p.priceCents = priceCents;
            p.packageId = packageId;
            p.persist();
        });
    }

    static long subscriptionCount(String endpoint) {
        return QuarkusTransaction.requiringNew().call(() -> PushSubscriptionModel.count("endpoint", endpoint));
    }

    static long logCount(UUID accountId) {
        return QuarkusTransaction.requiringNew()
                .call(() -> com.pirris.model.NotificationLogModel.count("accountId", accountId));
    }
}
