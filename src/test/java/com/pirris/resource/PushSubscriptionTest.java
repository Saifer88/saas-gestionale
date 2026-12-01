package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import java.util.UUID;

import com.pirris.model.PushSubscriptionModel;
import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import org.junit.jupiter.api.Test;

/** POST/DELETE /api/push/subscriptions (upsert, rebind, own-only delete, isolation) and the VAPID key. */
@QuarkusTest
class PushSubscriptionTest {

    private static String body(String endpoint, String p256dh) {
        return """
                {"endpoint":"%s","keys":{"p256dh":"%s","auth":"auth1"},"userAgent":"test"}""".formatted(endpoint, p256dh);
    }

    private static RequestSpecification as(Identity who) {
        return given().header("Authorization", who.bearer());
    }

    private static void post(Identity who, String endpoint, String p256dh) {
        as(who).contentType(ContentType.JSON).body(body(endpoint, p256dh))
                .when().post("/api/push/subscriptions").then().statusCode(201).body("endpoint", is(endpoint));
    }

    private static void delete(Identity who, String endpoint) {
        as(who).contentType(ContentType.JSON).body("{\"endpoint\":\"" + endpoint + "\"}")
                .when().delete("/api/push/subscriptions").then().statusCode(204);
    }

    private static List<PushSubscriptionModel> rows(String endpoint) {
        return QuarkusTransaction.requiringNew().call(() -> PushSubscriptionModel.list("endpoint", endpoint));
    }

    @Test
    void upsertDoesNotDuplicateAndUpdatesKeys() {
        Identity a = TestTokens.newStudioAccount();
        String endpoint = "https://push.example.net/upsert-" + UUID.randomUUID();
        post(a, endpoint, "k1");
        post(a, endpoint, "k2");
        List<PushSubscriptionModel> found = rows(endpoint);
        assertEquals(1, found.size());
        assertEquals("k2", found.get(0).p256dh);
        assertEquals(a.accountId(), found.get(0).accountId);
        assertEquals(a.studioId(), found.get(0).studioId);
    }

    @Test
    void rebindMovesEndpointToCallerAcrossAccountsAndStudios() {
        Identity a = TestTokens.newStudioAccount();
        Identity sameStudio = TestTokens.newAccount(a.studioId());
        Identity otherStudio = TestTokens.newStudioAccount();
        String endpoint = "https://push.example.net/rebind-" + UUID.randomUUID();
        post(a, endpoint, "k1");
        post(sameStudio, endpoint, "k2");
        assertEquals(sameStudio.accountId(), rows(endpoint).get(0).accountId);
        post(otherStudio, endpoint, "k3");
        List<PushSubscriptionModel> found = rows(endpoint);
        assertEquals(1, found.size());
        assertEquals(otherStudio.accountId(), found.get(0).accountId);
        assertEquals(otherStudio.studioId(), found.get(0).studioId);
        assertEquals("k3", found.get(0).p256dh);
    }

    @Test
    void deleteRemovesOnlyOwnSubscriptionAndIsIdempotent() {
        Identity a = TestTokens.newStudioAccount();
        Identity sameStudio = TestTokens.newAccount(a.studioId());
        Identity otherStudio = TestTokens.newStudioAccount();
        String endpoint = "https://push.example.net/delete-" + UUID.randomUUID();
        post(a, endpoint, "k1");
        delete(otherStudio, endpoint);
        assertEquals(1, rows(endpoint).size(), "another studio must not delete it");
        delete(sameStudio, endpoint);
        assertEquals(1, rows(endpoint).size(), "another account of the studio must not delete it");
        delete(a, endpoint);
        delete(a, endpoint);
        assertEquals(0, rows(endpoint).size());
    }

    @Test
    void validatesBodyAndRequiresAuth() {
        Identity a = TestTokens.newStudioAccount();
        as(a).contentType(ContentType.JSON).body(body("http://insecure.example/x", "k"))
                .when().post("/api/push/subscriptions").then().statusCode(400);
        as(a).contentType(ContentType.JSON).body("{\"endpoint\":\"https://p.example/x\"}")
                .when().post("/api/push/subscriptions").then().statusCode(400);
        given().contentType(ContentType.JSON).body(body("https://p.example/x", "k"))
                .when().post("/api/push/subscriptions").then().statusCode(401);
        // only browser push services: the server POSTs to the endpoint (no SSRF)
        for (String endpoint : new String[] { "https://internal.example/x", "https://push.example.net.evil.test/x",
                "https://localhost/x", "https://evilfcm.googleapis.com.attacker.test/x" }) {
            as(a).contentType(ContentType.JSON).body(body(endpoint, "k"))
                    .when().post("/api/push/subscriptions").then().statusCode(400)
                    .body("message", is("Servizio di notifica non supportato."));
        }
        post(a, "https://fcm.googleapis.com/fcm/send/abc-" + UUID.randomUUID(), "k");
    }

    @Test
    void vapidPublicKeyIsServed() {
        as(TestTokens.newStudioAccount()).when().get("/api/push/vapid-public-key").then().statusCode(200)
                .body("publicKey", is("BK77n3yu8YdqmKiCKyGW7xjhArATf0uy6tT7d0B478U9OjDw92H9wg4PIOzJPKhBilRm5XQm71QBq8uRda8OxQg"))
                .body("testEnabled", is(true));
    }
}
