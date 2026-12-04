package com.pirris.dto.notification;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/**
 * Notification settings of the calling account, one block per type, each
 * individually disableable. The same shape is read and written (PUT receives the
 * full object).
 */
public record NotificationPreferencesDto(
        @NotNull @Valid LessonStart lessonStart,
        @NotNull @Valid DailySummary dailySummary) {

    /** Push shortly before a lesson; {@code minutesBefore} is one of 0, 5, 15, 30, 60. */
    public record LessonStart(
            boolean enabled,
            @Min(0) @Max(60) int minutesBefore) {
    }

    /**
     * Daily summary relative to the first lesson. Legacy clients may still send
     * time instead; it is retained but no longer controls delivery.
     */
    public record DailySummary(
            boolean enabled,
            @Schema(description = "Minutes before the first lesson (0, 5, 15, 30 or 60; default 30).")
            @Min(0) @Max(60) Integer minutesBefore,
            @Schema(deprecated = true, description = "Legacy HH:mm preference; does not schedule delivery.")
            @Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$", message = "must match HH:mm") String time,
            boolean includeAmount) {
    }
}
