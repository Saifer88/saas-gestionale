package com.pirris.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.pirris.model.ExpenseModel;
import com.pirris.model.enums.ExpenseKind;

/** Rules of the Swift {@code ExpenseReports} on half-open ranges, plus the web {@code endDate}. */
class ExpenseTotalsTest {

    private static ExpenseModel oneTime(String date, long cents, boolean personal) {
        ExpenseModel e = new ExpenseModel();
        e.date = LocalDateTime.parse(date);
        e.amountCents = cents;
        e.personal = personal;
        return e;
    }

    private static ExpenseModel recurring(String date, long cents, String endDate, boolean personal) {
        ExpenseModel e = oneTime(date, cents, personal);
        e.kind = ExpenseKind.RECURRING;
        e.endDate = endDate == null ? null : LocalDate.parse(endDate);
        return e;
    }

    private static long total(List<ExpenseModel> list, String from, String to, boolean personal) {
        return ExpenseTotals.total(list, LocalDateTime.parse(from), LocalDateTime.parse(to), personal);
    }

    @Test
    void taxPaymentsAreExcludedFromBusinessAndPersonalTotals() {
        ExpenseModel tax = oneTime("2038-03-12T10:00:00", 1_200, false);
        tax.taxPayment = true;
        List<ExpenseModel> list = List.of(
                oneTime("2038-03-12T10:00:00", 5_000, false),
                oneTime("2038-03-12T10:00:00", 800, true),
                tax);

        assertEquals(5_000, total(list, "2038-03-01T00:00:00", "2038-04-01T00:00:00", false));
        assertEquals(800, total(list, "2038-03-01T00:00:00", "2038-04-01T00:00:00", true));
        assertEquals(1_200, ExpenseTotals.taxPayments(list,
                LocalDateTime.parse("2038-03-01T00:00:00"), LocalDateTime.parse("2038-04-01T00:00:00")));
    }

    @Test
    void oneTimeCountsOnlyInsideTheHalfOpenRange() {
        List<ExpenseModel> list = List.of(
                oneTime("2038-03-01T00:00:00", 300, false),
                oneTime("2038-02-28T23:59:00", 100, false),
                oneTime("2038-04-01T00:00:00", 700, false));
        assertEquals(300, total(list, "2038-03-01T00:00:00", "2038-04-01T00:00:00", false));
        assertEquals(400, total(list, "2038-02-01T00:00:00", "2038-04-01T00:00:00", false));
        assertEquals(1_100, total(list, "2038-01-01T00:00:00", "2039-01-01T00:00:00", false));
    }

    @Test
    void recurringCountsOncePerFirstOfMonthFromTheStartMonth() {
        // starts on 2038-01-20 but counts from 2038-01-01
        List<ExpenseModel> list = List.of(recurring("2038-01-20T10:00:00", 1_000, null, false));
        assertEquals(3_000, total(list, "2038-01-01T00:00:00", "2038-04-01T00:00:00", false));
        assertEquals(1_000, total(list, "2038-03-01T00:00:00", "2038-04-01T00:00:00", false));
        assertEquals(9_000, total(list, "2038-04-01T00:00:00", "2039-01-01T00:00:00", false));
        // before the start month nothing
        assertEquals(0, total(list, "2037-01-01T00:00:00", "2038-01-01T00:00:00", false));
    }

    @Test
    void weekContainingTheFirstOfTheMonthCountsTheRecurringOnce() {
        List<ExpenseModel> list = List.of(recurring("2038-01-20T10:00:00", 1_000, null, false));
        assertEquals(1_000, total(list, "2038-03-01T00:00:00", "2038-03-08T00:00:00", false));
        // week that starts on the 1st's day end: Mon 03-08 .. Sun 03-14 has no 1st
        assertEquals(0, total(list, "2038-03-08T00:00:00", "2038-03-15T00:00:00", false));
        // a week starting at 00:01 of the 1st misses it (half-open from)
        assertEquals(0, total(list, "2038-03-01T00:01:00", "2038-03-08T00:00:00", false));
        // a range ending exactly at 00:00 of the 1st excludes it
        assertEquals(0, total(list, "2038-02-22T00:00:00", "2038-03-01T00:00:00", false));
    }

    @Test
    void recurringStopsAfterItsEndDate() {
        List<ExpenseModel> list = List.of(recurring("2038-02-10T10:00:00", 2_000, "2038-03-31", false));
        assertEquals(4_000, total(list, "2038-01-01T00:00:00", "2039-01-01T00:00:00", false));
        List<ExpenseModel> endsOnFirst = List.of(recurring("2038-02-10T10:00:00", 2_000, "2038-03-01", false));
        assertEquals(4_000, total(endsOnFirst, "2038-01-01T00:00:00", "2039-01-01T00:00:00", false));
        List<ExpenseModel> endsBefore = List.of(recurring("2038-02-10T10:00:00", 2_000, "2038-02-28", false));
        assertEquals(2_000, total(endsBefore, "2038-01-01T00:00:00", "2039-01-01T00:00:00", false));
    }

    @Test
    void personalAndBusinessAreSeparate() {
        List<ExpenseModel> list = List.of(
                oneTime("2038-03-12T10:00:00", 800, true),
                oneTime("2038-03-12T10:00:00", 5_000, false),
                recurring("2038-01-05T10:00:00", 600, null, true));
        assertEquals(5_000, total(list, "2038-03-01T00:00:00", "2038-04-01T00:00:00", false));
        assertEquals(1_400, total(list, "2038-03-01T00:00:00", "2038-04-01T00:00:00", true));
        assertEquals(1_800 + 800, total(list, "2038-01-01T00:00:00", "2038-04-01T00:00:00", true));
    }

    @Test
    void emptyRangeIsZero() {
        List<ExpenseModel> list = List.of(recurring("2038-01-05T10:00:00", 600, null, false));
        assertEquals(0, total(list, "2038-12-01T00:00:00", "2038-12-01T00:00:00", false));
    }
}
