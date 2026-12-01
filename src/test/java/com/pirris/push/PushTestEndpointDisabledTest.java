package com.pirris.push;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import java.util.Map;

import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/** With the flag off the test endpoint answers 404 and the key endpoint says so. */
@QuarkusTest
@TestProfile(PushTestEndpointDisabledTest.Disabled.class)
class PushTestEndpointDisabledTest {

    public static class Disabled implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("gestionale.push.test-endpoint-enabled", "false");
        }
    }

    @Test
    void answers404() {
        Identity me = TestTokens.newStudioAccount();
        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"type\":\"dailySummary\"}")
                .when().post("/api/push/test").then().statusCode(404);
        given().header("Authorization", me.bearer())
                .when().get("/api/push/vapid-public-key").then().statusCode(200)
                .body("testEnabled", is(false));
    }
}
