package com.pirris.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import com.pirris.dto.agenda.CalendarSlotDto;
import com.pirris.dto.agenda.CalendarView;
import com.pirris.dto.agenda.SessionBatchDraftDto;
import com.pirris.dto.agenda.SessionDetailDto;
import com.pirris.dto.agenda.SessionDraftDto;
import com.pirris.dto.agenda.SessionParticipantDraftDto;
import com.pirris.dto.agenda.SessionParticipantDto;
import com.pirris.dto.agenda.UnavailabilityDraftDto;
import com.pirris.dto.agenda.UnavailabilityDto;
import com.pirris.mapper.AgendaMapper;
import com.pirris.model.ClientModel;
import com.pirris.model.CourseModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.UnavailabilityModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.CourseRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.repository.UnavailabilityRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Business logic for the Agenda view: the day/week/month calendar, sessions
 * with their participants and the trainer's unavailability blocks. Sessions and
 * unavailability stay separate entities, merged only into
 * {@link CalendarSlotDto} for the calendar. All data access goes through
 * tenant-aware repositories.
 *
 * <p>Writes resolve every referenced id (service, course, client, package) in
 * the current studio first (404). Sessions, participants and unavailability
 * blocks are physically deleted; deleting a session removes its participants.
 * A participant's package must not be expired at the session start (400) and
 * must be of the session's service, checked on the session's final state after
 * every session or participant write (400, {@link SessionService}). A
 * session saved as PLANNED must not overlap another PLANNED session or an
 * unavailability block (409, {@link SchedulingService}). A status change on
 * update must follow the transition table, and a session that is or becomes
 * COMPLETED (on create, update or participant writes) passes the completion
 * check on expiry and credits (400, {@link SessionService}). Creating a
 * standalone session stores the first participant's choices on the client
 * (preference snapshot).</p>
 */
@ApplicationScoped
public class AgendaService {

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    SessionParticipantRepository participants;

    @Inject
    UnavailabilityRepository unavailabilities;

    @Inject
    ClientRepository clients;

    @Inject
    TrainingServiceRepository services;

    @Inject
    CourseRepository courses;

    @Inject
    LessonPackageRepository packages;

    @Inject
    AgendaMapper mapper;

    @Inject
    PackageService packageService;

    @Inject
    SchedulingService scheduling;

    @Inject
    SessionService sessionRules;

    /**
     * Calendar blocks of the range containing {@code reference}: non-cancelled
     * sessions starting in the range plus unavailability blocks overlapping it,
     * ordered by start.
     *
     * @param view      DAY, WEEK (Monday–Sunday) or MONTH
     * @param reference any date inside the wanted range
     */
    public List<CalendarSlotDto> calendar(CalendarView view, LocalDate reference) {
        LocalDate first = switch (view) {
            case DAY -> reference;
            case WEEK -> reference.with(DayOfWeek.MONDAY);
            case MONTH -> reference.withDayOfMonth(1);
        };
        LocalDate afterLast = switch (view) {
            case DAY -> first.plusDays(1);
            case WEEK -> first.plusDays(7);
            case MONTH -> first.plusMonths(1);
        };
        LocalDateTime start = first.atStartOfDay();
        LocalDateTime end = afterLast.atStartOfDay();

        List<TrainingSessionModel> inRange = sessions.listNotCancelledBetween(start, end);
        List<UUID> sessionIds = inRange.stream().map(s -> s.id).toList();
        Map<UUID, List<SessionParticipantModel>> participantsBySession = participants.listBySessions(sessionIds)
                .stream()
                .collect(Collectors.groupingBy(p -> p.sessionId));
        List<CalendarSlotDto> slots = new ArrayList<>();
        for (TrainingSessionModel session : inRange) {
            List<SessionParticipantModel> sessionParticipants =
                    participantsBySession.getOrDefault(session.id, List.of());
            slots.add(mapper.sessionSlot(session,
                    sessionParticipants.stream().map(p -> p.clientId).toList(),
                    mapper.toParticipantDtos(sessionParticipants)));
        }
        for (UnavailabilityModel block : unavailabilities.listOverlapping(start, end)) {
            slots.add(mapper.unavailabilitySlot(block));
        }
        slots.sort(Comparator.comparing(CalendarSlotDto::start));
        return slots;
    }

    // ---- sessions ----

    /**
     * Session list for the client history, the package uses and the course
     * lessons: every filter optional and ANDed, {@code from}/{@code to}
     * inclusive days on the session start, newest first, with participants.
     */
    public List<SessionDetailDto> listSessions(UUID clientId, UUID packageId, UUID courseId,
            LocalDate from, LocalDate to, SessionStatus status) {
        List<TrainingSessionModel> found = sessions.search(clientId, packageId, courseId,
                from == null ? null : from.atStartOfDay(),
                to == null ? null : to.plusDays(1).atStartOfDay(),
                status);
        Map<UUID, List<SessionParticipantModel>> bySession = participants
                .listBySessions(found.stream().map(s -> s.id).toList()).stream()
                .collect(Collectors.groupingBy(p -> p.sessionId));
        return found.stream()
                .map(s -> mapper.toSessionDetail(s, mapper.toParticipantDtos(bySession.getOrDefault(s.id, List.of()))))
                .toList();
    }

    /** One session with its participants; 404 when not in the studio. */
    public SessionDetailDto sessionDetail(UUID id) {
        TrainingSessionModel session = requireSession(id);
        return mapper.toSessionDetail(session, mapper.toParticipantDtos(participants.listBySession(session.id)));
    }

    /**
     * Creates a session with its participants. Every referenced id (service,
     * course, each participant's client and package) must be in the studio (404)
     * and is checked before anything is persisted.
     */
    @Transactional
    public SessionDetailDto createSession(SessionDraftDto draft) {
        return persistSession(draft);
    }

    @Transactional
    public List<SessionDetailDto> createSessionBatch(SessionBatchDraftDto batch) {
        List<SessionDetailDto> created = new ArrayList<>(batch.sessions().size());
        for (int i = 0; i < batch.sessions().size(); i++) {
            SessionDraftDto draft = batch.sessions().get(i);
            try {
                if (draft.status() != SessionStatus.PLANNED) {
                    throw new BusinessRuleException("La lezione deve essere programmata.");
                }
                created.add(persistSession(draft));
            } catch (BusinessRuleException e) {
                throw new BusinessRuleException(e.status(), "SESSION_BATCH_ROW", e.getMessage(),
                        List.of(Integer.toString(i)));
            }
        }
        return created;
    }

    private SessionDetailDto persistSession(SessionDraftDto draft) {
        checkReferences(draft, null);
        TrainingSessionModel session = new TrainingSessionModel();
        mapper.applySessionDraft(session, draft);
        scheduling.checkPlannedSlot(session);
        sessions.persistForTenant(session);
        insertParticipants(session.id, draft.participants());
        sessionRules.checkPackageServices(session);
        sessionRules.enforceCompletion(session);
        snapshotPreferences(session, draft);
        return sessionDetail(session.id);
    }

    /**
     * Stores the choices of a new appointment on its first participant's client
     * (service, package, start time, duration, price), used to propose the next one.
     * The configured service/rate preference is not overwritten. Course
     * occurrences do not update the snapshot.
     */
    private void snapshotPreferences(TrainingSessionModel session, SessionDraftDto draft) {
        if (session.courseId != null || draft.participants() == null || draft.participants().isEmpty()) {
            return;
        }
        SessionParticipantDraftDto first = draft.participants().get(0);
        for (var payer : draft.participants()) {
            if (payer.packageId() == null && payer.paymentMethod() != null) {
                requireClient(payer.clientId()).preferredPaymentMethod = payer.paymentMethod();
            }
        }
        ClientModel client = requireClient(first.clientId());
        client.lastAppointmentServiceId = session.serviceId;
        client.preferredPackageId = first.packageId();
        client.preferredTime = session.startDate.toLocalTime();
        client.preferredDurationMinutes = session.durationMinutes;
        client.preferredPriceCents = first.priceCents();
    }

    /**
     * Updates a session. When the draft carries a participant list it replaces
     * the current one; a null list leaves the participants untouched.
     */
    @Transactional
    public SessionDetailDto updateSession(UUID id, SessionDraftDto draft) {
        TrainingSessionModel session = requireSession(id);
        checkReferences(draft, session);
        SessionStatus before = session.status;
        LocalDateTime startBefore = session.startDate;
        mapper.applySessionDraft(session, draft);
        SessionService.checkTransition(before, session.status);
        scheduling.checkPlannedSlot(session);
        if (draft.participants() != null) {
            participants.deleteBySession(session.id);
            insertParticipants(session.id, draft.participants());
        } else if (!session.startDate.equals(startBefore)) {
            sessionRules.checkParticipantsBookable(session);
        }
        sessionRules.checkPackageServices(session);
        sessionRules.enforceCompletion(session);
        return sessionDetail(session.id);
    }

    /** Physically deletes a session together with all its participants. */
    @Transactional
    public void deleteSession(UUID id) {
        TrainingSessionModel session = requireSession(id);
        participants.deleteBySession(session.id);
        sessions.delete(session);
    }

    /** Adds a participant to a session; client and optional package must be in the studio
     * (404) and the package must belong to that client (400). */
    @Transactional
    public SessionParticipantDto addParticipant(UUID sessionId, SessionParticipantDraftDto draft) {
        TrainingSessionModel session = requireSession(sessionId);
        checkParticipantRefs(draft, session.startDate);
        if (draft.packageId() == null && session.serviceId != null) {
            ServiceCatalogService.requireOrdinaryService(requireService(session.serviceId));
        }
        SessionParticipantModel participant = new SessionParticipantModel();
        mapper.applyParticipantDraft(participant, draft);
        participant.sessionId = session.id;
        participants.persistForTenant(participant);
        sessionRules.checkPackageServices(session);
        sessionRules.enforceCompletion(session);
        return mapper.toParticipantDto(participant);
    }

    /** Updates a participant of a session; 404 when it belongs to another session. */
    @Transactional
    public SessionParticipantDto updateParticipant(UUID sessionId, UUID participantId,
            SessionParticipantDraftDto draft) {
        TrainingSessionModel session = requireSession(sessionId);
        SessionParticipantModel participant = requireParticipant(sessionId, participantId);
        checkParticipantRefs(draft, session.startDate);
        if (draft.packageId() == null && session.serviceId != null &&
                (participant.packageId != null || !participant.clientId.equals(draft.clientId()))) {
            ServiceCatalogService.requireOrdinaryService(requireService(session.serviceId));
        }
        mapper.applyParticipantDraft(participant, draft);
        sessionRules.checkPackageServices(session);
        sessionRules.enforceCompletion(session);
        return mapper.toParticipantDto(participant);
    }

    /** Removes a participant from a session (physical delete). */
    @Transactional
    public void removeParticipant(UUID sessionId, UUID participantId) {
        TrainingSessionModel session = requireSession(sessionId);
        participants.delete(requireParticipant(sessionId, participantId));
        sessionRules.checkPackageServices(session);
    }

    // ---- unavailability ----

    /** One unavailability block; 404 when not in the studio. */
    public UnavailabilityDto unavailabilityDetail(UUID id) {
        return mapper.toUnavailabilityDto(requireUnavailability(id));
    }

    /** Creates an unavailability block; the end must follow the start (400). */
    @Transactional
    public UnavailabilityDto createUnavailability(UnavailabilityDraftDto draft) {
        checkRange(draft);
        UnavailabilityModel block = new UnavailabilityModel();
        mapper.applyUnavailabilityDraft(block, draft);
        unavailabilities.persistForTenant(block);
        return mapper.toUnavailabilityDto(block);
    }

    /** Updates an unavailability block; the end must follow the start (400). */
    @Transactional
    public UnavailabilityDto updateUnavailability(UUID id, UnavailabilityDraftDto draft) {
        UnavailabilityModel block = requireUnavailability(id);
        checkRange(draft);
        mapper.applyUnavailabilityDraft(block, draft);
        return mapper.toUnavailabilityDto(block);
    }

    /** Deletes an unavailability block (physical: the table has no archived flag). */
    @Transactional
    public void deleteUnavailability(UUID id) {
        if (!unavailabilities.deleteByIdForTenant(id)) {
            throw NotFoundException.of("Unavailability", id);
        }
    }

    private void insertParticipants(UUID sessionId, List<SessionParticipantDraftDto> drafts) {
        if (drafts == null) {
            return;
        }
        for (SessionParticipantDraftDto draft : drafts) {
            SessionParticipantModel participant = new SessionParticipantModel();
            mapper.applyParticipantDraft(participant, draft);
            participant.sessionId = sessionId;
            participants.persistForTenant(participant);
        }
    }

    private void checkReferences(SessionDraftDto draft, TrainingSessionModel existing) {
        if (draft.serviceId() != null) {
            TrainingServiceModel service = requireService(draft.serviceId());
            if (service.importedPackagesOnly) {
                var previous = existing == null ? List.<SessionParticipantModel>of() : participants.listBySession(existing.id);
                // Keep direct payers from mixed groups in the imported history, but never add new ones.
                boolean sameService = existing != null && service.id.equals(existing.serviceId);
                var allowed = previous.stream().filter(p -> sameService && p.packageId == null)
                        .map(p -> p.clientId).collect(Collectors.toSet());
                boolean invalid = draft.participants() == null
                        ? previous.stream().anyMatch(p -> p.packageId == null && !allowed.contains(p.clientId))
                        : draft.participants().stream().anyMatch(p -> p.packageId() == null && !allowed.contains(p.clientId()));
                if (invalid) {
                    ServiceCatalogService.requireOrdinaryService(service);
                }
            }
        }
        if (draft.courseId() != null) {
            requireCourse(draft.courseId());
        }
        if (draft.participants() != null) {
            draft.participants().forEach(participant -> checkParticipantRefs(participant, draft.startDate()));
        }
    }

    /** Client and package in the studio (404), package owned by the client and not expired at
     * {@code sessionStart} (400). */
    private void checkParticipantRefs(SessionParticipantDraftDto draft, LocalDateTime sessionStart) {
        requireClient(draft.clientId());
        if (draft.packageId() != null) {
            LessonPackageModel lessonPackage = requirePackage(draft.packageId());
            if (!lessonPackage.clientId.equals(draft.clientId())) {
                throw new BusinessRuleException("Il pacchetto non appartiene al cliente.");
            }
            packageService.checkBookable(lessonPackage, sessionStart);
        }
    }

    private static void checkRange(UnavailabilityDraftDto draft) {
        if (!draft.endDate().isAfter(draft.startDate())) {
            throw new BusinessRuleException("La fine deve essere successiva all'inizio.");
        }
    }

    private TrainingSessionModel requireSession(UUID id) {
        return sessions.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("TrainingSession", id));
    }

    private UnavailabilityModel requireUnavailability(UUID id) {
        return unavailabilities.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Unavailability", id));
    }

    private SessionParticipantModel requireParticipant(UUID sessionId, UUID participantId) {
        return participants.findByIdForTenant(participantId)
                .filter(participant -> participant.sessionId.equals(sessionId))
                .orElseThrow(() -> NotFoundException.of("SessionParticipant", participantId));
    }

    private ClientModel requireClient(UUID id) {
        return clients.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Client", id));
    }

    private TrainingServiceModel requireService(UUID id) {
        return services.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("TrainingService", id));
    }

    private CourseModel requireCourse(UUID id) {
        return courses.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Course", id));
    }

    private LessonPackageModel requirePackage(UUID id) {
        return packages.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("LessonPackage", id));
    }
}
