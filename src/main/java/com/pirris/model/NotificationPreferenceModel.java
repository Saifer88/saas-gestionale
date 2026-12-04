package com.pirris.model;

import java.time.LocalTime;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotNull;

/**
 * Notification settings of one account (table {@code notification_preference}).
 * No row means the defaults: 15 minutes before each lesson, and 30 minutes
 * before the first lesson for the daily summary.
 */
@Entity
@Table(name = "notification_preference")
public class NotificationPreferenceModel extends TenantModel {

    public static final int DEFAULT_MINUTES_BEFORE = 15;
    public static final int DEFAULT_SUMMARY_MINUTES_BEFORE = 30;
    public static final LocalTime DEFAULT_SUMMARY_TIME = LocalTime.of(7, 30);

    @NotNull
    @Column(name = "account_id", nullable = false)
    public UUID accountId;

    @Column(name = "lesson_start_enabled", nullable = false)
    public boolean lessonStartEnabled = true;

    @Column(name = "lesson_start_minutes_before", nullable = false)
    public int lessonStartMinutesBefore = DEFAULT_MINUTES_BEFORE;

    @Column(name = "daily_summary_enabled", nullable = false)
    public boolean dailySummaryEnabled = true;

    @Column(name = "daily_summary_minutes_before", nullable = false)
    public int dailySummaryMinutesBefore = DEFAULT_SUMMARY_MINUTES_BEFORE;

    /** Retained for older preference clients; never used by the scheduler. */
    @NotNull
    @Column(name = "daily_summary_time", nullable = false)
    public LocalTime dailySummaryTime = DEFAULT_SUMMARY_TIME;

    @Column(name = "daily_summary_include_amount", nullable = false)
    public boolean dailySummaryIncludeAmount = true;
}
