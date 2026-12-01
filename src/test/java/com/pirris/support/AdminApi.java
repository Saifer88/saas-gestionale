package com.pirris.support;

import static io.restassured.RestAssured.given;

import java.util.UUID;

import com.pirris.support.TestTokens.Identity;

import io.restassured.http.ContentType;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;

/** HTTP helpers for the admin endpoints, acting as a real admin account. */
public final class AdminApi {

    private final Identity admin;

    public AdminApi(Identity admin) {
        this.admin = admin;
    }

    public static AdminApi newAdmin() {
        return new AdminApi(TestTokens.newAdmin());
    }

    public Identity admin() {
        return admin;
    }

    public RequestSpecification req() {
        return given().header("Authorization", admin.bearer()).contentType(ContentType.JSON);
    }

    public static String uniqueEmail() {
        return "u" + UUID.randomUUID() + "@studio.test";
    }

    /** Creates a studio, returns its id. */
    public String studio(String name) {
        return req().body("{\"name\":\"" + name + "\"}").post("/api/admin/studios")
                .then().statusCode(201).extract().path("id");
    }

    /** Creates an account in the studio; returns the full create response. */
    public Response createAccount(String studioId, String email, String role) {
        return req().body("""
                {"studioId":"%s","email":"%s","displayName":"Utente %s","role":"%s"}"""
                .formatted(studioId, email, email.substring(0, 6), role))
                .post("/api/admin/accounts");
    }

    public String accountId(String studioId, String role) {
        return createAccount(studioId, uniqueEmail(), role).then().statusCode(201)
                .extract().path("account.id");
    }

    public Response post(String path) {
        return req().post(path);
    }

    public static Response login(String email, String password) {
        return given().contentType(ContentType.JSON)
                .body("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}")
                .post("/api/auth/login");
    }

    /** Bearer token of a freshly logged-in account (uses its temporary or own password). */
    public static String loginToken(String email, String password) {
        return "Bearer " + login(email, password).then().statusCode(200).extract().path("accessToken");
    }
}
