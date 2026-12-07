package com.pirris.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

import com.pirris.dto.agenda.RescheduleDraftDto;
import com.pirris.dto.agenda.SessionDetailDto;
import com.pirris.mapper.AgendaMapper;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.PackageKind;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Session lifecycle rules: allowed status transitions, the completion check
 * and the dedicated complete/reschedule operations.
 *
 * <p>Transitions: same status → same status is always allowed;
 * PROVISIONAL ↔ PLANNED; PROVISIONAL/PLANNED → COMPLETED/CANCELLED/NO_SHOW;
 * COMPLETED/CANCELLED/NO_SHOW → PLANNED (reopen). Anything else is rejected
 * (400). Effects of a completion (credits consumed, charges) are derived, so
 * reopening a session removes them by itself.</p>
 *
 * <p>Completion check: a COMPLETED session must not carry a package expired at
 * the session start, and a LESSONS package must keep enough credits for this
 * session's participants (400 naming the participant's client). TIME packages
 * are checked for expiry only. Every package must also match the session
 * service ({@link #checkPackageServices}).</p>
 */
@ApplicationScoped
public class SessionService {

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    SessionParticipantRepository participants;

    @Inject
    TrainingServiceRepository services;

    @Inject
    LessonPackageRepository packages;

    @Inject
    PackageService packageService;

    @Inject
    SchedulingService scheduling;

    @Inject
    AgendaMapper mapper;

    /** Rejects (400) a status change outside the allowed transition table. */
    public static void checkTransition(SessionStatus from, SessionStatus to) {
        if (from == to) {
            return;
        }
        boolean allowed = switch (from) {
            // PROVISIONAL <-> PLANNED, and either one to COMPLETED/CANCELLED/NO_SHOW
            case PROVISIONAL, PLANNED -> true;
            // reopen only
            case COMPLETED, CANCELLED, NO_SHOW -> to == SessionStatus.PLANNED;
        };
        if (!allowed) {
            throw new BusinessRuleException("Transizione di stato non consentita: " + from + " → " + to + ".");
        }
    }

    /**
     * Completion check for a COMPLETED session (no-op for any other status):
     * every package used by its participants must not be expired at the
     * session start and, for LESSONS packages, the credits used by other
     * completed sessions plus this session's participants must not exceed the
     * capacity. Packages are locked in id order while checking.
     */
    public void enforceCompletion(TrainingSessionModel session) {
        if (session.status != SessionStatus.COMPLETED) {
            return;
        }
        checkPackageServices(session);
        Map<UUID, List<SessionParticipantModel>> byPackage = new TreeMap<>();
        for (SessionParticipantModel participant : participants.listBySession(session.id)) {
            if (participant.packageId != null) {
                byPackage.computeIfAbsent(participant.packageId, k -> new ArrayList<>()).add(participant);
            }
        }
        for (Map.Entry<UUID, List<SessionParticipantModel>> entry : byPackage.entrySet()) {
            UUID packageId = entry.getKey();
            UUID clientId = entry.getValue().get(0).clientId;
            LessonPackageModel lessonPackage = packages.findByIdForTenantForUpdate(packageId)
                    .orElseThrow(() -> NotFoundException.of("LessonPackage", packageId));
            if (PackageService.isExpired(lessonPackage, session.startDate)) {
                throw new BusinessRuleException("Il pacchetto del partecipante " + clientId + " è scaduto.");
            }
            if (lessonPackage.kind == PackageKind.LESSONS) {
                int used = packageService.usedCredits(Set.of(packageId), session.id).getOrDefault(packageId, 0);
                if (used + entry.getValue().size() > lessonPackage.capacity) {
                    throw new BusinessRuleException(
                            "Il pacchetto del partecipante " + clientId + " non ha crediti residui.");
                }
            }
        }
    }

    /**
     * Marks a session COMPLETED and optionally sets direct payments in the same
     * transaction. Repeating the same request has no further effect. 404 when not in the
     * studio; 400 when the transition or the completion check fails.
     */
    @Transactional
    public SessionDetailDto complete(UUID id, Boolean paid) {
        TrainingSessionModel session = requireSession(id);
        if (session.status != SessionStatus.COMPLETED) {
            checkTransition(session.status, SessionStatus.COMPLETED);
            session.status = SessionStatus.COMPLETED;
            enforceCompletion(session);
        }
        var bookings = participants.listBySession(session.id);
        if (paid != null) {
            for (var booking : bookings) {
                if (booking.packageId == null) {
                    booking.paid = paid;
                }
            }
        }
        return mapper.toSessionDetail(session, mapper.toParticipantDtos(bookings));
    }

    /**
     * Moves a PLANNED or PROVISIONAL session (400 otherwise) to a new start and,
     * when given, a new duration. A PLANNED session must land on a free slot
     * (409). 404 when not in the studio.
     */
    @Transactional
    public SessionDetailDto reschedule(UUID id, RescheduleDraftDto draft) {
        TrainingSessionModel session = requireSession(id);
        if (session.status != SessionStatus.PLANNED && session.status != SessionStatus.PROVISIONAL) {
            throw new BusinessRuleException("Solo una sessione pianificata o provvisoria può essere spostata.");
        }
        session.startDate = draft.startDate();
        if (draft.durationMinutes() != null) {
            session.durationMinutes = draft.durationMinutes();
        }
        checkParticipantsBookable(session);
        scheduling.checkPlannedSlot(session);
        return detail(session);
    }

    /**
     * Re-checks the booking-time expiry rule (D3) on the session's current
     * participants against its (new) start: 400 naming the participant when a
     * package is expired at that start. Used when a session moves without its
     * participant list being resent.
     */
    public void checkParticipantsBookable(TrainingSessionModel session) {
        for (SessionParticipantModel participant : participants.listBySession(session.id)) {
            if (participant.packageId == null) {
                continue;
            }
            LessonPackageModel lessonPackage = packages.findByIdForTenant(participant.packageId)
                    .orElseThrow(() -> NotFoundException.of("LessonPackage", participant.packageId));
            if (PackageService.isExpired(lessonPackage, session.startDate)) {
                throw new BusinessRuleException(
                        "Il pacchetto del partecipante " + participant.clientId + " è scaduto.");
            }
        }
    }

    /**
     * Rejects (400) the session when any of its current participants carries a
     * package of a service other than the session's (a session without a
     * service cannot use packages). Called after every write that can change the
     * session service or its participants.
     */
    public void checkPackageServices(TrainingSessionModel session) {
        var bookings = participants.listBySession(session.id);
        boolean importOnly = session.serviceId != null && services.findByIdForTenant(session.serviceId)
                .orElseThrow(() -> NotFoundException.of("TrainingService", session.serviceId)).importedPackagesOnly;
        if (importOnly && bookings.stream().noneMatch(p -> p.packageId != null)) {
            throw new BusinessRuleException("Servizio di sistema riservato ai pacchetti importati.");
        }
        for (SessionParticipantModel participant : bookings) {
            if (participant.packageId == null) {
                continue;
            }
            LessonPackageModel lessonPackage = packages.findByIdForTenant(participant.packageId)
                    .orElseThrow(() -> NotFoundException.of("LessonPackage", participant.packageId));
            PackageService.checkServiceMatch(lessonPackage, session.serviceId);
            if (importOnly && lessonPackage.kind == PackageKind.LESSONS &&
                    (session.status == SessionStatus.PLANNED || session.status == SessionStatus.PROVISIONAL) &&
                    packageService.usedCredits(Set.of(lessonPackage.id), session.id).getOrDefault(lessonPackage.id, 0)
                            >= lessonPackage.capacity) {
                throw new BusinessRuleException("Il pacchetto importato non ha crediti residui.");
            }
        }
    }

    private SessionDetailDto detail(TrainingSessionModel session) {
        return mapper.toSessionDetail(session, mapper.toParticipantDtos(participants.listBySession(session.id)));
    }

    private TrainingSessionModel requireSession(UUID id) {
        return sessions.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("TrainingSession", id));
    }
}
