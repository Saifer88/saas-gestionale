package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.ExpenseModel;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/**
 * Write endpoints of the Spese view: create/update/delete, validation, enum JSON
 * as Java names, and 404 on unknown or foreign-studio expenses.
 */
@QuarkusTest
@TestSecurity(user = "expense@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = ExpenseWriteTest.STUDIO))
class ExpenseWriteTest {

    static final String STUDIO = "22222222-2222-2222-2222-222222222222";
    static final String FOREIGN_STUDIO = "23232323-2323-2323-2323-232323232323";

    private static String draft(String name, long amountCents, String kind) {
        return """
                {"name":"%s","date":"2025-03-01T10:00:00","amountCents":%d,"kind":"%s","sourceKey":"k","personal":true}
                """.formatted(name, amountCents, kind);
    }

    private static String draft(String name, long amountCents, String kind, String endDate) {
        return """
                {"name":"%s","date":"2025-03-01T10:00:00","amountCents":%d,"kind":"%s","sourceKey":"k","personal":true,"endDate":%s}
                """.formatted(name, amountCents, kind, endDate == null ? "null" : "\"" + endDate + "\"");
    }

    private static String create(String body) {
        return given().contentType(ContentType.JSON).body(body)
                .when().post("/api/expenses")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static UUID foreignExpense() {
        return QuarkusTransaction.requiringNew().call(() -> {
            ExpenseModel expense = new ExpenseModel();
            expense.studioId = UUID.fromString(FOREIGN_STUDIO);
            expense.name = "Foreign";
            expense.date = LocalDateTime.of(2025, 1, 1, 9, 0);
            expense.amountCents = 999L;
            expense.persist();
            return expense.id;
        });
    }

    private static void assertForeignUnchanged(UUID id) {
        QuarkusTransaction.requiringNew().run(() -> {
            ExpenseModel expense = ExpenseModel.findById(id);
            assertNotNull(expense);
            assertEquals("Foreign", expense.name);
            assertEquals(999L, expense.amountCents);
        });
    }

    @Test
    void createReturnsJavaEnumName() {
        given().contentType(ContentType.JSON).body(draft("Affitto", 50000, "RECURRING"))
                .when().post("/api/expenses")
                .then().statusCode(201)
                .body("kind", is("RECURRING"))
                .body("amountCents", is(50000))
                .body("name", is("Affitto"))
                .body("personal", is(true));
    }

    @Test
    void createAcceptsRawEnumValue() {
        given().contentType(ContentType.JSON).body(draft("Luce", 1200, "recurring"))
                .when().post("/api/expenses")
                .then().statusCode(201)
                .body("kind", is("RECURRING"));
    }

    @Test
    void taxPaymentIsPersistedAndMustBeOneTime() {
        String body = """
                {"name":"Acconto INPS","date":"2025-03-01T10:00:00","amountCents":12500,
                 "kind":"ONE_TIME","sourceKey":"","personal":false,"taxPayment":true}
                """;
        String id = given().contentType(ContentType.JSON).body(body)
                .when().post("/api/expenses")
                .then().statusCode(201)
                .body("taxPayment", is(true))
                .body("personal", is(false))
                .extract().path("id");
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200).body("taxPayment", is(true));

        given().contentType(ContentType.JSON).body(body.replace("\"ONE_TIME\"", "\"RECURRING\""))
                .when().post("/api/expenses")
                .then().statusCode(400);
    }

    @Test
    void createWithEmptyBodyIs400() {
        given().contentType(ContentType.JSON).body("{}")
                .when().post("/api/expenses")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
    }

    @Test
    void updateChangesFields() {
        String id = create(draft("Palestra", 1000, "ONE_TIME"));
        given().contentType(ContentType.JSON).body(draft("Palestra bis", 2500, "RECURRING"))
                .when().put("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("id", is(id))
                .body("name", is("Palestra bis"))
                .body("amountCents", is(2500))
                .body("kind", is("RECURRING"));
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("name", is("Palestra bis"));
    }

    @Test
    void recurringCreateEchoesAndPersistsEndDate() {
        String id = create(draft("Abbonamento", 900, "RECURRING", "2025-12-31"));
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("endDate", is("2025-12-31"));
    }

    @Test
    void draftWithoutEndDateReturnsNull() {
        given().contentType(ContentType.JSON).body(draft("Senza fine", 900, "RECURRING"))
                .when().post("/api/expenses")
                .then().statusCode(201)
                .body("endDate", nullValue());
    }

    @Test
    void putWithNullEndDateClearsIt() {
        String id = create(draft("Con fine", 900, "RECURRING", "2025-12-31"));
        given().contentType(ContentType.JSON).body(draft("Con fine", 900, "RECURRING", null))
                .when().put("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("endDate", nullValue());
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("endDate", nullValue());
    }

    @Test
    void oneTimeNeverKeepsEndDate() {
        given().contentType(ContentType.JSON).body(draft("Una tantum", 900, "ONE_TIME", "2025-12-31"))
                .when().post("/api/expenses")
                .then().statusCode(201)
                .body("endDate", nullValue());
        String id = create(draft("Ricorrente", 900, "RECURRING", "2025-12-31"));
        given().contentType(ContentType.JSON).body(draft("Ricorrente", 900, "ONE_TIME", "2025-12-31"))
                .when().put("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("endDate", nullValue());
    }

    @Test
    void recurringEndBeforeStartIs400OnCreateAndUpdate() {
        given().contentType(ContentType.JSON).body(draft("Abbonamento", 900, "RECURRING", "2025-02-28"))
                .when().post("/api/expenses")
                .then().statusCode(400);
        String id = create(draft("Abbonamento", 900, "RECURRING", null));
        given().contentType(ContentType.JSON).body(draft("Abbonamento", 900, "RECURRING", "2025-02-28"))
                .when().put("/api/expenses/{id}", id)
                .then().statusCode(400);
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("endDate", nullValue());
    }

    @Test
    void recurringEndOnStartDayIsAllowed() {
        String id = create(draft("Abbonamento", 900, "RECURRING", "2025-03-01"));
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("endDate", is("2025-03-01"));
    }

    @Test
    void oneTimeIgnoresAnyEndDate() {
        String id = create(draft("Una tantum", 900, "ONE_TIME", "2025-02-28"));
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("endDate", nullValue());
    }

    @Test
    void unknownIdIs404() {
        UUID unknown = UUID.randomUUID();
        given().contentType(ContentType.JSON).body(draft("X", 1, "ONE_TIME"))
                .when().put("/api/expenses/{id}", unknown)
                .then().statusCode(404);
        given().when().delete("/api/expenses/{id}", unknown)
                .then().statusCode(404);
    }

    @Test
    void foreignStudioExpenseIs404AndUntouched() {
        UUID foreign = foreignExpense();
        given().contentType(ContentType.JSON).body(draft("Hacked", 1, "ONE_TIME"))
                .when().put("/api/expenses/{id}", foreign)
                .then().statusCode(404);
        given().when().delete("/api/expenses/{id}", foreign)
                .then().statusCode(404);
        assertForeignUnchanged(foreign);
    }

    @Test
    void deleteRemovesOwnExpense() {
        String id = create(draft("Da eliminare", 300, "ONE_TIME"));
        given().when().delete("/api/expenses/{id}", id)
                .then().statusCode(204);
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(404);
    }

    /** An automatic payment fee of this studio, inserted directly (fees are never created via the API). */
    private static UUID fee() {
        return QuarkusTransaction.requiringNew().call(() -> {
            ExpenseModel expense = new ExpenseModel();
            expense.studioId = UUID.fromString(STUDIO);
            expense.name = "Commissione";
            expense.date = LocalDateTime.of(2025, 2, 1, 9, 0);
            expense.amountCents = 35L;
            expense.sourceKey = "expense:fee:payment-1";
            expense.persist();
            return expense.id;
        });
    }

    @Test
    void automaticFeesAreReadOnly() {
        UUID id = fee();
        given().contentType(ContentType.JSON).body(draft("Modificata", 1, "ONE_TIME"))
                .when().put("/api/expenses/{id}", id)
                .then().statusCode(409)
                .body("status", is(409))
                .body("message", is("Le commissioni automatiche non sono modificabili."));
        given().when().delete("/api/expenses/{id}", id)
                .then().statusCode(409);
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("name", is("Commissione"))
                .body("amountCents", is(35));
    }

    @Test
    void feeSourceKeyCannotBeSetByClients() {
        String body = """
                {"name":"Finta","date":"2025-03-01T10:00:00","amountCents":1,"kind":"ONE_TIME",
                 "sourceKey":"expense:fee:x","personal":false}""";
        given().contentType(ContentType.JSON).body(body)
                .when().post("/api/expenses")
                .then().statusCode(400);
        String id = create(draft("Manuale", 100, "ONE_TIME"));
        given().contentType(ContentType.JSON).body(body)
                .when().put("/api/expenses/{id}", id)
                .then().statusCode(400);
        given().when().get("/api/expenses/{id}", id)
                .then().statusCode(200)
                .body("sourceKey", is("k"));
    }
}
