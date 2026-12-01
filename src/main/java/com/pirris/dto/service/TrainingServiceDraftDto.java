package com.pirris.dto.service;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;

/**
 * Input for creating or updating a training service (duration 1–1440 minutes).
 *
 * <p>{@code rates} is optional. When present the service and its rates are
 * saved in one transaction: listed rates are created (no {@code id}) or updated
 * and restored, active rates not listed are archived; at least one rate with
 * distinct names is required. When absent the rates are left untouched (edited
 * through the rate endpoints).</p>
 */
public record TrainingServiceDraftDto(
        @NotBlank String name,
        String description,
        @Positive @Max(1440) Integer durationMinutes,
        String colorHex,
        List<@Valid ServiceRateItemDto> rates) {
}
