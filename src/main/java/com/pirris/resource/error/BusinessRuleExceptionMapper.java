package com.pirris.resource.error;

import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

/**
 * Maps {@link BusinessRuleException} to its status (400 or 409) with an
 * {@link ApiError} body carrying the rule's message.
 */
@Provider
public class BusinessRuleExceptionMapper implements ExceptionMapper<BusinessRuleException> {

    @Override
    public Response toResponse(BusinessRuleException exception) {
        Response.Status status = exception.status();
        ApiError body = ApiError.ofCode(status.getStatusCode(), status.getReasonPhrase(),
                exception.getMessage(), exception.details(), exception.code());
        return Response.status(status).entity(body).build();
    }
}
