package com.pirris.dto.overview;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Payload for the Panoramica (overview) screen. All amounts are in cents.
 *
 * <ul>
 *   <li>{@code income}, {@code expenses}, monthly {@code netProfit}, {@code personal} and
 *   {@code bestClients} refer to the week / month / year containing the
 *   {@code period.anchor} (the month selected in the app);</li>
 *   <li>Annual {@code netProfit} and {@code netMonthlyAverageCents} use the selected
 *   year through the reference day, or the end of the year when earlier;</li>
 *   <li>{@code income.forecastCents} refers to the reference day;
 *   {@code unpaidByClient} covers all time and can be omitted;</li>
 *   <li>{@code conversions} carries the tax parameters and the fixed gross rows
 *   of the conversion table.</li>
 * </ul>
 */
public record OverviewDto(
        Period period,
        IncomeCounters income,
        ExpenseCounters expenses,
        NetProfit netProfit,
        PersonalBalance personal,
        BestClients bestClients,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<UnpaidByClient> unpaidByClient,
        Long netMonthlyAverageCents,
        Conversions conversions) {

    /** Period the selected-month figures refer to. */
    public record Period(LocalDate anchor, LocalDate weekStart, LocalDate monthStart, LocalDate yearStart) {
    }

    /** Income (potential, derived) for the full calendar periods plus the forecast. */
    public record IncomeCounters(
            long weekCents,
            long monthCents,
            long yearCents,
            long forecastCents) {
    }

    /**
     * Business expenses; the year runs to the end of the selected month and
     * {@code futureCents} from the next month to 31 December.
     */
    public record ExpenseCounters(
            long weekCents,
            long monthCents,
            long yearCents,
            long futureCents) {
    }

    /**
     * Real net profit of the month and of the year. {@code monthBreakEven}: first day of the
     * month on which the net earned so far covers all of the month's business expenses;
     * {@code null} when not reached (yet) or when the month has no expenses.
     */
    public record NetProfit(TaxBreakdown month, TaxBreakdown year, LocalDate monthBreakEven) {
    }

    /**
     * Steps of the net profit: {@code netCents = blackCents + (whiteCents −
     * rivalsaCents) − inpsCents − taxCents − expensesCents}.
     */
    public record TaxBreakdown(
            long blackCents,
            long whiteCents,
            long rivalsaCents,
            long inpsCents,
            long taxCents,
            long expensesCents,
            long netCents) {
    }

    /** Personal balance of the month and of the year. */
    public record PersonalBalance(PersonalPeriod month, PersonalPeriod year) {
    }

    /**
     * Paid receipts less operating expenses, personal expenses and recorded tax payments.
     */
    public record PersonalPeriod(long personalExpensesCents, long taxPaymentsCents, long balanceCents,
            long receivableCents, long paidIncomeCents) {
    }

    /** Top clients (max 3) of the month and of the year. */
    public record BestClients(List<ClientRanking> month, List<ClientRanking> year) {
    }

    public record ClientRanking(UUID clientId, long totalCents) {
    }

    /**
     * Unpaid completed single lessons and packages, per client (all time), largest
     * total first. {@code sessionCount} counts distinct lessons only;
     * {@code totalCents} includes the unpaid package prices.
     */
    public record UnpaidByClient(
            UUID clientId,
            String clientName,
            int sessionCount,
            long lessonCents,
            int packageCount,
            long packageCents,
            long totalCents) {
    }

    /** Conversion table: parameters (basis points / cents) and the fixed rows. */
    public record Conversions(ConversionParams params, List<ConversionRow> rows) {
    }

    public record ConversionParams(
            int rivalsaBps,
            int coefficientBps,
            int inpsRateBps,
            int taxRateBps,
            int cardFeeBps,
            long cardFeeFixedCents,
            int stripeFeeBps,
            long stripeFeeFixedCents) {
    }

    public record ConversionRow(
            long grossCents,
            long cashCents,
            long whiteCents,
            long cardCents,
            long stripeCents) {
    }
}
