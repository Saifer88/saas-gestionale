package com.pirris.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import com.pirris.dto.overview.OverviewDto;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.OverviewReceivablesRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;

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
    OverviewReceivablesRepository receivables;

    /**
     * @param reference the "today" the forecast refers to
     * @param anchor    a date in the selected month (defaults to {@code reference}); week,
     *                  month and year of the period figures contain it
     */
    public OverviewDto overview(LocalDate reference, LocalDate anchor, boolean includeUnpaid) {
        OverviewFinanceService.Figures figures = finance.figures(anchor != null ? anchor : reference);
        return new OverviewDto(
                figures.period(),
                new OverviewDto.IncomeCounters(figures.weekIncomeCents(), figures.monthIncomeCents(),
                        figures.yearIncomeCents(), forecast(reference.atStartOfDay())),
                figures.expenses(),
                figures.netProfit(),
                figures.personal(),
                figures.bestClients(),
                includeUnpaid ? unpaidByClient() : null,
                finance.netHourlyCents(),
                finance.netMonthlyAverageCents(reference, figures.period().yearStart(),
                        figures.netProfit().year().netCents()),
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
    public List<OverviewDto.UnpaidByClient> unpaidByClient() {
        return receivables.listByClient();
    }
}
