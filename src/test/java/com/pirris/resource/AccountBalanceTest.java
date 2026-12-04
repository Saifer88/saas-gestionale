package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;
import com.pirris.service.AccountService;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

/**
 * Derived accounting: client balance (unpaid completed single lessons), the
 * client history timeline, the balance on the client list, the potential income
 * of a range, and tenant isolation of all of them.
 */
@QuarkusTest
@TestSecurity(user = "account@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = AccountBalanceTest.STUDIO))
class AccountBalanceTest {

    static final String STUDIO = "7a7a7a7a-7a7a-7a7a-7a7a-7a7a7a7a7a7a";
    static final String FOREIGN_STUDIO = "7a7a0000-7a7a-7a7a-7a7a-7a7a7a7a7a7a";

    @Inject
    AccountService account;

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Conto","lastName":"%s"}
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
                    .body("{\"name\":\"AccountBalance service\",\"durationMinutes\":60}")
                    .when().post("/api/services")
                    .then().statusCode(201)
                    .extract().path("id");
        }
        return serviceId;
    }

    private static String createPackage(String clientId, long priceCents, String purchasedOn) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","purchasedOn":"%s","priceCents":%d,"capacity":5,
                         "paymentMethod":"CARD","paid":true,"kind":"LESSONS"}
                        """.formatted(clientId, service(), purchasedOn, priceCents))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String participant(String clientId, long priceCents, boolean paid, String packageId) {
        return """
                [{"clientId":"%s","priceCents":%d,"packageId":%s,"paymentMethod":"CASH","paid":%s,"black":false}]
                """.formatted(clientId, priceCents, packageId == null ? "null" : "\"" + packageId + "\"", paid);
    }

    private static String sessionDraft(String startDate, String status, String participantsJson) {
        return """
                {"startDate":"%s","durationMinutes":60,"serviceId":"%s","notes":"n","status":"%s","participants":%s}
                """.formatted(startDate, service(), status, participantsJson == null ? "null" : participantsJson);
    }

    private static String createSession(String startDate, String status, String participantsJson) {
        return given().contentType(ContentType.JSON)
                .body(sessionDraft(startDate, status, participantsJson))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static void assertBalance(String clientId, int balanceCents) {
        given().when().get("/api/clients/{id}", clientId)
                .then().statusCode(200)
                .body("balanceCents", is(balanceCents));
        given().when().get("/api/clients")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.balanceCents".formatted(clientId), is(balanceCents));
    }

    /** Foreign-studio client with an unpaid completed lesson and a package in January 2034. */
    private static UUID foreignFixtures() {
        UUID studio = UUID.fromString(FOREIGN_STUDIO);
        return QuarkusTransaction.requiringNew().call(() -> {
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Estraneo";
            client.lastName = "Conto";
            client.joinedOn = LocalDateTime.of(2034, 1, 1, 0, 0);
            client.persist();

            TrainingSessionModel session = new TrainingSessionModel();
            session.studioId = studio;
            session.startDate = LocalDateTime.of(2034, 1, 11, 10, 0);
            session.status = SessionStatus.COMPLETED;
            session.persist();

            SessionParticipantModel row = new SessionParticipantModel();
            row.studioId = studio;
            row.sessionId = session.id;
            row.clientId = client.id;
            row.priceCents = 99_999;
            row.persist();

            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = studio;
            service.name = "Foreign service";
            service.persist();
            LessonPackageModel lessonPackage = new LessonPackageModel();
            lessonPackage.studioId = studio;
            lessonPackage.clientId = client.id;
            lessonPackage.serviceId = service.id;
            lessonPackage.purchasedOn = LocalDateTime.of(2034, 1, 20, 10, 0);
            lessonPackage.priceCents = 55_555;
            lessonPackage.persist();
            return client.id;
        });
    }

    @Test
    void balanceHistoryAndIncomeAreDerived() {
        UUID foreignClient = foreignFixtures();
        String clientId = createClient("Saldo");

        createSession("2034-01-10T10:00:00", "COMPLETED", participant(clientId, 3000, false, null));
        createSession("2034-01-12T10:00:00", "COMPLETED", participant(clientId, 2000, true, null));
        assertBalance(clientId, 3000);

        createSession("2034-01-20T10:00:00", "PLANNED", participant(clientId, 500, false, null));
        createSession("2034-01-21T10:00:00", "CANCELLED", participant(clientId, 500, false, null));
        createSession("2034-01-22T10:00:00", "NO_SHOW", participant(clientId, 500, false, null));
        assertBalance(clientId, 3000);

        String packageId = createPackage(clientId, 10_000, "2034-01-05T09:00:00");
        assertBalance(clientId, 3000);

        createSession("2034-01-15T10:00:00", "COMPLETED", participant(clientId, 700, false, packageId));
        assertBalance(clientId, 3000);

        List<Map<String, Object>> history = given().when().get("/api/clients/{id}", clientId)
                .then().statusCode(200)
                .body("unpaidLessonCount", is(1))
                .body("history.type", contains("lesson_payment", "lesson", "lesson", "package_payment", "package"))
                .body("history.date", contains("2034-01-12T10:00:00", "2034-01-12T10:00:00",
                        "2034-01-10T10:00:00", "2034-01-05T09:00:00", "2034-01-05T09:00:00"))
                .body("history.description", contains("Pagamento lezione", "Lezione", "Lezione",
                        "Pagamento pacchetto", "Acquisto pacchetto"))
                .extract().path("history");
        long sum = history.stream().mapToLong(e -> ((Number) e.get("amountCents")).longValue()).sum();
        assertEquals(3000L, sum);

        given().when().get("/api/clients/{id}", foreignClient).then().statusCode(404);

        QuarkusTransaction.requiringNew().run(() -> {
            assertEquals(3000L, account.balance(UUID.fromString(clientId)));
            assertFalse(account.balances().containsKey(foreignClient));
            assertEquals(3000L + 2000L + 10_000L, account.potentialIncomeCents(
                    LocalDateTime.of(2034, 1, 1, 0, 0), LocalDateTime.of(2034, 2, 1, 0, 0)));
            assertEquals(2000L, account.potentialIncomeCents(
                    LocalDateTime.of(2034, 1, 11, 0, 0), LocalDateTime.of(2034, 1, 13, 0, 0)));
        });
    }

    @Test
    void reopeningASessionRemovesTheCharge() {
        String clientId = createClient("Riapertura");
        String sessionId = createSession("2034-02-10T10:00:00", "COMPLETED",
                participant(clientId, 4000, false, null));
        assertBalance(clientId, 4000);

        given().contentType(ContentType.JSON)
                .body(sessionDraft("2034-02-10T10:00:00", "PLANNED", null))
                .when().put("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200);

        assertBalance(clientId, 0);
        given().when().get("/api/clients/{id}", clientId)
                .then().statusCode(200)
                .body("history.size()", is(0));
    }
}
