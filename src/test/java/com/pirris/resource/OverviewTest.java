package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;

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
 * Panoramica: potential income of week/month/year, forecast of planned single
 * lessons, weekly counters and today's appointments on a known dataset, with
 * foreign-studio rows in the same week ignored.
 */
@QuarkusTest
@TestSecurity(user = "overview@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = OverviewTest.STUDIO))
class OverviewTest {

    static final String STUDIO = "9c9c9c9c-9c9c-9c9c-9c9c-9c9c9c9c9c9c";
    static final String FOREIGN_STUDIO = "9c9c0000-9c9c-9c9c-9c9c-9c9c9c9c9c9c";

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Panoramica","lastName":"%s"}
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
                    .body("{\"name\":\"Overview service\",\"durationMinutes\":60}")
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
                         "paymentMethod":"CARD","kind":"LESSONS"}
                        """.formatted(clientId, service(), purchasedOn, priceCents))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String row(String clientId, long priceCents, boolean paid, String packageId) {
        return """
                {"clientId":"%s","priceCents":%d,"packageId":%s,"paymentMethod":"CASH","paid":%s,"black":false}
                """.formatted(clientId, priceCents, packageId == null ? "null" : "\"" + packageId + "\"", paid);
    }

    private static String createSession(String startDate, String status, String... rows) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"startDate":"%s","durationMinutes":60,"serviceId":"%s","notes":"n","status":"%s","participants":[%s]}
                        """.formatted(startDate, service(), status, String.join(",", rows)))
                .when().post("/api/agenda/sessions")
                .then().statusCode(201)
                .extract().path("id");
    }

    /** Foreign-studio completed lesson, planned lesson and package in the reference week. */
    private static void foreignFixtures() {
        UUID studio = UUID.fromString(FOREIGN_STUDIO);
        QuarkusTransaction.requiringNew().run(() -> {
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Estraneo";
            client.lastName = "Panoramica";
            client.joinedOn = LocalDateTime.of(2038, 1, 1, 0, 0);
            client.persist();
            for (SessionStatus status : new SessionStatus[] { SessionStatus.COMPLETED, SessionStatus.PLANNED }) {
                TrainingSessionModel session = new TrainingSessionModel();
                session.studioId = studio;
                session.startDate = LocalDateTime.of(2038, 3, 10, 9, 0);
                session.status = status;
                session.persist();
                SessionParticipantModel participant = new SessionParticipantModel();
                participant.studioId = studio;
                participant.sessionId = session.id;
                participant.clientId = client.id;
                participant.priceCents = 77_777;
                participant.persist();
            }
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = studio;
            service.name = "Foreign service";
            service.persist();
            LessonPackageModel lessonPackage = new LessonPackageModel();
            lessonPackage.studioId = studio;
            lessonPackage.clientId = client.id;
            lessonPackage.serviceId = service.id;
            lessonPackage.purchasedOn = LocalDateTime.of(2038, 3, 9, 9, 0);
            lessonPackage.priceCents = 55_555;
            lessonPackage.persist();
        });
    }

    @Test
    void overviewFiguresOnAKnownDataset() {
        foreignFixtures();
        String first = createClient("Primo");
        String second = createClient("Secondo");
        String third = createClient("Terzo");
        String cancelledOnly = createClient("Annullato");
        String packageId = createPackage(third, 9000, "2038-03-09T09:00:00");

        // reference week 2038-03-08 (Mon) .. 2038-03-14 (Sun)
        createSession("2038-03-08T10:00:00", "COMPLETED", row(first, 4000, true, null));
        createSession("2038-03-14T10:00:00", "COMPLETED", row(second, 1500, false, null));
        String todaySession = createSession("2038-03-10T10:00:00", "PLANNED",
                row(first, 3000, false, null), row(third, 0, false, packageId));
        String tomorrowSession = createSession("2038-03-11T10:00:00", "PROVISIONAL",
                row(second, 800, false, null));
        createSession("2038-03-10T12:00:00", "CANCELLED", row(cancelledOnly, 5000, false, null));
        // same month, same year, outside the week
        createSession("2038-03-20T10:00:00", "COMPLETED", row(first, 2500, false, null));
        createSession("2038-01-15T10:00:00", "COMPLETED", row(first, 1000, true, null));
        // forecast: planned after the reference counts, planned before does not
        createSession("2038-04-02T10:00:00", "PLANNED", row(second, 2000, false, null));
        createSession("2038-03-01T10:00:00", "PLANNED", row(first, 600, false, null));

        given().queryParam("reference", "2038-03-10")
                .when().get("/api/overview")
                .then().statusCode(200)
                .body("income.weekCents", is(4000 + 1500 + 9000))
                .body("income.monthCents", is(4000 + 1500 + 9000 + 2500))
                .body("income.yearCents", is(4000 + 1500 + 9000 + 2500 + 1000))
                .body("income.forecastCents", is(3000 + 2000))
                .body("week.plannedLessons", is(4))
                .body("week.bookedClients", is(3))
                .body("todayAppointments.size()", is(1))
                .body("todayAppointments[0].sessionId", is(todaySession))
                .body("todayAppointments[0].time", is("10:00:00"))
                .body("todayAppointments[0].clientIds", containsInAnyOrder(first, third))
                .body("todayAppointments[0].totalPriceCents", is(3000))
                .body("todayAppointments[0].status", is("PLANNED"))
                .body("todayAppointments[0].durationMinutes", is(60))
                .body("todayAppointments[0].serviceId", is(service()))
                .body("todayAppointments[0].courseId", nullValue())
                .body("tomorrowAppointments.size()", is(1))
                .body("tomorrowAppointments[0].sessionId", is(tomorrowSession))
                .body("tomorrowAppointments[0].clientIds", contains(second))
                .body("tomorrowAppointments[0].totalPriceCents", is(800))
                .body("tomorrowAppointments[0].status", is("PROVISIONAL"))
                // unpaid completed single lessons: first 2500 (03-20), second 1500 (03-14);
                // paid lessons, package users and the foreign studio's 77777 are excluded
                .body("unpaidByClient.size()", is(2))
                .body("unpaidByClient[0].clientId", is(first))
                .body("unpaidByClient[0].sessionCount", is(1))
                .body("unpaidByClient[0].totalCents", is(2500))
                .body("unpaidByClient[1].clientId", is(second))
                .body("unpaidByClient[1].totalCents", is(1500));
    }

    @Test
    void referenceDefaultsToToday() {
        given().when().get("/api/overview")
                .then().statusCode(200);
    }
}
