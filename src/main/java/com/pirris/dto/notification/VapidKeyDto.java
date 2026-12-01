package com.pirris.dto.notification;

/** Public VAPID key (base64url) and whether {@code POST /api/push/test} is available. */
public record VapidKeyDto(String publicKey, boolean testEnabled) {
}
