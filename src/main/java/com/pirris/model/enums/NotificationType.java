package com.pirris.model.enums;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/**
 * Kind of push notification, persisted in {@code type_raw}. Unlike the other
 * enums it is serialized in JSON as its raw token ({@code "lessonStart"},
 * {@code "dailySummary"}), the identifier used by the frontend contract.
 */
public enum NotificationType {

    /** A lesson is about to start. */
    LESSON_START("lessonStart"),
    /** Morning summary of the day: lessons and expected earnings. */
    DAILY_SUMMARY("dailySummary");

    private final String raw;

    NotificationType(String raw) {
        this.raw = raw;
    }

    @JsonValue
    public String raw() {
        return raw;
    }

    public static NotificationType fromRaw(String value) {
        return RawEnums.fromRaw(values(), NotificationType::raw, value, LESSON_START);
    }

    /** Strict JSON deserialization: unknown tokens are rejected (400). */
    @JsonCreator
    public static NotificationType fromJson(String value) {
        return RawEnums.parse(NotificationType.class, values(), NotificationType::raw, value);
    }
}
