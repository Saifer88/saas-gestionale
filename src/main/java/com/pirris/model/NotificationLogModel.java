package com.pirris.model;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.enums.NotificationType;
import com.pirris.model.enums.NotificationTypeConverter;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * Idempotency record of a notification (table {@code notification_log}): unique
 * per account, type and reference ({@code session:<id>} or {@code daily:<date>}).
 * Inserted before sending, so a notification is delivered at most once.
 */
@Entity
@Table(name = "notification_log")
public class NotificationLogModel extends TenantModel {

    @NotNull
    @Column(name = "account_id", nullable = false)
    public UUID accountId;

    @NotNull
    @Convert(converter = NotificationTypeConverter.class)
    @Column(name = "type_raw", nullable = false)
    public NotificationType type = NotificationType.LESSON_START;

    @NotBlank
    @Column(name = "ref_key", nullable = false, length = 100)
    public String refKey;

    @NotNull
    @Column(name = "sent_at", nullable = false)
    public LocalDateTime sentAt;
}
