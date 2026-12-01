package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsStringIgnoringCase;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasLength;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.pirris.support.AdminApi;
import com.pirris.support.TestTokens;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;

/** /api/admin/accounts: list/filter, create, edit, deactivate, reactivate, reset, access control. */
@QuarkusTest
class AdminAccountApiTest {

    private final AdminApi api = AdminApi.newAdmin();

    @Test
    void createInNewStudioAndInExistingStudio() {
        String email = AdminApi.uniqueEmail();
        String studioId = api.req().body("""
                {"studioName":"Nuovo Studio","email":"%s","displayName":"Anna","role":"user"}""".formatted(email))
                .post("/api/admin/accounts").then().statusCode(201)
                .body("account.email", is(email))
                .body("account.studioName", is("Nuovo Studio"))
                .body("account.active", is(true))
                .body("account.mustChangePassword", is(true))
                .body("account.temporaryPasswordExpiresAt", notNullValue())
                .body("temporaryPassword", hasLength(12))
                .extract().path("account.studioId");
        api.req().get("/api/admin/studios/{id}", studioId).then().statusCode(200)
                .body("accountCount", is(1)).body("activeAccountCount", is(1));

        // role defaults to user, email is trimmed and lower-cased
        String second = AdminApi.uniqueEmail();
        api.req().body("""
                {"studioId":"%s","email":"%s","displayName":"Bruno"}""".formatted(studioId, second.toUpperCase()))
                .post("/api/admin/accounts").then().statusCode(201)
                .body("account.email", is(second.toLowerCase()))
                .body("account.role", is("user"))
                .body("account.studioId", is(studioId));
    }

    @Test
    void createValidation() {
        String studioId = api.studio("Studio V");
        // both / neither studioId and studioName
        api.req().body("""
                {"studioId":"%s","studioName":"X","email":"%s","displayName":"A"}""".formatted(studioId, AdminApi.uniqueEmail()))
                .post("/api/admin/accounts").then().statusCode(400);
        api.req().body("""
                {"email":"%s","displayName":"A"}""".formatted(AdminApi.uniqueEmail()))
                .post("/api/admin/accounts").then().statusCode(400);
        // invalid role / email / missing name
        api.createAccount(studioId, AdminApi.uniqueEmail(), "boss").then().statusCode(400);
        api.req().body("""
                {"studioId":"%s","email":"not-an-email","displayName":"A"}""".formatted(studioId))
                .post("/api/admin/accounts").then().statusCode(400);
        api.req().body("""
                {"studioId":"%s","email":"%s","displayName":""}""".formatted(studioId, AdminApi.uniqueEmail()))
                .post("/api/admin/accounts").then().statusCode(400);
        // unknown studio
        api.createAccount(UUID.randomUUID().toString(), AdminApi.uniqueEmail(), "user").then().statusCode(400);
    }

    @Test
    void duplicateEmailIs409CaseInsensitive() {
        String studioId = api.studio("Studio D");
        String email = AdminApi.uniqueEmail();
        api.createAccount(studioId, email, "user").then().statusCode(201);
        api.createAccount(studioId, email.toUpperCase(), "user").then().statusCode(409)
                .body("code", is("EMAIL_TAKEN"));
    }

    @Test
    void listFiltersByQueryStatusStudioAndRole() {
        String studioA = api.studio("Alfa " + UUID.randomUUID());
        String nameB = "Beta " + UUID.randomUUID();
        String studioB = api.studio(nameB);
        String userA = api.accountId(studioA, "user");
        String adminA = api.accountId(studioA, "admin");
        String userB = api.accountId(studioB, "user");
        api.post("/api/admin/accounts/" + userA + "/deactivate").then().statusCode(200);

        api.req().queryParam("studioId", studioA).get("/api/admin/accounts").then().statusCode(200)
                .body("id", hasItem(userA)).body("id", hasItem(adminA)).body("id", not(hasItem(userB)));
        api.req().queryParam("studioId", studioA).queryParam("status", "active").get("/api/admin/accounts").then()
                .body("id", not(hasItem(userA))).body("id", hasItem(adminA));
        api.req().queryParam("studioId", studioA).queryParam("status", "inactive").get("/api/admin/accounts").then()
                .body("id", hasItem(userA)).body("id", not(hasItem(adminA)));
        api.req().queryParam("studioId", studioA).queryParam("role", "admin").get("/api/admin/accounts").then()
                .body("id", hasItem(adminA)).body("id", not(hasItem(userA)));
        // q matches the studio name, case-insensitively (cross-studio: every studio is visible)
        api.req().queryParam("q", nameB.toUpperCase()).get("/api/admin/accounts").then()
                .body("id", hasItem(userB)).body("studioName", everyItem(containsStringIgnoringCase("beta")));
        api.req().queryParam("status", "weird").get("/api/admin/accounts").then().statusCode(400);
        api.req().queryParam("role", "weird").get("/api/admin/accounts").then().statusCode(400);
    }

    @Test
    void listSearchesEmailAndLikeWildcardsAreLiteral() {
        String studioId = api.studio("Studio Q");
        String email = AdminApi.uniqueEmail();
        String id = api.createAccount(studioId, email, "user").then().extract().path("account.id");
        api.req().queryParam("q", email.substring(0, 20).toUpperCase()).get("/api/admin/accounts").then()
                .body("id", hasItem(id));
        api.req().queryParam("q", "no-such-" + UUID.randomUUID()).get("/api/admin/accounts").then()
                .body("", hasSize(0));
        api.req().queryParam("q", "%").get("/api/admin/accounts").then().body("", hasSize(0));
    }

    @Test
    void editNameEmailRoleAndStudio() {
        String studioA = api.studio("Studio A");
        String studioB = api.studio("Studio B");
        String id = api.accountId(studioA, "user");
        String newEmail = AdminApi.uniqueEmail();
        api.req().body("""
                {"displayName":"  Nuovo Nome ","email":"%s","role":"admin","studioId":"%s"}""".formatted(newEmail, studioB))
                .put("/api/admin/accounts/{id}", id).then().statusCode(200)
                .body("displayName", is("Nuovo Nome"))
                .body("email", is(newEmail))
                .body("role", is("admin"))
                .body("studioId", is(studioB));
        api.req().get("/api/admin/accounts/{id}", id).then().body("studioName", is("Studio B"));
    }

    @Test
    void editRejectsTakenEmailInvalidRoleUnknownIdAndInactiveStudio() {
        String studioId = api.studio("Studio E");
        String idA = api.accountId(studioId, "user");
        String emailB = AdminApi.uniqueEmail();
        api.createAccount(studioId, emailB, "user").then().statusCode(201);
        String body = """
                {"displayName":"X","email":"%s","role":"%s","studioId":"%s"}""";
        api.req().body(body.formatted(emailB, "user", studioId)).put("/api/admin/accounts/{id}", idA).then()
                .statusCode(409).body("code", is("EMAIL_TAKEN"));
        api.req().body(body.formatted(AdminApi.uniqueEmail(), "boss", studioId)).put("/api/admin/accounts/{id}", idA)
                .then().statusCode(400);
        api.req().body(body.formatted(AdminApi.uniqueEmail(), "user", studioId))
                .put("/api/admin/accounts/{id}", UUID.randomUUID()).then().statusCode(404);

        String other = api.studio("Studio Off");
        api.post("/api/admin/studios/" + other + "/deactivate").then().statusCode(200);
        api.req().body(body.formatted(AdminApi.uniqueEmail(), "user", other)).put("/api/admin/accounts/{id}", idA)
                .then().statusCode(409).body("code", is("STUDIO_INACTIVE"));
        api.createAccount(other, AdminApi.uniqueEmail(), "user").then().statusCode(409)
                .body("code", is("STUDIO_INACTIVE"));
    }

    @Test
    void deactivateAndReactivate() {
        String studioId = api.studio("Studio R");
        String id = api.accountId(studioId, "user");
        api.post("/api/admin/accounts/" + id + "/deactivate").then().statusCode(200).body("active", is(false));
        api.post("/api/admin/accounts/" + id + "/deactivate").then().statusCode(200).body("active", is(false));
        api.post("/api/admin/accounts/" + id + "/reactivate").then().statusCode(200).body("active", is(true));
        api.post("/api/admin/accounts/" + UUID.randomUUID() + "/deactivate").then().statusCode(404);
    }

    @Test
    void reactivateIsRefusedWhileStudioIsInactive() {
        String studioId = api.studio("Studio RS");
        String id = api.accountId(studioId, "user");
        api.post("/api/admin/accounts/" + id + "/deactivate").then().statusCode(200);
        api.post("/api/admin/studios/" + studioId + "/deactivate").then().statusCode(200);
        api.post("/api/admin/accounts/" + id + "/reactivate").then().statusCode(409)
                .body("code", is("STUDIO_INACTIVE"));
        api.post("/api/admin/studios/" + studioId + "/reactivate").then().statusCode(200);
        api.post("/api/admin/accounts/" + id + "/reactivate").then().statusCode(200);
    }

    @Test
    void resetGeneratesNewTemporaryPasswordAndForcesChange() {
        String studioId = api.studio("Studio P");
        String email = AdminApi.uniqueEmail();
        String id = api.createAccount(studioId, email, "user").then().extract().path("account.id");

        String temp = api.post("/api/admin/accounts/" + id + "/reset-password").then().statusCode(200)
                .body("temporaryPasswordExpiresAt", notNullValue())
                .extract().path("temporaryPassword");
        api.req().get("/api/admin/accounts/{id}", id).then()
                .body("mustChangePassword", is(true)).body("temporaryPasswordExpiresAt", notNullValue());
        AdminApi.login(email, temp).then().statusCode(200).body("mustChangePassword", is(true));

        String again = api.post("/api/admin/accounts/" + id + "/reset-password").then().extract().path("temporaryPassword");
        assertNotEquals(temp, again);
        AdminApi.login(email, temp).then().statusCode(401);
        AdminApi.login(email, again).then().statusCode(200);
        api.post("/api/admin/accounts/" + UUID.randomUUID() + "/reset-password").then().statusCode(404);
    }

    @Test
    void resetIsRefusedForInactiveAccount() {
        String id = api.accountId(api.studio("Studio RI"), "user");
        api.post("/api/admin/accounts/" + id + "/deactivate").then().statusCode(200);
        api.post("/api/admin/accounts/" + id + "/reset-password").then().statusCode(409)
                .body("code", is("ACCOUNT_INACTIVE"));
    }

    @Test
    void accountDtoNeverExposesSecrets() {
        String id = api.accountId(api.studio("Studio S"), "user");
        String json = api.req().get("/api/admin/accounts/{id}", id).asString();
        assertFalse(json.contains("passwordHash") || json.contains("tokenVersion") || json.contains("password_hash"));
    }

    @Test
    void roleUserGets403AndAnonymousGets401OnEveryAdminEndpoint() {
        String bearer = TestTokens.newStudioAccount().bearer();
        String id = UUID.randomUUID().toString();
        String[][] calls = {
                { "GET", "/api/admin/accounts" }, { "POST", "/api/admin/accounts" },
                { "GET", "/api/admin/accounts/" + id }, { "PUT", "/api/admin/accounts/" + id },
                { "POST", "/api/admin/accounts/" + id + "/deactivate" },
                { "POST", "/api/admin/accounts/" + id + "/reactivate" },
                { "POST", "/api/admin/accounts/" + id + "/reset-password" },
                { "GET", "/api/admin/studios" }, { "POST", "/api/admin/studios" },
                { "GET", "/api/admin/studios/" + id }, { "PUT", "/api/admin/studios/" + id },
                { "POST", "/api/admin/studios/" + id + "/deactivate" },
                { "POST", "/api/admin/studios/" + id + "/reactivate" } };
        for (String[] c : calls) {
            given().header("Authorization", bearer).contentType(ContentType.JSON).body("{}")
                    .request(c[0], c[1]).then().statusCode(403);
            given().contentType(ContentType.JSON).body("{}").request(c[0], c[1]).then().statusCode(401);
        }
    }

    @Test
    @TestSecurity(user = "someUser", roles = "user")
    void securityIdentityWithRoleUserIsForbidden() {
        given().get("/api/admin/accounts").then().statusCode(403);
    }
}
