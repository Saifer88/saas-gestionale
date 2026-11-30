package com.pirris.resource.error;

import jakarta.ws.rs.core.Response;

/**
 * Thrown by services when a request is well-formed but breaks a domain rule
 * (e.g. course full, invalid time range). Mapped to an {@link ApiError}
 * response by {@link BusinessRuleExceptionMapper}; the status defaults to 400.
 */
public class BusinessRuleException extends RuntimeException {

    private final Response.Status status;

    public BusinessRuleException(String message) {
        this(Response.Status.BAD_REQUEST, message);
    }

    public BusinessRuleException(Response.Status status, String message) {
        super(message);
        this.status = status;
    }

    public Response.Status status() {
        return status;
    }

    /** 409 Conflict: the request clashes with the current state (e.g. duplicate enrollment). */
    public static BusinessRuleException conflict(String message) {
        return new BusinessRuleException(Response.Status.CONFLICT, message);
    }
}
