package com.pirris.dto.course;

/** Why a course occurrence was not generated. */
public enum OccurrenceSkipReason {
    /** A session of the course already starts at that time (any status). */
    ALREADY_EXISTS,
    /** Another PLANNED session overlaps the occurrence. */
    OVERLAP,
    /** An unavailability block overlaps the occurrence. */
    UNAVAILABLE
}
