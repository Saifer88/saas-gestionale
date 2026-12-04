package com.pirris.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.pirris.dto.client.ClientDetailDto;
import com.pirris.dto.payment.ClientBalanceDto;
import com.pirris.dto.payment.StatementDto;
import com.pirris.dto.payment.UnpaidLessonDto;
import com.pirris.mapper.PaymentMapper;
import com.pirris.model.ClientModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Builds the data for the Pagamenti screen: client balances, unpaid lessons and
 * statements. Everything is <b>derived</b> (no ledger) from completed sessions,
 * their participants and package purchases of the current studio, in cents.
 *
 * <ul>
 *   <li><b>Balance</b>: {@code chargesCents} = completed single lessons (paid +
 *   unpaid) + packages; {@code paymentsCents} = paid completed single lessons +
 *   paid packages; {@code balanceCents} = charges − payments, i.e. unpaid
 *   completed single lessons and packages ({@link AccountService#balance}).</li>
 *   <li><b>Balances</b>: every non-archived client (also at 0) plus archived
 *   clients that still owe or are owed something, by last name, first name.</li>
 *   <li><b>Statement</b>: the client history ({@link AccountService#history}) in
 *   {@code [from, to]} (inclusive days, either bound optional), oldest first;
 *   the opening balance sums the entries before {@code from}, the closing one
 *   adds the entries in range. A lesson payment is dated at the session start.</li>
 * </ul>
 * A client unknown or of another studio answers 404.
 */
@ApplicationScoped
public class PaymentService {

    @Inject
    ClientRepository clients;

    @Inject
    SessionParticipantRepository participants;

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    LessonPackageRepository packages;

    @Inject
    AccountService account;

    @Inject
    PaymentMapper mapper;

    /** Balances of the studio's clients (see class doc for which clients are listed). */
    public List<ClientBalanceDto> balances() {
        Map<UUID, List<SessionParticipantModel>> lessonsByClient = participants
                .listCompletedSingleLessons(null, null).stream()
                .collect(Collectors.groupingBy(p -> p.clientId));
        Map<UUID, List<LessonPackageModel>> packagesByClient = packages.listAllSorted().stream()
                .collect(Collectors.groupingBy(p -> p.clientId));
        List<ClientBalanceDto> result = new ArrayList<>();
        for (ClientModel client : clients.listAllForTenant(Sort.by("lastName").and("firstName"))) {
            ClientBalanceDto balance = toBalance(client.id,
                    lessonsByClient.getOrDefault(client.id, List.of()),
                    packagesByClient.getOrDefault(client.id, List.of()));
            if (!client.archived || balance.balanceCents() != 0) {
                result.add(balance);
            }
        }
        return result;
    }

    /** Balance of one client. */
    public ClientBalanceDto balance(UUID clientId) {
        ClientModel client = requireClient(clientId);
        return toBalance(client.id, participants.listCompletedSingleLessons(client.id, null),
                packages.listByClient(client.id));
    }

    /**
     * Completed single lessons of one client not paid and not covered by a
     * package, oldest first. Lessons priced 0 owe nothing and are skipped.
     */
    public List<UnpaidLessonDto> unpaidLessons(UUID clientId) {
        ClientModel client = requireClient(clientId);
        List<SessionParticipantModel> unpaid = participants.listCompletedSingleLessons(client.id, false).stream()
                .filter(p -> p.priceCents != 0)
                .toList();
        Map<UUID, TrainingSessionModel> sessionById = sessions
                .listByIds(unpaid.stream().map(p -> p.sessionId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(s -> s.id, Function.identity()));
        return unpaid.stream()
                .map(p -> mapper.toUnpaidLesson(p, sessionById.get(p.sessionId)))
                .sorted(Comparator.comparing(UnpaidLessonDto::startDate,
                        Comparator.nullsFirst(Comparator.naturalOrder())))
                .toList();
    }

    /** Statement of one client over {@code [from, to]}; either bound may be null; {@code from > to} is 400. */
    public StatementDto statement(UUID clientId, LocalDate from, LocalDate to) {
        ClientModel client = requireClient(clientId);
        if (from != null && to != null && from.isAfter(to)) {
            throw new BusinessRuleException("La data iniziale è successiva a quella finale.");
        }
        LocalDateTime start = from != null ? from.atStartOfDay() : null;
        LocalDateTime end = to != null ? to.plusDays(1).atStartOfDay() : null;
        // history is newest first; reversing gives chronological order with each charge before its payment
        List<ClientDetailDto.HistoryEntry> chronological = new ArrayList<>(account.history(client.id));
        Collections.reverse(chronological);
        long opening = 0;
        List<StatementDto.Entry> entries = new ArrayList<>();
        for (ClientDetailDto.HistoryEntry entry : chronological) {
            if (start != null && (entry.date() == null || entry.date().isBefore(start))) {
                opening += entry.amountCents();
            } else if (end == null || entry.date() == null || entry.date().isBefore(end)) {
                entries.add(mapper.toStatementEntry(entry));
            }
        }
        long closing = opening + entries.stream().mapToLong(StatementDto.Entry::amountCents).sum();
        return new StatementDto(client.id, from, to, opening, closing, entries);
    }

    /**
     * Sets {@code paid = true} on the given participant rows of one client (bulk
     * version of the agenda toggle). Rows must be single lessons (no package) of
     * COMPLETED sessions: unknown, foreign-studio or other-client ids answer 404,
     * other rows 400. Already paid rows are left as they are. Returns the new balance.
     */
    public ClientBalanceDto settle(UUID clientId, Collection<UUID> participantIds) {
        ClientModel client = requireClient(clientId);
        Set<UUID> ids = new HashSet<>(participantIds);
        Map<UUID, SessionParticipantModel> rows = participants.listByIds(ids).stream()
                .collect(Collectors.toMap(p -> p.id, Function.identity()));
        for (UUID id : ids) {
            SessionParticipantModel row = rows.get(id);
            if (row == null || !client.id.equals(row.clientId)) {
                throw NotFoundException.of("SessionParticipant", id);
            }
        }
        Map<UUID, TrainingSessionModel> sessionById = sessions
                .listByIds(rows.values().stream().map(p -> p.sessionId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(s -> s.id, Function.identity()));
        for (SessionParticipantModel row : rows.values()) {
            TrainingSessionModel session = sessionById.get(row.sessionId);
            if (row.packageId != null || session == null || session.status != SessionStatus.COMPLETED) {
                throw new BusinessRuleException(
                        "Si possono saldare solo le lezioni singole completate, non coperte da un pacchetto.");
            }
        }
        rows.values().forEach(row -> row.paid = true);
        return balance(client.id);
    }

    private ClientModel requireClient(UUID id) {
        return clients.findByIdForTenant(id).orElseThrow(() -> NotFoundException.of("Client", id));
    }

    private static ClientBalanceDto toBalance(UUID clientId, List<SessionParticipantModel> lessons,
            List<LessonPackageModel> clientPackages) {
        long lessonCharges = lessons.stream().mapToLong(p -> p.priceCents).sum();
        long lessonPayments = lessons.stream().filter(p -> p.paid).mapToLong(p -> p.priceCents).sum();
        long packageCents = clientPackages.stream().mapToLong(p -> p.priceCents).sum();
        long charges = lessonCharges + packageCents;
        long packagePayments = clientPackages.stream().filter(p -> p.paid).mapToLong(p -> p.priceCents).sum();
        long payments = lessonPayments + packagePayments;
        return new ClientBalanceDto(clientId, charges, payments, charges - payments);
    }
}
