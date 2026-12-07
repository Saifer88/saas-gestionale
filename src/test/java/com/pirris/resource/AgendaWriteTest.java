package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.CourseModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.UnavailabilityModel;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;

import org.junit.jupiter.api.Test;

/**
 * Write endpoints of the Agenda view: sessions with participants (create,
 * update, physical delete with cascade), single participants and
 * unavailability blocks, with validation, enum JSON as Java names and 404 on
 * unknown, mismatched or foreign-studio ids.
 */
@QuarkusTest
@TestSecurity(user = "agenda@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = AgendaWriteTest.STUDIO))
class AgendaWriteTest {

    static final String STUDIO = "66666666-6666-6666-6666-666666666666";
    static final String FOREIGN_STUDIO = "67676767-6767-6767-6767-676767676767";

    private static String participantDraft(String clientId, String packageId, long priceCents, String paymentMethod) {
        return """
                {"clientId":"%s","priceCents":%d,"packageId":%s,"paymentMethod":"%s","paid":false,"black":false}
                """.formatted(clientId, priceCents, packageId == null ? "null" : "\"" + packageId + "\"", paymentMethod);
    }

    private static String sessionDraft(String startDate, String status, String serviceId, String courseId,
            String participantsJson) {
        return """
                {"startDate":"%s","durationMinutes":45,"serviceId":%s,"courseId":%s,
                 "notes":"n","status":"%s","participants":%s}
                """.formatted(startDate,
                serviceId == null ? "null" : "\"" + serviceId + "\"",
                courseId == null ? "null" : "\"" + courseId + "\"",
                status, participantsJson == null ? "null" : participantsJson);
    }

    private static String unavailabilityDraft(String start, String end, String reason) {
        return """
                {"startDate":"%s","endDate":"%s","reason":"%s","allDay":false,"notes":"n"}
                """.formatted(start, end, reason);
    }

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Agenda","lastName":"%s"}
                        """.formatted(lastName))
                .when().post("/api/clients")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String createSession(String startDate, String participantsJson) {
        return given().contentType(ContentType.JSON)
                .body(sessionDraft(startDate, "PLANNED", null, null, participantsJson))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
    }

    @Test
    void batchCreatesIndependentSessionsWithSharedParticipants() {
        String client = createClient("Batch");
        String service = createService("Batch");
        String participants = "[" + participantDraft(client, null, 4500, "CARD") + "]";
        var response = given().contentType(ContentType.JSON)
                .body("""
                        {"sessions":[%s,%s]}
                        """.formatted(
                        sessionDraft("2031-04-07T09:00:00", "PLANNED", service, null, participants),
                        sessionDraft("2031-04-09T15:30:00", "PLANNED", service, null, participants)))
                .when().post("/api/agenda/sessions/batch")
                .then().statusCode(201)
                .body("size()", is(2))
                .body("[0].participants[0].clientId", is(client))
                .body("[1].participants[0].priceCents", is(4500))
                .extract().jsonPath();

        given().when().delete("/api/agenda/sessions/{id}", response.getString("[0].id"))
                .then().statusCode(204);
        given().when().get("/api/agenda/sessions/{id}", response.getString("[1].id"))
                .then().statusCode(200);
    }

    @Test
    void overlappingBatchRollsBackEveryRowAndIdentifiesTheConflict() {
        given().contentType(ContentType.JSON)
                .body("""
                        {"sessions":[%s,%s]}
                        """.formatted(
                        sessionDraft("2031-04-08T09:00:00", "PLANNED", null, null, null),
                        sessionDraft("2031-04-08T09:30:00", "PLANNED", null, null, null)))
                .when().post("/api/agenda/sessions/batch")
                .then().statusCode(409)
                .body("code", is("SESSION_BATCH_ROW"))
                .body("details[0]", is("1"));

        given().queryParam("from", "2031-04-08").queryParam("to", "2031-04-08")
                .when().get("/api/agenda/sessions")
                .then().statusCode(200).body("size()", is(0));
    }

    @Test
    void batchValidatesThePackageAtEachLessonDate() {
        String client = createClient("BatchExpiry");
        String service = createService("BatchExpiry");
        String lessonPackage = createPackage(client, service);
        QuarkusTransaction.requiringNew().run(() -> {
            LessonPackageModel stored = LessonPackageModel.findById(UUID.fromString(lessonPackage));
            stored.expiresOn = LocalDateTime.parse("2031-05-01T23:59:59");
        });
        String participants = "[" + participantDraft(client, lessonPackage, 0, "CARD") + "]";

        given().contentType(ContentType.JSON)
                .body("""
                        {"sessions":[%s,%s]}
                        """.formatted(
                        sessionDraft("2031-05-01T09:00:00", "PLANNED", service, null, participants),
                        sessionDraft("2031-05-02T09:00:00", "PLANNED", service, null, participants)))
                .when().post("/api/agenda/sessions/batch")
                .then().statusCode(400)
                .body("code", is("SESSION_BATCH_ROW"))
                .body("details[0]", is("1"));

        given().queryParam("clientId", client).when().get("/api/agenda/sessions")
                .then().statusCode(200).body("size()", is(0));
    }

    private static String createService(String name) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"name":"%s","durationMinutes":60}
                        """.formatted(name))
                .when().post("/api/services")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String createPackage(String clientId, String serviceId) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":10000,"paymentMethod":"CARD","kind":"LESSONS"}
                        """.formatted(clientId, serviceId))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String addParticipant(String sessionId, String clientId) {
        return given().contentType(ContentType.JSON).body(participantDraft(clientId, null, 3000, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", sessionId)
                .then().statusCode(201)
                .extract().path("id");
    }

    /** Foreign-studio fixtures: [serviceId, clientId, packageId, courseId, sessionId, unavailabilityId]. */
    private static UUID[] foreignFixtures() {
        return QuarkusTransaction.requiringNew().call(() -> {
            UUID studio = UUID.fromString(FOREIGN_STUDIO);
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = studio;
            service.name = "Foreign service";
            service.persist();
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Foreign";
            client.lastName = "Client";
            client.joinedOn = LocalDateTime.now();
            client.persist();
            LessonPackageModel lessonPackage = new LessonPackageModel();
            lessonPackage.studioId = studio;
            lessonPackage.clientId = client.id;
            lessonPackage.serviceId = service.id;
            lessonPackage.purchasedOn = LocalDateTime.now();
            lessonPackage.persist();
            CourseModel course = new CourseModel();
            course.studioId = studio;
            course.name = "Foreign course";
            course.weekday = 3;
            course.startTime = LocalTime.of(9, 0);
            course.persist();
            TrainingSessionModel session = new TrainingSessionModel();
            session.studioId = studio;
            session.startDate = LocalDateTime.of(2030, 1, 1, 9, 0);
            session.persist();
            SessionParticipantModel participant = new SessionParticipantModel();
            participant.studioId = studio;
            participant.sessionId = session.id;
            participant.clientId = client.id;
            participant.persist();
            UnavailabilityModel block = new UnavailabilityModel();
            block.studioId = studio;
            block.startDate = LocalDateTime.of(2030, 1, 2, 9, 0);
            block.endDate = LocalDateTime.of(2030, 1, 2, 12, 0);
            block.reason = "Foreign";
            block.persist();
            return new UUID[] { service.id, client.id, lessonPackage.id, course.id, session.id, block.id };
        });
    }

    @Test
    void createSessionWithEnumJavaNames() {
        String clientId = createClient("Enum");
        String participants = "[" + participantDraft(clientId, null, 3500, "CARD") + "]";
        String id = given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-15T10:00:00", "COMPLETED", null, null, participants))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .body("status", is("COMPLETED"))
                .body("durationMinutes", is(45))
                .body("participants.size()", is(1))
                .body("participants[0].clientId", is(clientId))
                .body("participants[0].priceCents", is(3500))
                .body("participants[0].paymentMethod", is("CARD"))
                .extract().path("id");
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-15T12:00:00", "completed", null, null, null))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .body("status", is("COMPLETED"))
                .body("participants.size()", is(0));
        given().queryParam("view", "DAY").queryParam("reference", "2030-03-15")
                .when().get("/api/agenda")
                .then().statusCode(200)
                .body("id", hasItem(id))
                .body("find { it.id == '%s' }.status".formatted(id), is("COMPLETED"))
                .body("find { it.id == '%s' }.clientIds".formatted(id), hasItem(clientId))
                // The calendar carries each participant's price and flags (no per-session fetch).
                .body("find { it.id == '%s' }.participants.size()".formatted(id), is(1))
                .body("find { it.id == '%s' }.participants[0].clientId".formatted(id), is(clientId))
                .body("find { it.id == '%s' }.participants[0].priceCents".formatted(id), is(3500))
                .body("find { it.id == '%s' }.participants[0].paid".formatted(id), is(false))
                .body("find { it.id == '%s' }.participants[0].black".formatted(id), is(false));
        given().when().get("/api/agenda/sessions/{id}", id)
                .then().statusCode(200)
                .body("participants[0].paymentMethod", is("CARD"));
    }

    @Test
    void createSessionWithOwnReferences() {
        String clientId = createClient("Riferimenti");
        String serviceId = createService("Agenda service");
        String courseId = given().contentType(ContentType.JSON)
                .body("""
                        {"name":"Agenda course","weekday":1,"startTime":"18:00:00","maxCapacity":5}
                        """)
                .when().post("/api/courses")
                .then().statusCode(201)
                .extract().path("id");
        String packageId = createPackage(clientId, serviceId);
        String participants = "[" + participantDraft(clientId, packageId, 0, "CASH") + "]";
        String id = given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-16T10:00:00", "PLANNED", serviceId, courseId, participants))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .body("serviceId", is(serviceId))
                .body("courseId", is(courseId))
                .body("participants[0].packageId", is(packageId))
                .extract().path("id");
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-16T11:00:00", "PLANNED", serviceId, null, null))
                .when().put("/api/agenda/sessions/{id}", id)
                .then().statusCode(200)
                .body("serviceId", is(serviceId))
                .body("courseId", nullValue())
                .body("participants[0].packageId", is(packageId));
    }

    @Test
    void updateSessionReplacesOrKeepsParticipants() {
        String first = createClient("Primo");
        String second = createClient("Secondo");
        String third = createClient("Terzo");
        String id = createSession("2030-03-17T10:00:00", "[" + participantDraft(first, null, 3000, "CASH") + "]");
        String replaced = "[" + participantDraft(second, null, 2000, "CARD") + ","
                + participantDraft(third, null, 2000, "CASH") + "]";
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-17T11:00:00", "PLANNED", null, null, replaced))
                .when().put("/api/agenda/sessions/{id}", id)
                .then().statusCode(200)
                .body("id", is(id))
                .body("participants.size()", is(2))
                .body("participants.clientId", hasItem(second))
                .body("participants.clientId", hasItem(third));
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-17T12:00:00", "CANCELLED", null, null, null))
                .when().put("/api/agenda/sessions/{id}", id)
                .then().statusCode(200)
                .body("status", is("CANCELLED"))
                .body("participants.size()", is(2));
        QuarkusTransaction.requiringNew().run(() -> {
            UUID sessionId = UUID.fromString(id);
            assertEquals(2L, SessionParticipantModel.count("sessionId", sessionId));
            assertEquals(0L, SessionParticipantModel.count("sessionId = ?1 and clientId = ?2",
                    sessionId, UUID.fromString(first)));
        });
    }

    @Test
    void participantCrud() {
        String clientId = createClient("Partecipante");
        String sessionId = createSession("2030-03-18T10:00:00", null);
        String participantId = given().contentType(ContentType.JSON)
                .body(participantDraft(clientId, null, 3000, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", sessionId)
                .then().statusCode(201)
                .body("sessionId", is(sessionId))
                .body("clientId", is(clientId))
                .body("paymentMethod", is("CASH"))
                .extract().path("id");
        given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","priceCents":4000,"paymentMethod":"CARD","paid":true,"black":true}
                        """.formatted(clientId))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", sessionId, participantId)
                .then().statusCode(200)
                .body("id", is(participantId))
                .body("priceCents", is(4000))
                .body("paymentMethod", is("CARD"))
                .body("paid", is(true))
                .body("black", is(true));
        given().when().get("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200)
                .body("participants.size()", is(1))
                .body("participants[0].priceCents", is(4000));
        given().when().delete("/api/agenda/sessions/{id}/participants/{participantId}", sessionId, participantId)
                .then().statusCode(204);
        given().when().get("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200)
                .body("participants.size()", is(0));
    }

    @Test
    void deleteSessionCascadesParticipants() {
        String first = createClient("Cascata1");
        String second = createClient("Cascata2");
        String id = createSession("2030-03-19T10:00:00", "[" + participantDraft(first, null, 3000, "CASH") + ","
                + participantDraft(second, null, 3000, "CASH") + "]");
        QuarkusTransaction.requiringNew().run(() ->
                assertEquals(2L, SessionParticipantModel.count("sessionId", UUID.fromString(id))));
        given().when().delete("/api/agenda/sessions/{id}", id)
                .then().statusCode(204);
        given().when().get("/api/agenda/sessions/{id}", id)
                .then().statusCode(404);
        QuarkusTransaction.requiringNew().run(() -> {
            UUID sessionId = UUID.fromString(id);
            assertNull(TrainingSessionModel.findById(sessionId));
            assertEquals(0L, SessionParticipantModel.count("sessionId", sessionId));
        });
        given().when().delete("/api/agenda/sessions/{id}", id)
                .then().statusCode(404);
    }

    @Test
    void invalidDraftsAre400() {
        given().contentType(ContentType.JSON)
                .body("{\"durationMinutes\":45,\"status\":\"PLANNED\"}")
                .when().post("/api/agenda/sessions")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-20T10:00:00", "PLANNED", null, null,
                        "[{\"priceCents\":3000,\"paymentMethod\":\"CASH\"}]"))
                .when().post("/api/agenda/sessions")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        String sessionId = createSession("2030-03-20T11:00:00", null);
        given().contentType(ContentType.JSON)
                .body("{\"priceCents\":3000}")
                .when().post("/api/agenda/sessions/{id}/participants", sessionId)
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        given().contentType(ContentType.JSON)
                .body(unavailabilityDraft("2030-03-20T10:00:00", "2030-03-20T09:00:00", "Rovescio"))
                .when().post("/api/agenda/unavailabilities")
                .then().statusCode(400)
                .body("error", is("Bad Request"))
                .body("message", is("La fine deve essere successiva all'inizio."));
        given().contentType(ContentType.JSON)
                .body(unavailabilityDraft("2030-03-20T10:00:00", "2030-03-20T10:00:00", "Vuoto"))
                .when().post("/api/agenda/unavailabilities")
                .then().statusCode(400)
                .body("error", is("Bad Request"));
        given().contentType(ContentType.JSON)
                .body("{\"startDate\":\"2030-03-20T10:00:00\"}")
                .when().post("/api/agenda/unavailabilities")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
    }

    @Test
    void unknownAndMismatchedIdsAre404() {
        UUID unknown = UUID.randomUUID();
        String clientId = createClient("Sconosciuti");
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-21T10:00:00", "PLANNED", null, null, null))
                .when().put("/api/agenda/sessions/{id}", unknown)
                .then().statusCode(404);
        given().when().delete("/api/agenda/sessions/{id}", unknown).then().statusCode(404);
        given().contentType(ContentType.JSON).body(participantDraft(clientId, null, 3000, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", unknown)
                .then().statusCode(404);

        String sessionA = createSession("2030-03-21T11:00:00", null);
        String sessionB = createSession("2030-03-21T12:00:00", null);
        String participantOfA = addParticipant(sessionA, clientId);
        given().contentType(ContentType.JSON).body(participantDraft(unknown.toString(), null, 3000, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", sessionA)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(participantDraft(clientId, unknown.toString(), 3000, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", sessionA)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(participantDraft(clientId, null, 3000, "CASH"))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", sessionA, unknown)
                .then().statusCode(404);
        given().when().delete("/api/agenda/sessions/{id}/participants/{participantId}", sessionA, unknown)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(participantDraft(clientId, null, 9999, "CASH"))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", sessionB, participantOfA)
                .then().statusCode(404);
        given().when().delete("/api/agenda/sessions/{id}/participants/{participantId}", sessionB, participantOfA)
                .then().statusCode(404);
        given().when().get("/api/agenda/sessions/{id}", sessionA)
                .then().statusCode(200)
                .body("participants.id", hasItem(participantOfA))
                .body("participants[0].priceCents", is(3000));

        given().contentType(ContentType.JSON)
                .body(unavailabilityDraft("2030-03-21T10:00:00", "2030-03-21T11:00:00", "X"))
                .when().put("/api/agenda/unavailabilities/{id}", unknown)
                .then().statusCode(404);
        given().when().delete("/api/agenda/unavailabilities/{id}", unknown).then().statusCode(404);
    }

    @Test
    void foreignStudioIdsAre404AndPersistNothing() {
        UUID[] foreign = foreignFixtures();
        String foreignService = foreign[0].toString();
        String foreignClient = foreign[1].toString();
        String foreignPackage = foreign[2].toString();
        String foreignCourse = foreign[3].toString();
        UUID foreignSession = foreign[4];
        UUID foreignBlock = foreign[5];
        String ownClient = createClient("Proprio");
        String marker = "2031-07-07T07:07:00";

        // Foreign references in a create draft: 404 and nothing persisted.
        given().contentType(ContentType.JSON)
                .body(sessionDraft(marker, "PLANNED", foreignService, null, null))
                .when().post("/api/agenda/sessions")
                .then().statusCode(404);
        given().contentType(ContentType.JSON)
                .body(sessionDraft(marker, "PLANNED", null, foreignCourse, null))
                .when().post("/api/agenda/sessions")
                .then().statusCode(404);
        given().contentType(ContentType.JSON)
                .body(sessionDraft(marker, "PLANNED", null, null,
                        "[" + participantDraft(foreignClient, null, 3000, "CASH") + "]"))
                .when().post("/api/agenda/sessions")
                .then().statusCode(404);
        given().contentType(ContentType.JSON)
                .body(sessionDraft(marker, "PLANNED", null, null,
                        "[" + participantDraft(ownClient, foreignPackage, 3000, "CASH") + "]"))
                .when().post("/api/agenda/sessions")
                .then().statusCode(404);

        // Foreign references in an update or participant draft of an own session.
        String ownSession = createSession("2030-03-22T10:00:00",
                "[" + participantDraft(ownClient, null, 3000, "CASH") + "]");
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-22T11:00:00", "PLANNED", null, null,
                        "[" + participantDraft(foreignClient, null, 3000, "CASH") + "]"))
                .when().put("/api/agenda/sessions/{id}", ownSession)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(participantDraft(foreignClient, null, 3000, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", ownSession)
                .then().statusCode(404);
        given().when().get("/api/agenda/sessions/{id}", ownSession)
                .then().statusCode(200)
                .body("participants.size()", is(1))
                .body("participants[0].clientId", is(ownClient));

        // Foreign session and unavailability are invisible.
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-22T12:00:00", "CANCELLED", null, null, "[]"))
                .when().put("/api/agenda/sessions/{id}", foreignSession)
                .then().statusCode(404);
        given().when().delete("/api/agenda/sessions/{id}", foreignSession).then().statusCode(404);
        given().contentType(ContentType.JSON).body(participantDraft(ownClient, null, 3000, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", foreignSession)
                .then().statusCode(404);
        given().contentType(ContentType.JSON)
                .body(unavailabilityDraft("2030-03-22T10:00:00", "2030-03-22T11:00:00", "Hacked"))
                .when().put("/api/agenda/unavailabilities/{id}", foreignBlock)
                .then().statusCode(404);
        given().when().delete("/api/agenda/unavailabilities/{id}", foreignBlock).then().statusCode(404);

        QuarkusTransaction.requiringNew().run(() -> {
            assertEquals(0L, TrainingSessionModel.count("startDate", LocalDateTime.parse(marker)));
            TrainingSessionModel session = TrainingSessionModel.findById(foreignSession);
            assertNotNull(session);
            assertEquals("planned", session.status.raw());
            assertEquals(1L, SessionParticipantModel.count("sessionId", foreignSession));
            UnavailabilityModel block = UnavailabilityModel.findById(foreignBlock);
            assertNotNull(block);
            assertEquals("Foreign", block.reason);
        });
    }

    @Test
    void unavailabilityCrud() {
        String id = given().contentType(ContentType.JSON)
                .body(unavailabilityDraft("2030-03-23T09:00:00", "2030-03-23T12:00:00", "Ferie"))
                .when().post("/api/agenda/unavailabilities")
                .then().statusCode(201)
                .body("reason", is("Ferie"))
                .body("allDay", is(false))
                .extract().path("id");
        given().queryParam("view", "DAY").queryParam("reference", "2030-03-23")
                .when().get("/api/agenda")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.type".formatted(id), is("UNAVAILABILITY"));
        given().contentType(ContentType.JSON)
                .body(unavailabilityDraft("2030-03-23T10:00:00", "2030-03-23T18:00:00", "Visita"))
                .when().put("/api/agenda/unavailabilities/{id}", id)
                .then().statusCode(200)
                .body("id", is(id))
                .body("reason", is("Visita"));
        given().contentType(ContentType.JSON)
                .body(unavailabilityDraft("2030-03-23T10:00:00", "2030-03-23T08:00:00", "Rovescio"))
                .when().put("/api/agenda/unavailabilities/{id}", id)
                .then().statusCode(400);
        given().when().get("/api/agenda/unavailabilities/{id}", id)
                .then().statusCode(200)
                .body("reason", is("Visita"));
        given().when().delete("/api/agenda/unavailabilities/{id}", id)
                .then().statusCode(204);
        given().when().get("/api/agenda/unavailabilities/{id}", id)
                .then().statusCode(404);
        given().when().delete("/api/agenda/unavailabilities/{id}", id)
                .then().statusCode(404);
    }

    @Test
    void packageOfAnotherClientIs400() {
        String owner = createClient("Titolare");
        String other = createClient("Altro");
        String packageId = createPackage(owner, createService("Titolare service"));
        String marker = "2030-03-25T10:00:00";
        given().contentType(ContentType.JSON)
                .body(sessionDraft(marker, "PLANNED", null, null,
                        "[" + participantDraft(other, packageId, 0, "CASH") + "]"))
                .when().post("/api/agenda/sessions")
                .then().statusCode(400)
                .body("error", is("Bad Request"))
                .body("message", is("Il pacchetto non appartiene al cliente."));
        String sessionId = createSession("2030-03-25T11:00:00", null);
        given().contentType(ContentType.JSON).body(participantDraft(other, packageId, 0, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", sessionId)
                .then().statusCode(400);
        String participantId = addParticipant(sessionId, other);
        given().contentType(ContentType.JSON).body(participantDraft(other, packageId, 0, "CASH"))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", sessionId, participantId)
                .then().statusCode(400);
        given().when().get("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200)
                .body("participants.size()", is(1))
                .body("participants[0].packageId", nullValue());
        QuarkusTransaction.requiringNew().run(() -> assertEquals(0L,
                SessionParticipantModel.count("packageId", UUID.fromString(packageId))));
    }

    @Test
    void packageOfAnotherServiceIs400() {
        String message = "Il pacchetto non è valido per il servizio della sessione.";
        String clientId = createClient("Servizio");
        String serviceA = createService("Servizio A");
        String serviceB = createService("Servizio B");
        String packageId = createPackage(clientId, serviceA);
        String withPackage = "[" + participantDraft(clientId, packageId, 0, "CASH") + "]";
        // create: another service or no service is rejected, the package's service is accepted
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T08:00:00", "PLANNED", serviceB, null, withPackage))
                .when().post("/api/agenda/sessions")
                .then().statusCode(400)
                .body("message", is(message));
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T08:00:00", "PLANNED", null, null, withPackage))
                .when().post("/api/agenda/sessions")
                .then().statusCode(400)
                .body("message", is(message));
        QuarkusTransaction.requiringNew().run(() -> assertEquals(0L,
                TrainingSessionModel.count("startDate", LocalDateTime.of(2030, 3, 26, 8, 0))));
        String sessionId = given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T08:00:00", "PLANNED", serviceA, null, withPackage))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .body("participants[0].packageId", is(packageId))
                .extract().path("id");
        // update with participants resent, then with only the service changed
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T08:00:00", "PLANNED", serviceB, null, withPackage))
                .when().put("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(400)
                .body("message", is(message));
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T08:00:00", "PLANNED", serviceB, null, null))
                .when().put("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(400)
                .body("message", is(message));
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T08:00:00", "PLANNED", null, null, null))
                .when().put("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(400);
        given().when().get("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200)
                .body("serviceId", is(serviceA))
                .body("participants[0].packageId", is(packageId));
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T09:00:00", "PLANNED", serviceA, null, withPackage))
                .when().put("/api/agenda/sessions/{id}", sessionId)
                .then().statusCode(200)
                .body("participants[0].packageId", is(packageId));
        // add / update participant on a session of another service
        String otherSession = given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T11:00:00", "PLANNED", serviceB, null, null))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
        given().contentType(ContentType.JSON).body(participantDraft(clientId, packageId, 0, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", otherSession)
                .then().statusCode(400)
                .body("message", is(message));
        String participantId = addParticipant(otherSession, clientId);
        given().contentType(ContentType.JSON).body(participantDraft(clientId, packageId, 0, "CASH"))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", otherSession, participantId)
                .then().statusCode(400)
                .body("message", is(message));
        given().when().get("/api/agenda/sessions/{id}", otherSession)
                .then().statusCode(200)
                .body("participants.size()", is(1))
                .body("participants[0].packageId", nullValue());
        // add / update participant on a session of the package's service
        String sameSession = given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-26T13:00:00", "PLANNED", serviceA, null, null))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
        String added = given().contentType(ContentType.JSON).body(participantDraft(clientId, packageId, 0, "CASH"))
                .when().post("/api/agenda/sessions/{id}/participants", sameSession)
                .then().statusCode(201)
                .body("packageId", is(packageId))
                .extract().path("id");
        given().contentType(ContentType.JSON).body(participantDraft(clientId, packageId, 0, "CARD"))
                .when().put("/api/agenda/sessions/{id}/participants/{participantId}", sameSession, added)
                .then().statusCode(200)
                .body("packageId", is(packageId));
    }

    @Test
    void archivedServicePackageStaysUsable() {
        String clientId = createClient("Archiviato");
        String serviceId = createService("Servizio archiviato");
        String packageId = createPackage(clientId, serviceId);
        given().when().delete("/api/services/{id}", serviceId).then().statusCode(204);
        given().contentType(ContentType.JSON)
                .body(sessionDraft("2030-03-27T10:00:00", "PLANNED", serviceId, null,
                        "[" + participantDraft(clientId, packageId, 0, "CASH") + "]"))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .body("participants[0].packageId", is(packageId));
    }
}
