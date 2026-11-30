package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.util.UUID;

import com.pirris.model.ServiceRateModel;
import com.pirris.model.TrainingServiceModel;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/**
 * Write endpoints of the Servizi view: services and rates create/update,
 * archive/restore, validation, and 404 on unknown, mismatched or
 * foreign-studio ids.
 */
@QuarkusTest
@TestSecurity(user = "services@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = ServiceCatalogWriteTest.STUDIO))
class ServiceCatalogWriteTest {

    static final String STUDIO = "33333333-3333-3333-3333-333333333333";
    static final String FOREIGN_STUDIO = "34343434-3434-3434-3434-343434343434";

    private static String serviceDraft(String name) {
        return """
                {"name":"%s","description":"desc","durationMinutes":45,"colorHex":"#ff0000"}
                """.formatted(name);
    }

    private static String rateDraft(String name, long priceCents) {
        return """
                {"name":"%s","priceCents":%d,"durationMinutes":30}
                """.formatted(name, priceCents);
    }

    private static String createService(String name) {
        return given().contentType(ContentType.JSON).body(serviceDraft(name))
                .when().post("/api/services")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String addRate(String serviceId, String name) {
        return given().contentType(ContentType.JSON).body(rateDraft(name, 4000))
                .when().post("/api/services/{id}/rates", serviceId)
                .then().statusCode(201)
                .extract().path("id");
    }

    /** A service with one rate owned by the foreign studio: [serviceId, rateId]. */
    private static UUID[] foreignServiceWithRate() {
        return QuarkusTransaction.requiringNew().call(() -> {
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = UUID.fromString(FOREIGN_STUDIO);
            service.name = "Foreign service";
            service.persist();
            ServiceRateModel rate = new ServiceRateModel();
            rate.studioId = UUID.fromString(FOREIGN_STUDIO);
            rate.serviceId = service.id;
            rate.name = "Foreign rate";
            rate.priceCents = 777L;
            rate.persist();
            return new UUID[] { service.id, rate.id };
        });
    }

    @Test
    void createAndUpdateService() {
        given().contentType(ContentType.JSON).body(serviceDraft("Pilates"))
                .when().post("/api/services")
                .then().statusCode(201)
                .body("name", is("Pilates"))
                .body("durationMinutes", is(45))
                .body("archived", is(false))
                .body("rates.size()", is(0));
        String id = createService("Yoga");
        addRate(id, "Singola");
        given().contentType(ContentType.JSON).body(serviceDraft("Yoga flow"))
                .when().put("/api/services/{id}", id)
                .then().statusCode(200)
                .body("id", is(id))
                .body("name", is("Yoga flow"))
                .body("rates.size()", is(1));
    }

    @Test
    void archiveAndRestoreService() {
        String id = createService("Archiviabile");
        given().when().delete("/api/services/{id}", id)
                .then().statusCode(204);
        given().when().get("/api/services")
                .then().statusCode(200)
                .body("id", not(hasItem(id)));
        given().queryParam("includeArchived", true)
                .when().get("/api/services")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.archived".formatted(id), is(true));
        given().when().post("/api/services/{id}/restore", id)
                .then().statusCode(204);
        given().when().get("/api/services")
                .then().statusCode(200)
                .body("id", hasItem(id));
    }

    @Test
    void rateLifecycle() {
        String serviceId = createService("Con tariffe");
        given().contentType(ContentType.JSON).body(rateDraft("Dieci", 35000))
                .when().post("/api/services/{id}/rates", serviceId)
                .then().statusCode(201)
                .body("serviceId", is(serviceId))
                .body("priceCents", is(35000))
                .body("archived", is(false));
        String rateId = addRate(serviceId, "Singola");
        given().contentType(ContentType.JSON).body(rateDraft("Singola plus", 4500))
                .when().put("/api/services/{id}/rates/{rateId}", serviceId, rateId)
                .then().statusCode(200)
                .body("name", is("Singola plus"))
                .body("priceCents", is(4500));

        given().when().delete("/api/services/{id}/rates/{rateId}", serviceId, rateId)
                .then().statusCode(204);
        given().when().get("/api/services")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.rates.id".formatted(serviceId), not(hasItem(rateId)));
        given().when().get("/api/services/{id}", serviceId)
                .then().statusCode(200)
                .body("rates.find { it.id == '%s' }.archived".formatted(rateId), is(true));

        given().when().post("/api/services/{id}/rates/{rateId}/restore", serviceId, rateId)
                .then().statusCode(204);
        given().when().get("/api/services")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.rates.id".formatted(serviceId), hasItem(rateId));
    }

    @Test
    void blankNamesAre400() {
        given().contentType(ContentType.JSON).body(serviceDraft(""))
                .when().post("/api/services")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        String serviceId = createService("Valido");
        given().contentType(ContentType.JSON).body(rateDraft(" ", 100))
                .when().post("/api/services/{id}/rates", serviceId)
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
    }

    @Test
    void unknownAndMismatchedIdsAre404() {
        UUID unknown = UUID.randomUUID();
        given().contentType(ContentType.JSON).body(serviceDraft("X"))
                .when().put("/api/services/{id}", unknown)
                .then().statusCode(404);
        given().when().delete("/api/services/{id}", unknown).then().statusCode(404);
        given().when().post("/api/services/{id}/restore", unknown).then().statusCode(404);
        given().contentType(ContentType.JSON).body(rateDraft("R", 1))
                .when().post("/api/services/{id}/rates", unknown)
                .then().statusCode(404);

        String serviceA = createService("A");
        String serviceB = createService("B");
        String rateOfA = addRate(serviceA, "Rate A");
        given().contentType(ContentType.JSON).body(rateDraft("R", 1))
                .when().put("/api/services/{id}/rates/{rateId}", serviceA, unknown)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(rateDraft("R", 1))
                .when().put("/api/services/{id}/rates/{rateId}", serviceB, rateOfA)
                .then().statusCode(404);
        given().when().delete("/api/services/{id}/rates/{rateId}", serviceB, rateOfA)
                .then().statusCode(404);
        given().when().post("/api/services/{id}/rates/{rateId}/restore", serviceB, rateOfA)
                .then().statusCode(404);
    }

    @Test
    void foreignStudioServiceAndRateAre404AndUntouched() {
        UUID[] foreign = foreignServiceWithRate();
        UUID serviceId = foreign[0];
        UUID rateId = foreign[1];

        given().contentType(ContentType.JSON).body(serviceDraft("Hacked"))
                .when().put("/api/services/{id}", serviceId)
                .then().statusCode(404);
        given().when().delete("/api/services/{id}", serviceId).then().statusCode(404);
        given().when().post("/api/services/{id}/restore", serviceId).then().statusCode(404);
        given().contentType(ContentType.JSON).body(rateDraft("Hacked", 1))
                .when().post("/api/services/{id}/rates", serviceId)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(rateDraft("Hacked", 1))
                .when().put("/api/services/{id}/rates/{rateId}", serviceId, rateId)
                .then().statusCode(404);
        given().when().delete("/api/services/{id}/rates/{rateId}", serviceId, rateId)
                .then().statusCode(404);

        // Foreign rate addressed under an own service: still 404.
        String own = createService("Own");
        given().contentType(ContentType.JSON).body(rateDraft("Hacked", 1))
                .when().put("/api/services/{id}/rates/{rateId}", own, rateId)
                .then().statusCode(404);

        QuarkusTransaction.requiringNew().run(() -> {
            TrainingServiceModel service = TrainingServiceModel.findById(serviceId);
            assertNotNull(service);
            assertEquals("Foreign service", service.name);
            assertFalse(service.archived);
            ServiceRateModel rate = ServiceRateModel.findById(rateId);
            assertNotNull(rate);
            assertEquals("Foreign rate", rate.name);
            assertEquals(777L, rate.priceCents);
            assertFalse(rate.archived);
            assertEquals(1L, ServiceRateModel.count("serviceId", serviceId));
        });
    }
}
