package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;

import org.junit.jupiter.api.Test;

import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.Response;

/**
 * End-to-end authentication flow over HTTP: an admin provisions an account with a
 * generated temporary password, the account logs in (forced change), changes the
 * password and gets a fresh token. Also exercises the real token signing/verification
 * and the HTTP auth policies.
 */
@QuarkusTest
class AuthFlowTest {

    private static Response login(String email, String password) {
        return given().contentType(ContentType.JSON)
                .body("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}")
                .when().post("/api/auth/login");
    }

    @Test
    void adminCreatesAccountThenItLogsInAndChangesPassword() {
        Identity admin = TestTokens.newAdmin();
        String email = "trainer+" + System.nanoTime() + "@studio.test";
        String temp = given().header("Authorization", admin.bearer()).contentType(ContentType.JSON)
                .body("""
                        {"studioName":"Studio Test","email":"%s","displayName":"Trainer Test","role":"user"}"""
                        .formatted(email))
                .when().post("/api/admin/accounts")
                .then().statusCode(201)
                .body("temporaryPassword", notNullValue())
                .body("account.studioId", notNullValue())
                .body("account.role", is("user"))
                .body("account.mustChangePassword", is(true))
                .extract().path("temporaryPassword");

        login(email, temp).then().statusCode(200)
                .body("accessToken", notNullValue())
                .body("mustChangePassword", is(true));
        login(email, "wrong-password").then().statusCode(401);

        String token = login(email, temp).then().extract().path("accessToken");
        given().header("Authorization", "Bearer " + token).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"" + temp + "\",\"newPassword\":\"my-own-password\"}")
                .when().post("/api/auth/change-password")
                .then().statusCode(200)
                .body("accessToken", notNullValue())
                .body("mustChangePassword", is(false));
        login(email, "my-own-password").then().statusCode(200).body("mustChangePassword", is(false));
        login(email, temp).then().statusCode(401);
    }

    @Test
    void loginRejectsWrongPassword() {
        login("nobody@studio.test", "wrong").then().statusCode(401)
                .body("status", is(401))
                .body("message", is("Credenziali non valide."));
    }

    @Test
    void changePasswordWithWrongCurrentIs400WithApiError() {
        Identity user = TestTokens.newStudioAccount();
        io.quarkus.narayana.jta.QuarkusTransaction.requiringNew().run(() -> {
            com.pirris.model.AccountModel a = com.pirris.model.AccountModel.findById(user.accountId());
            a.passwordHash = io.quarkus.elytron.security.common.BcryptUtil.bcryptHash("secret-password");
        });
        given().header("Authorization", user.bearer()).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"wrong-password\",\"newPassword\":\"another-password\"}")
                .when().post("/api/auth/change-password")
                .then().statusCode(400)
                .body("status", is(400))
                .body("message", is("La password attuale non è corretta."));
    }

    @Test
    void anonymousCannotCreateAccounts() {
        given().contentType(ContentType.JSON).body("{}")
                .when().post("/api/admin/accounts")
                .then().statusCode(401);
    }

    @Test
    @TestSecurity(user = "someUser", roles = "user")
    void nonAdminCannotCreateAccounts() {
        given().contentType(ContentType.JSON).body("{}")
                .when().post("/api/admin/accounts")
                .then().statusCode(403);
    }
}
