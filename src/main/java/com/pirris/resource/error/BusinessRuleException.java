package com.pirris.resource.error;

import java.util.List;

import jakarta.ws.rs.core.Response;

/**
 * Thrown by services when a request is well-formed but breaks a domain rule
 * (e.g. course full, invalid time range). Mapped to an {@link ApiError}
 * response by {@link BusinessRuleExceptionMapper}; the status defaults to 400.
 * An optional stable {@code code} lets clients tell rules apart.
 */
public class BusinessRuleException extends RuntimeException {

    private final Response.Status status;
    private final String code;
    private final List<String> details;

    public BusinessRuleException(String message) {
        this(Response.Status.BAD_REQUEST, message);
    }

    public BusinessRuleException(Response.Status status, String message) {
        this(status, null, message);
    }

    public BusinessRuleException(Response.Status status, String code, String message) {
        this(status, code, message, List.of());
    }

    public BusinessRuleException(Response.Status status, String code, String message, List<String> details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = List.copyOf(details);
    }

    public Response.Status status() {
        return status;
    }

    /** Stable machine code, or {@code null}. */
    public String code() {
        return code;
    }

    public List<String> details() {
        return details;
    }

    /** 409 Conflict: the request clashes with the current state (e.g. duplicate enrollment). */
    public static BusinessRuleException conflict(String message) {
        return new BusinessRuleException(Response.Status.CONFLICT, message);
    }

    /** 409 Conflict with a machine code. */
    public static BusinessRuleException conflict(String code, String message) {
        return new BusinessRuleException(Response.Status.CONFLICT, code, message);
    }

    /** 403 Forbidden with a machine code. */
    public static BusinessRuleException forbidden(String code, String message) {
        return new BusinessRuleException(Response.Status.FORBIDDEN, code, message);
    }
}
