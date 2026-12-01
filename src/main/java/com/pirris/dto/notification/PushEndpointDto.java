package com.pirris.dto.notification;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Identifies a subscription by its endpoint (unsubscribe request, subscribe response). */
public record PushEndpointDto(@NotBlank @Size(max = 2048) String endpoint) {
}
