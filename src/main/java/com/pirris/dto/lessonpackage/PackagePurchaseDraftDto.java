package com.pirris.dto.lessonpackage;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.enums.PackageKind;
import com.pirris.model.enums.PaymentMethod;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * Input for purchasing a package for a client. Price in cents;
 * {@code purchasedOn} defaults to now when absent. {@code serviceId} is the
 * training service the package pays for (must be in the studio and not archived).
 */
public record PackagePurchaseDraftDto(
        @NotNull UUID clientId,
        @NotNull UUID serviceId,
        LocalDateTime purchasedOn,
        @PositiveOrZero long priceCents,
        boolean paid,
        @Positive Integer capacity,
        LocalDateTime expiresOn,
        String notes,
        @NotNull PaymentMethod paymentMethod,
        LocalDateTime invoiceDate,
        boolean black,
        @NotNull PackageKind kind) {
}
