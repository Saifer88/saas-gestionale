package com.pirris.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.jboss.logging.Logger;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pirris.dto.notification.PushPayloadDto;
import com.pirris.model.AccountModel;
import com.pirris.model.NotificationLogModel;
import com.pirris.model.NotificationPreferenceModel;
import com.pirris.model.PushSubscriptionModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.NotificationType;
import com.pirris.model.enums.SessionStatus;
import com.pirris.push.PushGateway;
import com.pirris.push.PushResult;
import com.pirris.push.PushTarget;
import com.pirris.repository.NotificationLogRepository;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.NotificationPreferenceRepository;
import com.pirris.repository.PushSubscriptionRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.security.TenantContext;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Content and selection of push notifications for the CURRENT studio (request or
 * {@code TenantRunner} context): which notification is due for which account,
 * the payload, and delivery. Every data access goes through tenant repositories;
 * accounts are read with an explicit studio filter.
 *
 * <ul>
 *   <li><b>Lesson start</b>: a PLANNED session is due for an account when
 *   {@code start - minutesBefore <= now < start + 5 min} (studio local time). The
 *   window stops a push for a lesson already over after downtime.</li>
 *   <li><b>Daily summary</b>: due once per studio-local lesson day, from the
 *   configured lead before its first lesson until 3 hours later. Lessons =
 *   sessions of the day that are PLANNED, PROVISIONAL or COMPLETED (a group lesson counts once). Expected earnings =
 *   sum of {@code priceCents} of participants WITHOUT a package in PLANNED or
 *   COMPLETED sessions of the day ({@code paid} and {@code black} ignored). A day
 *   without lessons is not claimed or sent.</li>
 * </ul>
 *
 * <p>Lesson-start titles include client surnames, visible on the lock screen.
 * Daily summaries never include client names.</p>
 */
@ApplicationScoped
public class NotificationService {

    private static final Logger LOG = Logger.getLogger(NotificationService.class);

    /** A lesson-start push is still sent this long after the start time. */
    static final long GRACE_MINUTES = 5;
    /** The daily summary is still sent this many hours after its time. */
    static final long SUMMARY_WINDOW_HOURS = 3;
    static final int SUMMARY_TTL_SECONDS = (int) (SUMMARY_WINDOW_HOURS * 3600);

    private static final Set<SessionStatus> COUNTED = EnumSet.of(SessionStatus.PLANNED,
            SessionStatus.PROVISIONAL, SessionStatus.COMPLETED);
    private static final Set<SessionStatus> EARNING = EnumSet.of(SessionStatus.PLANNED,
            SessionStatus.COMPLETED);

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

    @Inject
    TenantContext tenant;

    @Inject
    StudioTime studioTime;

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    SessionParticipantRepository participants;

    @Inject
    ClientRepository clients;

    @Inject
    PushSubscriptionRepository subscriptions;

    @Inject
    NotificationPreferenceRepository preferences;

    @Inject
    NotificationLogRepository log;

    @Inject
    PushGateway gateway;

    /** Lessons and expected earnings of one day. */
    public record DayFacts(int lessons, long expectedCents, LocalDateTime firstStart, LocalDateTime lastEnd) {
    }

    // ---------------------------------------------------------------- dispatch

    /**
     * Sends everything that is due at {@code now} for the current studio. Only
     * accounts with at least one subscription are considered.
     */
    public void dispatch(Instant now) {
        UUID studioId = tenant.currentStudioId();
        ZoneId zone = studioTime.zoneOf(studioId);
        LocalDateTime localNow = LocalDateTime.ofInstant(now, zone);

        List<AccountModel> accounts = AccountModel.list("studioId = ?1 and active = true", studioId);
        if (accounts.isEmpty()) {
            return;
        }
        List<UUID> accountIds = accounts.stream().map(a -> a.id).toList();
        Map<UUID, List<PushSubscriptionModel>> subsByAccount = subscriptions.listByAccounts(accountIds).stream()
                .collect(Collectors.groupingBy(s -> s.accountId));
        if (subsByAccount.isEmpty()) {
            return;
        }
        Map<UUID, NotificationPreferenceModel> prefsByAccount = preferences.listByAccounts(accountIds).stream()
                .collect(Collectors.toMap(p -> p.accountId, Function.identity()));

        // One query for every lead time (max 60 min) and the grace window.
        List<TrainingSessionModel> upcoming = sessions.listByStatusStartingBetween(SessionStatus.PLANNED,
                localNow.minusMinutes(GRACE_MINUTES), localNow.plusMinutes(61));
        Map<LocalDate, Optional<LocalDateTime>> firstStarts = new HashMap<>();
        Map<LocalDate, DayFacts> facts = new HashMap<>();

        for (AccountModel account : accounts) {
            List<PushSubscriptionModel> subs = subsByAccount.get(account.id);
            if (subs == null || subs.isEmpty()) {
                continue;
            }
            NotificationPreferenceModel prefs = prefsByAccount.getOrDefault(account.id,
                    NotificationPreferenceService.defaults(account.id));

            if (prefs.lessonStartEnabled) {
                for (TrainingSessionModel session : upcoming) {
                    if (isLessonStartDue(session.startDate, localNow, prefs.lessonStartMinutesBefore)
                            && claim(account.id, NotificationType.LESSON_START, "session:" + session.id, now)) {
                        PushPayloadDto payload = lessonStartPayload(session.id, session.startDate.toLocalDate(),
                                prefs.lessonStartMinutesBefore);
                        deliver(subs, payload, Math.max(prefs.lessonStartMinutesBefore * 60, 60));
                    }
                }
            }

            if (prefs.dailySummaryEnabled) {
                int lead = prefs.dailySummaryMinutesBefore;
                // A lesson just after midnight may be due on the preceding evening.
                LocalDate lastDay = now.plus(lead, ChronoUnit.MINUTES).atZone(zone).toLocalDate();
                for (LocalDate day = localNow.toLocalDate(); !day.isAfter(lastDay); day = day.plusDays(1)) {
                    var first = firstStarts.computeIfAbsent(day, d ->
                            sessions.firstStartBetween(COUNTED, d.atStartOfDay(), d.plusDays(1).atStartOfDay()));
                    if (first.isPresent() && isSummaryDue(now, first.get().atZone(zone).toInstant(), lead)
                            && claim(account.id, NotificationType.DAILY_SUMMARY, "daily:" + day, now)) {
                        DayFacts summary = facts.computeIfAbsent(day, this::dayFacts);
                        if (summary.lessons() > 0) {
                            deliver(subs, dailySummaryPayload(day, summary), SUMMARY_TTL_SECONDS);
                        }
                    }
                }
            }
        }
    }

    /** {@code start - lead <= now < start + grace}. */
    static boolean isLessonStartDue(LocalDateTime start, LocalDateTime now, int minutesBefore) {
        return !now.isBefore(start.minusMinutes(minutesBefore)) && now.isBefore(start.plusMinutes(GRACE_MINUTES));
    }

    /** Use elapsed minutes across studio time-zone transitions. */
    static boolean isSummaryDue(Instant now, Instant first, int lead) {
        Instant from = first.minus(lead, ChronoUnit.MINUTES);
        return !now.isBefore(from) && now.isBefore(from.plus(SUMMARY_WINDOW_HOURS, ChronoUnit.HOURS));
    }

    // ----------------------------------------------------------------- content

    /** Lessons and expected earnings of a studio-local day (see class doc). */
    public DayFacts dayFacts(LocalDate day) {
        List<TrainingSessionModel> ofDay = sessions
                .listNotCancelledBetween(day.atStartOfDay(), day.plusDays(1).atStartOfDay()).stream()
                .filter(s -> COUNTED.contains(s.status))
                .toList();
        Set<UUID> earning = ofDay.stream().filter(s -> EARNING.contains(s.status)).map(s -> s.id)
                .collect(Collectors.toSet());
        long cents = participants.listBySessions(earning).stream()
                .filter(p -> p.packageId == null)
                .mapToLong((SessionParticipantModel p) -> p.priceCents)
                .sum();
        LocalDateTime firstStart = ofDay.stream().map(s -> s.startDate)
                .min(LocalDateTime::compareTo).orElse(null);
        LocalDateTime lastEnd = ofDay.stream().map(s -> s.startDate.plusMinutes(s.durationMinutes))
                .max(LocalDateTime::compareTo).orElse(null);
        return new DayFacts(ofDay.size(), cents, firstStart, lastEnd);
    }

    public PushPayloadDto lessonStartPayload(UUID sessionId, LocalDate day, int minutesBefore) {
        String body = minutesBefore <= 0 ? "Inizia ora." : "Inizia tra " + minutesBefore + " minuti.";
        String url = "/agenda?vista=giorno&data=" + day + (sessionId == null ? "" : "&sessione=" + sessionId);
        String tag = sessionId == null ? "lesson-start" : "lesson-" + sessionId;
        Set<UUID> clientIds = sessionId == null ? Set.of() : participants.listBySession(sessionId).stream()
                .map(p -> p.clientId).collect(Collectors.toSet());
        String surnames = clientIds.isEmpty() ? "" : clients
                .queryForTenant("id in :ids", Sort.by("lastName").and("firstName"), Map.of("ids", clientIds))
                .list().stream().map(c -> c.lastName.trim()).filter(name -> !name.isEmpty()).distinct()
                .collect(Collectors.joining(", "));
        String title = "Sessione" + (surnames.isEmpty() ? "" : " " + surnames) + " in arrivo";
        return new PushPayloadDto(NotificationType.LESSON_START, title, body, url, tag);
    }

    public PushPayloadDto dailySummaryPayload(LocalDate day, DayFacts facts) {
        String title = "Oggi " + formatEuro(facts.expectedCents()) + " per "
                + facts.lessons() + (facts.lessons() == 1 ? " appuntamento" : " appuntamenti");
        String body = facts.lessons() == 0 ? "Oggi non hai appuntamenti in agenda."
                : "inizi alle " + TIME.format(facts.firstStart()) + ", finisci alle " + TIME.format(facts.lastEnd());
        return new PushPayloadDto(NotificationType.DAILY_SUMMARY, title, body,
                "/agenda?vista=giorno&data=" + day, "daily-" + day);
    }

    /** {@code € 1.240,50} from cents; no locale data needed (native image safe). */
    static String formatEuro(long cents) {
        long abs = Math.abs(cents);
        String units = String.valueOf(abs / 100);
        StringBuilder grouped = new StringBuilder();
        for (int i = 0; i < units.length(); i++) {
            if (i > 0 && (units.length() - i) % 3 == 0) {
                grouped.append('.');
            }
            grouped.append(units.charAt(i));
        }
        return (cents < 0 ? "-" : "") + "€ " + grouped + "," + String.format("%02d", abs % 100);
    }

    // ---------------------------------------------------------------- delivery

    /**
     * Records that the notification is being sent. Returns false when it was
     * already recorded (idempotent; the unique constraint also guards two
     * instances). Insert first, send afterwards: at most once.
     */
    boolean claim(UUID accountId, NotificationType type, String refKey, Instant now) {
        try {
            return QuarkusTransaction.requiringNew().call(() -> {
                if (log.exists(accountId, type, refKey)) {
                    return false;
                }
                NotificationLogModel row = new NotificationLogModel();
                row.accountId = accountId;
                row.type = type;
                row.refKey = refKey;
                row.sentAt = LocalDateTime.ofInstant(now, ZoneOffset.UTC);
                log.persistForTenant(row);
                return true;
            });
        } catch (RuntimeException e) {
            LOG.debugf("Notification %s/%s already claimed: %s", type, refKey, e.toString());
            return false;
        }
    }

    /** Sends the payload to every subscription; removes the ones the push service reports gone. */
    public int deliver(List<PushSubscriptionModel> subs, PushPayloadDto payload, int ttlSeconds) {
        byte[] bytes;
        try {
            bytes = JSON.writeValueAsBytes(payload);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        int delivered = 0;
        for (PushSubscriptionModel sub : subs) {
            PushResult result = gateway.send(new PushTarget(sub.endpoint, sub.p256dh, sub.auth), bytes,
                    ttlSeconds);
            if (result == PushResult.OK) {
                delivered++;
            } else if (result == PushResult.GONE) {
                UUID id = sub.id;
                QuarkusTransaction.requiringNew().run(() -> subscriptions.deleteByIdForTenant(id));
            }
        }
        return delivered;
    }
}
