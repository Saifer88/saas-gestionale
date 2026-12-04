package com.pirris.dto.lessonpackage;

import java.time.LocalDateTime;

import com.pirris.model.enums.PaymentMethod;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * Input for editing a package. Client, kind and service are immutable.
 * {@code purchasedOn}/{@code capacity} absent = unchanged; {@code expiresOn}
 * absent/null clears the expiry (a TIME package requires one). Price in cents.
 */
public record PackageUpdateDraftDto(
        LocalDateTime purchasedOn,
        @PositiveOrZero long priceCents,
        Boolean paid,
        @Positive Integer capacity,
        LocalDateTime expiresOn,
        String notes,
        @NotNull PaymentMethod paymentMethod,
        boolean black) {
}
