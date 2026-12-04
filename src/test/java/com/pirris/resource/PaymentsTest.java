package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.SessionStatus;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/**
 * Pagamenti endpoints: client balance (charges, payments, "da saldare"), unpaid
 * lessons, statement with opening/closing balance, the studio-wide balance list,
 * and 404 on unknown or foreign-studio clients.
 */
@QuarkusTest
@TestSecurity(user = "payments@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = PaymentsTest.STUDIO))
class PaymentsTest {

    static final String STUDIO = "8b8b8b8b-8b8b-8b8b-8b8b-8b8b8b8b8b8b";
    static final String FOREIGN_STUDIO = "8b8b0000-8b8b-8b8b-8b8b-8b8b8b8b8b8b";

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Pagante","lastName":"%s"}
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
                    .body("{\"name\":\"Payments service\",\"durationMinutes\":60}")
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

    private static String createSession(String startDate, String status, String participantsJson) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"startDate":"%s","durationMinutes":60,"serviceId":"%s","notes":"n","status":"%s","participants":%s}
                        """.formatted(startDate, service(), status, participantsJson))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
    }

    /** Foreign-studio client with an unpaid completed lesson in January 2037. */
    private static UUID foreignClient() {
        UUID studio = UUID.fromString(FOREIGN_STUDIO);
        return QuarkusTransaction.requiringNew().call(() -> {
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Estraneo";
            client.lastName = "Pagamenti";
            client.joinedOn = LocalDateTime.of(2037, 1, 1, 0, 0);
            client.persist();
            TrainingSessionModel session = new TrainingSessionModel();
            session.studioId = studio;
            session.startDate = LocalDateTime.of(2037, 1, 11, 10, 0);
            session.status = SessionStatus.COMPLETED;
            session.persist();
            SessionParticipantModel row = new SessionParticipantModel();
            row.studioId = studio;
            row.sessionId = session.id;
            row.clientId = client.id;
            row.priceCents = 99_999;
            row.persist();
            return client.id;
        });
    }

    /**
     * One client in the given month of 2037: unpaid 3000 (day 10), paid 2000
     * (day 12), package 10000 (day 5) and noise that owes nothing. Each test uses
     * its own month so planned sessions never overlap.
     */
    private static String[] clientWithActivity(int month) {
        String m = "2037-%02d-".formatted(month);
        String clientId = createClient("Attivo");
        String unpaidSession = createSession(m + "10T10:00:00", "COMPLETED",
                participant(clientId, 3000, false, null));
        createSession(m + "12T10:00:00", "COMPLETED", participant(clientId, 2000, true, null));
        String packageId = createPackage(clientId, 10_000, m + "05T09:00:00");
        createSession(m + "15T10:00:00", "COMPLETED", participant(clientId, 700, false, packageId));
        createSession(m + "20T10:00:00", "PLANNED", participant(clientId, 500, false, null));
        createSession(m + "25T10:00:00", "COMPLETED", participant(clientId, 0, false, null));
        return new String[] { clientId, unpaidSession };
    }

    @Test
    void balanceUnpaidAndStatementOfOneClient() {
        String[] fixture = clientWithActivity(1);
        String clientId = fixture[0];

        given().when().get("/api/payments/clients/{id}/balance", clientId)
                .then().statusCode(200)
                .body("clientId", is(clientId))
                .body("chargesCents", is(15_000))
                .body("paymentsCents", is(12_000))
                .body("balanceCents", is(3000));

        given().when().get("/api/payments/clients/{id}/unpaid", clientId)
                .then().statusCode(200)
                .body("size()", is(1))
                .body("[0].sessionId", is(fixture[1]))
                .body("[0].startDate", is("2037-01-10T10:00:00"))
                .body("[0].priceCents", is(3000));

        given().queryParam("from", "2037-01-11").queryParam("to", "2037-01-31")
                .when().get("/api/payments/clients/{id}/statement", clientId)
                .then().statusCode(200)
                .body("clientId", is(clientId))
                .body("from", is("2037-01-11"))
                .body("to", is("2037-01-31"))
                .body("openingBalanceCents", is(3000))
                .body("closingBalanceCents", is(3000))
                .body("entries.type", contains("lesson", "lesson_payment"))
                .body("entries.date", contains("2037-01-12T10:00:00", "2037-01-12T10:00:00"))
                .body("entries.amountCents", contains(2000, -2000));

        given().when().get("/api/payments/clients/{id}/statement", clientId)
                .then().statusCode(200)
                .body("openingBalanceCents", is(0))
                .body("closingBalanceCents", is(3000))
                .body("entries.type", contains("package", "package_payment", "lesson", "lesson", "lesson_payment"))
                .body("entries.date", contains("2037-01-05T09:00:00", "2037-01-05T09:00:00",
                        "2037-01-10T10:00:00", "2037-01-12T10:00:00", "2037-01-12T10:00:00"));

        given().queryParam("from", "2037-02-01").queryParam("to", "2037-01-01")
                .when().get("/api/payments/clients/{id}/statement", clientId)
                .then().statusCode(400);
    }

    @Test
    void balancesListsTheStudioClients() {
        UUID foreign = foreignClient();
        String active = clientWithActivity(2)[0];
        String idle = createClient("Inattivo");
        String archived = createClient("Archiviato");
        given().when().delete("/api/clients/{id}", archived).then().statusCode(204);

        given().when().get("/api/payments/balances")
                .then().statusCode(200)
                .body("find { it.clientId == '%s' }.balanceCents".formatted(active), is(3000))
                .body("find { it.clientId == '%s' }.chargesCents".formatted(active), is(15_000))
                .body("find { it.clientId == '%s' }.balanceCents".formatted(idle), is(0))
                .body("clientId", not(hasItem(archived)))
                .body("clientId", not(hasItem(foreign.toString())));
    }

    private static String unpaidParticipantId(String clientId, int index) {
        return given().when().get("/api/payments/clients/{id}/unpaid", clientId)
                .then().statusCode(200).extract().path("[" + index + "].participantId");
    }

    private static String settleBody(String... ids) {
        return "{\"participantIds\":[" + (ids.length == 0 ? "" : "\"" + String.join("\",\"", ids) + "\"") + "]}";
    }

    @Test
    void settleMarksUnpaidLessonsAsPaidAndIsIdempotent() {
        String clientId = clientWithActivity(3)[0];
        String participantId = unpaidParticipantId(clientId, 0);
        given().contentType(ContentType.JSON).body(settleBody(participantId))
                .when().post("/api/payments/clients/{id}/settle", clientId)
                .then().statusCode(200)
                .body("clientId", is(clientId))
                .body("balanceCents", is(0));
        given().when().get("/api/payments/clients/{id}/unpaid", clientId)
                .then().statusCode(200).body("size()", is(0));
        // paid flag only: charges unchanged, payments now include the lesson
        given().when().get("/api/payments/clients/{id}/balance", clientId)
                .then().body("chargesCents", is(15_000)).body("paymentsCents", is(15_000));
        // already paid: ignored
        given().contentType(ContentType.JSON).body(settleBody(participantId))
                .when().post("/api/payments/clients/{id}/settle", clientId)
                .then().statusCode(200).body("balanceCents", is(0));
    }

    @Test
    void settleRejectsInvalidRowsAndForeignIdsWithoutChangingAnything() {
        String clientId = clientWithActivity(4)[0];
        String other = createClient("Altro");
        String unpaid = unpaidParticipantId(clientId, 0);
        String otherSession = createSession("2037-04-02T10:00:00", "COMPLETED",
                participant(other, 900, false, null));
        String otherRow = unpaidParticipantId(other, 0);
        // planned lesson of the same client
        String planned = createSession("2037-04-28T10:00:00", "PLANNED", participant(clientId, 500, false, null));
        String plannedRow = given().when().get("/api/agenda/sessions/{id}", planned)
                .then().statusCode(200).extract().path("participants[0].id");
        // lesson covered by a package
        String packageId = createPackage(clientId, 5000, "2037-04-01T09:00:00");
        String covered = createSession("2037-04-03T10:00:00", "COMPLETED",
                participant(clientId, 0, false, packageId));
        String coveredRow = given().when().get("/api/agenda/sessions/{id}", covered)
                .then().statusCode(200).extract().path("participants[0].id");

        given().contentType(ContentType.JSON).body(settleBody(unpaid, plannedRow))
                .when().post("/api/payments/clients/{id}/settle", clientId).then().statusCode(400);
        given().contentType(ContentType.JSON).body(settleBody(coveredRow))
                .when().post("/api/payments/clients/{id}/settle", clientId).then().statusCode(400);
        // another client's row, an unknown id, an unknown client
        given().contentType(ContentType.JSON).body(settleBody(otherRow))
                .when().post("/api/payments/clients/{id}/settle", clientId).then().statusCode(404);
        given().contentType(ContentType.JSON).body(settleBody(UUID.randomUUID().toString()))
                .when().post("/api/payments/clients/{id}/settle", clientId).then().statusCode(404);
        given().contentType(ContentType.JSON).body(settleBody(unpaid))
                .when().post("/api/payments/clients/{id}/settle", UUID.randomUUID()).then().statusCode(404);
        given().contentType(ContentType.JSON).body(settleBody())
                .when().post("/api/payments/clients/{id}/settle", clientId).then().statusCode(400);
        // nothing was settled by the failed calls
        given().when().get("/api/payments/clients/{id}/balance", clientId)
                .then().body("balanceCents", is(3000));
        given().when().get("/api/payments/clients/{id}/balance", other)
                .then().body("balanceCents", is(900));
        org.junit.jupiter.api.Assertions.assertNotNull(otherSession);
    }

    @Test
    void foreignAndUnknownClientsAre404() {
        UUID foreign = foreignClient();
        for (UUID id : new UUID[] { foreign, UUID.randomUUID() }) {
            given().when().get("/api/payments/clients/{id}/balance", id).then().statusCode(404);
            given().when().get("/api/payments/clients/{id}/unpaid", id).then().statusCode(404);
            given().when().get("/api/payments/clients/{id}/statement", id).then().statusCode(404);
        }
    }
}
