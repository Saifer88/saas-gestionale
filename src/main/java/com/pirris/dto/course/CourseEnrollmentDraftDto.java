package com.pirris.dto.course;

import java.time.LocalDateTime;
import java.util.UUID;

import jakarta.validation.constraints.NotNull;

/**
 * Input for enrolling a client in a course. Course attendees always use a
 * package, so {@code packageId} is required. {@code joinedOn} defaults to now
 * when absent.
 */
public record CourseEnrollmentDraftDto(
        @NotNull UUID clientId,
        @NotNull UUID packageId,
        LocalDateTime joinedOn,
        String notes) {
}
