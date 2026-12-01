package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

import com.pirris.model.CourseModel;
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
 * Course occurrence generation: PLANNED sessions on the course weekday with the
 * active enrollments as participants, idempotent re-runs, OVERLAP/UNAVAILABLE
 * skips, range and state validation, and the deactivation cascade that cancels
 * only future PLANNED occurrences. Foreign-studio rows never interfere.
 * 2035-01-01 is a Monday; the courses run on Tuesday (weekday 2).
 */
@QuarkusTest
@TestSecurity(user = "occurrences@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = CourseOccurrenceTest.STUDIO))
class CourseOccurrenceTest {

    static final String STUDIO = "7b7b7b7b-7b7b-7b7b-7b7b-7b7b7b7b7b7b";
    static final String FOREIGN_STUDIO = "7b7b0000-7b7b-7b7b-7b7b-7b7b7b7b7b7b";

    private static String createCourse(String name, String startTime, int durationMinutes, String serviceId) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"name":"%s","weekday":2,"startTime":"%s","durationMinutes":%d,
                         "maxCapacity":10,"location":"Sala B","serviceId":%s,"notes":"n"}
                        """.formatted(name, startTime, durationMinutes,
                        serviceId == null ? "null" : "\"" + serviceId + "\""))
                .when().post("/api/courses")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Occorrenza","lastName":"%s"}
                        """.formatted(lastName))
                .when().post("/api/clients")
                .then().statusCode(201)
                .extract().path("id");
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
                        {"clientId":"%s","serviceId":"%s","priceCents":9000,"capacity":10,"expiresOn":null,
                         "paymentMethod":"CARD","kind":"LESSONS"}
                        """.formatted(clientId, serviceId))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String enroll(String courseId, String clientId, String packageId) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","packageId":%s,"notes":"iscritto"}
                        """.formatted(clientId, packageId == null ? "null" : "\"" + packageId + "\""))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(201)
                .extract().path("id");
    }

    private static io.restassured.response.ValidatableResponse generate(String courseId, String from, String to,
            int expected) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"from":"%s","to":"%s"}
                        """.formatted(from, to))
                .when().post("/api/courses/{id}/occurrences", courseId)
                .then().statusCode(expected);
    }

    private static List<TrainingSessionModel> sessionsOf(String courseId) {
        return QuarkusTransaction.requiringNew().call(() -> TrainingSessionModel.list(
                "studioId = ?1 and courseId = ?2 order by startDate", UUID.fromString(STUDIO),
                UUID.fromString(courseId)));
    }

    @Test
    void generatesOccurrencesWithEnrollmentsAndIsIdempotent() {
        String serviceId = createService("Yoga occorrenze");
        String courseId = createCourse("Yoga", "18:30:00", 45, serviceId);
        String withPackage = createClient("ConPacchetto");
        String packageId = createPackage(withPackage, serviceId);
        String plain = createClient("Semplice");
        String gone = createClient("Disiscritto");
        enroll(courseId, withPackage, packageId);
        String plainPackage = createPackage(plain, serviceId);
        enroll(courseId, plain, plainPackage);
        String goneEnrollment = enroll(courseId, gone, createPackage(gone, serviceId));
        given().when().delete("/api/courses/{id}/participants/{pid}", courseId, goneEnrollment)
                .then().statusCode(204);

        List<String> ids = generate(courseId, "2035-01-01", "2035-01-28", 200)
                .body("courseId", is(courseId))
                .body("created.size()", is(4))
                .body("skipped.size()", is(0))
                .body("created[0].startDate", startsWith("2035-01-02T18:30"))
                .body("created[1].startDate", startsWith("2035-01-09T18:30"))
                .body("created[2].startDate", startsWith("2035-01-16T18:30"))
                .body("created[3].startDate", startsWith("2035-01-23T18:30"))
                .extract().path("created.sessionId");

        for (String id : ids) {
            given().when().get("/api/agenda/sessions/{id}", id)
                    .then().statusCode(200)
                    .body("status", is("PLANNED"))
                    .body("courseId", is(courseId))
                    .body("serviceId", is(serviceId))
                    .body("durationMinutes", is(45))
                    .body("participants.size()", is(2))
                    .body("participants.priceCents", everyItem(is(0)))
                    .body("participants.find { it.clientId == '%s' }.packageId".formatted(withPackage),
                            is(packageId))
                    .body("participants.find { it.clientId == '%s' }.packageId".formatted(plain),
                            is(plainPackage));
        }
        given().queryParam("view", "WEEK").queryParam("reference", "2035-01-09")
                .when().get("/api/agenda")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.courseId".formatted(ids.get(1)), is(courseId))
                .body("find { it.id == '%s' }.clientIds.size()".formatted(ids.get(1)), is(2));

        generate(courseId, "2035-01-01", "2035-01-28", 200)
                .body("created.size()", is(0))
                .body("skipped.size()", is(4))
                .body("skipped.reason", everyItem(is("ALREADY_EXISTS")));
        assertEquals(4, sessionsOf(courseId).size());
    }

    @Test
    void conflictingDatesAreSkippedAndForeignRowsIgnored() {
        String courseId = createCourse("Pilates", "10:00:00", 60, null);
        QuarkusTransaction.requiringNew().run(() -> {
            TrainingSessionModel foreign = new TrainingSessionModel();
            foreign.studioId = UUID.fromString(FOREIGN_STUDIO);
            foreign.startDate = LocalDateTime.of(2035, 2, 6, 10, 0);
            foreign.status = SessionStatus.PLANNED;
            foreign.persist();
        });
        given().contentType(ContentType.JSON)
                .body("""
                        {"startDate":"2035-02-13T10:30:00","durationMinutes":60,"notes":"n","status":"PLANNED","participants":null}
                        """)
                .when().post("/api/agenda/sessions")
                .then().statusCode(201);
        given().contentType(ContentType.JSON)
                .body("""
                        {"startDate":"2035-02-20T09:00:00","endDate":"2035-02-20T11:00:00","reason":"Busy","allDay":false,"notes":"n"}
                        """)
                .when().post("/api/agenda/unavailabilities")
                .then().statusCode(201);

        generate(courseId, "2035-02-01", "2035-02-28", 200)
                .body("created.size()", is(2))
                .body("created[0].startDate", startsWith("2035-02-06T10:00"))
                .body("created[1].startDate", startsWith("2035-02-27T10:00"))
                .body("skipped.size()", is(2))
                .body("skipped[0].startDate", startsWith("2035-02-13T10:00"))
                .body("skipped[0].reason", is("OVERLAP"))
                .body("skipped[1].startDate", startsWith("2035-02-20T10:00"))
                .body("skipped[1].reason", is("UNAVAILABLE"));
    }

    @Test
    void invalidRequestsAreRejected() {
        String courseId = createCourse("Validazione", "07:00:00", 30, null);
        generate(courseId, "2035-03-10", "2035-03-09", 400);
        generate(courseId, "2035-03-01", "2035-09-07", 400);
        given().contentType(ContentType.JSON)
                .body("""
                        {"to":"2035-03-31"}
                        """)
                .when().post("/api/courses/{id}/occurrences", courseId)
                .then().statusCode(400);
        given().when().delete("/api/courses/{id}", courseId).then().statusCode(204);
        generate(courseId, "2035-03-01", "2035-03-31", 400);
        assertEquals(0, sessionsOf(courseId).size());

        UUID foreignCourse = QuarkusTransaction.requiringNew().call(() -> {
            CourseModel course = new CourseModel();
            course.studioId = UUID.fromString(FOREIGN_STUDIO);
            course.name = "Foreign course";
            course.weekday = 2;
            course.startTime = LocalTime.of(7, 0);
            course.persist();
            return course.id;
        });
        generate(foreignCourse.toString(), "2035-03-01", "2035-03-31", 404);
    }

    @Test
    void deactivationCancelsOnlyFuturePlannedOccurrences() {
        String courseId = createCourse("Cascata", "08:00:00", 60, null);
        List<String> ids = generate(courseId, "2035-04-01", "2035-04-30", 200)
                .body("created.size()", is(4))
                .extract().path("created.sessionId");
        given().when().post("/api/agenda/sessions/{id}/complete", ids.get(0))
                .then().statusCode(200)
                .body("status", is("COMPLETED"));
        UUID past = QuarkusTransaction.requiringNew().call(() -> {
            TrainingSessionModel session = new TrainingSessionModel();
            session.studioId = UUID.fromString(STUDIO);
            session.startDate = LocalDateTime.of(2020, 1, 7, 8, 0);
            session.courseId = UUID.fromString(courseId);
            session.status = SessionStatus.PLANNED;
            session.persist();
            return session.id;
        });

        given().when().delete("/api/courses/{id}", courseId).then().statusCode(204);

        given().when().get("/api/agenda/sessions/{id}", ids.get(0))
                .then().statusCode(200).body("status", is("COMPLETED"));
        for (String id : ids.subList(1, 4)) {
            given().when().get("/api/agenda/sessions/{id}", id)
                    .then().statusCode(200).body("status", is("CANCELLED"));
        }
        given().when().get("/api/agenda/sessions/{id}", past.toString())
                .then().statusCode(200).body("status", is("PLANNED"));

        given().when().post("/api/courses/{id}/restore", courseId).then().statusCode(204);
        List<TrainingSessionModel> after = sessionsOf(courseId);
        assertEquals(5, after.size());
        assertEquals(3, after.stream().filter(s -> s.status == SessionStatus.CANCELLED).count());
        given().queryParam("includeInactive", false)
                .when().get("/api/courses")
                .then().statusCode(200)
                .body("id", hasItem(courseId));
    }
}
