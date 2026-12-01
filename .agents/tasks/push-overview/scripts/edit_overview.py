from edit_util import edit

edit('dto/overview/OverviewDto.java', [
(''' *   <li>today's appointments (cancelled excluded),</li>''',
 ''' *   <li>today's and tomorrow's appointments (cancelled excluded),</li>
 *   <li>amounts still to collect per client ("Da incassare"),</li>'''),
('''        List<TodayAppointment> todayAppointments) {''',
 '''        List<TodayAppointment> todayAppointments,
        List<TodayAppointment> tomorrowAppointments,
        List<UnpaidByClient> unpaidByClient) {'''),
('''            UUID sessionId,
            LocalTime time,
            List<UUID> clientIds,
            long totalPriceCents,
            SessionStatus status) {
    }''', '''            UUID sessionId,
            LocalTime time,
            int durationMinutes,
            UUID serviceId,
            UUID courseId,
            List<UUID> clientIds,
            long totalPriceCents,
            SessionStatus status) {
    }

    /**
     * Completed single lessons not paid yet, per client (all time), largest
     * total first: {@code sessionCount} distinct sessions, {@code totalCents} their price.
     */
    public record UnpaidByClient(
            UUID clientId,
            int sessionCount,
            long totalCents) {
    }'''),
(" * Row 3: one entry per appointment today, ordered by time.",
 " * Row 3: one entry per appointment of the day (today or tomorrow), ordered by time."),
])

edit('mapper/OverviewMapper.java', [
('''    @Mapping(target = "clientIds", source = "clientIds")''',
 '''    @Mapping(target = "durationMinutes", source = "session.durationMinutes")
    @Mapping(target = "serviceId", source = "session.serviceId")
    @Mapping(target = "courseId", source = "session.courseId")
    @Mapping(target = "clientIds", source = "clientIds")'''),
("/** One of today's appointments", "/** One appointment of the day"),
])

edit('service/OverviewService.java', [
('''        List<TrainingSessionModel> today = sessions.listNotCancelledBetween(dayStart, dayStart.plusDays(1));
        Map<UUID, List<SessionParticipantModel>> bySession = participants
                .listBySessions(today.stream().map(s -> s.id).toList()).stream()
                .collect(Collectors.groupingBy(p -> p.sessionId));
        List<OverviewDto.TodayAppointment> appointments = new ArrayList<>();
        for (TrainingSessionModel session : today) {
            List<SessionParticipantModel> rows = bySession.getOrDefault(session.id, List.of());
            appointments.add(mapper.toTodayAppointment(session,
                    rows.stream().map(p -> p.clientId).toList(),
                    rows.stream().mapToLong(p -> p.priceCents).sum()));
        }
        return new OverviewDto(income, week, appointments);
    }''', '''        List<OverviewDto.TodayAppointment> today = appointmentsOf(dayStart);
        List<OverviewDto.TodayAppointment> tomorrow = appointmentsOf(dayStart.plusDays(1));
        return new OverviewDto(income, week, today, tomorrow, unpaidByClient());
    }

    /** Non-cancelled sessions of the day starting at {@code dayStart}, by time. */
    private List<OverviewDto.TodayAppointment> appointmentsOf(LocalDateTime dayStart) {
        List<TrainingSessionModel> ofDay = sessions.listNotCancelledBetween(dayStart, dayStart.plusDays(1));
        Map<UUID, List<SessionParticipantModel>> bySession = participants
                .listBySessions(ofDay.stream().map(s -> s.id).toList()).stream()
                .collect(Collectors.groupingBy(p -> p.sessionId));
        List<OverviewDto.TodayAppointment> appointments = new ArrayList<>();
        for (TrainingSessionModel session : ofDay) {
            List<SessionParticipantModel> rows = bySession.getOrDefault(session.id, List.of());
            appointments.add(mapper.toTodayAppointment(session,
                    rows.stream().map(p -> p.clientId).toList(),
                    rows.stream().mapToLong(p -> p.priceCents).sum()));
        }
        return appointments;
    }

    /**
     * Completed, unpaid single lessons grouped by client (same set as the client
     * balance), largest total first; zero-price rows (e.g. course occurrences
     * without a package) are ignored.
     */
    private List<OverviewDto.UnpaidByClient> unpaidByClient() {
        Map<UUID, List<SessionParticipantModel>> byClient = participants.listCompletedSingleLessons(null, false)
                .stream()
                .filter(p -> p.priceCents > 0)
                .collect(Collectors.groupingBy(p -> p.clientId));
        return byClient.entrySet().stream()
                .map(e -> new OverviewDto.UnpaidByClient(e.getKey(),
                        (int) e.getValue().stream().map(p -> p.sessionId).distinct().count(),
                        e.getValue().stream().mapToLong(p -> p.priceCents).sum()))
                .sorted(Comparator.comparingLong(OverviewDto.UnpaidByClient::totalCents).reversed()
                        .thenComparing(u -> u.clientId().toString()))
                .toList();
    }'''),
("import java.util.ArrayList;", "import java.util.ArrayList;\nimport java.util.Comparator;"),
(''' *   <li><b>Today</b>: non-cancelled sessions of the reference day by time, with
 *   their clients and the sum of their participants' prices.</li>''',
 ''' *   <li><b>Today / tomorrow</b>: non-cancelled sessions of the reference day and
 *   of the next day by time, with their clients and the sum of their
 *   participants' prices.</li>
 *   <li><b>Unpaid by client</b>: completed single lessons not yet paid, per
 *   client, largest total first (all time).</li>'''),
])

edit('resource/impl/OverviewResourceImpl.java', [
('''    @Inject
    OverviewService overviewService;
''', '''    @Inject
    OverviewService overviewService;

    @Inject
    StudioTime studioTime;
'''),
("reference != null ? reference : LocalDate.now()", "reference != null ? reference : studioTime.today()"),
("import com.pirris.service.OverviewService;", "import com.pirris.service.OverviewService;\nimport com.pirris.service.StudioTime;"),
("defaults the reference date\n * to the server date", "defaults the reference date\n * to today in the studio time zone"),
])

edit('resource/OverviewResource.java', [
("defaults to the server date\n     *                  when absent.", "defaults to today in the studio\n     *                  time zone when absent."),
])
print("overview ok")
