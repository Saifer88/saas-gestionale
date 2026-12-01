package com.pirris.dto.admin;

import jakarta.validation.constraints.NotBlank;

/** Payload to create ({@code timeZone} optional, default Europe/Rome) or edit a studio. */
public record AdminStudioDraftDto(
        @NotBlank String name,
        /** IANA zone id, e.g. "Europe/Rome". */
        String timeZone) {
}
