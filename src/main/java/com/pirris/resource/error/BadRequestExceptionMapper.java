package com.pirris.resource.error;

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
