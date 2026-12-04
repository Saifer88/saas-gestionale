package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import org.junit.jupiter.api.Test;

/** GET/PUT /api/notifications/preferences: defaults, round trip, validation, per-account isolation. */
@QuarkusTest
class NotificationPreferencesTest {

    private static final String BODY = """
            {"lessonStart":{"enabled":%s,"minutesBefore":%d},
             "dailySummary":{"enabled":%s,"time":"%s","includeAmount":%s}}""";

    private static RequestSpecification as(Identity who) {
        return given().header("Authorization", who.bearer());
    }

    @Test
    void defaultsWhenNothingSaved() {
        as(TestTokens.newStudioAccount()).when().get("/api/notifications/preferences").then().statusCode(200)
                .body("lessonStart.enabled", is(true))
                .body("lessonStart.minutesBefore", is(15))
                .body("dailySummary.enabled", is(true))
                .body("dailySummary.minutesBefore", is(30))
                .body("dailySummary.time", is("07:30"))
                .body("dailySummary.includeAmount", is(true));
    }

    @Test
    void putRoundTripTypesDisableIndividuallyAndOthersUnaffected() {
        Identity a = TestTokens.newStudioAccount();
        Identity sameStudio = TestTokens.newAccount(a.studioId());
        Identity otherStudio = TestTokens.newStudioAccount();
        as(a).contentType(ContentType.JSON).body(BODY.formatted(false, 30, true, "08:05", false))
                .when().put("/api/notifications/preferences").then().statusCode(200)
                .body("lessonStart.enabled", is(false))
                .body("lessonStart.minutesBefore", is(30))
                .body("dailySummary.enabled", is(true))
                .body("dailySummary.time", is("08:05"))
                .body("dailySummary.includeAmount", is(false));
        as(a).contentType(ContentType.JSON).body(BODY.formatted(true, 0, false, "21:00", true))
                .when().put("/api/notifications/preferences").then().statusCode(200);
        as(a).when().get("/api/notifications/preferences").then().statusCode(200)
                .body("lessonStart.enabled", is(true))
                .body("lessonStart.minutesBefore", is(0))
                .body("dailySummary.enabled", is(false))
                .body("dailySummary.time", is("21:00"))
                .body("dailySummary.includeAmount", is(true));
        as(sameStudio).when().get("/api/notifications/preferences").then().statusCode(200)
                .body("lessonStart.minutesBefore", is(15))
                .body("dailySummary.time", is("07:30"));
        as(otherStudio).when().get("/api/notifications/preferences").then().statusCode(200)
                .body("lessonStart.minutesBefore", is(15));
    }

    @Test
    void legacyPutDoesNotResetRelativeLead() {
        Identity a = TestTokens.newStudioAccount();
        String relative = """
                {"lessonStart":{"enabled":true,"minutesBefore":5},
                 "dailySummary":{"enabled":true,"minutesBefore":60,"includeAmount":false}}""";
        as(a).contentType(ContentType.JSON).body(relative)
                .when().put("/api/notifications/preferences").then().statusCode(200)
                .body("dailySummary.minutesBefore", is(60));
        as(a).contentType(ContentType.JSON).body(BODY.formatted(false, 0, true, "09:15", true))
                .when().put("/api/notifications/preferences").then().statusCode(200);
        as(a).when().get("/api/notifications/preferences").then().statusCode(200)
                .body("dailySummary.minutesBefore", is(60))
                .body("dailySummary.time", is("09:15"));
        as(a).contentType(ContentType.JSON).body(relative.replace(":60", ":10"))
                .when().put("/api/notifications/preferences").then().statusCode(400);
    }

    @Test
    void rejectsInvalidValues() {
        Identity a = TestTokens.newStudioAccount();
        for (String body : new String[] {
                BODY.formatted(true, 10, true, "07:30", true),
                BODY.formatted(true, 15, true, "7:30", true),
                BODY.formatted(true, 15, true, "24:00", true),
                BODY.formatted(true, -5, true, "07:30", true),
                "{\"lessonStart\":{\"enabled\":true,\"minutesBefore\":15}}" }) {
            as(a).contentType(ContentType.JSON).body(body)
                    .when().put("/api/notifications/preferences").then().statusCode(400)
                    .body("status", is(400));
        }
    }

    @Test
    void requiresAuthentication() {
        given().when().get("/api/notifications/preferences").then().statusCode(401);
    }
}
