package com.pirris.dto.client;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/** Attachment entries without data refer to files already stored in the same version. */
public record AnamnesisDraftDto(@NotNull @PositiveOrZero Long revision, @NotNull String anamnesis) {}
