package com.pirris.service;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.pirris.dto.expense.ExpenseDraftDto;
import com.pirris.dto.expense.ExpenseDto;
import com.pirris.mapper.ExpenseMapper;
import com.pirris.model.ExpenseModel;
import com.pirris.model.enums.ExpenseKind;
import com.pirris.repository.ExpenseRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Studio-scoped manual expense writes and the combined manual/receipt read model.
 */
@ApplicationScoped
public class ExpenseService {

    @Inject
    ExpenseRepository expenses;
    @Inject
    ReceiptExpenses receiptExpenses;

    @Inject
    ExpenseMapper mapper;

    /** Prefix of the automatic payment-fee expenses (read-only). */
    public static final String FEE_PREFIX = ReceiptExpenses.PREFIX;

    /**
     * Expenses of the studio, newest first, optionally restricted to a date
     * range. Both bounds are inclusive calendar days; either may be null.
     */
    public List<ExpenseDto> list(LocalDate from, LocalDate to) {
        return mapper.toDtos(receiptExpenses.list(
                from != null ? from.atStartOfDay() : null,
                to != null ? to.plusDays(1).atStartOfDay() : null));
    }

    /** One expense; 404 when it does not belong to the studio. */
    public ExpenseDto detail(UUID id) {
        return mapper.toDto(requireExpense(id));
    }

    /** Creates an expense from the draft. */
    @Transactional
    public ExpenseDto create(ExpenseDraftDto draft) {
        checkEndDate(draft);
        checkTaxPayment(draft);
        checkSourceKey(draft);
        ExpenseModel expense = new ExpenseModel();
        mapper.applyDraft(expense, draft);
        if (expense.kind != ExpenseKind.RECURRING) {
            expense.endDate = null;
        }
        expenses.persistForTenant(expense);
        return mapper.toDto(expense);
    }
    /** Updates an existing expense from the draft; 404 when not in the studio. */
    @Transactional
    public ExpenseDto update(UUID id, ExpenseDraftDto draft) {
        ExpenseModel expense = requireExpense(id);
        requireManual(expense);
        checkEndDate(draft);
        checkTaxPayment(draft);
        checkSourceKey(draft);
        mapper.applyDraft(expense, draft);
        if (expense.kind != ExpenseKind.RECURRING) {
            expense.endDate = null;
        }
        return mapper.toDto(expense);
    }
    /** Deletes an expense (physical: the table has no archived flag); 404 when not in the studio. */
    @Transactional
    public void delete(UUID id) {
        ExpenseModel expense = requireExpense(id);
        requireManual(expense);
        expenses.delete(expense);
    }

    /** Automatic fees ({@code sourceKey} {@code expense:fee:...}) change only with their payment: 409. */
    private static void requireManual(ExpenseModel expense) {
        if (isFee(expense.sourceKey)) {
            throw BusinessRuleException.conflict("Le commissioni automatiche non sono modificabili.");
        }
    }

    /** A client cannot create or turn an expense into an automatic fee (400). */
    private static void checkSourceKey(ExpenseDraftDto draft) {
        if (isFee(draft.sourceKey())) {
            throw new BusinessRuleException("sourceKey riservata alle commissioni automatiche.");
        }
    }

    static boolean isFee(String sourceKey) {
        return sourceKey != null && sourceKey.regionMatches(true, 0, FEE_PREFIX, 0, FEE_PREFIX.length());
    }
    /** A recurring expense cannot end before its first occurrence day (400); ignored for other kinds. */
    private static void checkEndDate(ExpenseDraftDto draft) {
        if (draft.kind() == ExpenseKind.RECURRING
                && draft.endDate() != null
                && draft.endDate().isBefore(draft.date().toLocalDate())) {
            throw new BusinessRuleException("La data di fine non può precedere la data di inizio.");
        }
    }

    /** Tax payments represent actual cash outflows and are recorded one at a time. */
    private static void checkTaxPayment(ExpenseDraftDto draft) {
        if (draft.taxPayment()) {
            if (draft.kind() != ExpenseKind.ONE_TIME) {
                throw new BusinessRuleException(
                        "I versamenti fiscali devono essere registrati come spese una tantum.");
            }
            if (draft.personal()) {
                throw new BusinessRuleException("I versamenti fiscali non possono essere spese personali.");
            }
        }
    }

    private ExpenseModel requireExpense(UUID id) {
        return expenses.findByIdForTenant(id)
                .filter(e -> !isFee(e.sourceKey))
                .or(() -> receiptExpenses.list(null, null).stream().filter(e -> e.id.equals(id)).findFirst())
                .orElseThrow(() -> NotFoundException.of("Expense", id));
    }
}
