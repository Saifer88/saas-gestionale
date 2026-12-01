package com.pirris.resource;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.pirris.model.PushSubscriptionModel;
import com.pirris.support.AdminApi;
import com.pirris.support.TestTokens;
import com.pirris.support.TestTokens.Identity;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;

/** Deactivating an account or a studio removes the push subscriptions of the affected accounts only. */
@QuarkusTest
class AdminPushCleanupTest {

    private final AdminApi api = AdminApi.newAdmin();

    private static void subscribe(Identity who) {
        QuarkusTransaction.requiringNew().run(() -> {
            PushSubscriptionModel s = new PushSubscriptionModel();
            s.studioId = who.studioId();
            s.accountId = who.accountId();
            s.endpoint = "https://push.example.net/admin-" + UUID.randomUUID();
            s.p256dh = "p";
            s.auth = "a";
            s.persist();
        });
    }

    private static long count(Identity who) {
        return QuarkusTransaction.requiringNew().call(
                () -> PushSubscriptionModel.count("accountId", who.accountId()));
    }

    @Test
    void deactivatingAnAccountRemovesOnlyItsSubscriptions() {
        UUID studioId = TestTokens.newStudio("Europe/Rome");
        Identity target = TestTokens.newAccount(studioId);
        Identity sameStudio = TestTokens.newAccount(studioId);
        Identity otherStudio = TestTokens.newStudioAccount();
        for (Identity i : new Identity[] { target, target, sameStudio, otherStudio }) {
            subscribe(i);
        }
        api.post("/api/admin/accounts/" + target.accountId() + "/deactivate").then().statusCode(200);
        assertEquals(0, count(target));
        assertEquals(1, count(sameStudio));
        assertEquals(1, count(otherStudio));
    }

    @Test
    void deactivatingAStudioRemovesTheSubscriptionsOfEveryAccountOfThatStudio() {
        UUID studioId = TestTokens.newStudio("Europe/Rome");
        Identity a = TestTokens.newAccount(studioId);
        Identity b = TestTokens.newAccount(studioId);
        Identity other = TestTokens.newStudioAccount();
        subscribe(a);
        subscribe(b);
        subscribe(other);
        api.post("/api/admin/studios/" + studioId + "/deactivate").then().statusCode(200);
        assertEquals(0, count(a));
        assertEquals(0, count(b));
        assertEquals(1, count(other));
    }

    @Test
    void reactivationDoesNotRestoreSubscriptions() {
        Identity a = TestTokens.newStudioAccount();
        subscribe(a);
        api.post("/api/admin/accounts/" + a.accountId() + "/deactivate").then().statusCode(200);
        api.post("/api/admin/accounts/" + a.accountId() + "/reactivate").then().statusCode(200);
        assertEquals(0, count(a));
    }

    @Test
    void movingAnAccountToAnotherStudioRemovesItsSubscriptions() {
        Identity a = TestTokens.newStudioAccount();
        subscribe(a);
        String email = QuarkusTransaction.requiringNew().call(
                () -> ((com.pirris.model.AccountModel) com.pirris.model.AccountModel.findById(a.accountId())).email);
        String target = api.studio("Destinazione");
        api.req().body("""
                {"displayName":"T","email":"%s","role":"user","studioId":"%s"}""".formatted(email, target))
                .put("/api/admin/accounts/{id}", a.accountId()).then().statusCode(200);
        assertEquals(0, count(a));
    }
}
