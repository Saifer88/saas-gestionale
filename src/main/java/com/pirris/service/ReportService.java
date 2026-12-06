package com.pirris.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import com.pirris.dto.report.ForfettarioDto;
import com.pirris.dto.report.ReportDto;
import com.pirris.dto.report.ReportGranularity;
import com.pirris.model.ExpenseModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.PaymentMethod;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.resource.error.BusinessRuleException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Builds the read-only Report figures of the current studio, all <b>derived</b>
 * (no ledger) from completed sessions, their participants, package purchases and
 * expenses. Amounts in cents; ranges are half-open.
 *
 * <ul>
 *   <li><b>Income by method</b>: total = {@link AccountService#potentialIncomeCents};
 *   paid single lessons (no package, {@code paid}) to the participant's method,
 *   paid packages purchased in the range to the package's method, unpaid lessons
 *   and packages to {@code unpaidCents}; {@code blackCents} = those items flagged black.</li>
 *   <li><b>Hours worked</b>: COMPLETED sessions starting in the range (a group or
 *   course session once) and Σ {@code durationMinutes}.</li>
 *   <li><b>Time slots</b>: the same sessions grouped by start hour, the full
 *   duration attributed to the start hour.</li>
 *   <li><b>Average hourly rate</b> = round_half_up(total income × 60 / worked
 *   minutes), 0 with no minutes.</li>
 *   <li><b>Income vs expenses</b>: Monday–Sunday weeks or calendar months clipped
 *   to the range; income = potential income of the bucket, operating and
 *   personal expenses plus recorded tax payments split into the corresponding
 *   buckets, counted once at their date (recurring ones not expanded);
 *   net = income − business expenses.</li>
 *   <li><b>Forfettario</b> (calendar year, estimate): revenue = paid single lessons
 *   + paid packages purchased, black excluded (shown apart); taxable = revenue ×
 *   coefficient; INPS = taxable × INPS rate; tax = (taxable − INPS) × tax rate;
 *   each step rounded half-up. Parameters from {@code gestionale.forfettario.*}.</li>
 * </ul>
 */
@ApplicationScoped
public class ReportService {

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    SessionParticipantRepository participants;

    @Inject
    LessonPackageRepository packages;

    @Inject
    ReceiptExpenses expenses;

    @ConfigProperty(name = "gestionale.forfettario.coefficient-bps", defaultValue = "7800")
    int coefficientBps;

    @ConfigProperty(name = "gestionale.forfettario.tax-rate-bps", defaultValue = "1500")
    int taxRateBps;

    @ConfigProperty(name = "gestionale.forfettario.inps-rate-bps", defaultValue = "2607")
    int inpsRateBps;

    @ConfigProperty(name = "gestionale.forfettario.revenue-threshold-cents", defaultValue = "8500000")
    long revenueThresholdCents;

    /**
     * @param from        first day of the range (inclusive)
     * @param to          last day of the range (inclusive)
     * @param granularity bucket size of the income-vs-expenses series
     */
    public ReportDto report(LocalDate from, LocalDate to, ReportGranularity granularity) {
        if (from.isAfter(to)) {
            throw new BusinessRuleException("La data iniziale è successiva a quella finale.");
        }
        LocalDateTime start = from.atStartOfDay();
        LocalDateTime end = to.plusDays(1).atStartOfDay();

        List<TrainingSessionModel> completed = sessions.listByStatusStartingBetween(SessionStatus.COMPLETED,
                start, end);
        Map<LocalDate, PeriodAmounts> amounts = new HashMap<>();
        Map<UUID, PeriodAmounts> periodBySession = new HashMap<>();
        Map<UUID, LocalDateTime> dates = new HashMap<>();
        for (TrainingSessionModel session : completed) {
            dates.put(session.id, session.startDate);
            LocalDate key = periodStart(session.startDate.toLocalDate(), granularity);
            periodBySession.put(session.id, amounts.computeIfAbsent(key, k -> new PeriodAmounts()));
        }

        Map<PaymentMethod, Long> byMethod = new EnumMap<>(PaymentMethod.class);
        for (PaymentMethod method : PaymentMethod.values()) {
            byMethod.put(method, 0L);
        }
        long unpaid = 0;
        long black = 0;
        var attendees = participants.listBySessions(periodBySession.keySet());
        for (SessionParticipantModel p : attendees) {
            if (p.packageId != null) {
                continue;
            }
            periodBySession.get(p.sessionId).income += p.priceCents;
            if (p.paid) {
                byMethod.merge(p.paymentMethod, p.priceCents, Long::sum);
            } else {
                unpaid += p.priceCents;
            }
            if (p.black) {
                black += p.priceCents;
            }
        }
        var purchases = packages.listPurchasedBetween(start, end);
        for (LessonPackageModel p : purchases) {
            LocalDate key = periodStart(p.purchasedOn.toLocalDate(), granularity);
            amounts.computeIfAbsent(key, k -> new PeriodAmounts()).income += p.priceCents;
            if (p.paid) {
                byMethod.merge(p.paymentMethod, p.priceCents, Long::sum);
            } else {
                unpaid += p.priceCents;
            }
            if (p.black) {
                black += p.priceCents;
            }
        }
        for (ExpenseModel expense : expenses.project(start, end, purchases, attendees, dates)) {
            LocalDate key = periodStart(expense.date.toLocalDate(), granularity);
            PeriodAmounts bucket = amounts.computeIfAbsent(key, k -> new PeriodAmounts());
            if (expense.personal || expense.taxPayment) {
                bucket.personal += expense.amountCents;
            } else {
                bucket.business += expense.amountCents;
            }
        }
        List<ReportDto.PeriodRow> periods = new ArrayList<>();
        PeriodAmounts totals = new PeriodAmounts();
        for (LocalDate key = periodStart(from, granularity); !key.isAfter(to);) {
            LocalDate next = granularity == ReportGranularity.WEEK ? key.plusWeeks(1) : key.plusMonths(1);
            LocalDate last = next.minusDays(1);
            PeriodAmounts bucket = amounts.computeIfAbsent(key, k -> new PeriodAmounts());
            periods.add(bucket.row(key.isBefore(from) ? from : key, last.isAfter(to) ? to : last));
            totals.income += bucket.income;
            totals.business += bucket.business;
            totals.personal += bucket.personal;
            key = next;
        }
        long total = totals.income;
        ReportDto.IncomeByMethod income = new ReportDto.IncomeByMethod(total,
                byMethod.entrySet().stream()
                        .map(e -> new ReportDto.MethodAmount(e.getKey(), e.getValue()))
                        .toList(),
                unpaid, black);

        long minutes = completed.stream().mapToLong(s -> s.durationMinutes).sum();
        ReportDto.WorkedHours hours = new ReportDto.WorkedHours(completed.size(), minutes);

        Map<Integer, long[]> slots = new TreeMap<>();
        for (TrainingSessionModel s : completed) {
            long[] slot = slots.computeIfAbsent(s.startDate.getHour(), h -> new long[2]);
            slot[0]++;
            slot[1] += s.durationMinutes;
        }
        List<ReportDto.TimeSlot> timeSlots = slots.entrySet().stream()
                .map(e -> new ReportDto.TimeSlot(e.getKey(), (int) e.getValue()[0], e.getValue()[1]))
                .toList();

        long averageHourlyRate = minutes == 0 ? 0
                : BigDecimal.valueOf(total).multiply(BigDecimal.valueOf(60))
                        .divide(BigDecimal.valueOf(minutes), 0, RoundingMode.HALF_UP)
                        .longValueExact();

        return new ReportDto(from, to, granularity, income, hours, timeSlots, averageHourlyRate,
                new ReportDto.IncomeVsExpenses(periods, totals.row(from, to)));
    }

    /** Forfettario estimate for the calendar year {@code [year-01-01, (year+1)-01-01)}. */
    public ForfettarioDto forfettario(int year) {
        LocalDateTime start = LocalDate.of(year, 1, 1).atStartOfDay();
        LocalDateTime end = start.plusYears(1);

        List<SessionParticipantModel> paidSingles = participants
                .listBySessions(sessions.listByStatusStartingBetween(SessionStatus.COMPLETED, start, end).stream()
                        .map(s -> s.id)
                        .toList())
                .stream()
                .filter(p -> p.packageId == null && p.paid)
                .toList();
        List<LessonPackageModel> bought = packages.listPurchasedBetween(start, end);

        long revenue = 0;
        long black = 0;
        for (SessionParticipantModel p : paidSingles) {
            if (p.black) {
                black += p.priceCents;
            } else {
                revenue += p.priceCents;
            }
        }
        for (LessonPackageModel p : bought) {
            if (!p.paid) {
                continue;
            }
            if (p.black) {
                black += p.priceCents;
            } else {
                revenue += p.priceCents;
            }
        }

        long taxable = pct(revenue, coefficientBps);
        long inps = pct(taxable, inpsRateBps);
        long tax = pct(Math.max(0, taxable - inps), taxRateBps);
        return new ForfettarioDto(year, revenue, black, coefficientBps, taxable, inpsRateBps, inps, taxRateBps, tax,
                revenueThresholdCents, revenueThresholdCents - revenue, revenue > revenueThresholdCents);
    }

    private static LocalDate periodStart(LocalDate date, ReportGranularity granularity) {
        return granularity == ReportGranularity.WEEK ? date.with(DayOfWeek.MONDAY) : date.withDayOfMonth(1);
    }

    private static final class PeriodAmounts {
        long income;
        long business;
        long personal;

        ReportDto.PeriodRow row(LocalDate from, LocalDate to) {
            return new ReportDto.PeriodRow(from, to, income, business, personal, income - business);
        }
    }

    /** {@code round_half_up(amount × bps / 10000)}. */
    private static long pct(long amount, int bps) {
        return BigDecimal.valueOf(amount).multiply(BigDecimal.valueOf(bps))
                .divide(BigDecimal.valueOf(10_000), 0, RoundingMode.HALF_UP)
                .longValueExact();
    }
}
