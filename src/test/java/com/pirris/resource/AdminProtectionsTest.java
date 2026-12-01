package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import com.pirris.model.AccountModel;
import com.pirris.model.enums.AccountRole;
import com.pirris.support.AdminApi;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;

/** Self protections and last-active-admin protection. */
@QuarkusTest
class AdminProtectionsTest {

    private final AdminApi api = AdminApi.newAdmin();
    private final String selfId = api.admin().accountId().toString();
    private final String selfStudio = api.admin().studioId().toString();
    private List<UUID> demotedAdmins = List.of();

    private static String update(String role, String studioId) {
        return """
                {"displayName":"Admin","email":"%s","role":"%s","studioId":"%s"}"""
                .formatted(AdminApi.uniqueEmail(), role, studioId);
    }

    /** Leaves {@code keep} as the only admin of the database (restored after the test). */
    private void makeOnlyAdmin(UUID keep) {
        demotedAdmins = QuarkusTransaction.requiringNew().call(() -> {
            List<AccountModel> others = AccountModel.list("role = ?1 and id <> ?2", AccountRole.ADMIN, keep);
            others.forEach(a -> a.role = AccountRole.USER);
            return others.stream().map(a -> a.id).toList();
        });
    }

    @AfterEach
    void restore() {
        if (!demotedAdmins.isEmpty()) {
            QuarkusTransaction.requiringNew().run(() -> demotedAdmins.forEach(id -> {
                AccountModel a = AccountModel.findById(id);
                a.role = AccountRole.ADMIN;
            }));
        }
    }

    @Test
    void adminCannotDeactivateSelf() {
        api.post("/api/admin/accounts/" + selfId + "/deactivate").then().statusCode(409)
                .body("code", is("SELF_DEACTIVATION"));
    }

    @Test
    void adminCannotDemoteSelf() {
        api.req().body(update("user", selfStudio)).put("/api/admin/accounts/{id}", selfId).then()
                .statusCode(409).body("code", is("SELF_DEMOTION"));
    }

    @Test
    void adminCannotResetOwnPassword() {
        api.post("/api/admin/accounts/" + selfId + "/reset-password").then().statusCode(409)
                .body("code", is("SELF_RESET"));
    }

    @Test
    void adminCannotDeactivateStudioContainingSelf() {
        api.post("/api/admin/studios/" + selfStudio + "/deactivate").then().statusCode(409)
                .body("code", is("SELF_DEACTIVATION"));
    }

    @Test
    void selfCanStillEditOwnNameKeepingRole() {
        api.req().body(update("admin", selfStudio)).put("/api/admin/accounts/{id}", selfId).then().statusCode(200);
    }

    @Test
    void withTwoAdminsDeactivatingOrDemotingOneSucceeds() {
        String studioId = api.studio("Studio Due Admin");
        String other = api.accountId(studioId, "admin");
        api.post("/api/admin/accounts/" + other + "/deactivate").then().statusCode(200).body("active", is(false));
        api.post("/api/admin/accounts/" + other + "/reactivate").then().statusCode(200);
        api.req().body(update("user", studioId)).put("/api/admin/accounts/{id}", other).then().statusCode(200)
                .body("role", is("user"));
    }

    @Test
    void adminOfAnAlreadyInactiveStudioDoesNotCountAsAdmin() {
        String studioId = api.studio("Studio Spento");
        String ghost = api.accountId(studioId, "admin");
        api.post("/api/admin/studios/" + studioId + "/deactivate").then().statusCode(200);
        api.post("/api/admin/accounts/" + ghost + "/deactivate").then().statusCode(200);
    }

    // The next three run as a plain admin identity without an account, so the self rules do not
    // apply and the only protection left is "the last effective admin".

    @Test
    @TestSecurity(user = "root", roles = "admin")
    void lastActiveAdminCannotBeDeactivated() {
        String studioId = createStudioAsRoot();
        String lastAdmin = createAdminAsRoot(studioId);
        makeOnlyAdmin(UUID.fromString(lastAdmin));
        given().contentType(ContentType.JSON).post("/api/admin/accounts/{id}/deactivate", lastAdmin)
                .then().statusCode(409).body("code", is("LAST_ADMIN"));
    }

    @Test
    @TestSecurity(user = "root", roles = "admin")
    void lastActiveAdminCannotBeDemoted() {
        String studioId = createStudioAsRoot();
        String lastAdmin = createAdminAsRoot(studioId);
        makeOnlyAdmin(UUID.fromString(lastAdmin));
        given().contentType(ContentType.JSON).body(update("user", studioId))
                .put("/api/admin/accounts/{id}", lastAdmin).then().statusCode(409).body("code", is("LAST_ADMIN"));
    }

    @Test
    @TestSecurity(user = "root", roles = "admin")
    void studioDeactivationThatRemovesTheLastAdminIsRefused() {
        String studioId = createStudioAsRoot();
        String lastAdmin = createAdminAsRoot(studioId);
        makeOnlyAdmin(UUID.fromString(lastAdmin));
        given().contentType(ContentType.JSON).post("/api/admin/studios/{id}/deactivate", studioId)
                .then().statusCode(409).body("code", is("LAST_ADMIN"));
    }

    private static String createStudioAsRoot() {
        return com.pirris.support.TestTokens.newStudio("Europe/Rome").toString();
    }

    private static String createAdminAsRoot(String studioId) {
        // The audit row needs an actor id, which a plain identity lacks: create the account directly.
        return QuarkusTransaction.requiringNew().call(() -> {
            AccountModel a = new AccountModel();
            a.studioId = UUID.fromString(studioId);
            a.email = AdminApi.uniqueEmail();
            a.passwordHash = "x";
            a.displayName = "Ultimo";
            a.role = AccountRole.ADMIN;
            a.persist();
            return a.id.toString();
        });
    }
}
