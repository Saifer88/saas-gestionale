package com.pirris.resource;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.is;

import com.pirris.support.Api;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

/**
 * Servizi: atomic save of a service with its rates (create, upsert, archive of
 * unlisted rates, restore of listed archived ones, rollback on invalid input),
 * {@code sortOrder} ordering, rate rules (distinct names, last active rate,
 * duration range).
 */
@QuarkusTest
class ServiceAtomicSaveTest {

    @Test
    void createWithRatesOrdersBySortOrder() {
        Api api = Api.newStudio();
        api.json("""
                {"name":"Atomico","durationMinutes":60,"rates":[
                  {"name":"Dieci","priceCents":35000,"durationMinutes":60},
                  {"name":"Singola","priceCents":4000,"durationMinutes":60}]}""")
                .when().post("/api/services").then().statusCode(201)
                .body("rates.name", contains("Dieci", "Singola"))
                .body("rates.sortOrder", contains(0, 1));
        String id = api.service("Ordinato");
        api.json("""
                {"name":"B","priceCents":1000,"durationMinutes":30,"sortOrder":2}""")
                .when().post("/api/services/{id}/rates", id).then().statusCode(201);
        api.json("""
                {"name":"A","priceCents":9000,"durationMinutes":30,"sortOrder":1}""")
                .when().post("/api/services/{id}/rates", id).then().statusCode(201);
        api.req().when().get("/api/services/{id}", id).then().statusCode(200)
                .body("rates.name", contains("A", "B"));
    }

    @Test
    void updateUpsertsArchivesAndRestoresInOneSave() {
        Api api = Api.newStudio();
        String id = api.json("""
                {"name":"Upsert","durationMinutes":60,"rates":[
                  {"name":"Uno","priceCents":1000,"durationMinutes":60},
                  {"name":"Due","priceCents":2000,"durationMinutes":60}]}""")
                .when().post("/api/services").then().statusCode(201).extract().path("id");
        String uno = api.req().when().get("/api/services/{id}", id).then().extract().path("rates[0].id");
        String due = api.req().when().get("/api/services/{id}", id).then().extract().path("rates[1].id");

        // keep "Uno" (renamed, moved last), drop "Due", add "Tre"
        api.json("""
                {"name":"Upsert 2","durationMinutes":50,"rates":[
                  {"name":"Tre","priceCents":3000,"durationMinutes":90},
                  {"id":"%s","name":"Uno bis","priceCents":1100,"durationMinutes":60}]}""".formatted(uno))
                .when().put("/api/services/{id}", id).then().statusCode(200)
                .body("name", is("Upsert 2"))
                .body("rates.findAll { !it.archived }.name", contains("Tre", "Uno bis"))
                .body("rates.find { it.id == '%s' }.archived".formatted(due), is(true));
        api.req().when().get("/api/services").then().statusCode(200)
                .body("find { it.id == '%s' }.rates.name".formatted(id), contains("Tre", "Uno bis"));

        // a listed archived rate is restored
        api.json("""
                {"name":"Upsert 2","rates":[{"id":"%s","name":"Due","priceCents":2000,"durationMinutes":60}]}"""
                .formatted(due))
                .when().put("/api/services/{id}", id).then().statusCode(200)
                .body("rates.findAll { !it.archived }.id", contains(due));
    }

    @Test
    void invalidAtomicSaveRollsBackEverything() {
        Api api = Api.newStudio();
        String id = api.json("""
                {"name":"Rollback","durationMinutes":60,"rates":[{"name":"Uno","priceCents":1000,"durationMinutes":60}]}""")
                .when().post("/api/services").then().statusCode(201).extract().path("id");
        // duplicate names (case/accent-insensitive)
        api.json("""
                {"name":"Cambiato","rates":[{"name":"Città","priceCents":1,"durationMinutes":60},
                                            {"name":" citta ","priceCents":2,"durationMinutes":60}]}""")
                .when().put("/api/services/{id}", id).then().statusCode(400)
                .body("message", is("Inserire nomi di tariffa non vuoti e distinti."));
        api.json("""
                {"name":"Cambiato","rates":[]}""")
                .when().put("/api/services/{id}", id).then().statusCode(400)
                .body("message", is("Inserisci almeno una tariffa."));
        String otherService = api.json("""
                {"name":"Altro","rates":[{"name":"X","priceCents":1,"durationMinutes":60}]}""")
                .when().post("/api/services").then().statusCode(201).extract().path("id");
        String rateOfOther = api.req().when().get("/api/services/{id}", otherService).then()
                .extract().path("rates[0].id");
        api.json("""
                {"name":"Cambiato","rates":[{"id":"%s","name":"X","priceCents":1,"durationMinutes":60}]}"""
                .formatted(rateOfOther))
                .when().put("/api/services/{id}", id).then().statusCode(404);
        api.json("""
                {"name":"Cambiato","rates":[{"name":"Lunga","priceCents":1,"durationMinutes":1441}]}""")
                .when().put("/api/services/{id}", id).then().statusCode(400);
        api.json("""
                {"name":"Doppio","rates":[{"name":"A","priceCents":1,"durationMinutes":60},
                                          {"name":"A","priceCents":1,"durationMinutes":60}]}""")
                .when().post("/api/services").then().statusCode(400);

        api.req().when().get("/api/services/{id}", id).then().statusCode(200)
                .body("name", is("Rollback"))
                .body("rates.name", contains("Uno"))
                .body("rates.priceCents", contains(1000));
        api.req().when().get("/api/services").then().statusCode(200)
                .body("findAll { it.name == 'Doppio' }.size()", is(0));
    }

    @Test
    void rateRules() {
        Api api = Api.newStudio();
        String id = api.service("Regole");
        String only = api.rate(id, "Singola", 4000);
        api.req().when().delete("/api/services/{id}/rates/{r}", id, only).then().statusCode(409)
                .body("message", is("Inserisci almeno una tariffa."));
        api.json("""
                {"name":"SINGOLA","priceCents":1,"durationMinutes":60}""")
                .when().post("/api/services/{id}/rates", id).then().statusCode(400);
        String second = api.rate(id, "Pacchetto", 30000);
        api.json("""
                {"name":"singòla","priceCents":1,"durationMinutes":60}""")
                .when().put("/api/services/{id}/rates/{r}", id, second).then().statusCode(400);
        api.json("""
                {"name":"Lunga","priceCents":1,"durationMinutes":1441}""")
                .when().post("/api/services/{id}/rates", id).then().statusCode(400);
        api.json("""
                {"name":"Regole","durationMinutes":1441}""")
                .when().put("/api/services/{id}", id).then().statusCode(400);
        api.req().when().delete("/api/services/{id}/rates/{r}", id, second).then().statusCode(204);
        // "Singola" is the last active rate again
        api.req().when().delete("/api/services/{id}/rates/{r}", id, only).then().statusCode(409);
    }
}
