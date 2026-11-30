package com.pirris.dto.course;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/** Result of an occurrence generation: the sessions created and the dates skipped, by start. */
public record CourseOccurrencesDto(
        UUID courseId,
        List<Created> created,
        List<Skipped> skipped) {

    /** A PLANNED session created for the course. */
    public record Created(UUID sessionId, LocalDateTime startDate) {
    }

    /** An occurrence date that was not generated, with the reason. */
    public record Skipped(LocalDateTime startDate, OccurrenceSkipReason reason) {
    }
}
