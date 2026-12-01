package com.pirris.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

import com.pirris.dto.overview.OverviewDto;

/**
 * Golden values computed by hand from the Swift formulas
 * ({@code ConversionRates}, {@code BusinessReports.taxSummary}), not by the code
 * under test. Example for a gross of 600,00 €: base = 576,00 (−4%), taxable =
 * 449,28 (×78%), INPS = 117,127296 → 117,13, tax = (449,28 − 117,127296) × 5% =
 * 16,6076352 → 16,61, white = 576,00 − 117,13 − 16,61 = 442,26.
 */
class OverviewTaxCalculatorTest {

    private final OverviewTaxCalculator calc = new OverviewTaxCalculator();

    @Test
    void conversionRowsMatchTheSwiftTable() {
        // gross -> {white, card, stripe}
        long[][] expected = {
                { 60_000, 44_226, 43_376, 43_301 },
                { 45_000, 33_169, 32_529, 32_469 },
                { 6_000, 4_423, 4_329, 4_308 },
                { 4_000, 2_948, 2_882, 2_863 },
        };
        for (long[] row : expected) {
            assertEquals(row[1], calc.whiteNet(row[0]), "white " + row[0]);
            assertEquals(row[2], calc.card(row[0]), "card " + row[0]);
            assertEquals(row[3], calc.stripe(row[0]), "stripe " + row[0]);
            OverviewDto.ConversionRow built = calc.row(row[0]);
            assertEquals(row[0], built.cashCents());
            assertEquals(row[1], built.whiteCents());
        }
    }

    @Test
    void feesAreRoundedPercentagePlusFixed() {
        assertEquals(850, calc.fee(60_000, 140, 10));
        assertEquals(925, calc.fee(60_000, 150, 25));
        // 1,4% of 4.000 = 56 exactly; 1,5% of 4.001 = 60,015 -> 60
        assertEquals(66, calc.fee(4_000, 140, 10));
        assertEquals(85, calc.fee(4_001, 150, 25));
        // half-up: 1,4% of 3.571 = 49,994 -> 50 ; 1,5% of 3.370 = 50,55 -> 51
        assertEquals(60, calc.fee(3_571, 140, 10));
        assertEquals(76, calc.fee(3_370, 150, 25));
    }

    @Test
    void nonPositiveGrossConvertsToZero() {
        assertEquals(0, calc.whiteNet(0));
        assertEquals(0, calc.card(0));
        assertEquals(0, calc.stripe(-500));
    }

    @Test
    void breakdownOfMonthAndYearOfTheKnownDataset() {
        // month: black 1.500, white 15.833, expenses 10.300
        OverviewDto.TaxBreakdown month = calc.breakdown(1_500, 15_833, 10_300);
        assertEquals(633, month.rivalsaCents()); // 15.833 - round(15.833 × 0,96 = 15.199,68)
        assertEquals(3_091, month.inpsCents()); // 11.855,7504 × 26,07% = 3.090,794...
        assertEquals(438, month.taxCents()); // (11.855,7504 - 3.090,794...) × 5% = 438,2478
        assertEquals(10_300, month.expensesCents());
        assertEquals(1_500 + 15_200 - (3_091 + 438 + 10_300), month.netCents());
        assertEquals(2_871, month.netCents());

        // year: black 7.500, white 17.833, expenses 14.400
        OverviewDto.TaxBreakdown year = calc.breakdown(7_500, 17_833, 14_400);
        assertEquals(713, year.rivalsaCents());
        assertEquals(3_481, year.inpsCents());
        assertEquals(494, year.taxCents());
        assertEquals(6_245, year.netCents());
    }

    @Test
    void noWhiteIncomeOnlySubtractsExpenses() {
        OverviewDto.TaxBreakdown b = calc.breakdown(2_000, 0, 500);
        assertEquals(0, b.inpsCents());
        assertEquals(0, b.taxCents());
        assertEquals(1_500, b.netCents());
        assertEquals(-300, calc.breakdown(0, 0, 300).netCents());
    }
}
