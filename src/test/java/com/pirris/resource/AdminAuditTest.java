package com.pirris.resource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.pirris.model.AdminAuditModel;
import com.pirris.model.enums.AdminAuditAction;
import com.pirris.model.enums.AdminAuditTarget;
import com.pirris.support.AdminApi;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;

/** One audit row per admin mutation, never containing secrets; failed requests leave no row. */
@QuarkusTest
class AdminAuditTest {

    private final AdminApi api = AdminApi.newAdmin();
    private final UUID actor = api.admin().accountId();

    private List<AdminAuditModel> rows(String targetId) {
        return QuarkusTransaction.requiringNew().call(() ->
                AdminAuditModel.list("targetId = ?1 order by createdAt, id", UUID.fromString(targetId)));
    }

    private void assertSingle(String targetId, AdminAuditAction action, AdminAuditTarget type) {
        List<AdminAuditModel> found = rows(targetId).stream().filter(r -> r.action == action).toList();
        assertEquals(1, found.size(), action.raw());
        assertEquals(actor, found.get(0).actorAccountId);
        assertEquals(type, found.get(0).targetType);
    }

    @Test
    void everyStudioMutationIsAudited() {
        String id = api.studio("Audit Studio");
        assertSingle(id, AdminAuditAction.STUDIO_CREATE, AdminAuditTarget.STUDIO);
        api.req().body("{\"name\":\"Audit Studio 2\"}").put("/api/admin/studios/{id}", id).then().statusCode(200);
        assertSingle(id, AdminAuditAction.STUDIO_UPDATE, AdminAuditTarget.STUDIO);
        api.post("/api/admin/studios/" + id + "/deactivate").then().statusCode(200);
        assertSingle(id, AdminAuditAction.STUDIO_DEACTIVATE, AdminAuditTarget.STUDIO);
        api.post("/api/admin/studios/" + id + "/reactivate").then().statusCode(200);
        assertSingle(id, AdminAuditAction.STUDIO_REACTIVATE, AdminAuditTarget.STUDIO);
        assertTrue(rows(id).stream().anyMatch(r -> r.detail != null && r.detail.contains("name")));
    }

    @Test
    void everyAccountMutationIsAuditedWithoutSecrets() {
        String studioId = api.studio("Audit Studio A");
        String email = AdminApi.uniqueEmail();
        var created = api.createAccount(studioId, email, "user").then().statusCode(201);
        String id = created.extract().path("account.id");
        String createTemp = created.extract().path("temporaryPassword");
        assertSingle(id, AdminAuditAction.ACCOUNT_CREATE, AdminAuditTarget.ACCOUNT);

        api.req().body("""
                {"displayName":"Nuovo","email":"%s","role":"admin","studioId":"%s"}""".formatted(email, studioId))
                .put("/api/admin/accounts/{id}", id).then().statusCode(200);
        assertSingle(id, AdminAuditAction.ACCOUNT_UPDATE, AdminAuditTarget.ACCOUNT);

        String resetTemp = api.post("/api/admin/accounts/" + id + "/reset-password").then().statusCode(200)
                .extract().path("temporaryPassword");
        assertSingle(id, AdminAuditAction.ACCOUNT_RESET_PASSWORD, AdminAuditTarget.ACCOUNT);
        api.post("/api/admin/accounts/" + id + "/deactivate").then().statusCode(200);
        assertSingle(id, AdminAuditAction.ACCOUNT_DEACTIVATE, AdminAuditTarget.ACCOUNT);
        api.post("/api/admin/accounts/" + id + "/reactivate").then().statusCode(200);
        assertSingle(id, AdminAuditAction.ACCOUNT_REACTIVATE, AdminAuditTarget.ACCOUNT);

        assertEquals(5, rows(id).size());
        for (AdminAuditModel r : rows(id)) {
            String text = String.valueOf(r.detail);
            assertFalse(text.contains(createTemp) || text.contains(resetTemp), "temporary password in audit");
            assertFalse(text.toLowerCase().contains("password_hash") || text.contains("$2a$"));
        }
    }

    @Test
    void inlineStudioCreationIsAuditedToo() {
        String sid = api.req().body("""
                {"studioName":"Inline","email":"%s","displayName":"I"}""".formatted(AdminApi.uniqueEmail()))
                .post("/api/admin/accounts").then().statusCode(201).extract().path("account.studioId");
        assertSingle(sid, AdminAuditAction.STUDIO_CREATE, AdminAuditTarget.STUDIO);
    }

    @Test
    void refusedAndNoopRequestsWriteNothing() {
        String id = api.accountId(api.studio("Audit Refused"), "user");
        long before = rows(id).size();
        api.post("/api/admin/accounts/" + id + "/reactivate").then().statusCode(200); // already active
        api.post("/api/admin/accounts/" + actor + "/deactivate").then().statusCode(409); // self
        assertEquals(before, rows(id).size());
        assertEquals(0, rows(actor.toString()).size());
    }
}
