package com.pirris.dto.export;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * Snapshot of the current studio's data, shaped to be handed to an AI assistant:
 * ids link the sections, names are included so no join is needed, and the
 * derived figures (client balance, package credits) are already computed.
 * All money is in cents.
 */
public record ExportDto(
        Meta meta,
        List<ServiceRow> services,
        List<ClientRow> clients,
        List<LessonRow> lessons,
        List<PackageRow> packages,
        List<ExpenseRow> expenses) {

    public record Meta(
            LocalDateTime generatedAt,
            LocalDate from,
            LocalDate to,
            boolean includesPersonalData,
            String notes) {
    }

    public record RateRow(UUID id, String name, long priceCents, int durationMinutes, boolean archived) {
    }

    public record ServiceRow(UUID id, String name, int durationMinutes, boolean archived, List<RateRow> rates) {
    }

    /**
     * {@code balanceCents} is derived: positive = owed by the client. Contact and
     * fiscal fields are null unless personal data was requested.
     */
    public record ClientRow(
            UUID id,
            String firstName,
            String lastName,
            LocalDateTime joinedOn,
            boolean archived,
            long balanceCents,
            String phone,
            String email,
            String taxCode,
            String billingAddress,
            LocalDate birthDate,
            String notes) implements CsvRow {

        public static final List<String> HEADERS = List.of("id", "firstName", "lastName", "joinedOn", "archived",
                "balanceCents", "phone", "email", "taxCode", "billingAddress", "birthDate", "notes");

        @Override
        public List<Object> cells() {
            return Arrays.asList(id, firstName, lastName, joinedOn, archived, balanceCents, phone, email, taxCode,
                    billingAddress, birthDate, notes);
        }
    }

    /** One client attending one session (a group session yields one row per participant). */
    public record LessonRow(
            UUID sessionId,
            LocalDateTime start,
            int durationMinutes,
            String status,
            String service,
            boolean course,
            UUID clientId,
            String clientName,
            long priceCents,
            String paymentMethod,
            boolean paid,
            boolean black,
            UUID packageId) implements CsvRow {

        public static final List<String> HEADERS = List.of("sessionId", "start", "durationMinutes", "status",
                "service", "course", "clientId", "clientName", "priceCents", "paymentMethod", "paid", "black",
                "packageId");

        @Override
        public List<Object> cells() {
            return Arrays.asList(sessionId, start, durationMinutes, status, service, course, clientId, clientName,
                    priceCents, paymentMethod, paid, black, packageId);
        }
    }

    /**
     * {@code usedLessons}/{@code remainingLessons} are derived from completed
     * sessions; {@code remainingLessons} is null for time packages.
     */
    public record PackageRow(
            UUID id,
            UUID clientId,
            String clientName,
            String service,
            String kind,
            LocalDateTime purchasedOn,
            LocalDateTime expiresOn,
            long priceCents,
            boolean paid,
            String paymentMethod,
            boolean black,
            int capacity,
            int usedLessons,
            Integer remainingLessons) implements CsvRow {

        public static final List<String> HEADERS = List.of("id", "clientId", "clientName", "service", "kind",
                "purchasedOn", "expiresOn", "priceCents", "paid", "paymentMethod", "black", "capacity", "usedLessons",
                "remainingLessons");

        @Override
        public List<Object> cells() {
            return Arrays.asList(id, clientId, clientName, service, kind, purchasedOn, expiresOn, priceCents, paid,
                    paymentMethod, black, capacity, usedLessons, remainingLessons);
        }
    }

    public record ExpenseRow(
            UUID id,
            String name,
            LocalDateTime date,
            long amountCents,
            String kind,
            LocalDate endDate,
            boolean personal,
            boolean taxPayment) implements CsvRow {

        public static final List<String> HEADERS = List.of("id", "name", "date", "amountCents", "kind", "endDate",
                "personal", "taxPayment");

        @Override
        public List<Object> cells() {
            return Arrays.asList(id, name, date, amountCents, kind, endDate, personal, taxPayment);
        }
    }
}
