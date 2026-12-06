package com.pirris.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;

import com.pirris.model.ExpenseModel;
import com.pirris.model.enums.ExpenseKind;

/**
 * Expense totals over a half-open range {@code [from, to)}, same rules as the
 * Swift {@code ExpenseReports}: a one-time expense counts when its date is in
 * the range; a monthly recurring one counts once for each 1st of the month in
 * the range, starting from the month of its date and (web only) not after its
 * {@code endDate}. Tax payments are counted separately from business and
 * personal expenses because they affect cash flow, not operating profit.
 */
public final class ExpenseTotals {

    private ExpenseTotals() {
    }

    public static long total(Collection<ExpenseModel> expenses, LocalDateTime from, LocalDateTime to,
            boolean personal) {
        long sum = 0;
        for (ExpenseModel e : expenses) {
            if (!e.taxPayment && e.personal == personal) {
                sum += e.amountCents * occurrences(e, from, to);
            }
        }
        return sum;
    }

    public static long taxPayments(Collection<ExpenseModel> expenses, LocalDateTime from, LocalDateTime to) {
        long sum = 0;
        for (ExpenseModel e : expenses) {
            if (e.taxPayment) {
                sum += e.amountCents * occurrences(e, from, to);
            }
        }
        return sum;
    }

    static long occurrences(ExpenseModel e, LocalDateTime from, LocalDateTime to) {
        if (e.kind != ExpenseKind.RECURRING) {
            return !e.date.isBefore(from) && e.date.isBefore(to) ? 1 : 0;
        }
        LocalDate cursor = e.date.toLocalDate().withDayOfMonth(1);
        LocalDate fromMonth = from.toLocalDate().withDayOfMonth(1);
        if (cursor.isBefore(fromMonth)) {
            cursor = fromMonth;
        }
        long count = 0;
        while (cursor.atStartOfDay().isBefore(to)) {
            if (e.endDate != null && cursor.isAfter(e.endDate)) {
                break;
            }
            if (!cursor.atStartOfDay().isBefore(from)) {
                count++;
            }
            cursor = cursor.plusMonths(1);
        }
        return count;
    }
}
