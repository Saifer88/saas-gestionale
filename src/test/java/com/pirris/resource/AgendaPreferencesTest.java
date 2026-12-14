package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import com.pirris.support.TestTokens;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

@QuarkusTest
class AgendaPreferencesTest {
    @Test
    void preferencesArePersistentAndPerAccount() {
        var first = TestTokens.newStudioAccount();
        var second = TestTokens.newAccount(first.studioId());
        given().when().get("/api/agenda/preferences").then().statusCode(401);
        given().header("Authorization", first.bearer())
                .when().get("/api/agenda/preferences").then().statusCode(200).body("showWeekends", is(false));
        given().header("Authorization", first.bearer()).contentType(ContentType.JSON)
                .body("{\"showWeekends\":true}").when().put("/api/agenda/preferences")
                .then().statusCode(200).body("showWeekends", is(true));
        given().header("Authorization", first.bearer())
                .when().get("/api/agenda/preferences").then().statusCode(200).body("showWeekends", is(true));
        given().header("Authorization", second.bearer())
                .when().get("/api/agenda/preferences").then().statusCode(200).body("showWeekends", is(false));
        given().header("Authorization", first.bearer()).contentType(ContentType.JSON)
                .body("{}").when().put("/api/agenda/preferences").then().statusCode(400);
    }

    @Test
    void whatsappRemindersAreOnByDefaultAndKeptWhenOmitted() {
        var account = TestTokens.newStudioAccount();
        given().header("Authorization", account.bearer())
                .when().get("/api/agenda/preferences").then().statusCode(200)
                .body("whatsappReminders", is(true));
        given().header("Authorization", account.bearer()).contentType(ContentType.JSON)
                .body("{\"showWeekends\":false,\"whatsappReminders\":false}").when().put("/api/agenda/preferences")
                .then().statusCode(200).body("whatsappReminders", is(false));
        given().header("Authorization", account.bearer()).contentType(ContentType.JSON)
                .body("{\"showWeekends\":true}").when().put("/api/agenda/preferences")
                .then().statusCode(200).body("showWeekends", is(true)).body("whatsappReminders", is(false));
    }

    @Test
    void doubleBookingAlertIsOnByDefaultAndKeptWhenOmitted() {
        var account = TestTokens.newStudioAccount();
        given().header("Authorization", account.bearer())
                .when().get("/api/agenda/preferences").then().statusCode(200)
                .body("doubleBookingAlert", is(true));
        given().header("Authorization", account.bearer()).contentType(ContentType.JSON)
                .body("{\"showWeekends\":false,\"doubleBookingAlert\":false}").when().put("/api/agenda/preferences")
                .then().statusCode(200).body("doubleBookingAlert", is(false));
        given().header("Authorization", account.bearer()).contentType(ContentType.JSON)
                .body("{\"showWeekends\":true,\"whatsappReminders\":false}").when().put("/api/agenda/preferences")
                .then().statusCode(200).body("doubleBookingAlert", is(false));
    }

    @Test
    void packageAlertIsOnByDefaultAndKeptWhenOmitted() {
        var account = TestTokens.newStudioAccount();
        given().header("Authorization", account.bearer())
                .when().get("/api/agenda/preferences").then().statusCode(200)
                .body("packageAlert", is(true));
        given().header("Authorization", account.bearer()).contentType(ContentType.JSON)
                .body("{\"showWeekends\":false,\"packageAlert\":false}").when().put("/api/agenda/preferences")
                .then().statusCode(200).body("packageAlert", is(false)).body("doubleBookingAlert", is(true));
        given().header("Authorization", account.bearer()).contentType(ContentType.JSON)
                .body("{\"showWeekends\":true}").when().put("/api/agenda/preferences")
                .then().statusCode(200).body("packageAlert", is(false));
    }
}
