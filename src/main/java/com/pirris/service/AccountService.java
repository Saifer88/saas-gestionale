package com.pirris.service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import com.pirris.dto.client.ClientDetailDto;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Derived accounting: client balance, client history and potential income.
 * Nothing is stored; every figure is computed from completed sessions, their
 * participants and package purchases of the current studio. Amounts are cents.
 *
 * <p>Two distinct notions (user decision E1):</p>
 * <ul>
 *   <li><b>Client balance</b> ("da saldare") = Σ {@code priceCents} of the
 *   client's single lessons (participants without a package) whose session is
 *   COMPLETED and that are not paid ({@code paid = false}), plus unpaid package
 *   prices. Paid packages net to 0. Lessons covered by a package
 *   generate no charge.</li>
 *   <li><b>Income ("incasso", potential)</b> in a range = Σ {@code priceCents} of
 *   single lessons of COMPLETED sessions starting in the range (paid + unpaid)
 *   + Σ {@code priceCents} of packages purchased in the range: the income there
 *   would be if every client paid. Reused later by Overview/Report.</li>
 * </ul>
 * <p>The {@code black} flag is ignored by both.</p>
 */
@ApplicationScoped
public class AccountService {

    @Inject
    SessionParticipantRepository participants;

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    LessonPackageRepository packages;

    /** Outstanding balance of one client (positive = owed by the client). */
    public long balance(UUID clientId) {
        return outstanding(clientId).balanceCents();
    }

    record Outstanding(long balanceCents, int lessonCount) {}

    Outstanding outstanding(UUID clientId) {
        var lessons = participants.listCompletedSingleLessons(clientId, false);
        long unpaidPackages = packages.listUnpaid(clientId).stream().mapToLong(p -> p.priceCents).sum();
        return new Outstanding(lessons.stream().mapToLong(p -> p.priceCents).sum() + unpaidPackages,
                (int) lessons.stream().filter(p -> p.priceCents > 0).map(p -> p.sessionId).distinct().count());
    }

    /** Outstanding balance per client for the whole studio, from one query; clients with nothing owed are absent. */
    public Map<UUID, Long> balances() {
        Map<UUID, Long> balances = participants.listCompletedSingleLessons(null, false).stream()
                .collect(Collectors.groupingBy(p -> p.clientId, Collectors.summingLong(p -> p.priceCents)));
        for (LessonPackageModel p : packages.listUnpaid(null)) {
            balances.merge(p.clientId, p.priceCents, Long::sum);
        }
        return balances;
    }

    /**
     * Account timeline of one client, newest first: a charge ({@code lesson}) for
     * each completed single lesson at the session start plus its payment
     * ({@code lesson_payment}) when paid, and a purchase ({@code package}) with
     * its payment ({@code package_payment}) when paid, at the purchase
     * date. The amounts sum to {@link #balance(UUID)}.
     */
    public List<ClientDetailDto.HistoryEntry> history(UUID clientId) {
        List<SessionParticipantModel> lessons = participants.listCompletedSingleLessons(clientId, null);
        Map<UUID, LocalDateTime> startBySession = sessions
                .listByIds(lessons.stream().map(p -> p.sessionId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(s -> s.id, s -> s.startDate));

        List<ClientDetailDto.HistoryEntry> entries = new ArrayList<>();
        for (SessionParticipantModel lesson : lessons) {
            if (lesson.priceCents == 0) {
                // e.g. course occurrences without a package: nothing to charge or pay
                continue;
            }
            LocalDateTime date = startBySession.get(lesson.sessionId);
            entries.add(new ClientDetailDto.HistoryEntry(date, "lesson", "Lezione", lesson.priceCents));
            if (lesson.paid) {
                entries.add(new ClientDetailDto.HistoryEntry(date, "lesson_payment", "Pagamento lezione",
                        -lesson.priceCents));
            }
        }
        for (LessonPackageModel lessonPackage : packages.listByClient(clientId)) {
            entries.add(new ClientDetailDto.HistoryEntry(lessonPackage.purchasedOn, "package",
                    "Acquisto pacchetto", lessonPackage.priceCents));
            if (lessonPackage.paid) {
                entries.add(new ClientDetailDto.HistoryEntry(lessonPackage.purchasedOn, "package_payment",
                        "Pagamento pacchetto", -lessonPackage.priceCents));
            }
        }
        // Stable chronological sort keeps each charge before its payment; then newest first.
        entries.sort(Comparator.comparing(ClientDetailDto.HistoryEntry::date,
                Comparator.nullsFirst(Comparator.naturalOrder())));
        Collections.reverse(entries);
        return entries;
    }

    /**
     * Potential income ("incasso") in {@code [from, to)}: single lessons of
     * COMPLETED sessions starting in the range, paid and unpaid, plus packages
     * purchased in the range (user decision E1).
     */
    public long potentialIncomeCents(LocalDateTime from, LocalDateTime to) {
        List<UUID> completed = sessions.listByStatusStartingBetween(SessionStatus.COMPLETED, from, to).stream()
                .map(s -> s.id)
                .toList();
        long lessons = participants.listBySessions(completed).stream()
                .filter(p -> p.packageId == null)
                .mapToLong(p -> p.priceCents)
                .sum();
        long purchased = packages.listPurchasedBetween(from, to).stream()
                .mapToLong(p -> p.priceCents)
                .sum();
        return lessons + purchased;
    }
}
