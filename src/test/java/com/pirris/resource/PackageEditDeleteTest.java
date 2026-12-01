package com.pirris.resource;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;

import com.pirris.support.Api;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

/**
 * {@code PUT/DELETE /api/packages/{id}} and the TIME-package expiry rule:
 * immutable client/kind/service, capacity not below the used lessons,
 * {@code expiresOn:null} clears, delete refused (409) when used or referenced,
 * inactive enrollments lose the reference, 404 for another studio.
 */
@QuarkusTest
class PackageEditDeleteTest {

    private static String update(int capacity, String expiresOn, long priceCents) {
        return """
                {"purchasedOn":"2031-01-05T10:00:00","priceCents":%d,"capacity":%d,"expiresOn":%s,
                 "notes":"modificato","paymentMethod":"TRANSFER","black":true,
                 "clientId":"00000000-0000-0000-0000-000000000000","kind":"TIME"}"""
                .formatted(priceCents, capacity, expiresOn == null ? "null" : "\"" + expiresOn + "\"");
    }

    @Test
    void updateEditsFieldsKeepsImmutablesAndChecksUsedLessons() {
        Api api = Api.newStudio();
        String serviceId = api.service("Pacchetti");
        String clientId = api.client("Pacco", "Uno");
        String pkg = api.json("""
                {"clientId":"%s","serviceId":"%s","priceCents":10000,"capacity":5,"paymentMethod":"CARD",
                 "kind":"LESSONS","expiresOn":"2031-12-31T23:59:59"}""".formatted(clientId, serviceId))
                .when().post("/api/packages").then().statusCode(201).extract().path("id");
        for (String day : new String[] { "2031-02-01", "2031-02-02" }) {
            api.session(day + "T10:00:00", "COMPLETED", serviceId, Api.participant(clientId, 0, pkg));
        }

        api.json(update(3, null, 12000)).when().put("/api/packages/{id}", pkg).then().statusCode(200)
                .body("clientId", is(clientId))
                .body("serviceId", is(serviceId))
                .body("kind", is("LESSONS"))
                .body("capacity", is(3))
                .body("usedCredits", is(2))
                .body("remainingCredits", is(1))
                .body("priceCents", is(12000))
                .body("expiresOn", nullValue())
                .body("notes", is("modificato"))
                .body("paymentMethod", is("TRANSFER"))
                .body("black", is(true))
                .body("purchasedOn", is("2031-01-05T10:00:00"));
        api.json(update(1, null, 12000)).when().put("/api/packages/{id}", pkg).then().statusCode(400)
                .body("message", is("Il numero di lezioni non può essere inferiore a quelle già utilizzate."));
        api.req().when().get("/api/packages/{id}", pkg).then().statusCode(200).body("capacity", is(3));

        api.json("{\"priceCents\":1}").when().put("/api/packages/{id}", pkg).then().statusCode(400);
        Api.newStudio().json(update(3, null, 1)).when().put("/api/packages/{id}", pkg).then().statusCode(404);
    }

    @Test
    void timePackagesRequireExpiry() {
        Api api = Api.newStudio();
        String serviceId = api.service("Tempo");
        String clientId = api.client("Tempo", "Uno");
        api.json("""
                {"clientId":"%s","serviceId":"%s","priceCents":10000,"paymentMethod":"CARD","kind":"TIME"}"""
                .formatted(clientId, serviceId))
                .when().post("/api/packages").then().statusCode(400);
        String pkg = api.timePackage(clientId, serviceId, "2031-06-30T23:59:59");
        api.json(update(10, null, 5000)).when().put("/api/packages/{id}", pkg).then().statusCode(400);
        api.json(update(10, "2031-07-31T23:59:59", 5000)).when().put("/api/packages/{id}", pkg)
                .then().statusCode(200).body("expiresOn", is("2031-07-31T23:59:59")).body("kind", is("TIME"));
    }

    @Test
    void deleteRules() {
        Api api = Api.newStudio();
        String serviceId = api.service("Elimina");
        String clientId = api.client("Elimina", "Uno");

        String unused = api.lessonsPackage(clientId, serviceId, 5);
        api.json("""
                {"firstName":"Elimina","lastName":"Uno"}""").when().put("/api/clients/{id}", clientId)
                .then().statusCode(200);
        api.session("2031-03-01T10:00:00", "PLANNED", serviceId, Api.participant(clientId, 0, unused));
        // snapshot now points to "unused"; the planned session references it too
        api.req().when().delete("/api/packages/{id}", unused).then().statusCode(409)
                .body("message", is("Il pacchetto è in uso in appuntamenti o corsi."));

        String used = api.lessonsPackage(clientId, serviceId, 5);
        api.session("2031-03-02T10:00:00", "COMPLETED", serviceId, Api.participant(clientId, 0, used));
        api.req().when().delete("/api/packages/{id}", used).then().statusCode(409)
                .body("message", is("Non eliminabile: ha lezioni già utilizzate."));

        String courseId = api.json("""
                {"name":"Corso elimina","weekday":3,"startTime":"18:00:00","durationMinutes":60,"maxCapacity":5,
                 "serviceId":"%s"}""".formatted(serviceId))
                .when().post("/api/courses").then().statusCode(201).extract().path("id");
        String enrolledPkg = api.timePackage(clientId, serviceId, "2031-12-31T23:59:59");
        String enrollment = api.json("""
                {"clientId":"%s","packageId":"%s"}""".formatted(clientId, enrolledPkg))
                .when().post("/api/courses/{id}/participants", courseId).then().statusCode(201)
                .extract().path("id");
        api.req().when().delete("/api/packages/{id}", enrolledPkg).then().statusCode(409);
        api.req().when().delete("/api/courses/{id}/participants/{p}", courseId, enrollment).then().statusCode(204);
        api.req().when().delete("/api/packages/{id}", enrolledPkg).then().statusCode(204);
        api.req().when().get("/api/packages/{id}", enrolledPkg).then().statusCode(404);

        String free = api.lessonsPackage(clientId, serviceId, 5);
        Api.newStudio().req().when().delete("/api/packages/{id}", free).then().statusCode(404);
        api.req().when().delete("/api/packages/{id}", free).then().statusCode(204);
        api.req().queryParam("clientId", clientId).when().get("/api/packages").then().statusCode(200)
                .body("id", not(hasItem(free))).body("id", hasItem(used));
    }
}
