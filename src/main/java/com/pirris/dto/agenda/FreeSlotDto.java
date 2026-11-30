package com.pirris.dto.agenda;

import java.time.LocalDateTime;

/** A free slot of the trainer's day, half-open {@code [start, end)}. */
public record FreeSlotDto(LocalDateTime start, LocalDateTime end) {
}
