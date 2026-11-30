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

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/**
 * Package purchase (POST /api/packages): happy path with enums as Java names,
 * validation, and 404 on unknown or foreign-studio clients.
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

    @Test
    void purchaseCreatesPackage() {
        String clientId = createClient("Acquirente");

        String id = given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","priceCents":25000,"capacity":8,"notes":"mensile",
                         "paymentMethod":"CARD","black":true,"kind":"TIME"}
                        """.formatted(clientId))
                .when().post("/api/packages")
                .then().statusCode(201)
                .body("clientId", is(clientId))
                .body("priceCents", is(25000))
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
        given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","priceCents":100,"kind":"LESSONS"}
                        """.formatted(clientId))
                .when().post("/api/packages")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","priceCents":100,"paymentMethod":"CASH"}
                        """.formatted(clientId))
                .when().post("/api/packages")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
    }

    @Test
    void unknownAndForeignClientAre404() {
        given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","priceCents":100,"paymentMethod":"CASH","kind":"LESSONS"}
                        """.formatted(UUID.randomUUID()))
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
                .body("""
                        {"clientId":"%s","priceCents":100,"paymentMethod":"CASH","kind":"LESSONS"}
                        """.formatted(foreignClient))
                .when().post("/api/packages")
                .then().statusCode(404);

        QuarkusTransaction.requiringNew().run(
                () -> assertEquals(0L, LessonPackageModel.count("clientId", foreignClient)));
    }
}
