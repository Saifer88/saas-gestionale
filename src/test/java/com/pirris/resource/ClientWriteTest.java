package com.pirris.resource;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import com.pirris.support.Api;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

/**
 * Clienti: {@code status} filter, restore without a body, PUT persistence of
 * preferences / {@code birthDate:null} / {@code joinedOn}, audit timestamps,
 * appointment snapshot after a session is created, tenant isolation.
 */
@QuarkusTest
class ClientWriteTest {

    @Test
    void statusFilterAndRestoreWithoutBody() {
        Api api = Api.newStudio();
        String active = api.client("Attivo", "Uno");
        String archived = api.client("Archiviato", "Due");
        api.req().when().delete("/api/clients/{id}", archived).then().statusCode(204);

        api.req().when().get("/api/clients").then().statusCode(200)
                .body("id", hasItem(active)).body("id", not(hasItem(archived)));
        api.req().queryParam("status", "active").when().get("/api/clients").then().statusCode(200)
                .body("id", hasItem(active)).body("id", not(hasItem(archived)));
        api.req().queryParam("status", "archived").when().get("/api/clients").then().statusCode(200)
                .body("id", hasItem(archived)).body("id", not(hasItem(active)))
                .body("find { it.id == '%s' }.archived".formatted(archived), is(true));
        api.req().queryParam("status", "all").when().get("/api/clients").then().statusCode(200)
                .body("id", hasItems(active, archived));
        api.req().queryParam("status", "all").queryParam("q", "archiviato").when().get("/api/clients")
                .then().statusCode(200).body("id", hasItem(archived)).body("id", not(hasItem(active)));
        api.req().queryParam("status", "deleted").when().get("/api/clients").then().statusCode(400)
                .body("message", is("Parametri non validi."));

        // no body, no Content-Type
        api.req().when().post("/api/clients/{id}/restore", archived).then().statusCode(204);
        api.req().when().get("/api/clients").then().statusCode(200).body("id", hasItem(archived));
    }

    @Test
    void putPersistsPreferencesBirthDateAndJoinedOn() {
        Api api = Api.newStudio();
        String serviceId = api.service("Preferito");
        String rateId = api.rate(serviceId, "Singola", 4000);
        String otherService = api.service("Altro");
        String id = api.json("""
                {"firstName":"Mario","lastName":"Rossi","birthDate":"1980-05-01"}""")
                .when().post("/api/clients").then().statusCode(201)
                .body("createdAt", notNullValue()).body("updatedAt", notNullValue())
                .extract().path("id");

        api.json("""
                {"firstName":"Mario","lastName":"Rossi","birthDate":null,"preferredServiceId":"%s",
                 "preferredRateId":"%s","joinedOn":"2030-01-02T00:00:00"}""".formatted(serviceId, rateId))
                .when().put("/api/clients/{id}", id).then().statusCode(200)
                .body("birthDate", nullValue())
                .body("preferredServiceId", is(serviceId))
                .body("preferredRateId", is(rateId))
                .body("joinedOn", is("2030-01-02T00:00:00"));
        api.req().when().get("/api/clients/{id}", id).then().statusCode(200)
                .body("birthDate", nullValue())
                .body("preferredServiceId", is(serviceId))
                .body("preferredRateId", is(rateId))
                .body("createdAt", notNullValue())
                .body("updatedAt", notNullValue());

        // rate of another service, or a service of another studio: 400, nothing changed
        api.json("""
                {"firstName":"Mario","lastName":"Rossi","preferredServiceId":"%s","preferredRateId":"%s"}"""
                .formatted(otherService, rateId))
                .when().put("/api/clients/{id}", id).then().statusCode(400);
        String foreignService = Api.newStudio().service("Estraneo");
        api.json("""
                {"firstName":"Mario","lastName":"Rossi","preferredServiceId":"%s"}""".formatted(foreignService))
                .when().put("/api/clients/{id}", id).then().statusCode(400);

        // clearing the preference
        api.json("""
                {"firstName":"Mario","lastName":"Rossi"}""")
                .when().put("/api/clients/{id}", id).then().statusCode(200)
                .body("preferredServiceId", nullValue()).body("preferredRateId", nullValue());
    }

    @Test
    void sessionCreateStoresAppointmentSnapshotOnFirstParticipant() {
        Api api = Api.newStudio();
        String serviceId = api.service("Snapshot");
        String rateId = api.rate(serviceId, "Singola", 4000);
        String clientId = api.client("Snap", "Shot");
        api.json("""
                {"firstName":"Snap","lastName":"Shot","preferredServiceId":"%s","preferredRateId":"%s"}"""
                .formatted(serviceId, rateId))
                .when().put("/api/clients/{id}", clientId).then().statusCode(200);
        String packageId = api.lessonsPackage(clientId, serviceId, 5);
        String other = api.client("Secondo", "Partecipante");

        api.session("2031-06-10T18:30:00", "PLANNED", serviceId,
                Api.participant(clientId, 0, packageId), Api.participant(other, 2500, null));

        api.req().when().get("/api/clients/{id}", clientId).then().statusCode(200)
                .body("preferredPackageId", is(packageId))
                .body("preferredTime", is("18:30:00"))
                .body("preferredDurationMinutes", is(45))
                .body("preferredPriceCents", is(0))
                .body("preferredServiceId", is(serviceId))
                .body("preferredRateId", is(rateId));
        api.req().when().get("/api/clients/{id}", other).then().statusCode(200)
                .body("preferredTime", nullValue());
    }

    @Test
    void otherStudioCannotSeeOrRestore() {
        Api a = Api.newStudio();
        Api b = Api.newStudio();
        String archived = a.client("Solo", "A");
        a.req().when().delete("/api/clients/{id}", archived).then().statusCode(204);
        b.req().queryParam("status", "all").when().get("/api/clients").then().statusCode(200)
                .body("id", not(hasItem(archived)));
        b.req().when().post("/api/clients/{id}/restore", archived).then().statusCode(404);
        a.req().queryParam("status", "archived").when().get("/api/clients").then().statusCode(200)
                .body("id", hasItem(archived));
    }
}
