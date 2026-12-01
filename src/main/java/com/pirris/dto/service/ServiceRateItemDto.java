package com.pirris.dto.service;

import java.util.UUID;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * One rate inside an atomic service save. {@code id} absent = new rate;
 * {@code sortOrder} absent = its position in the list.
 */
public record ServiceRateItemDto(
        UUID id,
        @NotBlank String name,
        @PositiveOrZero long priceCents,
        @Positive @Max(1440) Integer durationMinutes,
        Integer sortOrder) {
}
