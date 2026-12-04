package com.pirris.dto.notification;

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
     * Morning summary (lessons of the day and expected earnings); {@code time}
     * is {@code HH:mm} in the studio time zone. {@code includeAmount} is retained
     * for API compatibility but ignored: summaries always include expected earnings.
     */
    public record DailySummary(
            boolean enabled,
            @NotNull @Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$", message = "must match HH:mm") String time,
            boolean includeAmount) {
    }
}
