package com.pirris.dto.notification;

import com.pirris.model.enums.NotificationType;

import jakarta.validation.constraints.NotNull;

/** Which notification the dev-only test endpoint should send. */
public record PushTestDraftDto(@NotNull NotificationType type) {
}
