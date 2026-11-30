package com.pirris.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.eclipse.microprofile.config.inject.ConfigProperty;

import com.pirris.dto.agenda.FreeSlotDto;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.UnavailabilityModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.repository.UnavailabilityRepository;
import com.pirris.resource.error.BusinessRuleException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Slot rules of the agenda. Only PLANNED sessions occupy the trainer's time:
 * a PLANNED session must not overlap another PLANNED session or an
 * unavailability block. PROVISIONAL, COMPLETED, CANCELLED and NO_SHOW sessions
 * neither block nor are checked. Intervals are half-open {@code [start, end)},
 * so back-to-back sessions do not conflict.
 *
 * <p>Candidate sessions are searched from one day before the requested start,
 * which assumes sessions shorter than 24 hours.</p>
 */
@ApplicationScoped
public class SchedulingService {

    /** Why a time range is not available. */
    public enum Conflict {
        OVERLAP, UNAVAILABLE
    }

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    UnavailabilityRepository unavailabilities;

    @ConfigProperty(name = "gestionale.agenda.day-start", defaultValue = "07:00")
    LocalTime dayStart;

    @ConfigProperty(name = "gestionale.agenda.day-end", defaultValue = "21:00")
    LocalTime dayEnd;

    @ConfigProperty(name = "gestionale.agenda.slot-step-minutes", defaultValue = "30")
    int slotStepMinutes;

    /**
     * First conflict of {@code [start, start + duration)} with the studio's
     * PLANNED sessions (other than {@code excludeSessionId}, nullable) or
     * unavailability blocks; empty when the range is free.
     */
    public Optional<Conflict> findConflict(LocalDateTime start, int durationMinutes, UUID excludeSessionId) {
        LocalDateTime end = start.plusMinutes(durationMinutes);
        List<TrainingSessionModel> planned =
                sessions.listByStatusStartingBetween(SessionStatus.PLANNED, start.minusDays(1), end);
        List<UnavailabilityModel> blocks = unavailabilities.listOverlapping(start, end);
        return conflictIn(start, end, excludeSessionId, planned, blocks);
    }

    /**
     * Rejects (409) a PLANNED session that overlaps another PLANNED session or
     * an unavailability block; the session itself is excluded. No-op for any
     * other status.
     */
    public void checkPlannedSlot(TrainingSessionModel session) {
        if (session.status != SessionStatus.PLANNED) {
            return;
        }
        findConflict(session.startDate, session.durationMinutes, session.id).ifPresent(conflict -> {
            throw switch (conflict) {
                case OVERLAP -> BusinessRuleException.conflict("Sovrapposizione con un'altra sessione pianificata.");
                case UNAVAILABLE -> BusinessRuleException.conflict("Il trainer non è disponibile in questo orario.");
            };
        });
    }

    /**
     * Free slots of {@code durationMinutes} on {@code date} inside the
     * configured working hours, one candidate every {@code slot-step-minutes}
     * from the day start; the last slot ends no later than the day end.
     */
    public List<FreeSlotDto> freeSlots(LocalDate date, int durationMinutes) {
        if (durationMinutes <= 0) {
            throw new BusinessRuleException("La durata deve essere positiva.");
        }
        LocalDateTime open = date.atTime(dayStart);
        LocalDateTime close = date.atTime(dayEnd);
        List<TrainingSessionModel> planned =
                sessions.listByStatusStartingBetween(SessionStatus.PLANNED, open.minusDays(1), close);
        List<UnavailabilityModel> blocks = unavailabilities.listOverlapping(open, close);
        List<FreeSlotDto> free = new ArrayList<>();
        for (LocalDateTime t = open; !t.plusMinutes(durationMinutes).isAfter(close);
                t = t.plusMinutes(slotStepMinutes)) {
            LocalDateTime end = t.plusMinutes(durationMinutes);
            if (conflictIn(t, end, null, planned, blocks).isEmpty()) {
                free.add(new FreeSlotDto(t, end));
            }
        }
        return free;
    }

    private static Optional<Conflict> conflictIn(LocalDateTime start, LocalDateTime end, UUID excludeSessionId,
            List<TrainingSessionModel> planned, List<UnavailabilityModel> blocks) {
        for (TrainingSessionModel other : planned) {
            if (!other.id.equals(excludeSessionId)
                    && other.startDate.isBefore(end)
                    && other.startDate.plusMinutes(other.durationMinutes).isAfter(start)) {
                return Optional.of(Conflict.OVERLAP);
            }
        }
        for (UnavailabilityModel block : blocks) {
            if (block.startDate.isBefore(end) && block.endDate.isAfter(start)) {
                return Optional.of(Conflict.UNAVAILABLE);
            }
        }
        return Optional.empty();
    }
}
