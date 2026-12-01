package com.pirris.resource;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;

import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.pirris.support.AdminApi;

import io.quarkus.test.junit.QuarkusTest;

/** /api/admin/studios: list/filter, create, edit, deactivate/reactivate, cross-studio visibility. */
@QuarkusTest
class AdminStudioApiTest {

    private final AdminApi api = AdminApi.newAdmin();

    @Test
    void createDefaultsTimeZoneAndValidatesInput() {
        api.req().body("{\"name\":\"  Studio Uno \"}").post("/api/admin/studios").then().statusCode(201)
                .body("name", is("Studio Uno")).body("timeZone", is("Europe/Rome"))
                .body("active", is(true)).body("accountCount", is(0)).body("createdAt", notNullValue());
        api.req().body("{\"name\":\"Z\",\"timeZone\":\"America/New_York\"}").post("/api/admin/studios").then()
                .statusCode(201).body("timeZone", is("America/New_York"));
        api.req().body("{\"name\":\"\"}").post("/api/admin/studios").then().statusCode(400);
        api.req().body("{\"name\":\"Z\",\"timeZone\":\"Mars/Base\"}").post("/api/admin/studios").then().statusCode(400);
    }

    @Test
    void editNameAndTimeZone() {
        String id = api.studio("Prima");
        api.req().body("{\"name\":\"Dopo\",\"timeZone\":\"Europe/London\"}").put("/api/admin/studios/{id}", id)
                .then().statusCode(200).body("name", is("Dopo")).body("timeZone", is("Europe/London"));
        api.req().body("{\"name\":\"Dopo\",\"timeZone\":\"nope\"}").put("/api/admin/studios/{id}", id)
                .then().statusCode(400);
        api.req().body("{\"name\":\"Dopo\"}").put("/api/admin/studios/{id}", UUID.randomUUID()).then().statusCode(404);
        api.req().get("/api/admin/studios/{id}", UUID.randomUUID()).then().statusCode(404);
    }

    @Test
    void deactivatedStudioIsHiddenFromDefaultListButReturnedWithStatusAll() {
        String name = "Visibilita " + UUID.randomUUID();
        String id = api.studio(name);
        api.req().queryParam("q", name).get("/api/admin/studios").then().body("id", hasItem(id));
        api.post("/api/admin/studios/" + id + "/deactivate").then().statusCode(200).body("active", is(false));
        api.req().queryParam("q", name).get("/api/admin/studios").then().body("id", not(hasItem(id)));
        api.req().queryParam("q", name).queryParam("status", "all").get("/api/admin/studios").then()
                .body("id", hasItem(id));
        api.req().queryParam("q", name).queryParam("status", "inactive").get("/api/admin/studios").then()
                .body("id", hasItem(id));
        api.req().queryParam("status", "bogus").get("/api/admin/studios").then().statusCode(400);
        api.post("/api/admin/studios/" + id + "/reactivate").then().statusCode(200).body("active", is(true));
        api.req().queryParam("q", name).get("/api/admin/studios").then().body("id", hasItem(id));
    }

    @Test
    void adminSeesStudiosOfEveryOtherAdminAndCountsAccounts() {
        AdminApi other = AdminApi.newAdmin();
        String foreign = other.studio("Altrui " + UUID.randomUUID());
        other.accountId(foreign, "user");
        String inactive = other.accountId(foreign, "user");
        other.post("/api/admin/accounts/" + inactive + "/deactivate").then().statusCode(200);
        api.req().get("/api/admin/studios/{id}", foreign).then().statusCode(200)
                .body("accountCount", is(2)).body("activeAccountCount", is(1));
        api.req().queryParam("q", "altrui").get("/api/admin/studios").then().body("id", hasItem(foreign));
    }

    @Test
    void deactivateAndReactivateAreIdempotent() {
        String id = api.studio("Idem");
        api.post("/api/admin/studios/" + id + "/deactivate").then().statusCode(200);
        api.post("/api/admin/studios/" + id + "/deactivate").then().statusCode(200).body("active", is(false));
        api.post("/api/admin/studios/" + id + "/reactivate").then().statusCode(200);
        api.post("/api/admin/studios/" + id + "/reactivate").then().statusCode(200).body("active", is(true));
    }
}
