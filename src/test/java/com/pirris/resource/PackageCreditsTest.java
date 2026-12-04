package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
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
 * Derived package credits (used = participants with the package whose session
 * is completed, remaining = capacity − used) and the booking-time expiry check,
 * with tenant isolation of the counted rows.
 */
@QuarkusTest
@TestSecurity(user = "credits@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = PackageCreditsTest.STUDIO))
class PackageCreditsTest {

    static final String STUDIO = "77777777-7777-7777-7777-777777777777";
    static final String FOREIGN_STUDIO = "77770000-7777-7777-7777-777777777777";

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Crediti","lastName":"%s"}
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
                    .body("{\"name\":\"Crediti service\",\"durationMinutes\":60}")
                    .when().post("/api/services")
                    .then().statusCode(201)
                    .extract().path("id");
        }
        return serviceId;
    }

    private static String createPackage(String clientId, int capacity, String expiresOn) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":9000,"capacity":%d,"expiresOn":%s,
                         "paymentMethod":"CARD","kind":"LESSONS"}
                        """.formatted(clientId, service(), capacity,
                        expiresOn == null ? "null" : "\"" + expiresOn + "\""))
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

    private static void postSession(String startDate, String status, String participantsJson, int expected) {
        given().contentType(ContentType.JSON)
                .body(sessionDraft(startDate, status, participantsJson))
                .when().post("/api/agenda/sessions")
                .then().statusCode(expected);
    }

    private static void assertCredits(String packageId, int used, int remaining) {
        given().when().get("/api/packages/{id}", packageId)
                .then().statusCode(200)
                .body("usedCredits", is(used))
                .body("remainingCredits", is(remaining));
    }

    private static long sessionsAt(LocalDateTime start) {
        return QuarkusTransaction.requiringNew().call(() -> TrainingSessionModel.count(
                "studioId = ?1 and startDate = ?2", UUID.fromString(STUDIO), start));
    }

    @Test
    void creditsDerivedFromCompletedSessions() {
        String clientId = createClient("Derivati");
        String packageId = createPackage(clientId, 3, null);
        assertCredits(packageId, 0, 3);
        String withPackage = "[" + participantDraft(clientId, packageId) + "]";

        postSession("2032-01-05T10:00:00", "PLANNED", withPackage, 201);
        assertCredits(packageId, 0, 3);

        postSession("2032-01-06T10:00:00", "COMPLETED", withPackage, 201);
        assertCredits(packageId, 1, 2);
        given().queryParam("clientId", clientId)
                .when().get("/api/packages")
                .then().statusCode(200)
                .body("size()", is(1))
                .body("[0].id", is(packageId))
                .body("[0].usedCredits", is(1))
                .body("[0].bookedCredits", is(1))
                .body("[0].remainingCredits", is(2));

        postSession("2032-01-07T10:00:00", "CANCELLED", withPackage, 201);
        postSession("2032-01-08T10:00:00", "NO_SHOW", withPackage, 201);
        postSession("2032-01-09T10:00:00", "PROVISIONAL", withPackage, 201);
        assertCredits(packageId, 1, 2);
        given().when().get("/api/packages/{id}", packageId).then().body("bookedCredits", is(2));
    }

    @Test
    void expiredPackageRejectedAtBooking() {
        String clientId = createClient("Scaduto");
        String expired = createPackage(clientId, 5, "2032-02-01T00:00:00");
        String valid = createPackage(clientId, 5, "2032-12-31T00:00:00");

        postSession("2032-03-01T10:00:00", "PLANNED", "[" + participantDraft(clientId, expired) + "]", 400);
        assertEquals(0L, sessionsAt(LocalDateTime.of(2032, 3, 1, 10, 0)));

        String sessionId = given().contentType(ContentType.JSON)
                .body(sessionDraft("2032-03-01T12:00:00", "PLANNED", null))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
        given().contentType(ContentType.JSON).body(participantDraft(clientId, expired))
                .when().post("/api/agenda/sessions/{id}/participants", sessionId)
                .then().statusCode(400);
        String participantId = given().contentType(ContentType.JSON).body(participantDraft(clientId, null))
                .when().post("/api/agenda/sessions/{id}/participants", sessionId)
                .then().statusCode(201)
                .extract().path("id");
        given().contentType(ContentType.JSON).body(participantDraft(clientId, expired))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", sessionId, participantId)
                .then().statusCode(400);
        given().contentType(ContentType.JSON).body(participantDraft(clientId, valid))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", sessionId, participantId)
                .then().statusCode(200)
                .body("packageId", is(valid));

        postSession("2032-03-02T10:00:00", "PLANNED", "[" + participantDraft(clientId, valid) + "]", 201);
    }

    @Test
    void foreignRowsNotCounted() {
        String clientId = createClient("Isolato");
        String packageId = createPackage(clientId, 2, null);
        UUID foreignPackageId = QuarkusTransaction.requiringNew().call(() -> {
            UUID studio = UUID.fromString(FOREIGN_STUDIO);
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Foreign";
            client.lastName = "Client";
            client.joinedOn = LocalDateTime.now();
            client.persist();
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = studio;
            service.name = "Foreign service";
            service.persist();
            LessonPackageModel lessonPackage = new LessonPackageModel();
            lessonPackage.studioId = studio;
            lessonPackage.clientId = client.id;
            lessonPackage.serviceId = service.id;
            lessonPackage.purchasedOn = LocalDateTime.now();
            lessonPackage.persist();
            TrainingSessionModel session = new TrainingSessionModel();
            session.studioId = studio;
            session.startDate = LocalDateTime.of(2032, 5, 1, 10, 0);
            session.status = SessionStatus.COMPLETED;
            session.persist();
            SessionParticipantModel participant = new SessionParticipantModel();
            participant.studioId = studio;
            participant.sessionId = session.id;
            participant.clientId = client.id;
            participant.packageId = UUID.fromString(packageId);
            participant.persist();
            return lessonPackage.id;
        });
        assertCredits(packageId, 0, 2);
        given().when().get("/api/packages/{id}", foreignPackageId)
                .then().statusCode(404);
    }
}
