package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.enums.PackageKind;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/**
 * Package purchase (POST /api/packages): happy path with enums as Java names,
 * validation, 404 on unknown or foreign-studio clients and services, and 400 on
 * a missing or archived service.
 */
@QuarkusTest
@TestSecurity(user = "packages@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = LessonPackageWriteTest.STUDIO))
class LessonPackageWriteTest {

    static final String STUDIO = "55555555-5555-5555-5555-555555555555";
    static final String FOREIGN_STUDIO = "56565656-5656-5656-5656-565656565656";

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Pacchetto","lastName":"%s"}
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

    private static String purchaseDraft(String clientId, Object serviceId) {
        return """
                {"clientId":"%s","serviceId":%s,"priceCents":100,"paymentMethod":"CASH","kind":"LESSONS"}
                """.formatted(clientId, serviceId == null ? "null" : "\"" + serviceId + "\"");
    }

    @Test
    void purchaseCreatesPackage() {
        String clientId = createClient("Acquirente");
        String serviceId = createService("Acquisto service");

        String id = given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":25000,"capacity":8,"notes":"mensile",
                         "paymentMethod":"CARD","black":true,"kind":"TIME","expiresOn":"2099-12-31T23:59:59"}
                        """.formatted(clientId, serviceId))
                .when().post("/api/packages")
                .then().statusCode(201)
                .body("clientId", is(clientId))
                .body("serviceId", is(serviceId))
                .body("priceCents", is(25000))
                .body("paid", is(false))
                .body("capacity", is(8))
                .body("notes", is("mensile"))
                .body("paymentMethod", is("CARD"))
                .body("kind", is("TIME"))
                .body("black", is(true))
                .body("purchasedOn", notNullValue())
                .extract().path("id");

        given().queryParam("clientId", clientId)
                .when().get("/api/packages")
                .then().statusCode(200)
                .body("id", hasItem(id));
    }

    @Test
    void missingEnumsAre400() {
        String clientId = createClient("Incompleto");
        String serviceId = createService("Incompleto service");
        given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":100,"kind":"LESSONS"}
                        """.formatted(clientId, serviceId))
                .when().post("/api/packages")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":100,"paymentMethod":"CASH"}
                        """.formatted(clientId, serviceId))
                .when().post("/api/packages")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
    }

    @ParameterizedTest
    @EnumSource(PackageKind.class)
    void paymentStatusUpdatesDebtHistoryAndReports(PackageKind kind) {
        String clientId = createClient("Pagamento " + kind);
        String serviceId = createService("Pagamento " + kind);
        int year = kind == PackageKind.LESSONS ? 2051 : 2052;
        String purchasedOn = year + "-01-10T09:00:00";
        String id = given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":25000,"capacity":8,
                         "purchasedOn":"%s","expiresOn":"%s-12-31T23:59:59",
                         "paymentMethod":"CARD","black":false,"kind":"%s"}
                        """.formatted(clientId, serviceId, purchasedOn, year, kind))
                .when().post("/api/packages").then().statusCode(201)
                .body("paid", is(false)).extract().path("id");

        assertPackageAccounting(clientId, year, false);
        for (boolean paid : new boolean[] { true, false }) {
            given().contentType(ContentType.JSON).body("""
                    {"purchasedOn":"%s","priceCents":25000,"capacity":8,
                     "expiresOn":"%s-12-31T23:59:59","notes":"Pagamento",
                     "paymentMethod":"CARD","black":false,"paid":%s}
                    """.formatted(purchasedOn, year, paid))
                    .when().put("/api/packages/{id}", id).then().statusCode(200)
                    .body("paid", is(paid)).body("remainingCredits", is(8));
            given().when().get("/api/packages/{id}", id).then().statusCode(200)
                    .body("paid", is(paid));
            assertPackageAccounting(clientId, year, paid);
            if (paid) {
                given().contentType(ContentType.JSON).body("""
                        {"priceCents":25000,"capacity":8,"expiresOn":"%s-12-31T23:59:59",
                         "paymentMethod":"CARD","black":false}
                        """.formatted(year))
                        .when().put("/api/packages/{id}", id).then().statusCode(200)
                        .body("paid", is(true));
            }
        }
    }

    private static void assertPackageAccounting(String clientId, int year, boolean paid) {
        int debt = paid ? 0 : 25000;
        given().when().get("/api/clients/{id}", clientId).then().statusCode(200)
                .body("balanceCents", is(debt)).body("unpaidLessonCount", is(0))
                .body("history.size()", is(paid ? 2 : 1));
        given().when().get("/api/clients").then().statusCode(200)
                .body("find { it.id == '%s' }.balanceCents".formatted(clientId), is(debt));
        given().when().get("/api/payments/clients/{id}/balance", clientId).then().statusCode(200)
                .body("chargesCents", is(25000)).body("paymentsCents", is(paid ? 25000 : 0))
                .body("balanceCents", is(debt));
        given().when().get("/api/payments/clients/{id}/statement", clientId).then().statusCode(200)
                .body("closingBalanceCents", is(debt));
        var overview = given().when().get("/api/overview").then().statusCode(200)
                .body("unpaidByClient.findAll { it.clientId == '%s' }.size()".formatted(clientId), is(paid ? 0 : 1));
        if (!paid) {
            overview.body("unpaidByClient.find { it.clientId == '%s' }.totalCents".formatted(clientId), is(debt))
                    .body("unpaidByClient.find { it.clientId == '%s' }.sessionCount".formatted(clientId), is(0));
        }
        given().queryParam("from", year + "-01-01").queryParam("to", year + "-12-31")
                .when().get("/api/report").then().statusCode(200)
                .body("income.totalCents", is(25000)).body("income.unpaidCents", is(debt))
                .body("income.byMethod.find { it.method == 'CARD' }.amountCents", is(paid ? 25000 : 0))
                .body("incomeVsExpenses.totals.incomeCents", is(25000));
        given().queryParam("year", year).when().get("/api/report/forfettario").then().statusCode(200)
                .body("revenueCents", is(paid ? 25000 : 0));
    }

    @Test
    void unknownAndForeignClientAre404() {
        String serviceId = createService("Cliente estraneo service");
        given().contentType(ContentType.JSON)
                .body(purchaseDraft(UUID.randomUUID().toString(), serviceId))
                .when().post("/api/packages")
                .then().statusCode(404);

        UUID foreignClient = QuarkusTransaction.requiringNew().call(() -> {
            ClientModel client = new ClientModel();
            client.studioId = UUID.fromString(FOREIGN_STUDIO);
            client.firstName = "Foreign";
            client.lastName = "Client";
            client.joinedOn = LocalDateTime.now();
            client.persist();
            return client.id;
        });
        given().contentType(ContentType.JSON)
                .body(purchaseDraft(foreignClient.toString(), serviceId))
                .when().post("/api/packages")
                .then().statusCode(404);

        QuarkusTransaction.requiringNew().run(
                () -> assertEquals(0L, LessonPackageModel.count("clientId", foreignClient)));
    }

    @Test
    void missingServiceIs400() {
        String clientId = createClient("SenzaServizio");
        given().contentType(ContentType.JSON)
                .body(purchaseDraft(clientId, null))
                .when().post("/api/packages")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));

        QuarkusTransaction.requiringNew().run(
                () -> assertEquals(0L, LessonPackageModel.count("clientId", UUID.fromString(clientId))));
    }

    @Test
    void unknownAndForeignServiceAre404() {
        String clientId = createClient("ServizioEstraneo");
        given().contentType(ContentType.JSON)
                .body(purchaseDraft(clientId, UUID.randomUUID()))
                .when().post("/api/packages")
                .then().statusCode(404);

        UUID foreignService = QuarkusTransaction.requiringNew().call(() -> {
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = UUID.fromString(FOREIGN_STUDIO);
            service.name = "Foreign service";
            service.persist();
            return service.id;
        });
        given().contentType(ContentType.JSON)
                .body(purchaseDraft(clientId, foreignService))
                .when().post("/api/packages")
                .then().statusCode(404);

        QuarkusTransaction.requiringNew().run(
                () -> assertEquals(0L, LessonPackageModel.count("clientId", UUID.fromString(clientId))));
    }

    @Test
    void archivedServiceIs400() {
        String clientId = createClient("ServizioArchiviato");
        String serviceId = createService("Archiviato service");
        given().when().delete("/api/services/{id}", serviceId).then().statusCode(204);

        given().contentType(ContentType.JSON)
                .body(purchaseDraft(clientId, serviceId))
                .when().post("/api/packages")
                .then().statusCode(400)
                .body("error", is("Bad Request"))
                .body("message", is("Il servizio è archiviato."));

        QuarkusTransaction.requiringNew().run(
                () -> assertEquals(0L, LessonPackageModel.count("clientId", UUID.fromString(clientId))));
    }
}
