package com.pirris.dto.notification;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** A browser Web Push subscription ({@code PushSubscription.toJSON()} plus the user agent). */
public record PushSubscriptionDraftDto(
        @NotBlank @Size(max = 2048) @Pattern(regexp = "^https://.+", message = "must be an https URL") String endpoint,
        @NotNull @Valid Keys keys,
        @Size(max = 512) String userAgent) {

    public record Keys(
            @NotBlank @Size(max = 255) String p256dh,
            @NotBlank @Size(max = 255) String auth) {
    }
}
