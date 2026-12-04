package com.pirris.dto.notification;

import com.pirris.model.enums.NotificationType;

/**
 * The JSON carried by a push message. Lesson-start titles include client surnames;
 * daily summaries contain no client names. {@code url} is a same-origin path (the service worker
 * ignores anything else); {@code tag} lets a newer push replace the previous one.
 */
public record PushPayloadDto(
        NotificationType type,
        String title,
        String body,
        String url,
        String tag) {
}
