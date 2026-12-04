package com.pirris.resource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;

import com.pirris.backup.PaolaSnapshot;
import com.pirris.dto.admin.AdminStudioDraftDto;
import com.pirris.model.AdminAuditModel;
import com.pirris.model.ClientModel;
import com.pirris.model.CourseModel;
import com.pirris.model.CourseParticipantModel;
import com.pirris.model.ExpenseModel;
import com.pirris.model.InvoiceModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.StudioModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.model.TrainingSessionModel;
import com.pirris.model.enums.ExpenseKind;
import com.pirris.model.enums.PaymentMethod;
import com.pirris.model.enums.PackageKind;
import com.pirris.service.AdminStudioImportService;
import com.pirris.support.TestTokens;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;

@QuarkusTest
class AdminStudioImportTest {
    @Inject AdminStudioImportService.Writer writer;

    private static final String PASSWORD = "test-backup-password";
    private static final String CLIENT = "00000000-0000-4000-8000-000000000001";
    private static final String SERVICE = "00000000-0000-4000-8000-000000000002";
    private static final String PACK = "00000000-0000-4000-8000-000000000003";
    private static final String SESSION = "00000000-0000-4000-8000-000000000004";
    private static final String COURSE = "00000000-0000-4000-8000-000000000005";
    private static final String SNAPSHOT = """
            {"version":6,"createdAt":800000000,"clients":[
              {"id":"%1$s","firstName":"Ada","lastName":"Prova","joinedOn":0,"createdAt":0,"updatedAt":1,
               "isArchived":false,"preferredServiceID":"%2$s"}],"business":{
              "services":[{"id":"%2$s","name":"Pilates","durationMinutes":45,"priceCents":2000,
                           "isActive":true,"updatedAt":0}],
              "preferences":[{"id":"%1$s","clientID":"%1$s","serviceID":"%2$s","packageID":"%3$s",
                              "preferredHour":10,"preferredMinute":30,"durationMinutes":45,"priceCents":0}],
              "packages":[{"id":"%3$s","clientID":"%1$s","purchasedOn":0,"priceCents":12000,"capacity":8,
                           "expiresOn":86400,"kindRaw":"timed","paymentMethodRaw":"stripe"}],
              "sessions":[{"id":"%4$s","startDate":90000,"durationMinutes":45,"serviceID":"%2$s","serviceName":"Pilates",
                           "statusRaw":"completed","location":"Sala","createdAt":0,"updatedAt":12,"isBlack":true}],
              "participants":[{"id":"%4$s","clientID":"%1$s","sessionID":"%4$s","packageID":"%3$s","priceCents":0,
                               "paymentMethodRaw":"paypal","isPaid":true}],
              "packageUses":[{"id":"%3$s","clientID":"%1$s","sessionID":"%4$s","packageID":"%3$s"}],
              "courses":[{"id":"%5$s","title":"Corso","weekdaysMask":3,"startHour":11,"startMinute":0,
                          "durationMinutes":45,"createdAt":0,"updatedAt":12}],
              "courseParticipants":[{"id":"%5$s","courseID":"%5$s","clientID":"%1$s","packageID":"%3$s"}],
              "blocks":[{"id":"%1$s","startDate":0,"endDate":3600,"title":"Chiuso"}],
              "expenses":[{"id":"%1$s","name":"Affitto","date":0,"amountCents":5000,"kindRaw":"monthlyRecurring",
                           "createdAt":0,"updatedAt":0},
                          {"id":"%5$s","name":"Commissione","date":0,"amountCents":205,
                           "sourceKey":"EXPENSE:FEE:PACKAGE:%3$s","createdAt":0,"updatedAt":0}],
              "ledgerEntries":[{}],"invoices":[{}]}}
            """.formatted(CLIENT, SERVICE, PACK, SESSION, COURSE);

    @Test
    void createsIsolatedStudioAndReplaysSameUpload() throws Exception {
        var admin = TestTokens.newAdmin();
        UUID id = UUID.randomUUID();
        byte[] backup = encrypt(SNAPSHOT);
        upload(admin.bearer(), id, "Studio importato", PASSWORD, backup)
                .statusCode(201).body("id", is(id.toString())).body("accountCount", is(0));
        upload(admin.bearer(), id, "Studio importato", PASSWORD, backup)
                .statusCode(201).body("id", is(id.toString()));
        upload(admin.bearer(), id, "Studio diverso", PASSWORD, backup).statusCode(409);

        assertEquals(0, ClientModel.count("studioId", admin.studioId()));
        assertEquals(1, ClientModel.count("studioId", id));
        ClientModel client = ClientModel.find("studioId", id).firstResult();
        TrainingServiceModel original = TrainingServiceModel.find("studioId = ?1 and name = ?2", id, "Pilates").firstResult();
        TrainingServiceModel legacy = TrainingServiceModel.find("studioId = ?1 and name = ?2", id, "Pacchetto importato").firstResult();
        assertTrue(legacy.importedPackagesOnly);
        assertEquals(original.id, client.preferredServiceId);
        assertEquals(legacy.id, client.lastAppointmentServiceId);
        assertEquals("2001-01-01T01:00", client.joinedOn.toString());
        assertEquals("2001-01-01T01:00:01", client.updatedAt.toString());

        LessonPackageModel pack = LessonPackageModel.find("studioId", id).firstResult();
        assertEquals(legacy.id, pack.serviceId);
        assertEquals(pack.id, client.preferredPackageId);
        assertEquals(PackageKind.TIME, pack.kind);
        assertEquals("2001-01-02T23:59:59.999999", pack.expiresOn.toString());
        assertEquals(PaymentMethod.STRIPE, pack.paymentMethod);
        TrainingSessionModel session = TrainingSessionModel.find("studioId", id).firstResult();
        assertEquals(legacy.id, session.serviceId);
        assertEquals("Luogo originale: Sala\nServizio originale: Pilates", session.notes);
        SessionParticipantModel participant = SessionParticipantModel.find("studioId", id).firstResult();
        assertEquals(pack.id, participant.packageId);
        assertEquals(PaymentMethod.PAYPAL, participant.paymentMethod);
        assertTrue(participant.black);
        List<CourseModel> courses = CourseModel.list("studioId = ?1 order by weekday", id);
        assertEquals(List.of(1, 7), courses.stream().map(c -> c.weekday).toList());
        assertEquals(2, CourseParticipantModel.count("studioId", id));
        ExpenseModel expense = ExpenseModel.find("studioId = ?1 and name = ?2", id, "Affitto").firstResult();
        assertEquals(ExpenseKind.RECURRING, expense.kind);
        assertEquals(0, InvoiceModel.count("studioId", id));

        String bearer = TestTokens.newAccount(id).bearer();
        given().header("Authorization", bearer).get("/api/expenses").then().statusCode(200)
                .body("size()", is(2))
                .body("find { it.kind == 'ONE_TIME' }.sourceKey", is("expense:fee:package:" + pack.id))
                .body("find { it.kind == 'ONE_TIME' }.amountCents", is(205));
        given().header("Authorization", bearer).delete("/api/services/" + legacy.id)
                .then().statusCode(400).body("message", containsString("riservato"));
        given().header("Authorization", bearer).contentType("application/json")
                .body("""
                        {"clientId":"%s","serviceId":"%s","priceCents":3000,"capacity":3,
                         "paymentMethod":"CASH","kind":"LESSONS"}""".formatted(client.id, legacy.id))
                .post("/api/packages").then().statusCode(400).body("message", containsString("riservato"));
        String draft = """
                {"serviceId":"%s","startDate":"2001-01-02T13:00:00","durationMinutes":45,
                 "status":"PLANNED","participants":[{"clientId":"%s","priceCents":0,"paymentMethod":"CASH"%s}]}
                """;
        given().header("Authorization", bearer).contentType("application/json")
                .body(draft.formatted(legacy.id, client.id, "")).post("/api/agenda/sessions")
                .then().statusCode(400).body("message", containsString("riservato"));
        given().header("Authorization", bearer).contentType("application/json")
                .body(draft.formatted(legacy.id, client.id, ",\"packageId\":\"" + pack.id + "\""))
                .post("/api/agenda/sessions").then().statusCode(201);
    }

    @Test
    void invalidArchiveAndNonAdminLeaveNoStudio() throws Exception {
        var admin = TestTokens.newAdmin();
        var user = TestTokens.newStudioAccount();
        given().header("Authorization", admin.bearer()).get("/api/admin/studios/import")
                .then().statusCode(200).body(is("false"));
        given().header("Authorization", user.bearer()).get("/api/admin/studios/import")
                .then().statusCode(403);
        UUID id = UUID.randomUUID();
        byte[] backup = encrypt(SNAPSHOT);
        upload(user.bearer(), id, "Nuovo studio", PASSWORD, backup).statusCode(403);
        upload(admin.bearer(), id, "Nuovo studio", "wrong", backup)
                .statusCode(400).body("message", containsString("Password errata"));
        byte[] broken = encrypt(SNAPSHOT.replace("\"packageUses\":[{\"id\":\"" + PACK + "\",\"clientID\":\"" + CLIENT,
                "\"packageUses\":[{\"id\":\"" + PACK + "\",\"clientID\":\"00000000-0000-4000-8000-000000000099"));
        upload(admin.bearer(), id, "Nuovo studio", PASSWORD, broken)
                .statusCode(400).body("message", containsString("utilizzi pacchetto"));
        assertEquals(0, StudioModel.count("id", id));
        assertEquals(0, ClientModel.count("studioId", id));
    }

    @Test
    void databaseFailureRollsBackStudioAuditAndRows() {
        var admin = TestTokens.newAdmin();
        UUID id = UUID.randomUUID();
        ClientModel client = new ClientModel();
        client.firstName = "Ada";
        client.lastName = "Prova";
        client.joinedOn = LocalDateTime.of(2026, 1, 1, 12, 0);
        SessionParticipantModel invalid = new SessionParticipantModel();
        invalid.clientId = UUID.randomUUID();
        invalid.sessionId = UUID.randomUUID();
        var data = new PaolaSnapshot.Data(List.of(), List.of(), List.of(client), List.of(),
                List.of(), List.of(invalid), List.of(), List.of(), List.of(), List.of());
        var failure = assertThrows(RuntimeException.class,
                () -> writer.store(admin.accountId(), id, new AdminStudioDraftDto("Rollback", "Europe/Rome"), "test", data));
        assertTrue(Stream.iterate((Throwable) failure, cause -> cause != null, Throwable::getCause)
                .anyMatch(org.hibernate.exception.ConstraintViolationException.class::isInstance));
        assertEquals(0, StudioModel.count("id", id));
        assertEquals(0, ClientModel.count("studioId", id));
        assertEquals(0, AdminAuditModel.count("targetId", id));
    }

    private ValidatableResponse upload(String bearer, UUID id, String name, String password, byte[] backup) {
        return given().header("Authorization", bearer)
                .multiPart("name", name).multiPart("timeZone", "Europe/Rome")
                .multiPart("requestId", id.toString()).multiPart("password", password)
                .multiPart("backup", "fixture.paolabackup", backup, "application/octet-stream")
                .post("/api/admin/studios/import").then();
    }

    private static byte[] encrypt(String payload) throws Exception {
        byte[] salt = new byte[32];
        byte[] nonce = new byte[12];
        String metadata = "{\"saltData\":\"" + Base64.getEncoder().encodeToString(salt) + "\",\"version\":1}";
        PBEKeySpec spec = new PBEKeySpec(PASSWORD.toCharArray(), salt, 600_000, 256);
        byte[] key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        cipher.updateAAD(("PaolaGestionale.BackupCipher.v1\0" + metadata).getBytes(StandardCharsets.UTF_8));
        byte[] sealed = cipher.doFinal(payload.getBytes(StandardCharsets.UTF_8));
        byte[] combined = new byte[nonce.length + sealed.length];
        System.arraycopy(sealed, 0, combined, nonce.length, sealed.length);
        return metadata.replaceFirst("\\{", "{\"combinedData\":\""
                + Base64.getEncoder().encodeToString(combined) + "\",").getBytes(StandardCharsets.UTF_8);
    }
}
