package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.model.CourseModel;
import com.pirris.model.CourseParticipantModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.TrainingServiceModel;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.jwt.Claim;
import io.quarkus.test.security.jwt.JwtSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

/**
 * Write endpoints of the Corsi view: template create/update, deactivate/restore,
 * enroll/unenroll, capacity, validation, and 404 on unknown, mismatched or
 * foreign-studio ids.
 */
@QuarkusTest
@TestSecurity(user = "courses@test", roles = "user")
@JwtSecurity(claims = @Claim(key = "studio_id", value = CourseWriteTest.STUDIO))
class CourseWriteTest {

    static final String STUDIO = "44444444-4444-4444-4444-444444444444";
    static final String FOREIGN_STUDIO = "45454545-4545-4545-4545-454545454545";

    private static String courseDraft(String name, int weekday, Integer maxCapacity, String serviceId) {
        return """
                {"name":"%s","weekday":%d,"startTime":"18:30:00","durationMinutes":45,
                 "maxCapacity":%s,"location":"Sala A","serviceId":%s,"notes":"n"}
                """.formatted(name, weekday, maxCapacity, serviceId == null ? "null" : "\"" + serviceId + "\"");
    }

    private static String enrollmentDraft(String clientId, String packageId) {
        return """
                {"clientId":"%s","packageId":%s,"notes":"iscritto"}
                """.formatted(clientId, packageId == null ? "null" : "\"" + packageId + "\"");
    }

    private static String serviceId;

    /** One training service shared by this class's courses and packages. */
    private static String service() {
        if (serviceId == null) {
            serviceId = createService("Corsi service");
        }
        return serviceId;
    }

    private static String createCourse(String name, int maxCapacity) {
        return given().contentType(ContentType.JSON).body(courseDraft(name, 2, maxCapacity, service()))
                .when().post("/api/courses")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String createClient(String lastName) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"firstName":"Corso","lastName":"%s"}
                        """.formatted(lastName))
                .when().post("/api/clients")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String createService(String name) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"name":"%s","durationMinutes":60}
                        """.formatted(name))
                .when().post("/api/services")
                .then().statusCode(201)
                .extract().path("id");
    }

    private static String createPackage(String clientId) {
        return createPackage(clientId, service());
    }

    private static String createPackage(String clientId, String packageServiceId) {
        return given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":10000,"paymentMethod":"CARD","kind":"TIME","expiresOn":"2099-12-31T23:59:59"}
                        """.formatted(clientId, packageServiceId))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
    }

    /** Enrolls the client with a package of its own (course attendees always use a package). */
    private static String enroll(String courseId, String clientId) {
        return given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, createPackage(clientId)))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(201)
                .extract().path("id");
    }

    /** Foreign-studio fixtures: [serviceId, clientId, packageId, courseId]. */
    private static UUID[] foreignFixtures() {
        return QuarkusTransaction.requiringNew().call(() -> {
            UUID studio = UUID.fromString(FOREIGN_STUDIO);
            TrainingServiceModel service = new TrainingServiceModel();
            service.studioId = studio;
            service.name = "Foreign service";
            service.persist();
            ClientModel client = new ClientModel();
            client.studioId = studio;
            client.firstName = "Foreign";
            client.lastName = "Client";
            client.joinedOn = LocalDateTime.now();
            client.persist();
            LessonPackageModel lessonPackage = new LessonPackageModel();
            lessonPackage.studioId = studio;
            lessonPackage.clientId = client.id;
            lessonPackage.serviceId = service.id;
            lessonPackage.purchasedOn = LocalDateTime.now();
            lessonPackage.persist();
            CourseModel course = new CourseModel();
            course.studioId = studio;
            course.name = "Foreign course";
            course.weekday = 3;
            course.startTime = LocalTime.of(9, 0);
            course.persist();
            return new UUID[] { service.id, client.id, lessonPackage.id, course.id };
        });
    }

    @Test
    void createAndUpdateCourse() {
        String serviceId = createService("Pilates corsi");
        String id = given().contentType(ContentType.JSON).body(courseDraft("Pilates", 2, 8, serviceId))
                .when().post("/api/courses")
                .then().statusCode(201)
                .body("name", is("Pilates"))
                .body("weekday", is(2))
                .body("startTime", is("18:30:00"))
                .body("maxCapacity", is(8))
                .body("serviceId", is(serviceId))
                .body("active", is(true))
                .body("participants.size()", is(0))
                .extract().path("id");

        given().contentType(ContentType.JSON).body(courseDraft("Pilates avanzato", 4, 12, null))
                .when().put("/api/courses/{id}", id)
                .then().statusCode(200)
                .body("id", is(id))
                .body("name", is("Pilates avanzato"))
                .body("weekday", is(4))
                .body("maxCapacity", is(12))
                .body("serviceId", nullValue());

        given().when().get("/api/courses/{id}", id)
                .then().statusCode(200)
                .body("name", is("Pilates avanzato"))
                .body("serviceId", nullValue());
    }

    @Test
    void deactivateAndRestoreCourse() {
        String id = createCourse("Disattivabile", 10);

        given().when().delete("/api/courses/{id}", id)
                .then().statusCode(204);
        given().when().get("/api/courses")
                .then().statusCode(200)
                .body("id", not(hasItem(id)));
        given().queryParam("includeInactive", true)
                .when().get("/api/courses")
                .then().statusCode(200)
                .body("find { it.id == '%s' }.active".formatted(id), is(false));

        given().when().post("/api/courses/{id}/restore", id)
                .then().statusCode(204);
        given().when().get("/api/courses")
                .then().statusCode(200)
                .body("id", hasItem(id));
    }

    @Test
    void enrollAndUnenroll() {
        String courseId = createCourse("Con iscritti", 10);
        String clientId = createClient("Iscritto");
        String packageId = createPackage(clientId);

        String participantId = given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, packageId))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(201)
                .body("courseId", is(courseId))
                .body("clientId", is(clientId))
                .body("joinedOn", notNullValue())
                .body("packageId", is(packageId))
                .body("active", is(true))
                .extract().path("id");

        given().when().get("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("participants.id", hasItem(participantId));

        given().when().delete("/api/courses/{id}/participants/{participantId}", courseId, participantId)
                .then().statusCode(204);
        given().when().get("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("participants.id", not(hasItem(participantId)));

        QuarkusTransaction.requiringNew().run(() -> {
            CourseParticipantModel participant = CourseParticipantModel.findById(UUID.fromString(participantId));
            assertNotNull(participant);
            assertEquals(false, participant.active);
        });
    }

    @Test
    void enrollWithOwnPackage() {
        String courseId = createCourse("Con pacchetto", 10);
        String clientId = createClient("Pacchetto");
        String packageId = given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":10000,"paymentMethod":"CARD","kind":"TIME","expiresOn":"2099-12-31T23:59:59"}
                        """.formatted(clientId, service()))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");

        given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, packageId))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(201)
                .body("packageId", is(packageId));
    }

    @Test
    void fullCourseIs400() {
        String courseId = createCourse("Piccolo", 1);
        enroll(courseId, createClient("Primo"));

        String second = createClient("Secondo");
        given().contentType(ContentType.JSON).body(enrollmentDraft(second, createPackage(second)))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(400)
                .body("error", is("Bad Request"))
                .body("message", is("Corso al completo."));
    }

    @Test
    void reenrollReactivatesAndDuplicateIs409() {
        String courseId = createCourse("Reiscrizione", 10);
        String clientId = createClient("Ritorno");
        String packageId = createPackage(clientId);
        String participantId = given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, packageId))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(201)
                .extract().path("id");
        given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, packageId))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(409)
                .body("error", is("Conflict"));
        given().when().delete("/api/courses/{id}/participants/{participantId}", courseId, participantId)
                .then().statusCode(204);
        given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, packageId))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(201)
                .body("id", is(participantId))
                .body("active", is(true));
        given().when().get("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("participants.id", hasItem(participantId));
        QuarkusTransaction.requiringNew().run(() -> assertEquals(1L,
                CourseParticipantModel.count("courseId", UUID.fromString(courseId))));
    }

    @Test
    void reenrollOfFullCourseIs400() {
        String courseId = createCourse("Pieno dopo uscita", 1);
        String first = createClient("Uscito");
        String participantId = enroll(courseId, first);
        given().when().delete("/api/courses/{id}/participants/{participantId}", courseId, participantId)
                .then().statusCode(204);
        enroll(courseId, createClient("Subentrato"));
        given().contentType(ContentType.JSON).body(enrollmentDraft(first, createPackage(first)))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(400)
                .body("message", is("Corso al completo."));
    }

    @Test
    void capacityBelowActiveEnrollmentsIs400() {
        String courseId = createCourse("Ridotto", 5);
        enroll(courseId, createClient("Uno"));
        enroll(courseId, createClient("Due"));
        given().contentType(ContentType.JSON).body(courseDraft("Ridotto", 2, 1, service()))
                .when().put("/api/courses/{id}", courseId)
                .then().statusCode(400)
                .body("error", is("Bad Request"));
        given().contentType(ContentType.JSON).body(courseDraft("Ridotto", 2, 2, service()))
                .when().put("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("maxCapacity", is(2));
    }

    @Test
    void packageOfAnotherClientIs400() {
        String courseId = createCourse("Pacchetto altrui", 10);
        String owner = createClient("Titolare");
        String other = createClient("Altro");
        String packageId = given().contentType(ContentType.JSON)
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":10000,"paymentMethod":"CARD","kind":"TIME","expiresOn":"2099-12-31T23:59:59"}
                        """.formatted(owner, service()))
                .when().post("/api/packages")
                .then().statusCode(201)
                .extract().path("id");
        given().contentType(ContentType.JSON).body(enrollmentDraft(other, packageId))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(400)
                .body("message", is("Il pacchetto non appartiene al cliente."));
        given().when().get("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("participants.size()", is(0));
    }

    @Test
    void enrollWithoutPackageIs400() {
        String courseId = createCourse("Senza pacchetto", 10);
        String clientId = createClient("SenzaPacchetto");
        given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, null))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        given().when().get("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("participants.size()", is(0));
    }

    @Test
    void packageOfAnotherServiceIs400() {
        String courseId = createCourse("Servizio diverso", 10);
        String clientId = createClient("AltroServizio");
        String otherPackage = createPackage(clientId, createService("Altro servizio corsi"));
        given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, otherPackage))
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(400)
                .body("message", is("Il pacchetto non è valido per il servizio della sessione."));
        String noService = given().contentType(ContentType.JSON).body(courseDraft("Senza servizio", 2, 10, null))
                .when().post("/api/courses")
                .then().statusCode(201)
                .extract().path("id");
        given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, createPackage(clientId)))
                .when().post("/api/courses/{id}/participants", noService)
                .then().statusCode(400)
                .body("message", is("Il pacchetto non è valido per il servizio della sessione."));
        given().when().get("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("participants.size()", is(0));
        given().when().get("/api/courses/{id}", noService)
                .then().statusCode(200)
                .body("participants.size()", is(0));
    }

    @Test
    void serviceChangeWithEnrolledPackagesIs400() {
        String courseId = createCourse("Cambio servizio", 10);
        String participantId = enroll(courseId, createClient("Vincolato"));
        String otherService = createService("Nuovo servizio corsi");
        given().contentType(ContentType.JSON).body(courseDraft("Cambio servizio", 2, 10, otherService))
                .when().put("/api/courses/{id}", courseId)
                .then().statusCode(400)
                .body("message", is("Il pacchetto non è valido per il servizio della sessione."));
        given().contentType(ContentType.JSON).body(courseDraft("Cambio servizio", 2, 10, null))
                .when().put("/api/courses/{id}", courseId)
                .then().statusCode(400);
        given().when().get("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("serviceId", is(service()));
        given().contentType(ContentType.JSON).body(courseDraft("Stesso servizio", 3, 10, service()))
                .when().put("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("name", is("Stesso servizio"));
        given().when().delete("/api/courses/{id}/participants/{participantId}", courseId, participantId)
                .then().statusCode(204);
        given().contentType(ContentType.JSON).body(courseDraft("Cambio servizio", 2, 10, otherService))
                .when().put("/api/courses/{id}", courseId)
                .then().statusCode(200)
                .body("serviceId", is(otherService));
    }

    @Test
    void invalidDraftsAre400() {
        given().contentType(ContentType.JSON).body(courseDraft("Domenica+1", 8, 10, null))
                .when().post("/api/courses")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        given().contentType(ContentType.JSON).body(courseDraft(" ", 1, 10, null))
                .when().post("/api/courses")
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
        String courseId = createCourse("Valido", 10);
        given().contentType(ContentType.JSON).body("{\"notes\":\"senza cliente\"}")
                .when().post("/api/courses/{id}/participants", courseId)
                .then().statusCode(400)
                .body("error", is("Validation Failed"));
    }

    @Test
    void unknownAndMismatchedIdsAre404() {
        UUID unknown = UUID.randomUUID();
        String clientId = createClient("Sconosciuti");

        given().contentType(ContentType.JSON).body(courseDraft("X", 1, 10, null))
                .when().put("/api/courses/{id}", unknown)
                .then().statusCode(404);
        given().when().delete("/api/courses/{id}", unknown).then().statusCode(404);
        given().when().post("/api/courses/{id}/restore", unknown).then().statusCode(404);
        given().contentType(ContentType.JSON).body(enrollmentDraft(clientId, unknown.toString()))
                .when().post("/api/courses/{id}/participants", unknown)
                .then().statusCode(404);

        String courseA = createCourse("Corso A", 10);
        String courseB = createCourse("Corso B", 10);
        String participantOfA = enroll(courseA, clientId);
        given().contentType(ContentType.JSON).body(enrollmentDraft(unknown.toString(), createPackage(clientId)))
                .when().post("/api/courses/{id}/participants", courseA)
                .then().statusCode(404);
        given().when().delete("/api/courses/{id}/participants/{participantId}", courseA, unknown)
                .then().statusCode(404);
        given().when().delete("/api/courses/{id}/participants/{participantId}", courseB, participantOfA)
                .then().statusCode(404);
        given().when().get("/api/courses/{id}", courseA)
                .then().statusCode(200)
                .body("participants.id", hasItem(participantOfA));
    }

    @Test
    void foreignStudioIdsAre404AndPersistNothing() {
        UUID[] foreign = foreignFixtures();
        UUID foreignService = foreign[0];
        UUID foreignClient = foreign[1];
        UUID foreignPackage = foreign[2];
        UUID foreignCourse = foreign[3];
        String ownClient = createClient("Proprio");

        given().contentType(ContentType.JSON).body(courseDraft("Hacked", 1, 10, null))
                .when().put("/api/courses/{id}", foreignCourse)
                .then().statusCode(404);
        given().when().delete("/api/courses/{id}", foreignCourse).then().statusCode(404);
        given().when().post("/api/courses/{id}/restore", foreignCourse)
                .then().statusCode(404);
        String ownPackage = createPackage(ownClient);
        given().contentType(ContentType.JSON).body(enrollmentDraft(ownClient, ownPackage))
                .when().post("/api/courses/{id}/participants", foreignCourse)
                .then().statusCode(404);

        String marker = "Foreign-ref-" + UUID.randomUUID();
        given().contentType(ContentType.JSON).body(courseDraft(marker, 1, 10, foreignService.toString()))
                .when().post("/api/courses")
                .then().statusCode(404);
        String ownCourse = createCourse("Proprio", 10);
        given().contentType(ContentType.JSON).body(courseDraft("Hacked", 1, 10, foreignService.toString()))
                .when().put("/api/courses/{id}", ownCourse)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(enrollmentDraft(foreignClient.toString(), ownPackage))
                .when().post("/api/courses/{id}/participants", ownCourse)
                .then().statusCode(404);
        given().contentType(ContentType.JSON).body(enrollmentDraft(ownClient, foreignPackage.toString()))
                .when().post("/api/courses/{id}/participants", ownCourse)
                .then().statusCode(404);

        given().when().get("/api/courses/{id}", ownCourse)
                .then().statusCode(200)
                .body("name", is("Proprio"))
                .body("participants.size()", is(0));

        QuarkusTransaction.requiringNew().run(() -> {
            CourseModel course = CourseModel.findById(foreignCourse);
            assertNotNull(course);
            assertEquals("Foreign course", course.name);
            assertTrue(course.active);
            assertEquals(0L, CourseParticipantModel.count("courseId", foreignCourse));
            assertEquals(0L, CourseModel.count("name", marker));
        });
    }
}
