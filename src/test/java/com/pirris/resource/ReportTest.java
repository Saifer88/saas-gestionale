package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.ExpenseModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.service.StudioTime;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;

/**
 * Report: income by method, hours worked, time slots, average hourly rate,
 * income vs expenses (monthly and weekly) and the forfettario estimate on a
 * known dataset, with foreign-studio rows in the same range ignored.
 */
@QuarkusTest
@TestSecurity(user = "report@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = ReportTest.STUDIO))
class ReportTest {

    static final String STUDIO = "8d8d8d8d-8d8d-8d8d-8d8d-8d8d8d8d8d8d";
    static final String FOREIGN_STUDIO = "8d8d0000-8d8d-8d8d-8d8d-8d8d8d8d8d8d";

    /** The dataset is created once and shared by the tests that read it. */
    private static boolean seeded;

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Report","lastName":"%s"}
                        """.formatted(lastName))
                .when().post("/api/clients")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String serviceId;

    /** One training service shared by this class's packages and sessions. */
    private static String service() {
        if (serviceId == null) {
            serviceId = given().contentType(ContentType.JSON)
                    .body("{\"name\":\"Report service\",\"durationMinutes\":60}")
                    .when().post("/api/services")
                    .then().statusCode(201)
                    .extract().path("id");
        }
        return serviceId;
    }

    private static String createPackage(String clientId, long priceCents, String paymentMethod, boolean black,
            String purchasedOn) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","purchasedOn":"%s","priceCents":%d,"capacity":5,
                         "paymentMethod":"%s","black":%s,"paid":true,"kind":"LESSONS"}
                        """.formatted(clientId, service(), purchasedOn, priceCents, paymentMethod, black))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String row(String clientId, long priceCents, boolean paid, String paymentMethod, boolean black,
            String packageId) {
        return """
                {"clientId":"%s","priceCents":%d,"packageId":%s,"paymentMethod":"%s","paid":%s,"black":%s}
                """.formatted(clientId, priceCents, packageId == null ? "null" : "\"" + packageId + "\"",
                paymentMethod, paid, black);
    }

    private static String createSession(String startDate, String status, int durationMinutes, String... rows) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"startDate":"%s","durationMinutes":%d,"serviceId":"%s","notes":"n","status":"%s","participants":[%s]}
                        """.formatted(startDate, durationMinutes, service(), status, String.join(",", rows)))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
    }

    @Test
    void reportsStripeAndPayPalAsSeparateMethods() {
        String clientId = createClient("Payment methods");
        createPackage(clientId, 12000, "stripe", false, "2040-06-05T09:00:00");
        createSession("2040-06-06T09:00:00", "COMPLETED", 60, row(clientId, 5000, true, "paypal", false, null));
        createSession("2040-06-07T09:00:00", "COMPLETED", 60, row(clientId, 2500, false, "STRIPE", false, null));

        given().queryParam("from", "2040-06-01").queryParam("to", "2040-06-30")
                .when().get("/api/report")
                .then().statusCode(200)
                .body("income.byMethod.method", contains("CASH", "CARD", "TRANSFER", "OTHER", "STRIPE", "PAYPAL"))
                .body("income.byMethod.amountCents", contains(0, 0, 0, 0, 12000, 5000))
                .body("income.unpaidCents", is(2500))
                .body("income.blackCents", is(0))
                .body("incomeVsExpenses.totals.businessExpensesCents", is(205));
    }

    private static void createExpense(String date, long amountCents, boolean personal) {
        given().contentType(ContentType.JSON)
                .body("""
                        {"name":"x","date":"%s","amountCents":%d,"kind":"ONE_TIME","personal":%s}
                        """.formatted(date, amountCents, personal))
                .when().post("/api/expenses")
                .then().statusCode(201);
    }

    /** Foreign-studio completed lesson, package and expenses on 2039-03-15. */
    private static void foreignFixtures() {
        UUID studio = UUID.fromString(FOREIGN_STUDIO);
        QuarkusTransaction.requiringNew().run(() -> {
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Estraneo";
            client.lastName = "Report";
            client.joinedOn = LocalDateTime.of(2039, 1, 1, 0, 0);
            client.persist();
            TrainingSessionModel session = new TrainingSessionModel();
            session.studioId = studio;
            session.startDate = LocalDateTime.of(2039, 3, 15, 10, 0);
            session.durationMinutes = 60;
            session.status = SessionStatus.COMPLETED;
            session.persist();
            SessionParticipantModel participant = new SessionParticipantModel();
            participant.studioId = studio;
            participant.sessionId = session.id;
            participant.clientId = client.id;
            participant.priceCents = 77_777;
            participant.paid = true;
            participant.black = false;
            participant.persist();
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = studio;
            service.name = "Foreign service";
            service.persist();
            LessonPackageModel lessonPackage = new LessonPackageModel();
            lessonPackage.studioId = studio;
            lessonPackage.clientId = client.id;
            lessonPackage.serviceId = service.id;
            lessonPackage.purchasedOn = LocalDateTime.of(2039, 3, 15, 9, 0);
            lessonPackage.priceCents = 55_555;
            lessonPackage.persist();
            for (boolean personal : new boolean[] { false, true }) {
                ExpenseModel expense = new ExpenseModel();
                expense.studioId = studio;
                expense.name = "Estranea";
                expense.date = LocalDateTime.of(2039, 3, 15, 12, 0);
                expense.amountCents = personal ? 33_333 : 44_444;
                expense.personal = personal;
                expense.persist();
            }
        });
    }

    private static void ensureDataset() {
        if (seeded) {
            return;
        }
        foreignFixtures();
        String a = createClient("A");
        String b = createClient("B");
        String c = createClient("C");
        String p1 = createPackage(c, 10000, "CARD", false, "2039-03-05T09:00:00");
        createPackage(c, 6000, "TRANSFER", true, "2039-04-10T09:00:00");
        createSession("2039-03-02T08:15:00", "COMPLETED", 60, row(a, 4000, true, "CASH", false, null));
        createSession("2039-03-09T08:45:00", "COMPLETED", 30, row(b, 2500, false, "CASH", false, null));
        createSession("2039-04-06T18:00:00", "COMPLETED", 90, row(a, 3000, true, "CARD", true, null),
                row(c, 0, false, "CASH", false, p1));
        createSession("2039-04-07T10:00:00", "NO_SHOW", 60, row(b, 5000, false, "CASH", false, null));
        createSession("2039-04-08T11:00:00", "CANCELLED", 60, row(a, 1000, true, "CASH", false, null));
        createSession("2039-04-20T10:00:00", "PLANNED", 60, row(a, 2000, false, "CASH", false, null));
        createSession("2039-05-01T10:00:00", "COMPLETED", 60, row(a, 7000, true, "CASH", false, null));
        createSession("2039-02-28T10:00:00", "COMPLETED", 60, row(a, 800, true, "CASH", false, null));
        createExpense("2039-03-10T10:00:00", 1200, false);
        createExpense("2039-04-15T10:00:00", 3000, true);
        createExpense("2039-04-30T23:00:00", 500, false);
        createExpense("2039-05-01T00:00:00", 9999, false);
        seeded = true;
    }

    @Test
    void reportFiguresOnAKnownDataset() {
        ensureDataset();
        given().queryParam("from", "2039-03-01").queryParam("to", "2039-04-30").queryParam("granularity", "MONTH")
                .when().get("/api/report")
                .then().statusCode(200)
                .body("from", is("2039-03-01"))
                .body("to", is("2039-04-30"))
                .body("granularity", is("MONTH"))
                .body("income.totalCents", is(25500))
                .body("income.byMethod.method", contains("CASH", "CARD", "TRANSFER", "OTHER", "STRIPE", "PAYPAL"))
                .body("income.byMethod.amountCents", contains(4000, 13000, 6000, 0, 0, 0))
                .body("income.unpaidCents", is(2500))
                .body("income.blackCents", is(9000))
                .body("hours.sessions", is(3))
                .body("hours.minutes", is(180))
                .body("timeSlots.size()", is(2))
                .body("timeSlots[0].hour", is(8))
                .body("timeSlots[0].sessions", is(2))
                .body("timeSlots[0].minutes", is(90))
                .body("timeSlots[1].hour", is(18))
                .body("timeSlots[1].sessions", is(1))
                .body("timeSlots[1].minutes", is(90))
                .body("averageHourlyRateCents", is(8500))
                .body("incomeVsExpenses.periods.size()", is(2))
                .body("incomeVsExpenses.periods[0].periodStart", is("2039-03-01"))
                .body("incomeVsExpenses.periods[0].periodEnd", is("2039-03-31"))
                .body("incomeVsExpenses.periods[0].incomeCents", is(16500))
                .body("incomeVsExpenses.periods[0].businessExpensesCents", is(1350))
                .body("incomeVsExpenses.periods[0].personalExpensesCents", is(0))
                .body("incomeVsExpenses.periods[0].netCents", is(15150))
                .body("incomeVsExpenses.periods[1].periodStart", is("2039-04-01"))
                .body("incomeVsExpenses.periods[1].periodEnd", is("2039-04-30"))
                .body("incomeVsExpenses.periods[1].incomeCents", is(9000))
                .body("incomeVsExpenses.periods[1].businessExpensesCents", is(552))
                .body("incomeVsExpenses.periods[1].personalExpensesCents", is(3000))
                .body("incomeVsExpenses.periods[1].netCents", is(8448))
                .body("incomeVsExpenses.totals.periodStart", is("2039-03-01"))
                .body("incomeVsExpenses.totals.periodEnd", is("2039-04-30"))
                .body("incomeVsExpenses.totals.incomeCents", is(25500))
                .body("incomeVsExpenses.totals.businessExpensesCents", is(1902))
                .body("incomeVsExpenses.totals.personalExpensesCents", is(3000))
                .body("incomeVsExpenses.totals.netCents", is(23598));
    }

    @Test
    void recordedTaxesAppearAsPersonalCashOutflowAndNotBusinessCosts() {
        given().contentType(ContentType.JSON)
                .body("""
                        {"name":"Acconto INPS","date":"2045-01-15T10:00:00","amountCents":2500,
                         "kind":"ONE_TIME","sourceKey":"","personal":false,"taxPayment":true}
                        """)
                .when().post("/api/expenses")
                .then().statusCode(201);

        given().queryParam("from", "2045-01-01").queryParam("to", "2045-01-31")
                .queryParam("granularity", "MONTH")
                .when().get("/api/report")
                .then().statusCode(200)
                .body("incomeVsExpenses.periods[0].businessExpensesCents", is(0))
                .body("incomeVsExpenses.periods[0].personalExpensesCents", is(2500))
                .body("incomeVsExpenses.periods[0].netCents", is(0));
    }

    @Test
    void weeklyBucketsAreMondayToSundayClipped() {
        ensureDataset();
        given().queryParam("from", "2039-03-01").queryParam("to", "2039-03-12").queryParam("granularity", "WEEK")
                .when().get("/api/report")
                .then().statusCode(200)
                .body("granularity", is("WEEK"))
                .body("incomeVsExpenses.periods.size()", is(2))
                .body("incomeVsExpenses.periods[0].periodStart", is("2039-03-01"))
                .body("incomeVsExpenses.periods[0].periodEnd", is("2039-03-06"))
                .body("incomeVsExpenses.periods[0].incomeCents", is(14000))
                .body("incomeVsExpenses.periods[0].businessExpensesCents", is(150))
                .body("incomeVsExpenses.periods[1].periodStart", is("2039-03-07"))
                .body("incomeVsExpenses.periods[1].periodEnd", is("2039-03-12"))
                .body("incomeVsExpenses.periods[1].incomeCents", is(2500))
                .body("incomeVsExpenses.periods[1].businessExpensesCents", is(1200))
                .body("incomeVsExpenses.periods[1].netCents", is(1300));
    }

    @Test
    void forfettarioOnAKnownDataset() {
        ensureDataset();
        given().queryParam("year", 2039)
                .when().get("/api/report/forfettario")
                .then().statusCode(200)
                .body("year", is(2039))
                .body("revenueCents", is(4000 + 7000 + 800 + 10000))
                .body("blackCents", is(9000))
                .body("coefficientBps", is(7800))
                .body("taxableCents", is(17004))
                .body("inpsRateBps", is(2607))
                .body("inpsCents", is(4433))
                .body("taxRateBps", is(1500))
                .body("taxCents", is(1886))
                .body("revenueThresholdCents", is(8500000))
                .body("thresholdRemainingCents", is(8478200))
                .body("thresholdExceeded", is(false));
    }

    @Test
    void fromAfterToIsRejected() {
        given().queryParam("from", "2039-05-01").queryParam("to", "2039-04-01")
                .when().get("/api/report")
                .then().statusCode(400);
    }

    @Test
    void defaultsFollowTheStudioCalendarYear() {
        StudioTime time = mock(StudioTime.class);
        when(time.today()).thenReturn(LocalDate.of(2088, 1, 1));
        QuarkusMock.installMockForType(time, StudioTime.class);
        given().when().get("/api/report")
                .then().statusCode(200)
                .body("from", is("2088-01-01"))
                .body("to", is("2088-12-31"))
                .body("granularity", is("MONTH"));
        given().when().get("/api/report/forfettario")
                .then().statusCode(200)
                .body("year", is(2088));
    }

    @Inject
    EntityManagerFactory entityManagerFactory;

    @Test
    void weeklyReportReadsTheRangeOnlyOnce() {
        ensureDataset();
        Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        boolean enabled = stats.isStatisticsEnabled();
        stats.setStatisticsEnabled(true);
        try {
            long before = stats.getQueryExecutionCount();
            given().queryParam("from", "2039-03-01").queryParam("to", "2039-04-30").queryParam("granularity", "WEEK")
                    .when().get("/api/report")
                    .then().statusCode(200)
                    .body("incomeVsExpenses.periods.incomeCents", contains(14000, 2500, 0, 0, 0, 9000, 0, 0, 0));
            assertEquals(4, stats.getQueryExecutionCount() - before, "sessions, participants, packages and expenses");
        } finally {
            stats.setStatisticsEnabled(enabled);
        }
    }
}
