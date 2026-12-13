package com.pirris.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.pirris.dto.export.CsvRow;
import com.pirris.dto.export.ExportDto;
import com.pirris.model.ClientModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.ServiceRateModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.PackageKind;
import com.pirris.model.enums.SessionStatus;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.ExpenseRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.ServiceRateRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.resource.error.BusinessRuleException;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Builds a flat, self-describing snapshot of the current studio's data for
 * hand-off to an AI assistant (JSON, or CSV per section). Everything is read
 * through the tenant-aware repositories, so only the current studio is
 * exported. Balances and package credits are derived here, never stored.
 *
 * <p>Health data ({@code anamnesis}, {@code physicalAnalysis}) is never
 * exported. Contact, fiscal and free-text fields of clients are included only
 * when {@code includePersonalData} is requested.</p>
 */
@ApplicationScoped
public class ExportService {

    private static final String NOTES = "Importi in centesimi (balanceCents: positivo = dovuto dal cliente). "
            + "usedLessons/remainingLessons dei pacchetti sono derivati dalle lezioni completate. "
            + "Le date sono nel fuso dello studio. lessons contiene una riga per cliente partecipante.";

    @Inject
    ClientRepository clients;

    @Inject
    TrainingServiceRepository services;

    @Inject
    ServiceRateRepository rates;

    @Inject
    TrainingSessionRepository sessions;

    @Inject
    SessionParticipantRepository participants;

    @Inject
    LessonPackageRepository packages;

    @Inject
    ExpenseRepository expenses;

    @Inject
    AccountService account;

    @Inject
    StudioTime studioTime;

    /**
     * Full snapshot. {@code from}/{@code to} (inclusive days, both optional) bound
     * lessons by start, packages by purchase date and expenses by date.
     */
    public ExportDto export(LocalDate from, LocalDate to, boolean includePersonalData) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new BusinessRuleException("Intervallo non valido: 'from' successivo a 'to'.");
        }
        LocalDateTime start = from == null ? null : from.atStartOfDay();
        LocalDateTime end = to == null ? null : to.plusDays(1).atStartOfDay();

        List<TrainingServiceModel> serviceList = services.list(true);
        Map<UUID, String> serviceNames = serviceList.stream()
                .collect(Collectors.toMap(s -> s.id, s -> s.name));
        List<ClientModel> clientList = clients.listAllForTenant(Sort.by("lastName").and("firstName"));
        Map<UUID, String> clientNames = clientList.stream()
                .collect(Collectors.toMap(c -> c.id, ExportService::fullName));
        Map<UUID, Long> balances = account.balances();

        List<TrainingSessionModel> sessionList = sessions.listAllForTenant(Sort.by("startDate"));
        Map<UUID, TrainingSessionModel> sessionById = sessionList.stream()
                .collect(Collectors.toMap(s -> s.id, Function.identity()));
        List<SessionParticipantModel> participantList = participants.listAllForTenant(Sort.by("createdAt"));

        return new ExportDto(
                new ExportDto.Meta(LocalDateTime.now(studioTime.currentZone()), from, to, includePersonalData, NOTES),
                serviceRows(serviceList),
                clientList.stream().map(c -> clientRow(c, balances, includePersonalData)).toList(),
                lessonRows(participantList, sessionById, serviceNames, clientNames, start, end),
                packageRows(serviceNames, clientNames, participantList, sessionById, start, end),
                expenseRows(start, end));
    }

    /** One section as CSV text (RFC 4180, header row first); {@code entity} is clients|lessons|packages|expenses. */
    public String exportCsv(String entity, LocalDate from, LocalDate to, boolean includePersonalData) {
        ExportDto data = export(from, to, includePersonalData);
        String key = entity == null ? "" : entity.toLowerCase(Locale.ROOT);
        return switch (key) {
            case "clients" -> csv(ExportDto.ClientRow.HEADERS, data.clients());
            case "lessons" -> csv(ExportDto.LessonRow.HEADERS, data.lessons());
            case "packages" -> csv(ExportDto.PackageRow.HEADERS, data.packages());
            case "expenses" -> csv(ExportDto.ExpenseRow.HEADERS, data.expenses());
            default -> throw new BusinessRuleException(
                    "Sezione CSV sconosciuta: usa clients, lessons, packages o expenses.");
        };
    }

    private List<ExportDto.ServiceRow> serviceRows(List<TrainingServiceModel> serviceList) {
        Map<UUID, List<ServiceRateModel>> ratesByService = rates
                .listByServices(serviceList.stream().map(s -> s.id).toList(), true).stream()
                .collect(Collectors.groupingBy(r -> r.serviceId));
        return serviceList.stream()
                .map(s -> new ExportDto.ServiceRow(s.id, s.name, s.durationMinutes, s.archived,
                        ratesByService.getOrDefault(s.id, List.of()).stream()
                                .sorted(Comparator.comparingInt(r -> r.sortOrder))
                                .map(r -> new ExportDto.RateRow(r.id, r.name, r.priceCents, r.durationMinutes,
                                        r.archived))
                                .toList()))
                .toList();
    }

    private ExportDto.ClientRow clientRow(ClientModel c, Map<UUID, Long> balances, boolean personal) {
        return new ExportDto.ClientRow(c.id, c.firstName, c.lastName, c.joinedOn, c.archived,
                balances.getOrDefault(c.id, 0L),
                personal ? c.phone : null, personal ? c.email : null, personal ? c.taxCode : null,
                personal ? c.billingAddress : null, personal ? c.birthDate : null, personal ? c.notes : null);
    }

    private List<ExportDto.LessonRow> lessonRows(List<SessionParticipantModel> participantList,
            Map<UUID, TrainingSessionModel> sessionById, Map<UUID, String> serviceNames,
            Map<UUID, String> clientNames, LocalDateTime start, LocalDateTime end) {
        return participantList.stream()
                .filter(p -> sessionById.containsKey(p.sessionId))
                .filter(p -> within(sessionById.get(p.sessionId).startDate, start, end))
                .sorted(Comparator.comparing((SessionParticipantModel p) -> sessionById.get(p.sessionId).startDate))
                .map(p -> {
                    TrainingSessionModel s = sessionById.get(p.sessionId);
                    return new ExportDto.LessonRow(s.id, s.startDate, s.durationMinutes, s.status.name(),
                            s.serviceId == null ? null : serviceNames.get(s.serviceId), s.courseId != null,
                            p.clientId, clientNames.get(p.clientId), p.priceCents, p.paymentMethod.name(), p.paid,
                            p.black, p.packageId);
                })
                .toList();
    }

    private List<ExportDto.PackageRow> packageRows(Map<UUID, String> serviceNames, Map<UUID, String> clientNames,
            List<SessionParticipantModel> participantList, Map<UUID, TrainingSessionModel> sessionById,
            LocalDateTime start, LocalDateTime end) {
        Map<UUID, Integer> used = new HashMap<>();
        for (SessionParticipantModel p : participantList) {
            TrainingSessionModel s = sessionById.get(p.sessionId);
            if (p.packageId != null && s != null && s.status == SessionStatus.COMPLETED) {
                used.merge(p.packageId, 1, Integer::sum);
            }
        }
        return packages.listAllSorted().stream()
                .filter(p -> within(p.purchasedOn, start, end))
                .map(p -> packageRow(p, used.getOrDefault(p.id, 0), serviceNames, clientNames))
                .toList();
    }

    private static ExportDto.PackageRow packageRow(LessonPackageModel p, int used, Map<UUID, String> serviceNames,
            Map<UUID, String> clientNames) {
        Integer remaining = p.kind == PackageKind.LESSONS ? Math.max(0, p.capacity - used) : null;
        return new ExportDto.PackageRow(p.id, p.clientId, clientNames.get(p.clientId), serviceNames.get(p.serviceId),
                p.kind.name(), p.purchasedOn, p.expiresOn, p.priceCents, p.paid, p.paymentMethod.name(), p.black,
                p.capacity, used, remaining);
    }

    private List<ExportDto.ExpenseRow> expenseRows(LocalDateTime start, LocalDateTime end) {
        return expenses.listAllForTenant(Sort.by("date")).stream()
                .filter(e -> within(e.date, start, end))
                .map(e -> new ExportDto.ExpenseRow(e.id, e.name, e.date, e.amountCents, e.kind.name(), e.endDate,
                        e.personal, e.taxPayment))
                .toList();
    }

    private static boolean within(LocalDateTime value, LocalDateTime start, LocalDateTime end) {
        return value != null && (start == null || !value.isBefore(start)) && (end == null || value.isBefore(end));
    }

    private static String fullName(ClientModel c) {
        return (c.firstName + " " + c.lastName).trim();
    }

    // ---- CSV ----

    private static String csv(List<String> headers, List<? extends CsvRow> rows) {
        StringBuilder out = new StringBuilder(String.join(",", headers)).append("\r\n");
        for (CsvRow row : rows) {
            out.append(row.cells().stream().map(ExportService::cell).collect(Collectors.joining(","))).append("\r\n");
        }
        return out.toString();
    }

    /**
     * Numbers and booleans are written raw; text is quoted when needed and, if it
     * starts with a spreadsheet formula character, prefixed with an apostrophe so
     * opening the file in Excel/Sheets cannot execute it.
     */
    private static String cell(Object value) {
        if (value == null) {
            return "";
        }
        if (value instanceof Number || value instanceof Boolean) {
            return value.toString();
        }
        String text = value.toString();
        if (!text.isEmpty() && "=+-@\t\r".indexOf(text.charAt(0)) >= 0) {
            text = "'" + text;
        }
        if (text.contains(",") || text.contains("\"") || text.contains("\n") || text.contains("\r")) {
            text = "\"" + text.replace("\"", "\"\"") + "\"";
        }
        return text;
    }
}
