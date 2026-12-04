package com.pirris.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import com.pirris.dto.notification.PushPayloadDto;
import com.pirris.model.NotificationPreferenceModel;
import com.pirris.model.PushSubscriptionModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.NotificationType;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.NotificationPreferenceRepository;
import com.pirris.repository.PushSubscriptionRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.security.TenantContext;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.ServiceUnavailableException;

/**
 * Builds the real payload of a notification type from the caller's studio data
 * and sends it to the caller's own devices when the resource flag is enabled.
 */
@ApplicationScoped
public class PushTestService {

    @Inject
    TenantContext tenant;

    @Inject
    StudioTime studioTime;

    @Inject
    NotificationService notifications;

    @Inject
    NotificationPreferenceRepository preferences;

    @Inject
    PushSubscriptionRepository subscriptions;

    @Inject
    TrainingSessionRepository sessions;

    public PushPayloadDto send(NotificationType type) {
        UUID accountId = tenant.accountId();
        ZoneId zone = studioTime.currentZone();
        LocalDateTime localNow = LocalDateTime.ofInstant(Instant.now(), zone);
        LocalDate today = localNow.toLocalDate();
        NotificationPreferenceModel prefs = preferences.findByAccount(accountId)
                .orElseGet(() -> NotificationPreferenceService.defaults(accountId));

        PushPayloadDto payload;
        int ttl;
        if (type == NotificationType.DAILY_SUMMARY) {
            payload = notifications.dailySummaryPayload(today, notifications.dayFacts(today),
                    prefs.dailySummaryIncludeAmount);
            ttl = NotificationService.SUMMARY_TTL_SECONDS;
        } else {
            TrainingSessionModel next = sessions
                    .listByStatusStartingFrom(SessionStatus.PLANNED, localNow).stream().findFirst().orElse(null);
            payload = next == null
                    ? notifications.lessonStartPayload(null, today, prefs.lessonStartMinutesBefore)
                    : notifications.lessonStartPayload(next.id, next.startDate.toLocalDate(),
                            prefs.lessonStartMinutesBefore);
            ttl = 300;
        }
        List<PushSubscriptionModel> subs = subscriptions.listByAccount(accountId);
        if (notifications.deliver(subs, payload, ttl) == 0) {
            throw new ServiceUnavailableException("Notifica di prova non accettata dal servizio push.");
        }
        return payload;
    }
}
