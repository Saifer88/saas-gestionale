package com.pirris.dto.agenda;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Independent planned sessions to create in a single transaction. */
public record SessionBatchDraftDto(
        @NotNull @Size(min = 1, max = 30) List<@NotNull @Valid SessionDraftDto> sessions) {
}
