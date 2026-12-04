package com.pirris.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import com.pirris.dto.course.CourseDetailDto;
import com.pirris.dto.course.CourseDraftDto;
import com.pirris.dto.course.CourseEnrollmentDraftDto;
import com.pirris.dto.course.CourseOccurrencesDto;
import com.pirris.dto.course.CourseParticipantDto;
import com.pirris.dto.course.CourseSummaryDto;
import com.pirris.dto.course.OccurrenceGenerationDraftDto;
import com.pirris.dto.course.OccurrenceSkipReason;
import com.pirris.mapper.CourseMapper;
import com.pirris.model.ClientModel;
import com.pirris.model.CourseModel;
import com.pirris.model.CourseParticipantModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.CourseParticipantRepository;
import com.pirris.repository.CourseRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Business logic for the Corsi view: group course templates and enrollments.
 * A course is only the weekly recurrence template; its concrete occurrences are
 * {@code training_session} rows with {@code course_id}, generated on request
 * ({@link #generateOccurrences}) as PLANNED sessions whose participants are the
 * active enrollments. Deactivating a course cancels its future PLANNED
 * occurrences; template changes leave existing occurrences untouched.
 * All data access goes through tenant-aware repositories; every referenced id
 * (service, client, package) is resolved in the current studio first.
 * Courses and enrollments are deactivated, never physically deleted.
 */
@ApplicationScoped
public class CourseService {

    @Inject
    CourseRepository courses;

    @Inject
    CourseParticipantRepository participants;

    @Inject
    TrainingServiceRepository services;

    @Inject
    ClientRepository clients;

    @Inject
    LessonPackageRepository packages;

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    SessionParticipantRepository sessionParticipants;

    @Inject
    SchedulingService scheduling;

    @Inject
    CourseMapper mapper;

    /** Courses of the studio by weekday and time with their active enrollments; inactive ones only on request. */
    public List<CourseSummaryDto> list(boolean includeInactive) {
        List<CourseModel> found = courses.list(includeInactive);
        Map<UUID, Long> counts = participants.listActiveByCourses(found.stream().map(c -> c.id).toList()).stream()
                .collect(Collectors.groupingBy(p -> p.courseId, Collectors.counting()));
        return found.stream()
                .map(c -> mapper.toSummary(c, counts.getOrDefault(c.id, 0L).intValue()))
                .toList();
    }

    /** One course with its active enrollments; 404 when not in the studio. */
    public CourseDetailDto detail(UUID id) {
        CourseModel course = requireCourse(id);
        return mapper.toDetail(course, mapper.toParticipantDtos(participants.listActiveByCourse(course.id)));
    }

    /** Creates a course template from the draft; a referenced service must be in the studio. */
    @Transactional
    public CourseDetailDto create(CourseDraftDto draft) {
        if (draft.serviceId() != null) {
            ServiceCatalogService.requireOrdinaryService(requireService(draft.serviceId()));
        }
        CourseModel course = new CourseModel();
        mapper.applyDraft(course, draft);
        courses.persistForTenant(course);
        return mapper.toDetail(course, List.of());
    }

    /**
     * Updates a course template from the draft; returns it with its active
     * enrollments. A capacity below the current active enrollments answers 400,
     * and so does a service change while an active enrollment carries a package
     * of another service.
     */
    @Transactional
    public CourseDetailDto update(UUID id, CourseDraftDto draft) {
        CourseModel course = courses.findByIdForTenantForUpdate(id)
                .orElseThrow(() -> NotFoundException.of("Course", id));
        if (draft.serviceId() != null && !draft.serviceId().equals(course.serviceId)) {
            ServiceCatalogService.requireOrdinaryService(requireService(draft.serviceId()));
        }
        if (draft.maxCapacity() != null
                && draft.maxCapacity() < participants.countActiveByCourse(course.id)) {
            throw new BusinessRuleException("La capienza è inferiore agli iscritti attivi.");
        }
        List<CourseParticipantModel> enrolled = participants.listActiveByCourse(course.id);
        if (!Objects.equals(draft.serviceId(), course.serviceId)) {
            for (CourseParticipantModel enrollment : enrolled) {
                if (enrollment.packageId != null) {
                    PackageService.checkServiceMatch(requirePackage(enrollment.packageId), draft.serviceId());
                }
            }
        }
        mapper.applyDraft(course, draft);
        return mapper.toDetail(course, mapper.toParticipantDtos(enrolled));
    }

    /**
     * Deactivates a course (soft, {@code active = false}) and cancels its PLANNED
     * occurrences starting after now. Past and non-PLANNED occurrences are kept.
     */
    @Transactional
    public void deactivate(UUID id) {
        CourseModel course = requireCourse(id);
        course.active = false;
        sessions.listByCourseStatusStartingAfter(course.id, SessionStatus.PLANNED, LocalDateTime.now())
                .forEach(session -> session.status = SessionStatus.CANCELLED);
    }

    /** Reactivates a course; cancelled occurrences are not recreated. */
    @Transactional
    public void activate(UUID id) {
        requireCourse(id).active = true;
    }

    /**
     * Enrolls a client in a course. Course, client and package (required:
     * course attendees always use a package) must be in the studio (404) and the
     * package must belong to the client and be of the course service (400; a
     * course without a service cannot take enrollments); a full
     * course answers 400 and an already active enrollment 409. A previous
     * (unenrolled) enrollment of the same client is reactivated and refreshed
     * from the draft. {@code joinedOn} defaults to now. The course row is locked
     * so concurrent enrollments cannot exceed the capacity.
     */
    @Transactional
    public CourseParticipantDto enroll(UUID courseId, CourseEnrollmentDraftDto draft) {
        CourseModel course = courses.findByIdForTenantForUpdate(courseId)
                .orElseThrow(() -> NotFoundException.of("Course", courseId));
        ClientModel client = requireClient(draft.clientId());
        LessonPackageModel lessonPackage = requirePackage(draft.packageId());
        if (!lessonPackage.clientId.equals(client.id)) {
            throw new BusinessRuleException("Il pacchetto non appartiene al cliente.");
        }
        PackageService.checkServiceMatch(lessonPackage, course.serviceId);
        CourseParticipantModel participant = participants.findByCourseAndClient(course.id, client.id)
                .orElse(null);
        if (participant != null && participant.active) {
            throw BusinessRuleException.conflict("Il cliente è già iscritto al corso.");
        }
        if (participants.countActiveByCourse(course.id) >= course.maxCapacity) {
            throw new BusinessRuleException("Corso al completo.");
        }
        boolean isNew = participant == null;
        if (isNew) {
            participant = new CourseParticipantModel();
            participant.courseId = course.id;
            participant.clientId = client.id;
        }
        mapper.applyEnrollmentDraft(participant, draft);
        participant.active = true;
        participant.joinedOn = draft.joinedOn() != null ? draft.joinedOn() : LocalDateTime.now();
        if (isNew) {
            participants.persistForTenant(participant);
        }
        addToFutureOccurrences(course.id, client.id, lessonPackage);
        return mapper.toParticipantDto(participant);
    }

    /**
     * Adds a new enrollment to the course's PLANNED occurrences starting after
     * now where its package is not expired (price 0, its package), skipping
     * occurrences the client already attends.
     */
    private void addToFutureOccurrences(UUID courseId, UUID clientId, LessonPackageModel lessonPackage) {
        List<TrainingSessionModel> future = sessions.listByCourseStatusStartingAfter(courseId,
                SessionStatus.PLANNED, LocalDateTime.now());
        Set<UUID> attended = sessionParticipants.listBySessions(future.stream().map(s -> s.id).toList()).stream()
                .filter(p -> p.clientId.equals(clientId))
                .map(p -> p.sessionId)
                .collect(Collectors.toSet());
        for (TrainingSessionModel session : future) {
            if (attended.contains(session.id) || PackageService.isExpired(lessonPackage, session.startDate)) {
                continue;
            }
            SessionParticipantModel row = new SessionParticipantModel();
            row.sessionId = session.id;
            row.clientId = clientId;
            row.packageId = lessonPackage.id;
            row.priceCents = 0;
            sessionParticipants.persistForTenant(row);
        }
    }

    /**
     * Generates the occurrences of an active course for every date in
     * {@code [from, to]} (inclusive, at most 26 weeks) on the course weekday, at
     * the template start time. Each one is a PLANNED session with the template
     * duration and service, whose participants are the active enrollments (their
     * package as is, price 0; an enrollment whose package is expired at the
     * occurrence is left out). Idempotent: a date where a session of the course
     * already starts (any status) is skipped as {@code ALREADY_EXISTS}; a date
     * overlapping a PLANNED session or an unavailability block is skipped as
     * {@code OVERLAP} / {@code UNAVAILABLE}. 404 for an unknown course, 400 for an
     * invalid range or an inactive course.
     */
    @Transactional
    public CourseOccurrencesDto generateOccurrences(UUID courseId, OccurrenceGenerationDraftDto draft) {
        CourseModel course = courses.findByIdForTenantForUpdate(courseId)
                .orElseThrow(() -> NotFoundException.of("Course", courseId));
        LocalDate from = draft.from();
        LocalDate to = draft.to();
        if (to.isBefore(from)) {
            throw new BusinessRuleException("La fine deve essere successiva all'inizio.");
        }
        if (to.isAfter(from.plusWeeks(26))) {
            throw new BusinessRuleException("Intervallo massimo 26 settimane.");
        }
        if (!course.active) {
            throw new BusinessRuleException("Il corso non è attivo.");
        }
        Set<LocalDateTime> existing = sessions
                .listByCourseStartingBetween(course.id, from.atStartOfDay(), to.plusDays(1).atStartOfDay())
                .stream()
                .map(session -> session.startDate)
                .collect(Collectors.toSet());
        List<CourseParticipantModel> enrolled = participants.listActiveByCourse(course.id);
        Map<UUID, LessonPackageModel> packageById = new HashMap<>();
        for (CourseParticipantModel enrollment : enrolled) {
            if (enrollment.packageId != null) {
                packages.findByIdForTenant(enrollment.packageId).ifPresent(p -> packageById.put(p.id, p));
            }
        }
        List<CourseOccurrencesDto.Created> created = new ArrayList<>();
        List<CourseOccurrencesDto.Skipped> skipped = new ArrayList<>();
        for (LocalDate date = from; !date.isAfter(to); date = date.plusDays(1)) {
            if (date.getDayOfWeek().getValue() != course.weekday) {
                continue;
            }
            LocalDateTime start = date.atTime(course.startTime);
            if (existing.contains(start)) {
                skipped.add(new CourseOccurrencesDto.Skipped(start, OccurrenceSkipReason.ALREADY_EXISTS));
                continue;
            }
            Optional<SchedulingService.Conflict> conflict = scheduling.findConflict(start,
                    course.durationMinutes, null);
            if (conflict.isPresent()) {
                skipped.add(new CourseOccurrencesDto.Skipped(start,
                        conflict.get() == SchedulingService.Conflict.OVERLAP
                                ? OccurrenceSkipReason.OVERLAP
                                : OccurrenceSkipReason.UNAVAILABLE));
                continue;
            }
            TrainingSessionModel session = new TrainingSessionModel();
            session.startDate = start;
            session.durationMinutes = course.durationMinutes;
            session.serviceId = course.serviceId;
            session.courseId = course.id;
            session.notes = "";
            session.status = SessionStatus.PLANNED;
            sessions.persistForTenant(session);
            for (CourseParticipantModel enrollment : enrolled) {
                LessonPackageModel enrollmentPackage = enrollment.packageId == null
                        ? null
                        : packageById.get(enrollment.packageId);
                if (enrollmentPackage != null && PackageService.isExpired(enrollmentPackage, start)) {
                    continue; // the completion would fail: leave this client out of the occurrence
                }
                SessionParticipantModel participant = new SessionParticipantModel();
                participant.sessionId = session.id;
                participant.clientId = enrollment.clientId;
                participant.packageId = enrollment.packageId;
                participant.priceCents = 0;
                sessionParticipants.persistForTenant(participant);
            }
            created.add(new CourseOccurrencesDto.Created(session.id, start));
        }
        return new CourseOccurrencesDto(course.id, created, skipped);
    }

    /**
     * Unenrolls a participant of the course (soft, {@code active = false}) and
     * removes the client from the course's PLANNED occurrences starting after now.
     */
    @Transactional
    public void unenroll(UUID courseId, UUID participantId) {
        requireCourse(courseId);
        CourseParticipantModel enrollment = participants.findByIdForTenant(participantId)
                .filter(participant -> participant.courseId.equals(courseId))
                .orElseThrow(() -> NotFoundException.of("CourseParticipant", participantId));
        enrollment.active = false;
        List<UUID> future = sessions.listByCourseStatusStartingAfter(courseId, SessionStatus.PLANNED,
                LocalDateTime.now()).stream().map(s -> s.id).toList();
        sessionParticipants.deleteByClientInSessions(enrollment.clientId, future);
    }

    private CourseModel requireCourse(UUID id) {
        return courses.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Course", id));
    }

    private TrainingServiceModel requireService(UUID id) {
        return services.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("TrainingService", id));
    }

    private ClientModel requireClient(UUID id) {
        return clients.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Client", id));
    }

    private LessonPackageModel requirePackage(UUID id) {
        return packages.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("LessonPackage", id));
    }
}
