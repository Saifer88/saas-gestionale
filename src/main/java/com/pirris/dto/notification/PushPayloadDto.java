package com.pirris.dto.notification;

import com.pirris.model.enums.NotificationType;

/**
 * The JSON carried by a push message. Generic texts only: no client names or
 * other personal data. {@code url} is a same-origin path (the service worker
 * ignores anything else); {@code tag} lets a newer push replace the previous one.
 */
public record PushPayloadDto(
        NotificationType type,
        String title,
        String body,
        String url,
        String tag) {
}
