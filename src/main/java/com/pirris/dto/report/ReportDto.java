package com.pirris.dto.report;

import java.time.LocalDate;
import java.util.List;

import com.pirris.model.enums.PaymentMethod;

/**
 * Payload for the Report screen over {@code [from, to]} (inclusive days, i.e.
 * the half-open range {@code [from 00:00, (to+1) 00:00)}). All amounts are in
 * cents. Hours, time slots and the average hourly rate are computed on the
 * COMPLETED sessions starting in the range.
 *
 * <ul>
 *   <li>{@code income}: the potential income of the range split by payment method.</li>
 *   <li>{@code hours}: completed sessions and their minutes.</li>
 *   <li>{@code timeSlots}: the same sessions grouped by start hour.</li>
 *   <li>{@code averageHourlyRateCents} = round_half_up(income total × 60 / worked
 *   minutes), 0 when no minute was worked.</li>
 *   <li>{@code incomeVsExpenses}: one row per week or month of the range.</li>
 * </ul>
 */
public record ReportDto(
        LocalDate from,
        LocalDate to,
        ReportGranularity granularity,
        IncomeByMethod income,
        WorkedHours hours,
        List<TimeSlot> timeSlots,
        long averageHourlyRateCents,
        IncomeVsExpenses incomeVsExpenses) {

    /**
     * {@code totalCents} = potential income (completed single lessons, paid and
     * unpaid, plus packages purchased in the range). Paid single lessons go to the
     * participant's method, paid packages to the package's method, unpaid lessons and packages
     * to {@code unpaidCents}: Σ {@code byMethod} + {@code unpaidCents} = {@code totalCents}.
     * {@code byMethod} lists every {@link PaymentMethod} in enum order, zero included.
     * {@code blackCents} = the same income items flagged black, already in the total.
     */
    public record IncomeByMethod(
            long totalCents,
            List<MethodAmount> byMethod,
            long unpaidCents,
            long blackCents) {
    }

    /** Income collected with one payment method. */
    public record MethodAmount(
            PaymentMethod method,
            long amountCents) {
    }

    /** Completed sessions (a group or course session counts once) and Σ their duration. */
    public record WorkedHours(
            int sessions,
            long minutes) {
    }

    /**
     * Completed sessions starting in one hour of the day; {@code minutes} is the
     * full duration of each, attributed to its start hour. Only hours with at
     * least one session appear, ascending.
     */
    public record TimeSlot(
            int hour,
            int sessions,
            long minutes) {
    }

    /** Rows per bucket plus a totals row over the whole range. */
    public record IncomeVsExpenses(
            List<PeriodRow> periods,
            PeriodRow totals) {
    }

    /**
     * One bucket (a Monday–Sunday week or calendar month clipped to the range;
     * {@code periodEnd} inclusive). {@code incomeCents} = potential income of the
     * bucket; expenses are Σ {@code amountCents} dated in the bucket, split by the
     * {@code personal} flag (recurring expenses count once at their date);
     * {@code netCents} = income − business expenses.
     */
    public record PeriodRow(
            LocalDate periodStart,
            LocalDate periodEnd,
            long incomeCents,
            long businessExpensesCents,
            long personalExpensesCents,
            long netCents) {
    }
}
