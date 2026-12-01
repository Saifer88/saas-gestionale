from edit_util import edit

edit('dto/course/CourseSummaryDto.java', [
('''        UUID serviceId,
        boolean active) {''', '''        UUID serviceId,
        boolean active,
        int enrolledCount) {'''),
('/** One row of the Corsi list: the weekly recurrence template of a course. */',
 '/** One row of the Corsi list: the weekly recurrence template of a course and its active enrollments count. */'),
])

edit('mapper/CourseMapper.java', [
('''    CourseSummaryDto toSummary(CourseModel course);''', '''    CourseSummaryDto toSummary(CourseModel course, int enrolledCount);'''),
('''    List<CourseSummaryDto> toSummaries(List<CourseModel> courses);''', ''''''),
])

edit('repository/CourseParticipantRepository.java', [
('''    /** Enrollments (active or not) paying with the package. */''', '''    /** Active enrollments of the given courses (one query). Empty when no course id is given. */
    public List<CourseParticipantModel> listActiveByCourses(java.util.Collection<UUID> courseIds) {
        if (courseIds == null || courseIds.isEmpty()) {
            return List.of();
        }
        return queryForTenant("courseId in :ids and active = true", null, Map.of("ids", courseIds)).list();
    }

    /** Enrollments (active or not) paying with the package. */'''),
])

edit('repository/SessionParticipantRepository.java', [
('''    /** Number of participants (any session status) paying with the package. */''', '''    /** Deletes the participant rows of one client in the given sessions; returns the rows removed. */
    public long deleteByClientInSessions(UUID clientId, Collection<UUID> sessionIds) {
        if (sessionIds == null || sessionIds.isEmpty()) {
            return 0;
        }
        return delete("studioId = :sid and clientId = :clientId and sessionId in :ids",
                Map.of("sid", tenant.currentStudioId(), "clientId", clientId, "ids", sessionIds));
    }

    /** Number of participants (any session status) paying with the package. */'''),
])

edit('service/CourseService.java', [
('''    /** Courses of the studio by weekday and time; inactive ones only on request. */
    public List<CourseSummaryDto> list(boolean includeInactive) {
        return mapper.toSummaries(courses.list(includeInactive));
    }''', '''    /** Courses of the studio by weekday and time with their active enrollments; inactive ones only on request. */
    public List<CourseSummaryDto> list(boolean includeInactive) {
        List<CourseModel> found = courses.list(includeInactive);
        Map<UUID, Long> counts = participants.listActiveByCourses(found.stream().map(c -> c.id).toList()).stream()
                .collect(Collectors.groupingBy(p -> p.courseId, Collectors.counting()));
        return found.stream()
                .map(c -> mapper.toSummary(c, counts.getOrDefault(c.id, 0L).intValue()))
                .toList();
    }'''),
('''        mapper.applyEnrollmentDraft(participant, draft);
        participant.active = true;
        participant.joinedOn = draft.joinedOn() != null ? draft.joinedOn() : LocalDateTime.now();
        if (isNew) {
            participants.persistForTenant(participant);
        }
        return mapper.toParticipantDto(participant);
    }''', '''        mapper.applyEnrollmentDraft(participant, draft);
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
    }'''),
('''        List<CourseParticipantModel> enrolled = participants.listActiveByCourse(course.id);
        List<CourseOccurrencesDto.Created> created = new ArrayList<>();''', '''        List<CourseParticipantModel> enrolled = participants.listActiveByCourse(course.id);
        Map<UUID, LessonPackageModel> packageById = new HashMap<>();
        for (CourseParticipantModel enrollment : enrolled) {
            if (enrollment.packageId != null) {
                packages.findByIdForTenant(enrollment.packageId).ifPresent(p -> packageById.put(p.id, p));
            }
        }
        List<CourseOccurrencesDto.Created> created = new ArrayList<>();'''),
('''            for (CourseParticipantModel enrollment : enrolled) {
                SessionParticipantModel participant = new SessionParticipantModel();''', '''            for (CourseParticipantModel enrollment : enrolled) {
                LessonPackageModel enrollmentPackage = enrollment.packageId == null
                        ? null
                        : packageById.get(enrollment.packageId);
                if (enrollmentPackage != null && PackageService.isExpired(enrollmentPackage, start)) {
                    continue; // the completion would fail: leave this client out of the occurrence
                }
                SessionParticipantModel participant = new SessionParticipantModel();'''),
('''    /** Unenrolls a participant of the course (soft, {@code active = false}). */
    @Transactional
    public void unenroll(UUID courseId, UUID participantId) {
        requireCourse(courseId);
        participants.findByIdForTenant(participantId)
                .filter(participant -> participant.courseId.equals(courseId))
                .orElseThrow(() -> NotFoundException.of("CourseParticipant", participantId))
                .active = false;
    }''', '''    /**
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
    }'''),
(''' * duration and service, whose participants are the active enrollments (their
     * package as is, price 0).''', ''' * duration and service, whose participants are the active enrollments (their
     * package as is, price 0; an enrollment whose package is expired at the
     * occurrence is left out).'''),
])
print("courses ok")
