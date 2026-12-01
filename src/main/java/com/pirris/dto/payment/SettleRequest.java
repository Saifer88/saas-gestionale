package com.pirris.dto.payment;

import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

/** Participant rows (single lessons) of one client to mark as paid. */
public record SettleRequest(
        @NotEmpty List<@NotNull UUID> participantIds) {
}
