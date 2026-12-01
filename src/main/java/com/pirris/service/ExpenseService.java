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
 * Business logic for the Spese view. All data access goes through
 * {@link ExpenseRepository}, so every operation is confined to the current
 * studio. Entity/DTO conversion is delegated to {@link ExpenseMapper}.
 */
@ApplicationScoped
public class ExpenseService {

    @Inject
    ExpenseRepository expenses;

    @Inject
    ExpenseMapper mapper;

    /**
     * Expenses of the studio, newest first, optionally restricted to a date
     * range. Both bounds are inclusive calendar days; either may be null.
     */
    public List<ExpenseDto> list(LocalDate from, LocalDate to) {
        return mapper.toDtos(expenses.listInRange(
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
        checkEndDate(draft);
        mapper.applyDraft(expense, draft);
        if (expense.kind != ExpenseKind.RECURRING) {
            expense.endDate = null;
        }
        return mapper.toDto(expense);
    }
    /** Deletes an expense (physical: the table has no archived flag); 404 when not in the studio. */
    @Transactional
    public void delete(UUID id) {
        if (!expenses.deleteByIdForTenant(id)) {
            throw NotFoundException.of("Expense", id);
        }
    }
    /** A recurring expense cannot end before its first occurrence day (400); ignored for other kinds. */
    private static void checkEndDate(ExpenseDraftDto draft) {
        if (draft.kind() == ExpenseKind.RECURRING
                && draft.endDate() != null
                && draft.endDate().isBefore(draft.date().toLocalDate())) {
            throw new BusinessRuleException("La data di fine non può precedere la data di inizio.");
        }
    }

    private ExpenseModel requireExpense(UUID id) {
        return expenses.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Expense", id));
    }
}
