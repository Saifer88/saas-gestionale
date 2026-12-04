package com.pirris.dto.report;

/**
 * Forfettario estimate for one calendar year, in cents. Percentages are basis
 * points (1 bps = 0.01%) and echo the configured parameters used.
 * {@code pct(amount, bps)} = round_half_up(amount × bps / 10000).
 *
 * <ul>
 *   <li>{@code revenueCents} (cash principle) = Σ price of paid single lessons
 *   (COMPLETED session starting in the year, no package, not black) + Σ price of
 *   paid packages purchased in the year, not black.</li>
 *   <li>{@code blackCents} = the same basis flagged black, excluded from every
 *   figure below.</li>
 *   <li>{@code taxableCents} = pct(revenue, coefficient).</li>
 *   <li>{@code inpsCents} = pct(taxable, INPS gestione separata rate).</li>
 *   <li>{@code taxCents} = pct(max(0, taxable − INPS), tax rate).</li>
 *   <li>{@code thresholdRemainingCents} = threshold − revenue (can be negative);
 *   {@code thresholdExceeded} = revenue &gt; threshold.</li>
 * </ul>
 */
public record ForfettarioDto(
        int year,
        long revenueCents,
        long blackCents,
        int coefficientBps,
        long taxableCents,
        int inpsRateBps,
        long inpsCents,
        int taxRateBps,
        long taxCents,
        long revenueThresholdCents,
        long thresholdRemainingCents,
        boolean thresholdExceeded) {
}
