package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.TrainingSessionModel;
import com.pirris.model.UnavailabilityModel;
import com.pirris.model.enums.SessionStatus;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;

import org.junit.jupiter.api.Test;

/**
 * Slot rules of the agenda: a PLANNED session must not overlap another PLANNED
 * session or an unavailability block (409); other statuses neither block nor
 * are checked. Free slots stay inside the working hours and avoid busy time.
 * Foreign-studio rows never interfere.
 */
@QuarkusTest
@TestSecurity(user = "scheduling@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = SchedulingTest.STUDIO))
class SchedulingTest {

    static final String STUDIO = "78787878-7878-7878-7878-787878787878";
    static final String FOREIGN_STUDIO = "78780000-7878-7878-7878-787878787878";

    private static String sessionDraft(String startDate, int durationMinutes, String status, String notes) {
        return """
                {"startDate":"%s","durationMinutes":%d,"notes":"%s","status":"%s","participants":null}
                """.formatted(startDate, durationMinutes, notes, status);
    }

    private static String postSession(String startDate, int durationMinutes, String status, int expected) {
        return given().contentType(ContentType.JSON)
                .body(sessionDraft(startDate, durationMinutes, status, "n"))
                .when().post("/api/agenda/sessions")
                .then().statusCode(expected)
                .extract().path("id");
    }

    private static void putSession(String id, String startDate, int durationMinutes, String status,
            int expected) {
        given().contentType(ContentType.JSON)
                .body(sessionDraft(startDate, durationMinutes, status, "updated"))
                .when().put("/api/agenda/sessions/{id}", id)
                .then().statusCode(expected);
    }

    private static void postUnavailability(String start, String end) {
        given().contentType(ContentType.JSON)
                .body("""
                        {"startDate":"%s","endDate":"%s","reason":"Busy","allDay":false,"notes":"n"}
                        """.formatted(start, end))
                .when().post("/api/agenda/unavailabilities")
                .then().statusCode(201);
    }

    private static long sessionsAt(LocalDateTime start) {
        return QuarkusTransaction.requiringNew().call(() -> TrainingSessionModel.count(
                "studioId = ?1 and startDate = ?2", UUID.fromString(STUDIO), start));
    }

    @Test
    void plannedOverlapRejected() {
        postSession("2032-04-05T10:00:00", 60, "PLANNED", 201);
        postSession("2032-04-05T10:30:00", 60, "PLANNED", 409);
        assertEquals(0L, sessionsAt(LocalDateTime.of(2032, 4, 5, 10, 30)));
        String after = postSession("2032-04-05T11:00:00", 60, "PLANNED", 201);
        postSession("2032-04-05T09:00:00", 60, "PLANNED", 201);
        putSession(after, "2032-04-05T10:15:00", 60, "PLANNED", 409);
        putSession(after, "2032-04-05T11:00:00", 60, "PLANNED", 200);
        given().when().get("/api/agenda/sessions/{id}", after)
                .then().statusCode(200)
                .body("startDate", startsWith("2032-04-05T11:00"))
                .body("notes", is("updated"));
    }

    @Test
    void onlyPlannedSessionsBlockAndAreChecked() {
        postSession("2032-04-06T10:00:00", 60, "PROVISIONAL", 201);
        postSession("2032-04-06T10:00:00", 60, "CANCELLED", 201);
        postSession("2032-04-06T10:00:00", 60, "PLANNED", 201);
        postSession("2032-04-06T10:00:00", 60, "PROVISIONAL", 201);
        String cancelled = postSession("2032-04-06T10:30:00", 60, "CANCELLED", 201);
        putSession(cancelled, "2032-04-06T10:30:00", 60, "PLANNED", 409);
        given().when().get("/api/agenda/sessions/{id}", cancelled)
                .then().statusCode(200)
                .body("status", is("CANCELLED"));
    }

    @Test
    void unavailabilityBlocksPlannedSessions() {
        postUnavailability("2032-04-07T12:00:00", "2032-04-07T14:00:00");
        postSession("2032-04-07T13:00:00", 60, "PLANNED", 409);
        postSession("2032-04-07T11:00:00", 90, "PLANNED", 409);
        assertEquals(0L, sessionsAt(LocalDateTime.of(2032, 4, 7, 13, 0)));
        postSession("2032-04-07T14:00:00", 60, "PLANNED", 201);
        postSession("2032-04-07T13:00:00", 60, "PROVISIONAL", 201);
        postSession("2032-04-07T16:00:00", 60, "PLANNED", 201);
        postUnavailability("2032-04-07T15:30:00", "2032-04-07T17:00:00");
    }

    @Test
    void freeSlotsAvoidBusyTime() {
        postSession("2032-04-08T10:00:00", 60, "PLANNED", 201);
        postSession("2032-04-08T12:00:00", 60, "PROVISIONAL", 201);
        postUnavailability("2032-04-08T15:00:00", "2032-04-08T16:00:00");
        // 07:00..20:00 every 30 min = 27 candidates, minus 09:30/10:00/10:30 and 14:30/15:00/15:30.
        given().queryParam("date", "2032-04-08").queryParam("durationMinutes", 60)
                .when().get("/api/agenda/free-slots")
                .then().statusCode(200)
                .body("size()", is(21))
                .body("[0].start", startsWith("2032-04-08T07:00"))
                .body("[20].start", startsWith("2032-04-08T20:00"))
                .body("[20].end", startsWith("2032-04-08T21:00"))
                .body("start", hasItem(startsWith("2032-04-08T09:00")))
                .body("start", hasItem(startsWith("2032-04-08T11:00")))
                .body("start", hasItem(startsWith("2032-04-08T12:00")))
                .body("start", hasItem(startsWith("2032-04-08T14:00")))
                .body("start", hasItem(startsWith("2032-04-08T16:00")))
                .body("start", not(hasItem(startsWith("2032-04-08T09:30"))))
                .body("start", not(hasItem(startsWith("2032-04-08T10:00"))))
                .body("start", not(hasItem(startsWith("2032-04-08T10:30"))))
                .body("start", not(hasItem(startsWith("2032-04-08T14:30"))))
                .body("start", not(hasItem(startsWith("2032-04-08T15:00"))))
                .body("start", not(hasItem(startsWith("2032-04-08T15:30"))));
        given().queryParam("date", "2032-04-08").queryParam("durationMinutes", 0)
                .when().get("/api/agenda/free-slots")
                .then().statusCode(400);
    }

    @Test
    void foreignRowsDoNotInterfere() {
        QuarkusTransaction.requiringNew().run(() -> {
            UUID studio = UUID.fromString(FOREIGN_STUDIO);
            for (int day : new int[] { 9, 10 }) {
                TrainingSessionModel session = new TrainingSessionModel();
                session.studioId = studio;
                session.startDate = LocalDateTime.of(2032, 4, day, 10, 0);
                session.status = SessionStatus.PLANNED;
                session.persist();
                UnavailabilityModel block = new UnavailabilityModel();
                block.studioId = studio;
                block.startDate = LocalDateTime.of(2032, 4, day, 12, 0);
                block.endDate = LocalDateTime.of(2032, 4, day, 13, 0);
                block.reason = "Foreign";
                block.persist();
            }
        });
        given().queryParam("date", "2032-04-10").queryParam("durationMinutes", 60)
                .when().get("/api/agenda/free-slots")
                .then().statusCode(200)
                .body("size()", is(27));
        postSession("2032-04-09T10:00:00", 60, "PLANNED", 201);
        postSession("2032-04-09T12:00:00", 60, "PLANNED", 201);
    }
}
