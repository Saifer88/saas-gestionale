package com.pirris.dto.agenda;

import java.time.LocalDateTime;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/** Input for moving a session: new start and, optionally, a new duration in minutes. */
public record RescheduleDraftDto(
        @NotNull LocalDateTime startDate,
        @Positive Integer durationMinutes) {
}
