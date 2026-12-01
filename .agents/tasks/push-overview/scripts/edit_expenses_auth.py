from edit_util import edit, write

edit('service/ExpenseService.java', [
('''    public ExpenseDto create(ExpenseDraftDto draft) {
        checkEndDate(draft);''', '''    public ExpenseDto create(ExpenseDraftDto draft) {
        checkEndDate(draft);
        checkSourceKey(draft);'''),
('''        ExpenseModel expense = requireExpense(id);
        checkEndDate(draft);''', '''        ExpenseModel expense = requireExpense(id);
        requireManual(expense);
        checkEndDate(draft);
        checkSourceKey(draft);'''),
('''    public void delete(UUID id) {
        if (!expenses.deleteByIdForTenant(id)) {
            throw NotFoundException.of("Expense", id);
        }
    }''', '''    public void delete(UUID id) {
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
        return sourceKey != null && sourceKey.startsWith(FEE_PREFIX);
    }'''),
('''    @Inject
    ExpenseMapper mapper;''', '''    @Inject
    ExpenseMapper mapper;

    /** Prefix of the automatic payment-fee expenses (read-only). */
    public static final String FEE_PREFIX = "expense:fee:";'''),
])

write('resource/error/NotAuthorizedExceptionMapper.java', '''package com.pirris.resource.error;

import jakarta.ws.rs.NotAuthorizedException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

/**
 * Maps {@link NotAuthorizedException} (e.g. wrong credentials at login) to a
 * 401 with an {@link ApiError} body.
 */
@Provider
public class NotAuthorizedExceptionMapper implements ExceptionMapper<NotAuthorizedException> {

    @Override
    public Response toResponse(NotAuthorizedException exception) {
        // new NotAuthorizedException("text") stores the text as the challenge, not as the message
        String text = exception.getChallenges() == null || exception.getChallenges().isEmpty()
                ? null : String.valueOf(exception.getChallenges().get(0));
        ApiError body = ApiError.of(Response.Status.UNAUTHORIZED.getStatusCode(), "Unauthorized",
                text == null || text.isBlank() ? message(exception, "Credenziali non valide.") : text, null);
        return Response.status(Response.Status.UNAUTHORIZED).entity(body).build();
    }

    static String message(RuntimeException exception, String fallback) {
        String message = exception.getMessage();
        return message == null || message.isBlank() || message.startsWith("HTTP ") ? fallback : message;
    }
}
''')

write('resource/error/BadRequestExceptionMapper.java', '''package com.pirris.resource.error;

import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

/**
 * Maps {@link BadRequestException} thrown by services (e.g. wrong current
 * password, duplicate account email) to a 400 with an {@link ApiError} body.
 */
@Provider
public class BadRequestExceptionMapper implements ExceptionMapper<BadRequestException> {

    @Override
    public Response toResponse(BadRequestException exception) {
        ApiError body = ApiError.of(Response.Status.BAD_REQUEST.getStatusCode(), "Bad Request",
                NotAuthorizedExceptionMapper.message(exception, "Richiesta non valida."), null);
        return Response.status(Response.Status.BAD_REQUEST).entity(body).build();
    }
}
''')
print("expenses/auth ok")
