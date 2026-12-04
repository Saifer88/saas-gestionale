package com.pirris.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.Set;

import com.pirris.dto.overview.OverviewDto;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.repository.LessonPackageRepository;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Builds the data for the Panoramica (overview) screen of the current studio.
 * Amounts in cents; the week is Monday–Sunday.
 *
 * <ul>
 *   <li>Figures of the selected month (income, expenses, net profit, personal
 *   balance, best clients) come from {@link OverviewFinanceService} for the
 *   periods containing {@code anchor}.</li>
 *   <li><b>Forecast</b>: Σ {@code priceCents} of participants without a package
 *   in PLANNED sessions (PROVISIONAL excluded) starting from the reference day
 *   on, with no end bound.</li>
 *   <li><b>Unpaid by client</b>: completed single lessons and packages not yet paid, per
 *   client, largest total first, then by name (all time).</li>
 *   <li>Net hourly rate and the conversion table do not depend on the period.</li>
 * </ul>
 */
@ApplicationScoped
public class OverviewService {

    @Inject
    TrainingSessionRepository sessions;
    @Inject
    SessionParticipantRepository participants;
    @Inject
    OverviewFinanceService finance;
    @Inject
    LessonPackageRepository packages;

    /**
     * @param reference the "today" the forecast refers to
     * @param anchor    a date in the selected month (defaults to {@code reference}); week,
     *                  month and year of the period figures contain it
     */
    public OverviewDto overview(LocalDate reference, LocalDate anchor) {
        OverviewFinanceService.Figures figures = finance.figures(anchor != null ? anchor : reference);
        return new OverviewDto(
                figures.period(),
                new OverviewDto.IncomeCounters(figures.weekIncomeCents(), figures.monthIncomeCents(),
                        figures.yearIncomeCents(), forecast(reference.atStartOfDay())),
                figures.expenses(),
                figures.netProfit(),
                figures.personal(),
                figures.bestClients(),
                unpaidByClient(),
                finance.netHourlyCents(),
                finance.conversions());
    }

    private long forecast(LocalDateTime dayStart) {
        List<UUID> planned = sessions.listByStatusStartingFrom(SessionStatus.PLANNED, dayStart).stream()
                .map(s -> s.id)
                .toList();
        return participants.listBySessions(planned).stream()
                .filter(p -> p.packageId == null)
                .mapToLong(p -> p.priceCents)
                .sum();
    }

    /**
     * Unpaid completed single lessons and packages grouped by client (same set as the client
     * balance), largest total first, then by client name; zero-price rows (e.g.
     * course occurrences without a package) are ignored.
     */
    private List<OverviewDto.UnpaidByClient> unpaidByClient() {
        class Debt {
            final Set<UUID> sessions = new HashSet<>();
            long lessonCents;
            int packageCount;
            long packageCents;
        }
        Map<UUID, Debt> totals = new HashMap<>();
        Map<UUID, String> names = finance.clientNames();
        for (var p : participants.listCompletedSingleLessons(null, false)) {
            if (p.priceCents > 0) {
                var debt = totals.computeIfAbsent(p.clientId, id -> new Debt());
                debt.sessions.add(p.sessionId);
                debt.lessonCents += p.priceCents;
            }
        }
        for (var p : packages.listUnpaid(null)) {
            if (p.priceCents > 0) {
                var debt = totals.computeIfAbsent(p.clientId, id -> new Debt());
                debt.packageCount++;
                debt.packageCents += p.priceCents;
            }
        }
        return totals.entrySet().stream()
                .map(e -> {
                    var debt = e.getValue();
                    return new OverviewDto.UnpaidByClient(e.getKey(), debt.sessions.size(), debt.lessonCents,
                            debt.packageCount, debt.packageCents, debt.lessonCents + debt.packageCents);
                })
                .sorted(Comparator.comparingLong(OverviewDto.UnpaidByClient::totalCents).reversed()
                        .thenComparing(u -> names.getOrDefault(u.clientId(), ""))
                        .thenComparing(u -> u.clientId().toString()))
                .toList();
    }
}
