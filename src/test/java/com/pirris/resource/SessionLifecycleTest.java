package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDateTime;
import java.util.Map;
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
 * Session lifecycle: allowed status transitions, idempotent completion with
 * derived credit consumption, the completion check on expired or exhausted
 * packages, reschedule, and tenant isolation of complete/reschedule.
 */
@QuarkusTest
@TestSecurity(user = "lifecycle@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = SessionLifecycleTest.STUDIO))
class SessionLifecycleTest {

    static final String STUDIO = "79797979-7979-7979-7979-797979797979";
    static final String FOREIGN_STUDIO = "79790000-7979-7979-7979-797979797979";

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Ciclo","lastName":"%s"}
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
                    .body("{\"name\":\"Ciclo service\",\"durationMinutes\":60}")
                    .when().post("/api/services")
                    .then().statusCode(201)
                    .extract().path("id");
        }
        return serviceId;
    }

    private static String createPackage(String clientId, String kind, int capacity, String expiresOn) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":9000,"capacity":%d,"expiresOn":%s,
                         "paymentMethod":"CARD","paid":true,"kind":"%s"}
                        """.formatted(clientId, service(), capacity,
                        expiresOn == null ? "null" : "\"" + expiresOn + "\"", kind))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String participantDraft(String clientId, String packageId) {
        return """
                {"clientId":"%s","priceCents":0,"packageId":%s,"paymentMethod":"CASH","paid":false,"black":false}
                """.formatted(clientId, packageId == null ? "null" : "\"" + packageId + "\"");
    }

    private static String sessionDraft(String startDate, String status, String participantsJson) {
        return """
                {"startDate":"%s","durationMinutes":60,"serviceId":"%s","notes":"n","status":"%s",
                 "participants":%s}
                """.formatted(startDate, service(), status, participantsJson == null ? "null" : participantsJson);
    }

    private static String withPackage(String clientId, String packageId) {
        return "[" + participantDraft(clientId, packageId) + "]";
    }

    private static String createSession(String startDate, String status, String participantsJson) {
        return given().contentType(ContentType.JSON)
                .body(sessionDraft(startDate, status, participantsJson))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static void complete(String sessionId, int expected) {
        given().when().post("/api/agenda/sessions/{id}/complete", sessionId)
                .then().statusCode(expected);
    }

    private static void putStatus(String sessionId, String startDate, String status, int expected) {
        given().contentType(ContentType.JSON)
                .body(sessionDraft(startDate, status, null))
                .when().put("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(expected);
    }

    private static void assertStatus(String sessionId, String status) {
        given().when().get("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200)
                .body("status", is(status));
    }

    private static void assertCredits(String packageId, int used, int remaining) {
        given().when().get("/api/packages/{id}", packageId)
                .then().statusCode(200)
                .body("usedCredits", is(used))
                .body("remainingCredits", is(remaining));
    }

    @Test
    void completeConsumesOneCreditIdempotentlyAndReopenReturnsIt() {
        String clientId = createClient("Completa");
        String packageId = createPackage(clientId, "LESSONS", 3, null);
        String sessionId = createSession("2033-01-10T10:00:00", "PLANNED", withPackage(clientId, packageId));

        given().when().post("/api/agenda/sessions/{id}/complete", sessionId)
                .then().statusCode(200)
                .body("id", is(sessionId))
                .body("status", is("COMPLETED"))
                .body("participants.size()", is(1));
        assertCredits(packageId, 1, 2);
        given().when().get("/api/clients/{id}", clientId)
                .then().statusCode(200)
                .body("balanceCents", is(0));

        given().when().post("/api/agenda/sessions/{id}/complete", sessionId)
                .then().statusCode(200)
                .body("status", is("COMPLETED"));
        assertCredits(packageId, 1, 2);

        putStatus(sessionId, "2033-01-10T10:00:00", "PLANNED", 200);
        assertStatus(sessionId, "PLANNED");
        assertCredits(packageId, 0, 3);

        complete(sessionId, 200);
        assertCredits(packageId, 1, 2);
    }

    @Test
    void completeUpdatesOnlyDirectPaymentsAndPreservesParticipantIdentity() {
        String directClient = createClient("Pagamento");
        String coveredClient = createClient("Coperto");
        String packageId = createPackage(coveredClient, "LESSONS", 3, null);
        String sessionId = createSession("2033-01-15T10:00:00", "PLANNED", """
                [{"clientId":"%s","priceCents":2450,"paymentMethod":"CARD","black":true},%s]
                """.formatted(directClient, participantDraft(coveredClient, packageId)));
        var before = given().when().get("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200).extract().jsonPath();
        Map<String, Object> direct = before.getMap("participants.find { it.packageId == null }");
        Map<String, Object> covered = before.getMap("participants.find { it.packageId != null }");

        given().queryParam("paid", "invalid").when().post("/api/agenda/sessions/{id}/complete", sessionId)
                .then().statusCode(400);
        assertStatus(sessionId, "PLANNED");
        for (boolean paid : new boolean[] { true, true, false }) {
            direct.put("paid", paid);
            given().queryParam("paid", paid).when().post("/api/agenda/sessions/{id}/complete", sessionId)
                    .then().statusCode(200).body("status", is("COMPLETED"))
                    .body("participants", containsInAnyOrder(direct, covered));
            given().when().post("/api/agenda/sessions/{id}/complete", sessionId)
                    .then().statusCode(200).body("participants", containsInAnyOrder(direct, covered));
            given().when().get("/api/payments/clients/{id}/balance", directClient)
                    .then().statusCode(200).body("chargesCents", is(2450))
                    .body("paymentsCents", is(paid ? 2450 : 0))
                    .body("balanceCents", is(paid ? 0 : 2450));
            assertCredits(packageId, 1, 2);
            given().when().get("/api/packages/{id}", packageId).then().body("paid", is(true));
        }
    }

    @Test
    void exhaustedPackageRejectedAtCompletion() {
        String clientId = createClient("Esaurito");
        String packageId = createPackage(clientId, "LESSONS", 1, null);
        String first = createSession("2033-02-01T10:00:00", "PLANNED", withPackage(clientId, packageId));
        complete(first, 200);
        assertCredits(packageId, 1, 0);

        String second = createSession("2033-02-02T10:00:00", "PLANNED", "["
                + participantDraft(createClient("Diretto"), null) + "," + participantDraft(clientId, packageId) + "]");
        given().queryParam("paid", true).when().post("/api/agenda/sessions/{id}/complete", second)
                .then().statusCode(400)
                .body("message", is("Il pacchetto del partecipante " + clientId + " non ha crediti residui."));
        given().when().get("/api/agenda/sessions/{id}", second).then().statusCode(200)
                .body("status", is("PLANNED")).body("participants.find { it.packageId == null }.paid", is(false));

        putStatus(second, "2033-02-02T10:00:00", "COMPLETED", 400);
        assertStatus(second, "PLANNED");
        assertCredits(packageId, 1, 0);

        String completed = createSession("2033-02-03T10:00:00", "COMPLETED", null);
        given().contentType(ContentType.JSON).body(participantDraft(clientId, packageId))
                .when().post("/api/agenda/sessions/{id}/participants", completed)
                .then().statusCode(400)
                .body("message", containsString(clientId));
        given().when().get("/api/agenda/sessions/{id}", completed)
                .then().statusCode(200)
                .body("participants.size()", is(0));
        assertCredits(packageId, 1, 0);
    }

    @Test
    void expiredPackageRejectedAtCompletion() {
        String clientId = createClient("Scaduto");
        String packageId = createPackage(clientId, "LESSONS", 5, "2033-03-01T00:00:00");
        String sessionId = createSession("2033-03-10T10:00:00", "PLANNED", null);
        // Booking an expired package is rejected over HTTP: insert the row directly.
        QuarkusTransaction.requiringNew().run(() -> {
            SessionParticipantModel participant = new SessionParticipantModel();
            participant.studioId = UUID.fromString(STUDIO);
            participant.sessionId = UUID.fromString(sessionId);
            participant.clientId = UUID.fromString(clientId);
            participant.packageId = UUID.fromString(packageId);
            participant.persist();
        });

        given().when().post("/api/agenda/sessions/{id}/complete", sessionId)
                .then().statusCode(400)
                .body("message", is("Il pacchetto del partecipante " + clientId + " è scaduto."));
        assertStatus(sessionId, "PLANNED");
        assertCredits(packageId, 0, 5);
    }

    @Test
    void timePackageNotCreditEnforced() {
        String clientId = createClient("Tempo");
        String packageId = createPackage(clientId, "TIME", 1, "2033-12-31T00:00:00");
        String first = createSession("2033-04-01T10:00:00", "PLANNED", withPackage(clientId, packageId));
        String second = createSession("2033-04-02T10:00:00", "PLANNED", withPackage(clientId, packageId));
        complete(first, 200);
        complete(second, 200);
        assertCredits(packageId, 2, -1);
    }

    @Test
    void noShowConsumesNothingAndDisallowedTransitionsRejected() {
        String clientId = createClient("Transizioni");
        String packageId = createPackage(clientId, "LESSONS", 2, null);

        String noShow = createSession("2033-05-01T10:00:00", "PLANNED", withPackage(clientId, packageId));
        putStatus(noShow, "2033-05-01T10:00:00", "NO_SHOW", 200);
        assertCredits(packageId, 0, 2);
        complete(noShow, 400);
        putStatus(noShow, "2033-05-01T10:00:00", "COMPLETED", 400);
        assertStatus(noShow, "NO_SHOW");

        String completed = createSession("2033-05-02T10:00:00", "PLANNED", withPackage(clientId, packageId));
        complete(completed, 200);
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2033-05-02T10:00:00", "CANCELLED", null))
                .when().put("/api/agenda/sessions/{id}", completed)
                .then().statusCode(400)
                .body("message", is("Transizione di stato non consentita: COMPLETED → CANCELLED."));
        assertStatus(completed, "COMPLETED");
        assertCredits(packageId, 1, 1);

        String cancelled = createSession("2033-05-03T10:00:00", "CANCELLED", null);
        complete(cancelled, 400);
        assertStatus(cancelled, "CANCELLED");
    }

    @Test
    void movingSessionPastPackageExpiryRejected() {
        String clientId = createClient("Spostata");
        String packageId = createPackage(clientId, "LESSONS", 5, "2033-07-15T00:00:00");
        String sessionId = createSession("2033-07-10T10:00:00", "PLANNED", withPackage(clientId, packageId));
        String expected = "Il pacchetto del partecipante " + clientId + " è scaduto.";

        given().contentType(ContentType.JSON)
                .body("{\"startDate\":\"2033-07-20T10:00:00\"}")
                .when().post("/api/agenda/sessions/{id}/reschedule", sessionId)
                .then().statusCode(400)
                .body("message", is(expected));

        given().contentType(ContentType.JSON)
                .body(sessionDraft("2033-07-20T10:00:00", "PLANNED", null))
                .when().put("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(400)
                .body("message", is(expected));

        given().when().get("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200)
                .body("startDate", startsWith("2033-07-10T10:00"));

        given().contentType(ContentType.JSON)
                .body("{\"startDate\":\"2033-07-12T10:00:00\"}")
                .when().post("/api/agenda/sessions/{id}/reschedule", sessionId)
                .then().statusCode(200);
    }

    @Test
    void zeroPriceLessonsHiddenFromHistory() {
        String clientId = createClient("Gratuita");
        String sessionId = createSession("2033-08-01T10:00:00", "PLANNED", withPackage(clientId, null));
        complete(sessionId, 200);
        given().when().get("/api/clients/{id}", clientId)
                .then().statusCode(200)
                .body("balanceCents", is(0))
                .body("history.size()", is(0));
    }

    @Test
    void reschedule() {
        String moved = createSession("2033-06-10T10:00:00", "PLANNED", null);
        given().contentType(ContentType.JSON)
                .body("{\"startDate\":\"2033-06-10T14:00:00\",\"durationMinutes\":90}")
                .when().post("/api/agenda/sessions/{id}/reschedule", moved)
                .then().statusCode(200)
                .body("startDate", startsWith("2033-06-10T14:00"))
                .body("durationMinutes", is(90))
                .body("status", is("PLANNED"));

        createSession("2033-06-10T17:00:00", "PLANNED", null);
        given().contentType(ContentType.JSON)
                .body("{\"startDate\":\"2033-06-10T16:30:00\"}")
                .when().post("/api/agenda/sessions/{id}/reschedule", moved)
                .then().statusCode(409);
        given().when().get("/api/agenda/sessions/{id}", moved)
                .then().statusCode(200)
                .body("startDate", startsWith("2033-06-10T14:00"));

        given().contentType(ContentType.JSON)
                .body("{\"durationMinutes\":60}")
                .when().post("/api/agenda/sessions/{id}/reschedule", moved)
                .then().statusCode(400);

        String completed = createSession("2033-06-11T10:00:00", "COMPLETED", null);
        given().contentType(ContentType.JSON)
                .body("{\"startDate\":\"2033-06-11T12:00:00\"}")
                .when().post("/api/agenda/sessions/{id}/reschedule", completed)
                .then().statusCode(400)
                .body("message", is("Solo una sessione pianificata o provvisoria può essere spostata."));
    }

    @Test
    void foreignSessionsInvisibleAndNotCounted() {
        String clientId = createClient("Isolato");
        String packageId = createPackage(clientId, "LESSONS", 1, null);
        LocalDateTime foreignStart = LocalDateTime.of(2033, 7, 1, 10, 0);
        UUID foreignSessionId = QuarkusTransaction.requiringNew().call(() -> {
            UUID studio = UUID.fromString(FOREIGN_STUDIO);
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Foreign";
            client.lastName = "Client";
            client.joinedOn = LocalDateTime.now();
            client.persist();
            TrainingSessionModel completed = new TrainingSessionModel();
            completed.studioId = studio;
            completed.startDate = LocalDateTime.of(2033, 7, 2, 10, 0);
            completed.status = SessionStatus.COMPLETED;
            completed.persist();
            SessionParticipantModel participant = new SessionParticipantModel();
            participant.studioId = studio;
            participant.sessionId = completed.id;
            participant.clientId = client.id;
            participant.packageId = UUID.fromString(packageId);
            participant.persist();
            TrainingSessionModel planned = new TrainingSessionModel();
            planned.studioId = studio;
            planned.startDate = foreignStart;
            planned.status = SessionStatus.PLANNED;
            planned.persist();
            return planned.id;
        });

        given().queryParam("paid", true).when().post("/api/agenda/sessions/{id}/complete", foreignSessionId)
                .then().statusCode(404);
        given().contentType(ContentType.JSON)
                .body("{\"startDate\":\"2033-07-01T15:00:00\"}")
                .when().post("/api/agenda/sessions/{id}/reschedule", foreignSessionId)
                .then().statusCode(404);
        TrainingSessionModel foreign = QuarkusTransaction.requiringNew()
                .call(() -> TrainingSessionModel.<TrainingSessionModel>findById(foreignSessionId));
        assertEquals(SessionStatus.PLANNED, foreign.status);
        assertEquals(foreignStart, foreign.startDate);

        assertCredits(packageId, 0, 1);
        String own = createSession("2033-07-03T10:00:00", "PLANNED", withPackage(clientId, packageId));
        complete(own, 200);
        assertCredits(packageId, 1, 0);
    }
}
