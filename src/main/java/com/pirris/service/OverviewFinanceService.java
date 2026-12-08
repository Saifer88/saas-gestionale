package com.pirris.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import com.pirris.dto.overview.OverviewDto;
import com.pirris.model.ClientModel;
import com.pirris.model.ExpenseModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.model.enums.PackageKind;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Money figures of the Panoramica, derived (no ledger) with the formulas of the
 * Swift Overview, in cents. Periods are half-open and in studio wall time; the
 * week is Monday–Sunday.
 *
 * <ul>
 *   <li><b>Income</b>: completed single lessons by session start + packages by
 *   purchase date (the same set as {@link AccountService#potentialIncomeCents}),
 *   split in black ("neri") and white by the {@code black} flag.</li>
 *   <li><b>Expenses</b>: see {@link ExpenseTotals}; the year is capped at the end
 *   of the anchor month, "future" runs from the next month to 31 December.</li>
 *   <li><b>Net profit</b>: {@link OverviewTaxCalculator#breakdown}; the year runs
 *   through the reference date or the end of the selected year, whichever is earlier.</li>
 *   <li><b>Personal balance</b>: paid receipts less operating and personal expenses and
 *   recorded tax payments; the year runs through the anchor month.</li>
 *   <li><b>Best clients</b>: top 3 by single lessons (planned or completed, no
 *   package) starting in the period + packages purchased in it; ties by name.</li>
 *   <li><b>Net hourly</b>: over all completed sessions, a package lesson is worth
 *   {@code price / capacity} (integer division).</li>
 * </ul>
 */
@ApplicationScoped
public class OverviewFinanceService {

    private static final int BEST_CLIENTS = 3;
    /** Fixed gross rows of the conversion table, in cents. */
    private static final long[] CONVERSION_GROSS = { 60_000, 45_000, 6_000, 4_000 };

    @Inject
    TrainingSessionRepository sessions;
    @Inject
    SessionParticipantRepository participants;
    @Inject
    LessonPackageRepository packages;
    @Inject
    ReceiptExpenses expenses;
    @Inject
    ClientRepository clients;
    @Inject
    OverviewTaxCalculator tax;

    /** One income event (lesson or package purchase). */
    private record Income(LocalDateTime date, long cents, boolean black, boolean paid, boolean earned) {
    }

    /** One revenue event for the ranking. */
    private record Revenue(UUID clientId, LocalDateTime date, long cents) {
    }

    /** Figures for the periods containing the anchor; the caller adds the forecast. */
    public record Figures(
            OverviewDto.Period period,
            long weekIncomeCents,
            long monthIncomeCents,
            long yearIncomeCents,
            OverviewDto.ExpenseCounters expenses,
            OverviewDto.NetProfit netProfit,
            OverviewDto.PersonalBalance personal,
            OverviewDto.BestClients bestClients) {
    }

    /** The finance part of the overview; annual net is capped at {@code reference}. */
    public Figures figures(LocalDate anchor, LocalDate reference) {
        LocalDate weekStartDate = anchor.with(DayOfWeek.MONDAY);
        LocalDateTime weekStart = weekStartDate.atStartOfDay();
        LocalDateTime weekEnd = weekStart.plusDays(7);
        LocalDateTime monthStart = anchor.withDayOfMonth(1).atStartOfDay();
        LocalDateTime monthEnd = monthStart.plusMonths(1);
        LocalDateTime yearStart = anchor.withDayOfYear(1).atStartOfDay();
        LocalDateTime yearEnd = yearStart.plusYears(1);
        LocalDateTime yearNetEnd = reference.plusDays(1).atStartOfDay();
        if (yearNetEnd.isBefore(yearStart)) yearNetEnd = yearStart;
        if (yearNetEnd.isAfter(yearEnd)) yearNetEnd = yearEnd;

        List<Income> events = incomes(min(weekStart, yearStart), max(weekEnd, yearEnd));
        List<Income> incomes = events.stream().filter(Income::earned).toList();

        List<ExpenseModel> allExpenses = expenses.list(null, null);
        OverviewDto.ExpenseCounters expenseCounters = new OverviewDto.ExpenseCounters(
                ExpenseTotals.total(allExpenses, weekStart, weekEnd, false),
                ExpenseTotals.total(allExpenses, monthStart, monthEnd, false),
                ExpenseTotals.total(allExpenses, yearStart, monthEnd, false),
                ExpenseTotals.total(allExpenses, monthEnd, yearEnd, false));

        OverviewDto.TaxBreakdown monthNet = tax.breakdown(
                sum(incomes, monthStart, monthEnd, true),
                sum(incomes, monthStart, monthEnd, false),
                expenseCounters.monthCents());
        OverviewDto.TaxBreakdown yearNet = tax.breakdown(
                sum(incomes, yearStart, yearNetEnd, true),
                sum(incomes, yearStart, yearNetEnd, false),
                ExpenseTotals.total(allExpenses, yearStart, yearNetEnd, false));
        List<Income> paid = events.stream().filter(Income::paid).toList();
        List<Income> unpaid = incomes.stream().filter(i -> !i.paid() && i.cents() > 0).toList();

        return new Figures(
                new OverviewDto.Period(anchor, weekStartDate, monthStart.toLocalDate(), yearStart.toLocalDate()),
                sum(incomes, weekStart, weekEnd, null),
                sum(incomes, monthStart, monthEnd, null),
                sum(incomes, yearStart, yearEnd, null),
                expenseCounters,
                new OverviewDto.NetProfit(monthNet, yearNet),
                new OverviewDto.PersonalBalance(
                        cashFlow(paid, unpaid, allExpenses, monthStart, monthEnd, expenseCounters.monthCents()),
                        cashFlow(paid, unpaid, allExpenses, yearStart, monthEnd, expenseCounters.yearCents())),
                bestClients(monthStart, monthEnd, yearStart, yearEnd));
    }

    /** Monthly projection of the displayed annual net over inclusive calendar days. */
    public Long netMonthlyAverageCents(LocalDate reference, LocalDate yearStart, long annualNetCents) {
        if (yearStart.isAfter(reference)) return null;
        LocalDate yearEnd = yearStart.plusYears(1).minusDays(1);
        LocalDate end = reference.isBefore(yearEnd) ? reference : yearEnd;
        return sessions.firstNotCancelledBefore(end.plusDays(1).atStartOfDay())
                .map(first -> {
                    LocalDate start = first.toLocalDate().isAfter(yearStart) ? first.toLocalDate() : yearStart;
                    long days = ChronoUnit.DAYS.between(start, end) + 1;
                    return BigDecimal.valueOf(annualNetCents).multiply(new BigDecimal("30.44"))
                            .divide(BigDecimal.valueOf(days), 0, RoundingMode.HALF_UP).longValueExact();
                }).orElse(null);
    }

    /** Single lessons can be paid before they are earned; package sales are earned at purchase. */
    private List<Income> incomes(LocalDateTime from, LocalDateTime to) {
        Map<UUID, TrainingSessionModel> byId = sessions.search(null, null, null, from, to, null).stream()
                .collect(Collectors.toMap(s -> s.id, s -> s));
        List<Income> result = new ArrayList<>();
        for (SessionParticipantModel p : participants.listBySessions(byId.keySet())) {
            if (p.packageId == null) {
                var session = byId.get(p.sessionId);
                result.add(new Income(session.startDate, p.priceCents, p.black, p.paid,
                        session.status == SessionStatus.COMPLETED));
            }
        }
        for (LessonPackageModel pkg : packages.listPurchasedBetween(from, to)) {
            result.add(new Income(pkg.purchasedOn, pkg.priceCents, pkg.black, pkg.paid, true));
        }
        return result;
    }

    private static OverviewDto.PersonalPeriod cashFlow(List<Income> paid, List<Income> unpaid, List<ExpenseModel> expenses,
            LocalDateTime from, LocalDateTime to, long operating) {
        long personal = ExpenseTotals.total(expenses, from, to, true);
        long taxes = ExpenseTotals.taxPayments(expenses, from, to);
        long paidIncome = sum(paid, from, to, null);
        return new OverviewDto.PersonalPeriod(personal, taxes, paidIncome - operating - personal - taxes,
                sum(unpaid, from, to, null), paidIncome);
    }

    private static long sum(List<Income> incomes, LocalDateTime from, LocalDateTime to, Boolean black) {
        return incomes.stream()
                .filter(i -> !i.date().isBefore(from) && i.date().isBefore(to))
                .filter(i -> black == null || i.black() == black)
                .mapToLong(Income::cents)
                .sum();
    }

    private OverviewDto.BestClients bestClients(LocalDateTime monthStart, LocalDateTime monthEnd,
            LocalDateTime yearStart, LocalDateTime yearEnd) {
        List<Revenue> revenues = new ArrayList<>();
        for (SessionStatus status : new SessionStatus[] { SessionStatus.PLANNED, SessionStatus.COMPLETED }) {
            Map<UUID, LocalDateTime> startById = sessions.listByStatusStartingBetween(status, yearStart, yearEnd)
                    .stream()
                    .collect(Collectors.toMap(s -> s.id, s -> s.startDate));
            for (SessionParticipantModel p : participants.listBySessions(startById.keySet())) {
                if (p.packageId == null) {
                    revenues.add(new Revenue(p.clientId, startById.get(p.sessionId), p.priceCents));
                }
            }
        }
        for (LessonPackageModel pkg : packages.listPurchasedBetween(yearStart, yearEnd)) {
            revenues.add(new Revenue(pkg.clientId, pkg.purchasedOn, pkg.priceCents));
        }
        Map<UUID, String> names = clientNames();
        return new OverviewDto.BestClients(ranking(revenues, monthStart, monthEnd, names),
                ranking(revenues, yearStart, yearEnd, names));
    }

    private static List<OverviewDto.ClientRanking> ranking(List<Revenue> revenues, LocalDateTime from,
            LocalDateTime to, Map<UUID, String> names) {
        Map<UUID, Long> totals = revenues.stream()
                .filter(r -> !r.date().isBefore(from) && r.date().isBefore(to))
                .collect(Collectors.groupingBy(Revenue::clientId, Collectors.summingLong(Revenue::cents)));
        return totals.entrySet().stream()
                .filter(e -> e.getValue() > 0)
                .sorted(Comparator.<Map.Entry<UUID, Long>>comparingLong(Map.Entry::getValue).reversed()
                        .thenComparing(e -> names.getOrDefault(e.getKey(), ""))
                        .thenComparing(e -> e.getKey().toString()))
                .limit(BEST_CLIENTS)
                .map(e -> new OverviewDto.ClientRanking(e.getKey(), e.getValue()))
                .toList();
    }

    /** Lower-case "last first" per client of the studio, for deterministic tie-breaks. */
    private Map<UUID, String> clientNames() {
        Map<UUID, String> names = new HashMap<>();
        for (ClientModel c : clients.listAllForTenant(Sort.by("lastName").and("firstName"))) {
            names.put(c.id, (c.lastName + " " + c.firstName).toLowerCase());
        }
        return names;
    }

    /**
     * Net hourly rate in cents (half-up) over all completed sessions with a
     * positive duration, or {@code null} when no hours are valid.
     */
    public Long netHourlyCents() {
        Map<UUID, LessonPackageModel> packageById = packages.listAllSorted().stream()
                .collect(Collectors.toMap(p -> p.id, p -> p));
        List<TrainingSessionModel> completed = sessions.listByStatus(SessionStatus.COMPLETED);
        Map<UUID, List<SessionParticipantModel>> bySession = participants
                .listBySessions(completed.stream().map(s -> s.id).toList()).stream()
                .collect(Collectors.groupingBy(p -> p.sessionId));
        long cents = 0;
        long minutes = 0;
        for (TrainingSessionModel session : completed) {
            if (session.durationMinutes <= 0) {
                continue;
            }
            long sessionCents = 0;
            for (SessionParticipantModel p : bySession.getOrDefault(session.id, List.of())) {
                if (p.packageId == null) {
                    if (p.priceCents > 0) {
                        sessionCents += p.priceCents;
                    }
                } else {
                    LessonPackageModel pkg = packageById.get(p.packageId);
                    if (pkg != null && pkg.kind == PackageKind.LESSONS && pkg.capacity > 0 && pkg.priceCents > 0) {
                        sessionCents += pkg.priceCents / pkg.capacity;
                    }
                }
            }
            if (sessionCents > 0) {
                cents += sessionCents;
                minutes += session.durationMinutes;
            }
        }
        if (minutes <= 0) {
            return null;
        }
        return BigDecimal.valueOf(cents).multiply(BigDecimal.valueOf(60))
                .divide(BigDecimal.valueOf(minutes), 0, RoundingMode.HALF_UP).longValueExact();
    }

    public OverviewDto.Conversions conversions() {
        List<OverviewDto.ConversionRow> rows = new ArrayList<>();
        for (long gross : CONVERSION_GROSS) {
            rows.add(tax.row(gross));
        }
        return new OverviewDto.Conversions(tax.params(), rows);
    }

    private static LocalDateTime min(LocalDateTime a, LocalDateTime b) {
        return a.isBefore(b) ? a : b;
    }

    private static LocalDateTime max(LocalDateTime a, LocalDateTime b) {
        return a.isAfter(b) ? a : b;
    }
}
