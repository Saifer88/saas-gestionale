package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;

import java.time.LocalDateTime;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.pirris.model.AccountModel;
import com.pirris.model.enums.AccountRole;
import com.pirris.support.AdminApi;
import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import io.smallrye.jwt.build.Jwt;

/** Immediate revocation and forced password change, enforced on every request. */
@QuarkusTest
class AccountRevocationTest {

    private final AdminApi api = AdminApi.newAdmin();

    private static Response clients(String bearer) {
        return given().header("Authorization", bearer).get("/api/clients");
    }

    @Test
    void validTokenWorks() {
        clients(TestTokens.newStudioAccount().bearer()).then().statusCode(200);
    }

    @Test
    void tokenOfDeactivatedAccountIsRejectedAtOnce() {
        Identity user = TestTokens.newStudioAccount();
        clients(user.bearer()).then().statusCode(200);
        api.post("/api/admin/accounts/" + user.accountId() + "/deactivate").then().statusCode(200);
        clients(user.bearer()).then().statusCode(401);
        // even after reactivation the old token stays revoked
        api.post("/api/admin/accounts/" + user.accountId() + "/reactivate").then().statusCode(200);
        clients(user.bearer()).then().statusCode(401);
    }

    @Test
    void tokenOfAccountOfDeactivatedStudioIsRejectedAtOnce() {
        Identity user = TestTokens.newStudioAccount();
        clients(user.bearer()).then().statusCode(200);
        api.post("/api/admin/studios/" + user.studioId() + "/deactivate").then().statusCode(200);
        clients(user.bearer()).then().statusCode(401);
        // a token with the current version is still refused while the studio is inactive
        clients(TestTokens.bearer(user.studioId().toString(), user.accountId().toString())).then().statusCode(401);
        api.post("/api/admin/studios/" + user.studioId() + "/reactivate").then().statusCode(200);
        clients(TestTokens.bearer(user.studioId().toString(), user.accountId().toString())).then().statusCode(200);
    }

    @Test
    void tokenIssuedBeforeAResetIsRejected() {
        Identity user = TestTokens.newStudioAccount();
        clients(user.bearer()).then().statusCode(200);
        api.post("/api/admin/accounts/" + user.accountId() + "/reset-password").then().statusCode(200);
        clients(user.bearer()).then().statusCode(401);
    }

    @Test
    void roleChangeAndStudioMoveRevokeTokens() {
        Identity user = TestTokens.newStudioAccount();
        String email = QuarkusTransaction.requiringNew().call(
                () -> ((AccountModel) AccountModel.findById(user.accountId())).email);
        String otherStudio = api.studio("Altro");
        String body = """
                {"displayName":"T","email":"%s","role":"%s","studioId":"%s"}""";
        clients(user.bearer()).then().statusCode(200);
        api.req().body(body.formatted(email, "admin", user.studioId())).put("/api/admin/accounts/{id}", user.accountId())
                .then().statusCode(200);
        clients(user.bearer()).then().statusCode(401);

        String fresh = TestTokens.bearer(user.studioId().toString(), user.accountId().toString(), AccountRole.ADMIN);
        clients(fresh).then().statusCode(200);
        api.req().body(body.formatted(email, "admin", otherStudio)).put("/api/admin/accounts/{id}", user.accountId())
                .then().statusCode(200);
        clients(fresh).then().statusCode(401);
    }

    @Test
    void tokenWithoutVersionClaimIsRejected() {
        Identity user = TestTokens.newStudioAccount();
        String token = Jwt.issuer("https://gestionale.pirris.com").subject(user.accountId().toString())
                .upn("x@test").groups(Set.of("user")).claim("studio_id", user.studioId().toString())
                .expiresIn(3600).sign();
        clients("Bearer " + token).then().statusCode(401);
    }

    @Test
    void tokenOfUnknownAccountIsRejected() {
        Identity user = TestTokens.newStudioAccount();
        String token = TestTokens.token(user.studioId().toString(), UUID.randomUUID().toString(),
                AccountRole.USER, 0, false);
        clients("Bearer " + token).then().statusCode(401);
    }

    @Test
    void mustChangePasswordTokenIsRefusedEverywhereExceptChangePassword() {
        Identity user = TestTokens.newStudioAccount();
        QuarkusTransaction.requiringNew().run(() -> {
            AccountModel a = AccountModel.findById(user.accountId());
            a.passwordHash = io.quarkus.elytron.security.common.BcryptUtil.bcryptHash("temporary-1");
        });
        String mcp = "Bearer " + TestTokens.token(user.studioId().toString(), user.accountId().toString(),
                AccountRole.USER, TestTokens.currentTokenVersion(user.accountId().toString()), true);
        clients(mcp).then().statusCode(403).body("code", is("PASSWORD_CHANGE_REQUIRED"));
        given().header("Authorization", mcp).get("/api/overview").then().statusCode(403)
                .body("code", is("PASSWORD_CHANGE_REQUIRED"));
        given().header("Authorization", mcp).contentType(ContentType.JSON).body("{\"name\":\"x\"}")
                .post("/api/clients").then().statusCode(403);
        // change-password is reachable (wrong current password => 400, not 403)
        given().header("Authorization", mcp).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"nope-nope\",\"newPassword\":\"another-password\"}")
                .post("/api/auth/change-password").then().statusCode(400);
        // logout cleanup is reachable
        given().header("Authorization", mcp).contentType(ContentType.JSON)
                .body("{\"endpoint\":\"https://push.example.net/x\"}")
                .delete("/api/push/subscriptions").then().statusCode(204);
    }

    @Test
    void fullTemporaryPasswordFlow() {
        String studioId = api.studio("Studio Flow");
        String email = AdminApi.uniqueEmail();
        String temp = api.createAccount(studioId, email, "user").then().statusCode(201)
                .extract().path("temporaryPassword");
        String mcp = AdminApi.loginToken(email, temp);
        clients(mcp).then().statusCode(403).body("code", is("PASSWORD_CHANGE_REQUIRED"));

        String newToken = given().header("Authorization", mcp).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"" + temp + "\",\"newPassword\":\"my-own-password\"}")
                .post("/api/auth/change-password").then().statusCode(200)
                .body("mustChangePassword", is(false)).extract().path("accessToken");
        clients("Bearer " + newToken).then().statusCode(200);
        // the old token is revoked, also for change-password itself
        clients(mcp).then().statusCode(401);
        given().header("Authorization", mcp).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"my-own-password\",\"newPassword\":\"yet-another-1\"}")
                .post("/api/auth/change-password").then().statusCode(401);
        String id = api.req().queryParam("q", email).get("/api/admin/accounts").path("[0].id");
        api.req().get("/api/admin/accounts/{id}", id).then()
                .body("mustChangePassword", is(false)).body("temporaryPasswordExpiresAt", nullValue());
    }

    @Test
    void newPasswordMustDifferFromCurrent() {
        String email = AdminApi.uniqueEmail();
        String temp = api.createAccount(api.studio("Studio Same"), email, "user").then().extract()
                .path("temporaryPassword");
        given().header("Authorization", AdminApi.loginToken(email, temp)).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"" + temp + "\",\"newPassword\":\"" + temp + "\"}")
                .post("/api/auth/change-password").then().statusCode(400);
    }

    @Test
    void otherDevicesAreLoggedOutWhenThePasswordChanges() {
        String email = AdminApi.uniqueEmail();
        String temp = api.createAccount(api.studio("Studio Dev"), email, "user").then().extract()
                .path("temporaryPassword");
        String device1 = AdminApi.loginToken(email, temp);
        String device2 = AdminApi.loginToken(email, temp);
        given().header("Authorization", device1).contentType(ContentType.JSON)
                .body("{\"currentPassword\":\"" + temp + "\",\"newPassword\":\"my-own-password\"}")
                .post("/api/auth/change-password").then().statusCode(200);
        clients(device2).then().statusCode(401);
    }

    @Test
    void expiredTemporaryPasswordGivesDistinctCodeOnlyWithCorrectPassword() {
        String email = AdminApi.uniqueEmail();
        String id = api.createAccount(api.studio("Studio Exp"), email, "user").then().extract().path("account.id");
        String temp = api.post("/api/admin/accounts/" + id + "/reset-password").then().extract()
                .path("temporaryPassword");
        QuarkusTransaction.requiringNew().run(() -> {
            AccountModel a = AccountModel.findById(UUID.fromString(id));
            a.tempPasswordExpiresAt = LocalDateTime.now().minusMinutes(1);
        });
        AdminApi.login(email, temp).then().statusCode(401).body("code", is("TEMP_PASSWORD_EXPIRED"));
        AdminApi.login(email, "wrong-password").then().statusCode(401).body("code", nullValue());
        // the admin re-triggers a reset and the account can log in again
        String again = api.post("/api/admin/accounts/" + id + "/reset-password").then().extract()
                .path("temporaryPassword");
        AdminApi.login(email, again).then().statusCode(200);
    }

    @Test
    void deactivatedAccountLoginIsGenericAndReactivatedCanLoginAgain() {
        String email = AdminApi.uniqueEmail();
        var created = api.createAccount(api.studio("Studio Login"), email, "user").then().statusCode(201);
        String id = created.extract().path("account.id");
        String temp = created.extract().path("temporaryPassword");
        api.post("/api/admin/accounts/" + id + "/deactivate").then().statusCode(200);
        AdminApi.login(email, temp).then().statusCode(401)
                .body("message", is("Credenziali non valide.")).body("code", nullValue());
        api.post("/api/admin/accounts/" + id + "/reactivate").then().statusCode(200);
        AdminApi.login(email, temp).then().statusCode(200);
    }

    @Test
    void loginOfAccountInDeactivatedStudioIsGeneric401() {
        String studioId = api.studio("Studio Login Off");
        String email = AdminApi.uniqueEmail();
        String temp = api.createAccount(studioId, email, "user").then().extract().path("temporaryPassword");
        api.post("/api/admin/studios/" + studioId + "/deactivate").then().statusCode(200);
        AdminApi.login(email, temp).then().statusCode(401).body("message", is("Credenziali non valide."));
        api.post("/api/admin/studios/" + studioId + "/reactivate").then().statusCode(200);
        AdminApi.login(email, temp).then().statusCode(200);
    }
}
