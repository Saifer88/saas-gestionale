package com.pirris.support;

import static io.restassured.RestAssured.given;

import com.pirris.support.TestTokens.Identity;

import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;

/** HTTP fixtures for tests that run as a real (token-authenticated) studio account. */
public final class Api {

    private final Identity who;

    public Api(Identity who) {
        this.who = who;
    }

    /** A fresh studio with one account. */
    public static Api newStudio() {
        return new Api(TestTokens.newStudioAccount());
    }

    public Identity identity() {
        return who;
    }

    public RequestSpecification req() {
        return given().header("Authorization", who.bearer());
    }

    public RequestSpecification json(String body) {
        return req().contentType(ContentType.JSON).body(body);
    }

    public String client(String firstName, String lastName) {
        return json("""
                {"firstName":"%s","lastName":"%s"}""".formatted(firstName, lastName))
                .when().post("/api/clients").then().statusCode(201).extract().path("id");
    }

    public String service(String name) {
        return json("""
                {"name":"%s","durationMinutes":60}""".formatted(name))
                .when().post("/api/services").then().statusCode(201).extract().path("id");
    }

    public String rate(String serviceId, String name, long priceCents) {
        return json("""
                {"name":"%s","priceCents":%d,"durationMinutes":60}""".formatted(name, priceCents))
                .when().post("/api/services/{id}/rates", serviceId).then().statusCode(201).extract().path("id");
    }

    /** LESSONS package with the given capacity, no expiry. */
    public String lessonsPackage(String clientId, String serviceId, int capacity) {
        return json("""
                {"clientId":"%s","serviceId":"%s","priceCents":10000,"capacity":%d,
                 "paymentMethod":"CARD","paid":true,"kind":"LESSONS"}""".formatted(clientId, serviceId, capacity))
                .when().post("/api/packages").then().statusCode(201).extract().path("id");
    }

    /** TIME package expiring at {@code expiresOn} (ISO date-time). */
    public String timePackage(String clientId, String serviceId, String expiresOn) {
        return json("""
                {"clientId":"%s","serviceId":"%s","priceCents":10000,"paymentMethod":"CARD","kind":"TIME",
                 "expiresOn":"%s","paid":true}""".formatted(clientId, serviceId, expiresOn))
                .when().post("/api/packages").then().statusCode(201).extract().path("id");
    }

    public static String participant(String clientId, long priceCents, String packageId) {
        return """
                {"clientId":"%s","priceCents":%d,"packageId":%s,"paymentMethod":"CASH","paid":false,"black":false}"""
                .formatted(clientId, priceCents, packageId == null ? "null" : "\"" + packageId + "\"");
    }

    public String session(String startDate, String status, String serviceId, String... participants) {
        return json("""
                {"startDate":"%s","durationMinutes":45,"serviceId":%s,"notes":"","status":"%s","participants":[%s]}"""
                .formatted(startDate, serviceId == null ? "null" : "\"" + serviceId + "\"", status,
                        String.join(",", participants)))
                .when().post("/api/agenda/sessions").then().statusCode(201).extract().path("id");
    }
}
