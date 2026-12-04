package com.pirris.backup;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pirris.model.AuditedModel;
import com.pirris.model.ClientModel;
import com.pirris.model.CourseModel;
import com.pirris.model.CourseParticipantModel;
import com.pirris.model.ExpenseModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.ServiceRateModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.UnavailabilityModel;
import com.pirris.model.enums.ExpenseKind;
import com.pirris.model.enums.PackageKind;
import com.pirris.model.enums.PaymentMethod;
import com.pirris.model.enums.SessionStatus;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.service.ReceiptExpenses;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

@ApplicationScoped
public class PaolaSnapshot {

    @Inject
    ObjectMapper json;

    public record Data(List<TrainingServiceModel> services, List<ServiceRateModel> rates,
            List<ClientModel> clients, List<LessonPackageModel> packages,
            List<TrainingSessionModel> sessions, List<SessionParticipantModel> participants,
            List<CourseModel> courses, List<CourseParticipantModel> enrollments,
            List<UnavailabilityModel> blocks, List<ExpenseModel> expenses) {
    }

    public Data read(byte[] payload, ZoneId zone) {
        JsonNode snapshot;
        try {
            snapshot = json.readerFor(JsonNode.class).with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
                    .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY).readValue(payload);
        } catch (IOException e) {
            throw invalid("documento JSON non valido");
        }
        require(snapshot != null && snapshot.isObject(), "archivio");
        integer(snapshot, "version", 2, 6);
        JsonNode business = snapshot.path("business");
        require(business.isObject(), "business");
        return new Mapping(zone, snapshot, business).map();
    }

    private static final class Mapping {
        private final ZoneId zone;
        private final LocalDateTime archiveDate;
        private final Map<UUID, JsonNode> sourceClients, sourceServices, sourceRates, preferences, sourcePackages,
                sourceSessions, sourceParticipants, sourceCourses, sourceEnrollments, sourceBlocks, sourceExpenses, uses;
        private final Map<UUID, ClientModel> clients = new HashMap<>();
        private final Map<UUID, TrainingServiceModel> services = new HashMap<>();
        private final Map<UUID, ServiceRateModel> rates = new HashMap<>();
        private final Map<UUID, LessonPackageModel> packages = new HashMap<>();
        private final Map<UUID, TrainingSessionModel> sessions = new HashMap<>();
        private final Map<String, String> feeKeys = new HashMap<>();
        private final UUID inherited;
        private final Set<Booking> completedUses = new HashSet<>();

        private record Booking(UUID session, UUID client, UUID pack) {}
        private record Membership(UUID parent, UUID client) {}

        Mapping(ZoneId zone, JsonNode snapshot, JsonNode business) {
            this.zone = zone;
            archiveDate = date(snapshot, "createdAt", zone, false);
            sourceClients = rows(snapshot, "clients", true);
            sourceServices = rows(business, "services", true);
            sourceRates = rows(business, "rates", false);
            preferences = rows(business, "preferences", false);
            sourcePackages = rows(business, "packages", true);
            sourceSessions = rows(business, "sessions", true);
            sourceParticipants = rows(business, "participants", true);
            sourceCourses = rows(business, "courses", false);
            sourceEnrollments = rows(business, "courseParticipants", false);
            sourceBlocks = rows(business, "blocks", true);
            sourceExpenses = rows(business, "expenses", false);
            uses = rows(business, "packageUses", true);
            inherited = sourcePackages.isEmpty() ? null : UUID.randomUUID();
        }

        Data map() {
            sourceServices.forEach((id, row) -> services.put(id, service(row)));
            sourceRates.forEach((id, row) -> rates.put(id, rate(row)));
            List<TrainingServiceModel> allServices = new ArrayList<>(services.values());
            List<ServiceRateModel> allRates = new ArrayList<>(rates.values());
            Set<UUID> servicesWithRates = new HashSet<>();
            rates.values().forEach(rate -> servicesWithRates.add(rate.serviceId));
            sourceServices.forEach((id, row) -> {
                TrainingServiceModel service = services.get(id);
                long basePrice = cents(row, "priceCents");
                if (!servicesWithRates.contains(service.id)) {
                    allRates.add(defaultRate(service, basePrice));
                }
            });
            if (inherited != null) {
                TrainingServiceModel service = new TrainingServiceModel();
                service.id = inherited;
                service.name = "Pacchetto importato";
                service.importedPackagesOnly = true;
                service.description = "Servizio per i pacchetti importati da Paola Gestionale.";
                allServices.add(service);
                allRates.add(defaultRate(service, 0));
            }

            sourceClients.forEach((id, row) -> clients.put(id, client(row)));
            sourcePackages.forEach((id, row) -> packages.put(id, lessonPackage(row)));
            packages.forEach((id, p) -> feeKeys.put(ReceiptExpenses.packageKey(id), ReceiptExpenses.packageKey(p.id)));
            Set<UUID> clientsWithPreference = new HashSet<>();
            preferences.values().forEach(row -> {
                UUID clientId = uuid(row, "clientID", false);
                require(clientsWithPreference.add(clientId), "preferenze cliente duplicate");
                preference(required(clients, clientId, "cliente delle preferenze"), row);
            });
            sourceSessions.forEach((id, row) -> sessions.put(id, session(row)));
            Set<Membership> attendance = new HashSet<>();
            Set<UUID> attended = new HashSet<>();
            List<SessionParticipantModel> participants = new ArrayList<>();
            for (JsonNode row : sourceParticipants.values()) {
                UUID sessionId = uuid(row, "sessionID", false);
                UUID clientId = uuid(row, "clientID", false);
                require(attendance.add(new Membership(sessionId, clientId)), "partecipanti lezione duplicati");
                attended.add(sessionId);
                var member = participant(row, sessionId, clientId);
                participants.add(member);
                feeKeys.put(ReceiptExpenses.sessionKey(sessionId, clientId),
                        ReceiptExpenses.sessionKey(member.sessionId, member.clientId));
            }
            require(attended.equals(sourceSessions.keySet()), "lezione senza partecipanti");
            verifyUses();

            List<CourseModel> courses = new ArrayList<>();
            List<CourseParticipantModel> enrollments = new ArrayList<>();
            Map<UUID, List<JsonNode>> byCourse = new HashMap<>();
            Set<Membership> memberships = new HashSet<>();
            for (JsonNode row : sourceEnrollments.values()) {
                UUID courseId = uuid(row, "courseID", false);
                required(sourceCourses, courseId, "corso dell'iscrizione");
                require(memberships.add(new Membership(courseId, uuid(row, "clientID", false))),
                        "iscrizioni al corso duplicate");
                byCourse.computeIfAbsent(courseId, ignored -> new ArrayList<>()).add(row);
            }
            sourceCourses.forEach((id, row) -> mapCourse(row, byCourse.getOrDefault(id, List.of()), courses, enrollments));
            return new Data(allServices, allRates, List.copyOf(clients.values()), List.copyOf(packages.values()),
                    List.copyOf(sessions.values()), participants, courses, enrollments,
                    mapRows(sourceBlocks, this::block), mapRows(sourceExpenses, this::expense));
        }

        private TrainingServiceModel service(JsonNode row) {
            TrainingServiceModel model = new TrainingServiceModel();
            model.id = UUID.randomUUID();
            model.name = text(row, "name", 255, null);
            model.durationMinutes = duration(row);
            model.archived = !flag(row, "isActive", null);
            model.updatedAt = date(row, "updatedAt", zone, false);
            model.createdAt = model.updatedAt;
            return model;
        }

        private ServiceRateModel rate(JsonNode row) {
            TrainingServiceModel service = required(services, uuid(row, "serviceID", false), "servizio della tariffa");
            ServiceRateModel model = defaultRate(service, cents(row, "priceCents"));
            model.name = text(row, "name", 255, null);
            model.sortOrder = integer(row, "sortOrder", 0, Integer.MAX_VALUE);
            return model;
        }

        private ServiceRateModel defaultRate(TrainingServiceModel service, long price) {
            ServiceRateModel model = new ServiceRateModel();
            model.id = UUID.randomUUID();
            model.serviceId = service.id;
            model.name = "Standard";
            model.durationMinutes = service.durationMinutes;
            model.priceCents = price;
            return model;
        }

        private ClientModel client(JsonNode row) {
            ClientModel model = audited(new ClientModel(), row);
            model.firstName = text(row, "firstName", 255, null);
            model.lastName = text(row, "lastName", 255, null);
            model.phone = text(row, "phone", 50, "");
            model.email = text(row, "email", 255, "");
            model.taxCode = text(row, "taxCode", 50, "");
            model.billingAddress = text(row, "billingAddress", 500, "");
            LocalDateTime birth = date(row, "birthDate", zone, true);
            model.birthDate = birth == null ? null : birth.toLocalDate();
            model.notes = text(row, "notes", Integer.MAX_VALUE, "");
            model.anamnesis = text(row, "anamnesis", Integer.MAX_VALUE, "");
            model.physicalAnalysis = text(row, "physicalAnalysis", Integer.MAX_VALUE, "");
            model.joinedOn = date(row, "joinedOn", zone, false);
            model.archived = flag(row, "isArchived", null);
            model.preferredServiceId = serviceId(row);
            model.preferredRateId = rateId(uuid(row, "preferredRateID", true), model.preferredServiceId);
            return model;
        }

        private UUID serviceId(JsonNode row) {
            UUID id = uuid(row, "preferredServiceID", true);
            return id == null ? null : required(services, id, "servizio preferito").id;
        }

        private UUID rateId(UUID id, UUID service) {
            ServiceRateModel rate = id == null ? null : rates.get(id);
            require(id == null || service != null, "tariffa preferita senza servizio");
            require(rate == null || rate.serviceId.equals(service), "tariffa preferita di un altro servizio");
            return rate == null ? null : rate.id;
        }

        private void preference(ClientModel client, JsonNode row) {
            UUID service = uuid(row, "serviceID", true);
            UUID serviceId = service == null ? null : required(services, service, "servizio delle preferenze").id;
            UUID rateId = uuid(row, "rateID", true);
            ServiceRateModel rate = rateId == null ? null : rates.get(rateId);
            require(rate == null || rate.serviceId.equals(serviceId), "tariffa delle preferenze di un altro servizio");
            UUID packageId = uuid(row, "packageID", true);
            LessonPackageModel pack = packageId == null ? null : packages.get(packageId);
            require(pack == null || pack.clientId.equals(client.id), "pacchetto preferito di un altro cliente");
            client.preferredTime = time(row, "preferredHour", "preferredMinute");
            client.preferredDurationMinutes = duration(row);
            client.preferredPriceCents = cents(row, "priceCents");
            client.preferredPackageId = pack == null ? null : pack.id;
            client.lastAppointmentServiceId = pack == null ? serviceId : inherited;
        }

        private LessonPackageModel lessonPackage(JsonNode row) {
            LessonPackageModel model = new LessonPackageModel();
            model.id = UUID.randomUUID();
            model.clientId = required(clients, uuid(row, "clientID", false), "cliente del pacchetto").id;
            model.serviceId = inherited;
            model.purchasedOn = date(row, "purchasedOn", zone, false);
            model.expiresOn = date(row, "expiresOn", zone, true);
            String kind = text(row, "kindRaw", 50, "lessons");
            model.kind = switch (kind) {
                case "lessons" -> PackageKind.LESSONS;
                case "timed" -> PackageKind.TIME;
                default -> throw invalid("tipo pacchetto");
            };
            model.capacity = model.kind == PackageKind.TIME ? 0 : integer(row, "capacity", 1, 1000);
            require(model.kind != PackageKind.TIME || model.expiresOn != null, "pacchetto a tempo senza scadenza");
            require(model.expiresOn == null || !model.expiresOn.toLocalDate().isBefore(model.purchasedOn.toLocalDate()),
                    "scadenza pacchetto precedente all'acquisto");
            if (model.expiresOn != null) {
                model.expiresOn = model.expiresOn.toLocalDate().atTime(23, 59, 59, 999_999_000);
            }
            model.priceCents = cents(row, "priceCents");
            model.notes = text(row, "notes", Integer.MAX_VALUE, "");
            model.invoiceDate = date(row, "invoiceDate", zone, true);
            model.paid = flag(row, "isPaid", true);
            model.paymentMethod = payment(row);
            model.black = flag(row, "isBlack", false);
            model.createdAt = model.purchasedOn;
            return model;
        }

        private TrainingSessionModel session(JsonNode row) {
            TrainingSessionModel model = audited(new TrainingSessionModel(), row);
            UUID service = uuid(row, "serviceID", true);
            model.serviceId = service == null ? null : required(services, service, "servizio della lezione").id;
            model.startDate = date(row, "startDate", zone, false);
            model.durationMinutes = duration(row);
            model.invoiceDate = date(row, "invoiceDate", zone, true);
            model.status = token(row, "statusRaw", SessionStatus::fromJson);
            model.notes = text(row, "notes", Integer.MAX_VALUE, "");
            appendNote(model, "Luogo originale: ", text(row, "location", Integer.MAX_VALUE, ""));
            String originalName = text(row, "serviceName", Integer.MAX_VALUE, "");
            if (service == null || !services.get(service).name.equals(originalName)) {
                appendNote(model, "Servizio originale: ", originalName);
            }
            return model;
        }

        private SessionParticipantModel participant(JsonNode row, UUID sessionId, UUID clientId) {
            TrainingSessionModel session = required(sessions, sessionId, "lezione del partecipante");
            JsonNode source = sourceSessions.get(sessionId);
            ClientModel client = required(clients, clientId, "cliente della lezione");
            SessionParticipantModel model = new SessionParticipantModel();
            model.id = UUID.randomUUID();
            model.clientId = client.id;
            model.sessionId = session.id;
            model.priceCents = cents(row, "priceCents");
            model.paymentMethod = payment(row);
            model.black = flag(source, "isBlack", false);
            model.createdAt = session.createdAt;
            UUID packageId = uuid(row, "packageID", true);
            if (packageId != null) {
                LessonPackageModel pack = packageFor(packageId, client);
                require(pack.expiresOn == null || !session.startDate.isAfter(pack.expiresOn), "pacchetto scaduto alla lezione");
                model.packageId = pack.id;
                if (!inherited.equals(session.serviceId)) {
                    UUID originalService = uuid(source, "serviceID", true);
                    if (originalService != null) {
                        String originalName = text(source, "serviceName", Integer.MAX_VALUE, "");
                        if (originalName.isBlank() || originalName.equals(services.get(originalService).name)) {
                            appendNote(session, "Servizio originale: ", services.get(originalService).name);
                        }
                    }
                    session.serviceId = inherited;
                }
                if (session.status == SessionStatus.COMPLETED) {
                    completedUses.add(new Booking(sessionId, clientId, packageId));
                }
            }
            model.paid = flag(row, "isPaid", packageId == null && flag(source, "isPaid", false));
            return model;
        }

        private void verifyUses() {
            Set<Booking> exported = new HashSet<>();
            for (JsonNode row : uses.values()) {
                exported.add(new Booking(uuid(row, "sessionID", false), uuid(row, "clientID", false),
                        uuid(row, "packageID", false)));
            }
            require(exported.equals(completedUses), "utilizzi pacchetto incoerenti con le lezioni completate");
            Map<UUID, Integer> counts = new HashMap<>();
            completedUses.forEach(booking -> counts.merge(booking.pack(), 1, Integer::sum));
            counts.forEach((id, count) -> {
                LessonPackageModel pack = packages.get(id);
                require(pack.kind == PackageKind.TIME || count <= pack.capacity, "crediti pacchetto superati");
            });
        }

        private void mapCourse(JsonNode row, List<JsonNode> members, List<CourseModel> courses,
                List<CourseParticipantModel> enrollments) {
            int mask = integer(row, "weekdaysMask", 1, 127);
            boolean usesPackages = members.stream().anyMatch(member -> packages.containsKey(uuid(member, "packageID", true)));
            for (int day = 1; day <= 7; day++) {
                // Swift Calendar uses 1=Sunday; the SaaS uses ISO 1=Monday.
                if ((mask & (1 << (day % 7))) == 0) {
                    continue;
                }
                CourseModel course = audited(new CourseModel(), row);
                course.name = text(row, "title", 255, null);
                course.weekday = day;
                course.startTime = time(row, "startHour", "startMinute");
                course.durationMinutes = duration(row);
                course.serviceId = usesPackages ? inherited : null;
                course.maxCapacity = Math.max(course.maxCapacity, members.size());
                courses.add(course);
                for (JsonNode member : members) {
                    ClientModel client = required(clients, uuid(member, "clientID", false), "cliente del corso");
                    UUID packageId = uuid(member, "packageID", true);
                    CourseParticipantModel enrollment = new CourseParticipantModel();
                    enrollment.id = UUID.randomUUID();
                    enrollment.courseId = course.id;
                    enrollment.clientId = client.id;
                    enrollment.packageId = packages.containsKey(packageId) ? packageFor(packageId, client).id : null;
                    enrollment.joinedOn = archiveDate;
                    enrollments.add(enrollment);
                }
            }
        }

        private LessonPackageModel packageFor(UUID id, ClientModel client) {
            LessonPackageModel pack = required(packages, id, "pacchetto mancante");
            require(pack.clientId.equals(client.id), "pacchetto di un altro cliente");
            return pack;
        }

        private UnavailabilityModel block(JsonNode row) {
            UnavailabilityModel model = new UnavailabilityModel();
            model.id = UUID.randomUUID();
            model.startDate = date(row, "startDate", zone, false);
            model.endDate = date(row, "endDate", zone, false);
            require(model.startDate.isBefore(model.endDate), "intervallo indisponibilita");
            model.reason = text(row, "title", 255, null);
            return model;
        }

        private ExpenseModel expense(JsonNode row) {
            ExpenseModel model = audited(new ExpenseModel(), row);
            model.name = text(row, "name", 255, null);
            model.date = date(row, "date", zone, false);
            model.amountCents = cents(row, "amountCents");
            model.sourceKey = text(row, "sourceKey", 255, "");
            String key = model.sourceKey.toLowerCase(Locale.ROOT);
            if (key.startsWith(ReceiptExpenses.PREFIX + "package:") || key.startsWith(ReceiptExpenses.PREFIX + "session:")) {
                // Import assigns fresh UUIDs. Keep detached historical fees distinct from live receipts.
                model.sourceKey = feeKeys.getOrDefault(key, ReceiptExpenses.PREFIX + "historical:" + model.id);
            }
            model.personal = flag(row, "isPersonal", false);
            model.kind = switch (text(row, "kindRaw", 50, "oneTime")) {
                case "oneTime" -> ExpenseKind.ONE_TIME;
                case "monthlyRecurring" -> ExpenseKind.RECURRING;
                default -> throw invalid("tipo spesa");
            };
            return model;
        }

        private <T extends AuditedModel> T audited(T model, JsonNode row) {
            model.id = UUID.randomUUID();
            model.createdAt = date(row, "createdAt", zone, false);
            model.updatedAt = date(row, "updatedAt", zone, false);
            return model;
        }
    }

    private static void appendNote(TrainingSessionModel session, String label, String value) {
        if (!value.isBlank()) {
            session.notes += (session.notes.isEmpty() ? "" : "\n") + label + value;
        }
    }

    private static <T> List<T> mapRows(Map<UUID, JsonNode> rows, Function<JsonNode, T> convert) {
        return rows.values().stream().map(convert).toList();
    }

    private static Map<UUID, JsonNode> rows(JsonNode parent, String key, boolean mandatory) {
        JsonNode array = parent.path(key);
        if (!mandatory && (array.isMissingNode() || array.isNull())) {
            return Map.of();
        }
        require(array.isArray() && array.size() <= 100_000, "elenco " + key);
        Map<UUID, JsonNode> result = new HashMap<>();
        for (JsonNode row : array) {
            require(row.isObject() && result.putIfAbsent(uuid(row, "id", false), row) == null, "ID duplicato in " + key);
        }
        return result;
    }

    private static <T> T required(Map<UUID, T> map, UUID key, String field) {
        T value = map.get(key);
        require(value != null, field);
        return value;
    }

    private static UUID uuid(JsonNode row, String field, boolean optional) {
        if (optional && (row.path(field).isMissingNode() || row.path(field).isNull())) {
            return null;
        }
        String text = text(row, field, 36, null);
        try {
            UUID parsed = UUID.fromString(text);
            require(parsed.toString().equalsIgnoreCase(text), field);
            return parsed;
        } catch (IllegalArgumentException e) {
            throw invalid(field);
        }
    }

    private static String text(JsonNode row, String field, int maxLength, String fallback) {
        JsonNode value = row.path(field);
        if (fallback != null && value.isMissingNode()) {
            return fallback;
        }
        require(value.isTextual(), field);
        String s = value.textValue();
        require(s.length() <= maxLength && s.indexOf('\0') < 0 && (fallback != null || !s.isBlank()), field);
        return s;
    }

    private static boolean flag(JsonNode row, String field, Boolean fallback) {
        JsonNode value = row.path(field);
        if (fallback != null && (value.isMissingNode() || value.isNull())) {
            return fallback;
        }
        require(value.isBoolean(), field);
        return value.booleanValue();
    }

    private static int integer(JsonNode row, String field, int min, int max) {
        JsonNode value = row.path(field);
        require(value.isIntegralNumber() && value.canConvertToInt()
                && value.intValue() >= min && value.intValue() <= max, field);
        return value.intValue();
    }

    private static long cents(JsonNode row, String field) {
        JsonNode value = row.path(field);
        require(value.isIntegralNumber() && value.canConvertToLong() && value.longValue() >= 0, field);
        return value.longValue();
    }

    private static int duration(JsonNode row) {
        return integer(row, "durationMinutes", 1, 1440);
    }

    private static LocalTime time(JsonNode row, String hour, String minute) {
        return LocalTime.of(integer(row, hour, 0, 23), integer(row, minute, 0, 59));
    }

    private static LocalDateTime date(JsonNode row, String field, ZoneId zone, boolean optional) {
        JsonNode value = row.path(field);
        if (optional && (value.isMissingNode() || value.isNull())) {
            return null;
        }
        require(value.isNumber(), field);
        try {
            BigDecimal seconds = value.decimalValue();
            require(seconds.compareTo(BigDecimal.valueOf(-63_113_904_000L)) >= 0
                    && seconds.compareTo(BigDecimal.valueOf(63_113_904_000L)) <= 0, field);
            long whole = seconds.longValue();
            long nanos = seconds.subtract(BigDecimal.valueOf(whole)).movePointRight(9)
                    .setScale(0, RoundingMode.DOWN).longValueExact();
            // JSONEncoder's default Date epoch is 2001-01-01, not the Unix epoch.
            return LocalDateTime.ofInstant(Instant.ofEpochSecond(978_307_200L + whole, nanos), zone);
        } catch (ArithmeticException | DateTimeException e) {
            throw invalid(field);
        }
    }

    private static PaymentMethod payment(JsonNode row) {
        String method = text(row, "paymentMethodRaw", 50, "cash");
        return enumToken("metodo di pagamento", "bankTransfer".equals(method) ? "transfer" : method,
                PaymentMethod::fromJson);
    }

    private static <T> T token(JsonNode row, String field, Function<String, T> convert) {
        return enumToken(field, text(row, field, 50, null), convert);
    }

    private static <T> T enumToken(String field, String value, Function<String, T> convert) {
        try {
            return convert.apply(value);
        } catch (IllegalArgumentException e) {
            throw invalid(field);
        }
    }

    private static void require(boolean valid, String field) {
        if (!valid) {
            throw invalid(field);
        }
    }

    private static BusinessRuleException invalid(String field) {
        return new BusinessRuleException("Backup non compatibile: " + field + ".");
    }
}
