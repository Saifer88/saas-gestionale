package com.pirris.dto.course;

import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;

/** Input for generating the occurrences of a course: dates inclusive, at most 26 weeks apart. */
public record OccurrenceGenerationDraftDto(
        @NotNull LocalDate from,
        @NotNull LocalDate to) {
}
