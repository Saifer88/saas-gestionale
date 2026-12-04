package com.pirris.push;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.UUID;

import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.test.InjectMock;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/** POST /api/push/test with the flag on (the %test default). */
@QuarkusTest
class PushTestEndpointTest {

    @InjectMock
    PushGateway gateway;

    @Test
    void sendsRealPayloadToCallerDevices() {
        when(gateway.send(any(), any(), anyInt())).thenReturn(PushResult.OK);
        Identity me = TestTokens.newStudioAccount();
        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"endpoint\":\"https://push.example.net/t-" + UUID.randomUUID()
                        + "\",\"keys\":{\"p256dh\":\"p\",\"auth\":\"a\"}}")
                .when().post("/api/push/subscriptions").then().statusCode(201);

        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"type\":\"dailySummary\"}")
                .when().post("/api/push/test").then().statusCode(200)
                .body("type", is("dailySummary"))
                .body("title", is("Oggi € 0,00 per 0 appuntamenti"))
                .body("url", startsWith("/agenda?vista=giorno&data="))
                .body("body", is("Oggi non hai appuntamenti in agenda."));
        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"type\":\"lessonStart\"}")
                .when().post("/api/push/test").then().statusCode(200)
                .body("type", is("lessonStart"))
                .body("body", is("Inizia tra 15 minuti."))
                .body("url", startsWith("/agenda?vista=giorno&data="));
        verify(gateway, atLeastOnce()).send(any(), any(), anyInt());

        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"type\":\"nope\"}")
                .when().post("/api/push/test").then().statusCode(400);
    }

    @Test
    void reportsWhenNoPushIsAccepted() {
        Identity me = TestTokens.newStudioAccount();
        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"type\":\"dailySummary\"}")
                .when().post("/api/push/test").then().statusCode(503);

        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"endpoint\":\"https://push.example.net/t-" + UUID.randomUUID()
                        + "\",\"keys\":{\"p256dh\":\"p\",\"auth\":\"a\"}}")
                .when().post("/api/push/subscriptions").then().statusCode(201);
        when(gateway.send(any(), any(), anyInt())).thenReturn(PushResult.FAILED);
        given().header("Authorization", me.bearer()).contentType(ContentType.JSON)
                .body("{\"type\":\"dailySummary\"}")
                .when().post("/api/push/test").then().statusCode(503);
    }
}
