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

import com.pirris.dto.overview.OverviewDto;
import com.pirris.mapper.OverviewMapper;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Builds the data for the Panoramica (overview) screen of the current studio.
 * Amounts in cents; the week is Monday–Sunday containing the reference date.
 *
 * <ul>
 *   <li><b>Income</b> (week, month, year): the potential income
 *   ({@link AccountService#potentialIncomeCents}) of the full week, calendar
 *   month and calendar year containing the reference.</li>
 *   <li><b>Forecast</b>: Σ {@code priceCents} of participants without a package
 *   in PLANNED sessions (PROVISIONAL excluded) starting from the reference day
 *   on, with no end bound.</li>
 *   <li><b>Weekly counters</b>: non-cancelled sessions of the week (the agenda
 *   set); {@code plannedLessons} counts sessions (a group lesson once),
 *   {@code bookedClients} counts distinct clients among their participants.</li>
 *   <li><b>Today / tomorrow</b>: non-cancelled sessions of the reference day and
 *   of the next day by time, with their clients and the sum of their
 *   participants' prices.</li>
 *   <li><b>Unpaid by client</b>: completed single lessons not yet paid, per
 *   client, largest total first (all time).</li>
 * </ul>
 */
@ApplicationScoped
public class OverviewService {

    @Inject
    AccountService account;

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    SessionParticipantRepository participants;

    @Inject
    OverviewMapper mapper;

    /**
     * @param reference the "today" the overview is computed against (the client's
     *                  local date); the week is Monday–Sunday containing it.
     */
    public OverviewDto overview(LocalDate reference) {
        LocalDateTime weekStart = reference.with(DayOfWeek.MONDAY).atStartOfDay();
        LocalDateTime weekEnd = weekStart.plusDays(7);
        LocalDateTime monthStart = reference.withDayOfMonth(1).atStartOfDay();
        LocalDateTime yearStart = reference.withDayOfYear(1).atStartOfDay();
        LocalDateTime dayStart = reference.atStartOfDay();

        List<UUID> planned = sessions.listByStatusStartingFrom(SessionStatus.PLANNED, dayStart).stream()
                .map(s -> s.id)
                .toList();
        long forecast = participants.listBySessions(planned).stream()
                .filter(p -> p.packageId == null)
                .mapToLong(p -> p.priceCents)
                .sum();
        OverviewDto.IncomeCounters income = new OverviewDto.IncomeCounters(
                account.potentialIncomeCents(weekStart, weekEnd),
                account.potentialIncomeCents(monthStart, monthStart.plusMonths(1)),
                account.potentialIncomeCents(yearStart, yearStart.plusYears(1)),
                forecast);

        List<TrainingSessionModel> weekSessions = sessions.listNotCancelledBetween(weekStart, weekEnd);
        long bookedClients = participants.listBySessions(weekSessions.stream().map(s -> s.id).toList()).stream()
                .map(p -> p.clientId)
                .distinct()
                .count();
        OverviewDto.WeeklyCounters week = new OverviewDto.WeeklyCounters((int) bookedClients,
                weekSessions.size());

        List<OverviewDto.TodayAppointment> today = appointmentsOf(dayStart);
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
    }
}
