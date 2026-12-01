package com.pirris.resource;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;

import com.pirris.support.Api;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

/**
 * Corsi: {@code enrolledCount} in the list, enrollment added to / removed from
 * the future PLANNED occurrences, generation and propagation skipping expired
 * packages.
 */
@QuarkusTest
class CourseEnrollmentPropagationTest {

    private static String course(Api api, String serviceId, int capacity) {
        return api.json("""
                {"name":"Propagazione","weekday":1,"startTime":"18:00:00","durationMinutes":60,"maxCapacity":%d,
                 "serviceId":"%s"}""".formatted(capacity, serviceId))
                .when().post("/api/courses").then().statusCode(201).extract().path("id");
    }

    private static String enroll(Api api, String courseId, String clientId, String packageId) {
        return api.json("""
                {"clientId":"%s","packageId":"%s"}""".formatted(clientId, packageId))
                .when().post("/api/courses/{id}/participants", courseId).then().statusCode(201)
                .extract().path("id");
    }

    private static List<String> clientsOf(Api api, String courseId, String startDate) {
        return api.req().queryParam("courseId", courseId).when().get("/api/agenda/sessions")
                .then().statusCode(200)
                .extract().path("find { it.startDate == '%s' }.participants.clientId".formatted(startDate));
    }

    @Test
    void listCarriesEnrolledCount() {
        Api api = Api.newStudio();
        String serviceId = api.service("Conteggio");
        String courseId = course(api, serviceId, 8);
        String empty = course(api, serviceId, 4);
        for (String name : new String[] { "Uno", "Due" }) {
            String clientId = api.client(name, "Iscritto");
            enroll(api, courseId, clientId, api.timePackage(clientId, serviceId, "2099-12-31T23:59:59"));
        }
        String third = api.client("Tre", "Ritirato");
        String participant = enroll(api, courseId, third, api.timePackage(third, serviceId, "2099-12-31T23:59:59"));
        api.req().when().delete("/api/courses/{id}/participants/{p}", courseId, participant).then().statusCode(204);

        api.req().when().get("/api/courses").then().statusCode(200)
                .body("find { it.id == '%s' }.enrolledCount".formatted(courseId), is(2))
                .body("find { it.id == '%s' }.enrolledCount".formatted(empty), is(0));
    }

    @Test
    void enrollmentPropagatesToFutureOccurrencesWithinPackageValidity() {
        Api api = Api.newStudio();
        String serviceId = api.service("Futuro");
        String courseId = course(api, serviceId, 5);
        LocalDate firstMonday = LocalDate.now().plusDays(1).with(TemporalAdjusters.nextOrSame(DayOfWeek.MONDAY));
        LocalDate secondMonday = firstMonday.plusWeeks(1);
        LocalDate thirdMonday = firstMonday.plusWeeks(2);
        api.json("""
                {"from":"%s","to":"%s"}""".formatted(firstMonday, thirdMonday))
                .when().post("/api/courses/{id}/occurrences", courseId).then().statusCode(200);

        String clientId = api.client("Tardivo", "Iscritto");
        // valid until the end of the second Monday: the third occurrence is excluded
        String pkg = api.timePackage(clientId, serviceId, secondMonday + "T23:59:59");
        String participant = enroll(api, courseId, clientId, pkg);

        String s1 = firstMonday + "T18:00:00";
        String s2 = secondMonday + "T18:00:00";
        String s3 = thirdMonday + "T18:00:00";
        api.req().queryParam("courseId", courseId).when().get("/api/agenda/sessions").then().statusCode(200)
                .body("find { it.startDate == '%s' }.participants.clientId".formatted(s1), hasItem(clientId))
                .body("find { it.startDate == '%s' }.participants.clientId".formatted(s2), hasItem(clientId))
                .body("find { it.startDate == '%s' }.participants.clientId".formatted(s3), not(hasItem(clientId)))
                .body("find { it.startDate == '%s' }.participants.packageId".formatted(s1), everyItem(is(pkg)))
                .body("find { it.startDate == '%s' }.participants.priceCents".formatted(s1), everyItem(is(0)));

        api.req().when().delete("/api/courses/{id}/participants/{p}", courseId, participant).then().statusCode(204);
        for (String start : new String[] { s1, s2, s3 }) {
            List<String> clients = clientsOf(api, courseId, start);
            assertFalse(clients != null && clients.contains(clientId), "unenrolled client still in " + start);
        }
    }

    @Test
    void generationSkipsEnrollmentsWithExpiredPackage() {
        Api api = Api.newStudio();
        String serviceId = api.service("Scadenza");
        String courseId = course(api, serviceId, 5);
        String clientId = api.client("Scaduto", "Iscritto");
        String other = api.client("Valido", "Iscritto");
        enroll(api, courseId, clientId, api.timePackage(clientId, serviceId, "2033-03-07T23:59:59"));
        enroll(api, courseId, other, api.timePackage(other, serviceId, "2099-12-31T23:59:59"));
        // Mondays 2033-03-07 and 2033-03-14
        api.json("""
                {"from":"2033-03-07","to":"2033-03-14"}""")
                .when().post("/api/courses/{id}/occurrences", courseId).then().statusCode(200);
        api.req().queryParam("courseId", courseId).when().get("/api/agenda/sessions").then().statusCode(200)
                .body("find { it.startDate == '2033-03-07T18:00:00' }.participants.clientId", hasItem(clientId))
                .body("find { it.startDate == '2033-03-14T18:00:00' }.participants.clientId",
                        not(hasItem(clientId)))
                .body("find { it.startDate == '2033-03-14T18:00:00' }.participants.clientId", hasItem(other));
    }
}
