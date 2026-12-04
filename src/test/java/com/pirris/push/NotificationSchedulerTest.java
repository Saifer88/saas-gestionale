package com.pirris.push;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pirris.model.enums.SessionStatus;
import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.test.InjectMock;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Scheduler selection logic with a fixed clock and a mocked gateway: lesson-start
 * windows and lead times, disabled types, missing subscriptions, studio isolation,
 * idempotency, daily summary time-zone/DST/day boundaries, zero-lesson days,
 * amount rules, payload privacy, removal of expired subscriptions.
 */
@QuarkusTest
class NotificationSchedulerTest {

    private static final ZoneId ROME = ZoneId.of("Europe/Rome");
    private static final ZoneId NEW_YORK = ZoneId.of("America/New_York");
    private static final ObjectMapper JSON = new ObjectMapper();

    @InjectMock
    PushGateway gateway;

    @Inject
    NotificationScheduler scheduler;

    /** Captured sends: endpoint → payloads (JSON), plus TTLs. */
    private final Map<String, List<JsonNode>> sent = new ConcurrentHashMap<>();
    private final Map<String, List<Integer>> ttls = new ConcurrentHashMap<>();
    /** Results per endpoint (default OK). */
    private final Map<String, PushResult> results = new ConcurrentHashMap<>();

    @BeforeEach
    void captureSends() {
        sent.clear();
        ttls.clear();
        results.clear();
        doAnswer(inv -> {
            PushTarget target = inv.getArgument(0);
            byte[] payload = inv.getArgument(1);
            int ttl = inv.getArgument(2);
            sent.computeIfAbsent(target.endpoint(), k -> new CopyOnWriteArrayList<>())
                    .add(JSON.readTree(new String(payload, StandardCharsets.UTF_8)));
            ttls.computeIfAbsent(target.endpoint(), k -> new CopyOnWriteArrayList<>()).add(ttl);
            return results.getOrDefault(target.endpoint(), PushResult.OK);
        }).when(gateway).send(any(), any(), anyInt());
    }

    private static Instant at(LocalDateTime local, ZoneId zone) {
        return local.atZone(zone).toInstant();
    }

    private List<JsonNode> of(String endpoint) {
        return sent.getOrDefault(endpoint, List.of());
    }

    private List<JsonNode> ofType(String endpoint, String type) {
        return of(endpoint).stream().filter(n -> n.get("type").asText().equals(type)).toList();
    }

    /** Account with only lesson-start enabled, lead {@code minutes}. */
    private Identity lessonOnly(UUID studio, int minutes) {
        Identity id = TestTokens.newAccount(studio);
        PushFixtures.prefs(studio, id.accountId(), true, minutes, false, 30, true);
        return id;
    }

    // ------------------------------------------------------------ lesson start

    @Test
    void lessonStartFiresInsideWindowOnlyOnce() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = lessonOnly(studio, 15);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDateTime start = LocalDateTime.of(2031, 2, 10, 10, 0);
        UUID session = PushFixtures.session(studio, start, SessionStatus.PLANNED);
        UUID client = PushFixtures.client(studio, "Martina", "Rossi");
        PushFixtures.participant(studio, session, client, 5000, null);

        scheduler.runOnce(at(start.minusMinutes(16), ROME));
        assertTrue(of(ep).isEmpty(), "too early");
        scheduler.runOnce(at(start.minusMinutes(15), ROME));
        assertEquals(1, of(ep).size());
        scheduler.runOnce(at(start.minusMinutes(14), ROME));
        scheduler.runOnce(at(start.plusMinutes(1), ROME));
        assertEquals(1, of(ep).size(), "no duplicate");

        JsonNode p = of(ep).get(0);
        assertEquals("lessonStart", p.get("type").asText());
        assertEquals("Sessione Rossi in arrivo", p.get("title").asText());
        assertEquals("Inizia tra 15 minuti.", p.get("body").asText());
        assertEquals("/agenda?vista=giorno&data=2031-02-10&sessione=" + session, p.get("url").asText());
        assertEquals("lesson-" + session, p.get("tag").asText());
        assertEquals(900, ttls.get(ep).get(0));
    }

    @Test
    void lessonStartListsOnlySurnamesOfTheCurrentStudiosParticipants() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = lessonOnly(studio, 15);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDateTime start = LocalDateTime.of(2031, 2, 12, 10, 0);
        UUID session = PushFixtures.session(studio, start, SessionStatus.PLANNED);
        PushFixtures.participant(studio, session, PushFixtures.client(studio, "Martina", "Rossi"), 5000, null);
        PushFixtures.participant(studio, session, PushFixtures.client(studio, "Luca", "Bianchi"), 5000, null);
        UUID otherStudio = TestTokens.newStudio("Europe/Rome");
        PushFixtures.participant(otherStudio, session,
                PushFixtures.client(otherStudio, "Secret", "OtherStudio"), 5000, null);

        scheduler.runOnce(at(start.minusMinutes(15), ROME));

        assertEquals("Sessione Bianchi, Rossi in arrivo", of(ep).get(0).get("title").asText());
        assertFalse(of(ep).get(0).toString().contains("Martina"));
        assertFalse(of(ep).get(0).toString().contains("OtherStudio"));
    }

    @Test
    void lessonStartNotSentAfterGraceWindow() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = lessonOnly(studio, 15);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDateTime start = LocalDateTime.of(2031, 2, 11, 10, 0);
        PushFixtures.session(studio, start, SessionStatus.PLANNED);
        scheduler.runOnce(at(start.plusMinutes(5), ROME));
        assertTrue(of(ep).isEmpty(), "lesson already under way: no stale push");
        scheduler.runOnce(at(start.plusMinutes(4), ROME));
        assertEquals(1, of(ep).size(), "late tick inside the grace window still sends");
    }

    @Test
    void leadTimeVariants() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity zero = lessonOnly(studio, 0);
        Identity hour = lessonOnly(studio, 60);
        String epZero = PushFixtures.subscribe(studio, zero.accountId());
        String epHour = PushFixtures.subscribe(studio, hour.accountId());
        LocalDateTime start = LocalDateTime.of(2031, 2, 12, 18, 0);
        PushFixtures.session(studio, start, SessionStatus.PLANNED);

        scheduler.runOnce(at(start.minusMinutes(61), ROME));
        assertTrue(of(epHour).isEmpty());
        scheduler.runOnce(at(start.minusMinutes(60), ROME));
        assertEquals(1, of(epHour).size());
        assertEquals(3600, ttls.get(epHour).get(0));
        assertTrue(of(epZero).isEmpty());
        scheduler.runOnce(at(start.minusMinutes(1), ROME));
        assertTrue(of(epZero).isEmpty());
        scheduler.runOnce(at(start, ROME));
        assertEquals(1, of(epZero).size());
        assertEquals("Inizia ora.", of(epZero).get(0).get("body").asText());
        assertEquals(60, ttls.get(epZero).get(0), "minimum TTL 60 s");
    }

    @Test
    void cancelledProvisionalAndCompletedSessionsSkipped() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = lessonOnly(studio, 15);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDateTime start = LocalDateTime.of(2031, 2, 13, 9, 0);
        PushFixtures.session(studio, start, SessionStatus.CANCELLED);
        PushFixtures.session(studio, start, SessionStatus.PROVISIONAL);
        PushFixtures.session(studio, start, SessionStatus.COMPLETED);
        scheduler.runOnce(at(start.minusMinutes(10), ROME));
        assertTrue(of(ep).isEmpty());
    }

    @Test
    void disabledTypesAndMissingSubscriptionSendNothing() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity off = TestTokens.newAccount(studio);
        PushFixtures.prefs(studio, off.accountId(), false, 15, false, 15, true);
        String epOff = PushFixtures.subscribe(studio, off.accountId());
        Identity summaryOnly = TestTokens.newAccount(studio);
        PushFixtures.prefs(studio, summaryOnly.accountId(), false, 15, true, 15, true);
        String epSummary = PushFixtures.subscribe(studio, summaryOnly.accountId());
        Identity noSub = TestTokens.newAccount(studio); // defaults: both enabled, no device

        LocalDateTime start = LocalDateTime.of(2031, 2, 14, 9, 10);
        PushFixtures.session(studio, start, SessionStatus.PLANNED);
        scheduler.runOnce(at(LocalDateTime.of(2031, 2, 14, 9, 0), ROME));

        assertTrue(of(epOff).isEmpty());
        assertEquals(List.of("dailySummary"), of(epSummary).stream().map(n -> n.get("type").asText()).toList());
        assertEquals(0, PushFixtures.logCount(noSub.accountId()), "account without devices is not evaluated");
        assertEquals(0, PushFixtures.logCount(off.accountId()));
    }

    @Test
    void studiosAreIsolated() {
        UUID studioA = TestTokens.newStudio("Europe/Rome");
        UUID studioB = TestTokens.newStudio("Europe/Rome");
        Identity a = lessonOnly(studioA, 15);
        Identity b = lessonOnly(studioB, 15);
        String epA = PushFixtures.subscribe(studioA, a.accountId());
        String epB = PushFixtures.subscribe(studioB, b.accountId());
        LocalDateTime start = LocalDateTime.of(2031, 2, 15, 11, 0);
        UUID sessionA = PushFixtures.session(studioA, start, SessionStatus.PLANNED);
        UUID sessionB = PushFixtures.session(studioB, start, SessionStatus.PLANNED);

        scheduler.runOnce(at(start.minusMinutes(15), ROME));

        assertEquals(1, of(epA).size());
        assertEquals(1, of(epB).size());
        assertTrue(of(epA).get(0).get("url").asText().endsWith("sessione=" + sessionA));
        assertTrue(of(epB).get(0).get("url").asText().endsWith("sessione=" + sessionB));
    }

    // ----------------------------------------------------------- daily summary

    private Identity summaryOnly(UUID studio, int lead, boolean includeAmount) {
        Identity id = TestTokens.newAccount(studio);
        PushFixtures.prefs(studio, id.accountId(), false, 15, true, lead, includeAmount);
        return id;
    }

    @Test
    void summaryAmountsAndCounts() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = summaryOnly(studio, 30, true);
        Identity noAmount = summaryOnly(studio, 15, false);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        String epNoAmount = PushFixtures.subscribe(studio, noAmount.accountId());
        String secret = "Zebedeo" + UUID.randomUUID().toString().substring(0, 8);
        UUID client = PushFixtures.client(studio, secret, "Riservatissimo");
        UUID pkg = PushFixtures.lessonPackage(studio, client);
        LocalDate day = LocalDate.of(2031, 3, 4);

        UUID planned = PushFixtures.session(studio, day.atTime(9, 0), SessionStatus.PLANNED);
        PushFixtures.participant(studio, planned, client, 5000, null);
        PushFixtures.participant(studio, planned, PushFixtures.client(studio, "B", "B"), 3000, pkg); // package: excluded
        UUID completed = PushFixtures.session(studio, day.atTime(8, 0), SessionStatus.COMPLETED);
        PushFixtures.participant(studio, completed, client, 2000, null);
        UUID provisional = PushFixtures.session(studio, day.atTime(12, 0), SessionStatus.PROVISIONAL);
        PushFixtures.participant(studio, provisional, client, 4000, null); // counted, no amount
        UUID cancelled = PushFixtures.session(studio, day.atTime(7, 0), SessionStatus.CANCELLED);
        PushFixtures.participant(studio, cancelled, client, 9000, null); // excluded
        UUID tomorrow = PushFixtures.session(studio, day.plusDays(1).atTime(9, 0), SessionStatus.PLANNED);
        PushFixtures.participant(studio, tomorrow, client, 7000, null); // other day

        scheduler.runOnce(at(day.atTime(7, 29), ROME));
        assertTrue(of(ep).isEmpty());
        scheduler.runOnce(at(day.atTime(7, 30), ROME));
        scheduler.runOnce(at(day.atTime(7, 31), ROME));
        assertTrue(of(epNoAmount).isEmpty(), "each account has its own lead");
        scheduler.runOnce(at(day.atTime(7, 45), ROME));

        assertEquals(1, of(ep).size());
        JsonNode p = of(ep).get(0);
        assertEquals("dailySummary", p.get("type").asText());
        assertEquals("Oggi € 70,00 per 3 appuntamenti", p.get("title").asText());
        assertEquals("inizi alle 08:00, finisci alle 13:00", p.get("body").asText());
        assertEquals("/agenda?vista=giorno&data=2031-03-04", p.get("url").asText());
        assertEquals("daily-2031-03-04", p.get("tag").asText());
        assertEquals(3 * 3600, ttls.get(ep).get(0));
        assertEquals(p.get("title"), of(epNoAmount).get(0).get("title"),
                "legacy includeAmount=false no longer hides earnings");
        assertEquals(p.get("body"), of(epNoAmount).get(0).get("body"));

        for (String endpoint : List.of(ep, epNoAmount)) {
            String raw = of(endpoint).get(0).toString();
            assertFalse(raw.contains(secret), "no client first name");
            assertFalse(raw.contains("Riservatissimo"), "no client last name");
            assertFalse(raw.contains(client.toString()), "no client id");
            assertTrue(of(endpoint).get(0).get("url").asText().startsWith("/agenda"));
        }
    }

    @Test
    void summaryRespectsDstDayInRome() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = summaryOnly(studio, 30, true);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDate dst = LocalDate.of(2031, 3, 30); // clocks go forward at 02:00 local
        PushFixtures.session(studio, dst.atTime(3, 15), SessionStatus.PLANNED);
        // 30 elapsed minutes before 03:15 CEST is 01:45 CET.
        scheduler.runOnce(Instant.parse("2031-03-30T00:44:00Z"));
        assertTrue(of(ep).isEmpty());
        scheduler.runOnce(Instant.parse("2031-03-30T00:45:00Z"));
        assertEquals(1, of(ep).size());
        assertEquals("/agenda?vista=giorno&data=2031-03-30", of(ep).get(0).get("url").asText());
    }

    @Test
    void summaryUsesLatestEndIncludingDurationNotLatestStart() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = summaryOnly(studio, 30, true);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDate day = LocalDate.of(2031, 3, 5);
        PushFixtures.session(studio, day.atTime(9, 0), SessionStatus.PLANNED, 360);
        PushFixtures.session(studio, day.atTime(12, 0), SessionStatus.PLANNED, 60);
        PushFixtures.session(studio, day.atTime(18, 0), SessionStatus.CANCELLED, 60);

        scheduler.runOnce(at(day.atTime(8, 30), ROME));

        assertEquals("Oggi € 0,00 per 2 appuntamenti", of(ep).get(0).get("title").asText());
        assertEquals("inizi alle 09:00, finisci alle 15:00", of(ep).get(0).get("body").asText());
    }

    @Test
    void summaryUsesStudioLocalDayInNewYork() {
        UUID studio = TestTokens.newStudio("America/New_York");
        Identity acc = summaryOnly(studio, 30, true);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDate day = LocalDate.of(2031, 1, 15);
        UUID client = PushFixtures.client(studio, "N", "Y");
        UUID late = PushFixtures.session(studio, day.atTime(23, 30), SessionStatus.PLANNED);
        PushFixtures.participant(studio, late, client, 1500, null);
        UUID nextDay = PushFixtures.session(studio, day.plusDays(1).atTime(0, 0), SessionStatus.PLANNED);
        PushFixtures.participant(studio, nextDay, client, 99900, null);

        // 23:00 EST on the 15th = 04:00 UTC on the 16th
        scheduler.runOnce(Instant.parse("2031-01-16T04:00:00Z"));
        assertEquals(1, of(ep).size());
        JsonNode p = of(ep).get(0);
        assertEquals("/agenda?vista=giorno&data=2031-01-15", p.get("url").asText());
        assertEquals("Oggi € 15,00 per 1 appuntamento", p.get("title").asText());
        assertEquals("inizi alle 23:30, finisci alle 00:30", p.get("body").asText());
        scheduler.runOnce(Instant.parse("2031-01-16T04:30:00Z"));
        scheduler.runOnce(Instant.parse("2031-01-16T05:00:00Z"));
        assertEquals(2, of(ep).size());
        assertEquals("/agenda?vista=giorno&data=2031-01-16", of(ep).get(1).get("url").asText());
    }

    @Test
    void summaryNotSentAfterWindowOrOnZeroLessonDay() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = summaryOnly(studio, 60, true);
        String ep = PushFixtures.subscribe(studio, acc.accountId());
        LocalDate empty = LocalDate.of(2031, 4, 1);
        PushFixtures.session(studio, empty.atTime(9, 0), SessionStatus.CANCELLED);

        scheduler.runOnce(at(empty.atTime(7, 0), ROME));
        assertTrue(of(ep).isEmpty(), "zero lessons: nothing sent");
        assertEquals(0, PushFixtures.logCount(acc.accountId()), "no claim without a first lesson");
        PushFixtures.session(studio, empty.atTime(11, 0), SessionStatus.PLANNED);
        scheduler.runOnce(at(empty.atTime(8, 0), ROME));
        assertTrue(of(ep).isEmpty(), "new first lesson not yet due");
        scheduler.runOnce(at(empty.atTime(10, 0), ROME));
        assertEquals(1, of(ep).size());

        LocalDate next = LocalDate.of(2031, 4, 2);
        PushFixtures.session(studio, next.atTime(12, 0), SessionStatus.PLANNED);
        scheduler.runOnce(at(next.atTime(14, 0), ROME));
        assertEquals(1, of(ep).size(), "3 h window is over");
    }

    // ---------------------------------------------------------------- delivery

    @Test
    void goneSubscriptionsAreRemovedFailedAreKept() {
        UUID studio = TestTokens.newStudio("Europe/Rome");
        Identity acc = lessonOnly(studio, 15);
        String gone = PushFixtures.subscribe(studio, acc.accountId());
        String failed = PushFixtures.subscribe(studio, acc.accountId());
        String ok = PushFixtures.subscribe(studio, acc.accountId());
        results.put(gone, PushResult.GONE);
        results.put(failed, PushResult.FAILED);
        LocalDateTime start = LocalDateTime.of(2031, 5, 5, 10, 0);
        PushFixtures.session(studio, start, SessionStatus.PLANNED);

        scheduler.runOnce(at(start.minusMinutes(15), ROME));

        assertEquals(1, of(gone).size());
        assertEquals(1, of(failed).size());
        assertEquals(1, of(ok).size());
        assertEquals(0, PushFixtures.subscriptionCount(gone));
        assertEquals(1, PushFixtures.subscriptionCount(failed));
        assertEquals(1, PushFixtures.subscriptionCount(ok));
    }

    @Test
    void euroFormatting() {
        assertEquals("€ 0,05", com.pirris.service.NotificationServiceAccess.formatEuro(5));
        assertEquals("€ 1.240,50", com.pirris.service.NotificationServiceAccess.formatEuro(124050));
        assertEquals("€ 1.000.000,00", com.pirris.service.NotificationServiceAccess.formatEuro(100000000));
    }
}
