package com.pirris.resource;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Map;

import com.pirris.support.Api;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/**
 * Clienti: {@code status} filter, restore without a body, PUT persistence of
 * preferences / {@code birthDate:null} / {@code joinedOn}, audit timestamps,
 * appointment snapshot after a session is created, tenant isolation.
 */
@QuarkusTest
class ClientWriteTest {

    @Test
    void latestLessonEndsCountsEveryParticipantButNotFutureOrMissedLessons() {
        Api api = Api.newStudio();
        String a = api.client("Prima", "Cliente");
        String b = api.client("Seconda", "Cliente");
        String absent = api.client("Senza", "Storico");
        String partA = Api.participant(a, 0, null);
        String partB = Api.participant(b, 0, null);
        String partAbsent = Api.participant(absent, 0, null);
        var now = LocalDateTime.now(ZoneId.of("Europe/Rome")).withNano(0);
        String ongoing = now.minusMinutes(1).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);
        String older = now.minusDays(4).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);
        api.session(older, "COMPLETED", null, partA, partB);
        api.session(ongoing, "PLANNED", null, partA);
        api.session(now.plusDays(1).toString(), "PLANNED", null, partB, partAbsent);
        api.session(now.minusDays(1).toString(), "NO_SHOW", null, partAbsent, partB);
        api.session(now.minusDays(2).toString(), "CANCELLED", null, partAbsent, partB);
        Api foreign = Api.newStudio();
        foreign.session(ongoing, "PLANNED", null, Api.participant(foreign.client("Altro", "Studio"), 0, null));

        // A shorter overlapping lesson starts later but ends earlier.
        api.json("""
                {"startDate":"%s","durationMinutes":10,"status":"PROVISIONAL","participants":[%s]}
                """.formatted(now.minusDays(4).plusMinutes(15), partB))
                .post("/api/agenda/sessions").then().statusCode(201);
        api.req().get("/api/clients/latest-lesson-ends").then().statusCode(200)
                .body("$", is(Map.of(a, now.plusMinutes(44).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME),
                        b, now.minusDays(4).plusMinutes(45).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME))));
    }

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
        String configuredService = api.service("Preferito");
        String rateId = api.rate(configuredService, "Singola", 4000);
        String clientId = api.client("Snap", "Shot");
        api.json("""
                {"firstName":"Snap","lastName":"Shot","preferredServiceId":"%s","preferredRateId":"%s"}"""
                .formatted(configuredService, rateId))
                .when().put("/api/clients/{id}", clientId).then().statusCode(200);
        String packageId = api.lessonsPackage(clientId, serviceId, 5);
        String other = api.client("Secondo", "Partecipante");

        api.session("2031-06-10T18:30:00", "PLANNED", serviceId,
                Api.participant(clientId, 0, packageId), Api.participant(other, 2500, null).replace("CASH", "STRIPE"));

        api.req().when().get("/api/clients/{id}", clientId).then().statusCode(200)
                .body("lastAppointmentServiceId", is(serviceId))
                .body("preferredPaymentMethod", is("CARD"))
                .body("preferredPackageId", is(packageId))
                .body("preferredTime", is("18:30:00"))
                .body("preferredDurationMinutes", is(45))
                .body("preferredPriceCents", is(0))
                .body("preferredServiceId", is(configuredService))
                .body("preferredRateId", is(rateId));
        api.req().when().get("/api/clients/{id}", other).then().statusCode(200)
                .body("lastAppointmentServiceId", nullValue())
                .body("preferredPaymentMethod", is("STRIPE"))
                .body("preferredTime", nullValue());
    }

    @Test
    void staleAnamnesisAndProfileWritesCannotOverwriteNewerChanges() {
        Api api = Api.newStudio();
        String id = api.client("Versione", "Cliente");
        int revision = api.req().get("/api/clients/{id}", id).then().statusCode(200).extract().path("revision");
        int nextRevision = api.json("""
                {"firstName":"Versione","lastName":"Cliente","phone":"12345"}""")
                .queryParam("revision", revision).put("/api/clients/{id}", id)
                .then().statusCode(200).extract().path("revision");

        api.req().contentType(ContentType.JSON)
                .body(Map.of("revision", revision, "anamnesis", "[]"))
                .put("/api/clients/{id}/anamnesis", id)
                .then().statusCode(409).body("code", is("STALE_CLIENT"));

        api.req().contentType(ContentType.JSON)
                .body(Map.of("revision", nextRevision, "anamnesis", "[]"))
                .put("/api/clients/{id}/anamnesis", id)
                .then().statusCode(200).body("phone", is("12345")).body("anamnesis", is("[]"));

        api.json("""
                {"firstName":"Versione","lastName":"Cliente","phone":"67890"}""")
                .queryParam("revision", nextRevision).put("/api/clients/{id}", id)
                .then().statusCode(409).body("code", is("STALE_CLIENT"));
    }

    @Test
    void editsTextWithoutResendingAttachmentBytesAndPreservesLegacyReads() {
        Api api = Api.newStudio();
        String history = """
                [{"id":"93CA3F10-2124-44C7-B8EC-C98405A27843","date":430,"title":"Prima visita","values":{},
                  "attachments":[{"id":"241F326E-A43D-4484-93E6-58C369FD2857","fileName":"referto.pdf",
                  "contentType":"com.adobe.pdf","data":"AQID"}]}]""";
        var client = api.req().contentType(ContentType.JSON)
                .body(Map.of("firstName", "Allegato", "lastName", "Cliente", "anamnesis", history))
                .post("/api/clients").then().statusCode(201).extract();
        String id = client.path("id");
        int revision = client.path("revision");
        String edit = history.replace("Prima visita", "Seconda visita").replace(",\"data\":\"AQID\"", "");
        var newDraft = Map.of("revision", revision, "anamnesis", edit);

        Api.newStudio().req().contentType(ContentType.JSON).body(newDraft)
                .put("/api/clients/{id}/anamnesis", id).then().statusCode(404);
        api.req().contentType(ContentType.JSON).body(Map.of("revision", revision, "anamnesis",
                edit.replace("241F326E", "55555555")))
                .put("/api/clients/{id}/anamnesis", id).then().statusCode(400);
        api.req().contentType(ContentType.JSON).body(newDraft)
                .put("/api/clients/{id}/anamnesis", id).then().statusCode(200)
                .body("revision", is(revision + 1));
        api.req().get("/api/clients/{id}", id).then().statusCode(200)
                .body("anamnesis", containsString("Seconda visita"))
                .body("anamnesis", containsString("\"data\":\"AQID\""));
    }

    @Test
    void acceptsOneAttachmentAtTheWebFileLimit() {
        Api api = Api.newStudio();
        String id = api.client("File", "Grande");
        int revision = api.req().get("/api/clients/{id}", id).then().statusCode(200).extract().path("revision");
        String data = "AAAA".repeat((25 * 1024 * 1024) / 3) + "AA==";
        String history = """
                [{"id":"93CA3F10-2124-44C7-B8EC-C98405A27843","date":430,"title":"","values":{},
                  "attachments":[{"id":"241F326E-A43D-4484-93E6-58C369FD2857","fileName":"referto.pdf",
                  "contentType":"application/pdf","data":"%s"}]}]""".formatted(data);
        api.req().contentType(ContentType.JSON)
                .body(Map.of("revision", revision, "anamnesis", history))
                .put("/api/clients/{id}/anamnesis", id).then().statusCode(200);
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
