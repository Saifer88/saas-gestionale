package com.pirris.dto.service;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * Input for creating or updating a service rate. Price in cents; duration
 * 1–1440 minutes. {@code sortOrder} is the position among the service's rates
 * (the first is the default); absent = unchanged (0 on create).
 */
public record ServiceRateDraftDto(
        @NotBlank String name,
        @PositiveOrZero long priceCents,
        @Positive @Max(1440) Integer durationMinutes,
        Integer sortOrder) {
}
