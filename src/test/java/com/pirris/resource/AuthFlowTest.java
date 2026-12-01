package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.notNullValue;

import org.junit.jupiter.api.Test;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;

/**
 * End-to-end authentication flow over HTTP: admin provisions an account, the
 * account logs in and receives a JWT, and protected endpoints reject anonymous
 * calls. Also exercises the real token signing/verification and the HTTP auth
 * policies.
 */
@QuarkusTest
class AuthFlowTest {

    @Test
    @TestSecurity(user = "root", roles = "admin")
    void adminRegistersThenAccountLogsIn() {
        String email = "trainer+" + System.nanoTime() + "@studio.test";
        String register = """
                {
                  "studioName": "Studio Test",
                  "email": "%s",
                  "password": "secret-password",
                  "displayName": "Trainer Test",
                  "role": "user"
                }
                """.formatted(email);

        // Admin provisions studio + account.
        given().contentType(ContentType.JSON).body(register)
                .when().post("/api/admin/accounts")
                .then().statusCode(201)
                .body("accessToken", notNullValue())
                .body("studioId", notNullValue())
                .body("role", org.hamcrest.Matchers.is("user"));

        // The new account can log in (public endpoint) and gets a token.
        String login = "{\"email\":\"" + email + "\",\"password\":\"secret-password\"}";
        given().contentType(ContentType.JSON).body(login)
                .when().post("/api/auth/login")
                .then().statusCode(200)
                .body("accessToken", notNullValue());
    }

    @Test
    void loginRejectsWrongPassword() {
        String login = "{\"email\":\"nobody@studio.test\",\"password\":\"wrong\"}";
        given().contentType(ContentType.JSON).body(login)
                .when().post("/api/auth/login")
                .then().statusCode(401)
                .body("status", org.hamcrest.Matchers.is(401))
                .body("message", org.hamcrest.Matchers.is("Credenziali non valide."));
    }

    @Test
    @TestSecurity(user = "root", roles = "admin")
    void wrongCurrentPasswordAndDuplicateEmailAre400WithApiError() {
        String email = "pwd+" + System.nanoTime() + "@studio.test";
        String register = """
                {"studioName":"Studio Pwd","email":"%s","password":"secret-password",
                 "displayName":"Pwd","role":"user"}""".formatted(email);
        given().contentType(ContentType.JSON).body(register)
                .when().post("/api/admin/accounts")
                .then().statusCode(201);
        given().contentType(ContentType.JSON).body(register)
                .when().post("/api/admin/accounts")
                .then().statusCode(400)
                .body("status", org.hamcrest.Matchers.is(400))
                .body("message", org.hamcrest.Matchers.is("Esiste già un account con questa email."));
    }

    @Test
    void changePasswordWithWrongCurrentIs400WithApiError() {
        String email = "chg+" + System.nanoTime() + "@studio.test";
        String token = io.quarkus.narayana.jta.QuarkusTransaction.requiringNew().call(() -> {
            com.pirris.model.StudioModel studio = new com.pirris.model.StudioModel();
            studio.name = "Studio Chg";
            studio.persist();
            com.pirris.model.AccountModel account = new com.pirris.model.AccountModel();
            account.studioId = studio.id;
            account.email = email;
            account.passwordHash = io.quarkus.elytron.security.common.BcryptUtil.bcryptHash("secret-password");
            account.displayName = "Chg";
            account.persist();
            return com.pirris.support.TestTokens.token(studio.id.toString(), account.id.toString());
        });
        given().header("Authorization", "Bearer " + token).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"wrong-password\",\"newPassword\":\"another-password\"}")
                .when().post("/api/auth/change-password")
                .then().statusCode(400)
                .body("status", org.hamcrest.Matchers.is(400))
                .body("message", org.hamcrest.Matchers.is("La password attuale non è corretta."));
    }

    @Test
    void anonymousCannotRegister() {
        // /api/admin/accounts requires the admin role; no token -> 401.
        given().contentType(ContentType.JSON).body("{}")
                .when().post("/api/admin/accounts")
                .then().statusCode(401);
    }

    @Test
    @TestSecurity(user = "someUser", roles = "user")
    void nonAdminCannotRegister() {
        // Authenticated as a plain user -> forbidden on an admin-only endpoint.
        given().contentType(ContentType.JSON).body("{}")
                .when().post("/api/admin/accounts")
                .then().statusCode(403);
    }
}
