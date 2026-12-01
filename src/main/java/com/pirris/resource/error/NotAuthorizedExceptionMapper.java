package com.pirris.resource.error;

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
