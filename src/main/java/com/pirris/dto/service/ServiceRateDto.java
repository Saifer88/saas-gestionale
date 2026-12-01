package com.pirris.dto.service;

import java.util.UUID;

/** One rate (price/duration) of a training service. Price in cents; rates are listed by {@code sortOrder}, then price. */
public record ServiceRateDto(
        UUID id,
        UUID serviceId,
        String name,
        long priceCents,
        int durationMinutes,
        int sortOrder,
        boolean archived) {
}
