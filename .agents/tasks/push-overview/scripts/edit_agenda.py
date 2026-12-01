from edit_util import edit

edit('repository/TrainingSessionRepository.java', [
('''    /** Sessions with the given ids (one query). Empty when no id is given. */''',
 '''    /**
     * Sessions matching every given filter (each nullable = not applied), newest
     * first. {@code clientId}/{@code packageId} match any participant of the
     * session; {@code from}/{@code to} bound the start as {@code [from, to)}.
     */
    public List<TrainingSessionModel> search(UUID clientId, UUID packageId, UUID courseId,
            LocalDateTime from, LocalDateTime to, SessionStatus status) {
        StringBuilder hql = new StringBuilder("1 = 1");
        Map<String, Object> params = new HashMap<>();
        if (clientId != null) {
            hql.append(" and id in (select p.sessionId from SessionParticipantModel p"
                    + " where p.studioId = :sid and p.clientId = :clientId)");
            params.put("clientId", clientId);
        }
        if (packageId != null) {
            hql.append(" and id in (select p.sessionId from SessionParticipantModel p"
                    + " where p.studioId = :sid and p.packageId = :packageId)");
            params.put("packageId", packageId);
        }
        if (courseId != null) {
            hql.append(" and courseId = :courseId");
            params.put("courseId", courseId);
        }
        if (from != null) {
            hql.append(" and startDate >= :from");
            params.put("from", from);
        }
        if (to != null) {
            hql.append(" and startDate < :to");
            params.put("to", to);
        }
        if (status != null) {
            hql.append(" and status = :status");
            params.put("status", status);
        }
        return queryForTenant(hql.toString(), Sort.descending("startDate"), params).list();
    }

    /** Sessions with the given ids (one query). Empty when no id is given. */'''),
('import java.util.Collection;', 'import java.util.Collection;\nimport java.util.HashMap;'),
])

edit('service/AgendaService.java', [
('''    // ---- sessions ----

    /** One session with its participants; 404 when not in the studio. */''',
 '''    // ---- sessions ----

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

    /** One session with its participants; 404 when not in the studio. */'''),
('''        insertParticipants(session.id, draft.participants());
        sessionRules.checkPackageServices(session);
        sessionRules.enforceCompletion(session);
        return sessionDetail(session.id);
    }

    /**
     * Updates a session.''',
 '''        insertParticipants(session.id, draft.participants());
        sessionRules.checkPackageServices(session);
        sessionRules.enforceCompletion(session);
        snapshotPreferences(session, draft);
        return sessionDetail(session.id);
    }

    /**
     * Stores the choices of a new appointment on its first participant's client
     * (package, start time, duration, price), used to propose the next one.
     * The configured service/rate preference is not overwritten. Course
     * occurrences do not update the snapshot.
     */
    private void snapshotPreferences(TrainingSessionModel session, SessionDraftDto draft) {
        if (session.courseId != null || draft.participants() == null || draft.participants().isEmpty()) {
            return;
        }
        SessionParticipantDraftDto first = draft.participants().get(0);
        ClientModel client = requireClient(first.clientId());
        client.preferredPackageId = first.packageId();
        client.preferredTime = session.startDate.toLocalTime();
        client.preferredDurationMinutes = session.durationMinutes;
        client.preferredPriceCents = first.priceCents();
    }

    /**
     * Updates a session.'''),
(''' * check on expiry and credits (400, {@link SessionService}). The client
 * preference snapshot is deferred.</p>''',
 ''' * check on expiry and credits (400, {@link SessionService}). Creating a
 * standalone session stores the first participant's choices on the client
 * (preference snapshot).</p>'''),
])

edit('resource/AgendaResource.java', [
('''    @GET
    @Path("/sessions/{id}")''',
 '''    /**
     * Sessions with participants, newest first; every filter optional and
     * combined with AND. {@code clientId}/{@code packageId} match any
     * participant; {@code from}/{@code to} are inclusive days on the session
     * start; an unknown {@code status} is 400.
     */
    @GET
    @Path("/sessions")
    List<SessionDetailDto> listSessions(@RestQuery("clientId") UUID clientId,
            @RestQuery("packageId") UUID packageId,
            @RestQuery("courseId") UUID courseId,
            @RestQuery("from") LocalDate from,
            @RestQuery("to") LocalDate to,
            @RestQuery("status") String status);

    @GET
    @Path("/sessions/{id}")'''),
("optional ISO date inside the range; defaults to the server date", "optional ISO date inside the range; defaults to today (studio time zone)"),
("optional ISO date; defaults to the server date", "optional ISO date; defaults to today (studio time zone)"),
])

edit('resource/impl/AgendaResourceImpl.java', [
('''    @Inject
    SessionService sessionService;
''', '''    @Inject
    SessionService sessionService;

    @Inject
    StudioTime studioTime;
'''),
("reference != null ? reference : LocalDate.now()", "reference != null ? reference : studioTime.today()"),
("date != null ? date : LocalDate.now()", "date != null ? date : studioTime.today()"),
('''    // ---- sessions ----
''', '''    // ---- sessions ----

    @Override
    public List<SessionDetailDto> listSessions(UUID clientId, UUID packageId, UUID courseId,
            LocalDate from, LocalDate to, String status) {
        SessionStatus parsed = null;
        if (status != null && !status.isBlank()) {
            try {
                parsed = SessionStatus.fromJson(status);
            } catch (IllegalArgumentException e) {
                throw new BusinessRuleException("Parametri non validi.");
            }
        }
        return agendaService.listSessions(clientId, packageId, courseId, from, to, parsed);
    }
'''),
("import com.pirris.service.SessionService;", "import com.pirris.service.SessionService;\nimport com.pirris.service.StudioTime;\nimport com.pirris.model.enums.SessionStatus;\nimport com.pirris.resource.error.BusinessRuleException;"),
])
print("agenda ok")
