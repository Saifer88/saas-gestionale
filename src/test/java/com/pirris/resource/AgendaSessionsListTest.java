package com.pirris.resource;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.is;

import com.pirris.support.Api;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

/**
 * {@code GET /api/agenda/sessions}: client / package / course / date / status
 * filters ANDed, inclusive days, newest first, participants with prices and
 * packages, 400 on an unknown status, other studios excluded.
 */
@QuarkusTest
class AgendaSessionsListTest {

    @Test
    void filtersCombineAndSortNewestFirst() {
        Api api = Api.newStudio();
        String serviceId = api.service("Lista");
        String anna = api.client("Anna", "Lista");
        String bruno = api.client("Bruno", "Lista");
        String pkg = api.lessonsPackage(anna, serviceId, 10);

        String s1 = api.session("2032-01-10T09:00:00", "PLANNED", serviceId, Api.participant(anna, 3000, null));
        String s2 = api.session("2032-01-12T23:30:00", "PROVISIONAL", serviceId,
                Api.participant(anna, 0, pkg), Api.participant(bruno, 2000, null));
        String s3 = api.session("2032-01-13T00:00:00", "PLANNED", serviceId, Api.participant(bruno, 2000, null));
        String s4 = api.session("2032-01-20T10:00:00", "CANCELLED", serviceId, Api.participant(anna, 0, pkg));

        api.req().queryParam("clientId", anna).when().get("/api/agenda/sessions").then().statusCode(200)
                .body("id", contains(s4, s2, s1));
        api.req().queryParam("clientId", bruno).when().get("/api/agenda/sessions").then().statusCode(200)
                .body("id", contains(s3, s2));
        api.req().queryParam("packageId", pkg).when().get("/api/agenda/sessions").then().statusCode(200)
                .body("id", contains(s4, s2))
                .body("[1].participants.find { it.clientId == '%s' }.packageId".formatted(anna), is(pkg))
                .body("[1].participants.find { it.clientId == '%s' }.priceCents".formatted(bruno), is(2000));
        // inclusive days: 23:30 of the 12th is in, midnight of the 13th is out
        api.req().queryParam("from", "2032-01-11").queryParam("to", "2032-01-12")
                .when().get("/api/agenda/sessions").then().statusCode(200)
                .body("id", contains(s2));
        api.req().queryParam("from", "2032-01-13").when().get("/api/agenda/sessions").then().statusCode(200)
                .body("id", contains(s4, s3));
        api.req().queryParam("clientId", anna).queryParam("status", "PLANNED")
                .when().get("/api/agenda/sessions").then().statusCode(200)
                .body("id", contains(s1));
        api.req().queryParam("clientId", anna).queryParam("status", "cancelled")
                .when().get("/api/agenda/sessions").then().statusCode(200)
                .body("id", contains(s4));
        api.req().queryParam("status", "LOST").when().get("/api/agenda/sessions").then().statusCode(400)
                .body("message", is("Parametri non validi."));
    }

    @Test
    void courseFilterAndTenantIsolation() {
        Api api = Api.newStudio();
        String serviceId = api.service("Corso lista");
        String courseId = api.json("""
                {"name":"Pilates","weekday":1,"startTime":"18:00:00","durationMinutes":60,"maxCapacity":5,
                 "serviceId":"%s"}""".formatted(serviceId))
                .when().post("/api/courses").then().statusCode(201).extract().path("id");
        api.json("""
                {"from":"2032-03-01","to":"2032-03-14"}""")
                .when().post("/api/courses/{id}/occurrences", courseId).then().statusCode(200);
        api.session("2032-03-02T10:00:00", "PLANNED", serviceId);

        api.req().queryParam("courseId", courseId).when().get("/api/agenda/sessions").then().statusCode(200)
                .body("size()", is(2))
                .body("startDate", contains("2032-03-08T18:00:00", "2032-03-01T18:00:00"))
                .body("courseId", contains(courseId, courseId));

        Api other = Api.newStudio();
        other.req().queryParam("courseId", courseId).when().get("/api/agenda/sessions").then().statusCode(200)
                .body("", empty());
        other.req().when().get("/api/agenda/sessions").then().statusCode(200).body("", empty());
    }
}
