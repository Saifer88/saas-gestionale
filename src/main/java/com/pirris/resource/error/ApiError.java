package com.pirris.resource.error;

import java.time.LocalDateTime;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Uniform error payload returned by the API for all handled failures.
 *
 * @param status    HTTP status code
 * @param error     short machine-ish label (e.g. {@code "Not Found"})
 * @param message   human-readable description
 * @param details   optional field-level validation messages
 * @param timestamp when the error was produced
 * @param code      optional stable machine code (e.g. {@code "EMAIL_TAKEN"}); null for most errors
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiError(int status, String error, String message, List<String> details,
        LocalDateTime timestamp, String code) {

    public static ApiError of(int status, String error, String message, List<String> details) {
        return ofCode(status, error, message, details, null);
    }

    public static ApiError ofCode(int status, String error, String message, List<String> details,
            String code) {
        return new ApiError(status, error, message,
                details == null ? List.of() : details, LocalDateTime.now(), code);
    }
}
