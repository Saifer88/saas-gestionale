package com.pirris.service;

import java.math.BigDecimal;
import java.math.RoundingMode;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import com.pirris.dto.overview.OverviewDto;
import com.pirris.model.enums.PaymentMethod;

import jakarta.enterprise.context.ApplicationScoped;

/**
 * Tax and fee formulas of the Panoramica, same as the Swift app
 * ({@code BusinessReports.taxSummary}, {@code ConversionRates}). Percentages are
 * basis points from {@code gestionale.overview.tax.*}; every rounding is
 * half-up to the cent. {@code imposte} uses the unrounded INPS, as Swift does.
 */
@ApplicationScoped
public class OverviewTaxCalculator {

    private static final BigDecimal BPS = BigDecimal.valueOf(10_000);

    @ConfigProperty(name = "gestionale.overview.tax.rivalsa-bps", defaultValue = "400")
    int rivalsaBps = 400;
    @ConfigProperty(name = "gestionale.overview.tax.coefficient-bps", defaultValue = "7800")
    int coefficientBps = 7800;
    @ConfigProperty(name = "gestionale.overview.tax.inps-rate-bps", defaultValue = "2607")
    int inpsRateBps = 2607;
    @ConfigProperty(name = "gestionale.overview.tax.tax-rate-bps", defaultValue = "500")
    int taxRateBps = 500;
    @ConfigProperty(name = "gestionale.overview.tax.card-fee-bps", defaultValue = "140")
    int cardFeeBps = 140;
    @ConfigProperty(name = "gestionale.overview.tax.card-fee-fixed-cents", defaultValue = "10")
    long cardFeeFixedCents = 10;
    @ConfigProperty(name = "gestionale.overview.tax.stripe-fee-bps", defaultValue = "150")
    int stripeFeeBps = 150;
    @ConfigProperty(name = "gestionale.overview.tax.stripe-fee-fixed-cents", defaultValue = "25")
    long stripeFeeFixedCents = 25;

    /** Net profit: {@code black + (white − rivalsa) − inps − tax − expenses}. */
    public OverviewDto.TaxBreakdown breakdown(long black, long white, long expenses) {
        BigDecimal whiteDec = BigDecimal.valueOf(Math.max(white, 0));
        BigDecimal base = whiteDec.multiply(BigDecimal.valueOf(10_000L - rivalsaBps)).divide(BPS);
        BigDecimal taxable = base.multiply(BigDecimal.valueOf(coefficientBps)).divide(BPS);
        BigDecimal inps = taxable.multiply(BigDecimal.valueOf(inpsRateBps)).divide(BPS);
        BigDecimal tax = taxable.subtract(inps).multiply(BigDecimal.valueOf(taxRateBps)).divide(BPS);
        long baseCents = round(base);
        long inpsCents = round(inps);
        long taxCents = round(tax);
        long net = black + baseCents - (inpsCents + taxCents + expenses);
        return new OverviewDto.TaxBreakdown(black, white, white - baseCents, inpsCents, taxCents, expenses, net);
    }

    /** Gross amount after rivalsa, INPS and tax ("Bianco"); 0 for a non-positive gross. */
    public long whiteNet(long gross) {
        if (gross <= 0) {
            return 0;
        }
        OverviewDto.TaxBreakdown b = breakdown(0, gross, 0);
        return b.netCents();
    }

    /** "Carta": white minus the card fee. */
    public long card(long gross) {
        return gross <= 0 ? 0 : whiteNet(gross) - receiptFee(gross, PaymentMethod.CARD);
    }

    /** "Stripe": white minus the Stripe fee. */
    public long stripe(long gross) {
        return gross <= 0 ? 0 : whiteNet(gross) - receiptFee(gross, PaymentMethod.STRIPE);
    }

    long receiptFee(long gross, PaymentMethod method) {
        if (gross <= 0) return 0;
        return switch (method) {
            case CARD -> fee(gross, cardFeeBps, cardFeeFixedCents);
            case STRIPE -> fee(gross, stripeFeeBps, stripeFeeFixedCents);
            default -> 0;
        };
    }

    /** {@code round(gross × bps) + fixed}. */
    public long fee(long gross, int bps, long fixedCents) {
        return round(BigDecimal.valueOf(gross).multiply(BigDecimal.valueOf(bps)).divide(BPS)) + fixedCents;
    }

    public OverviewDto.ConversionParams params() {
        return new OverviewDto.ConversionParams(rivalsaBps, coefficientBps, inpsRateBps, taxRateBps,
                cardFeeBps, cardFeeFixedCents, stripeFeeBps, stripeFeeFixedCents);
    }

    public OverviewDto.ConversionRow row(long gross) {
        return new OverviewDto.ConversionRow(gross, gross, whiteNet(gross), card(gross), stripe(gross));
    }

    private static long round(BigDecimal value) {
        return value.setScale(0, RoundingMode.HALF_UP).longValueExact();
    }
}
