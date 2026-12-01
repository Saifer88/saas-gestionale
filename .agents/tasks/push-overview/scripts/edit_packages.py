from edit_util import edit, write

write('dto/lessonpackage/PackageUpdateDraftDto.java', '''package com.pirris.dto.lessonpackage;

import java.time.LocalDateTime;

import com.pirris.model.enums.PaymentMethod;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * Input for editing a package. Client, kind and service are immutable.
 * {@code purchasedOn}/{@code capacity} absent = unchanged; {@code expiresOn}
 * absent/null clears the expiry (a TIME package requires one). Price in cents.
 */
public record PackageUpdateDraftDto(
        LocalDateTime purchasedOn,
        @PositiveOrZero long priceCents,
        @Positive Integer capacity,
        LocalDateTime expiresOn,
        String notes,
        @NotNull PaymentMethod paymentMethod,
        boolean black) {
}
''')

edit('repository/SessionParticipantRepository.java', [
('''    /** Participants of one session. */''', '''    /** Number of participants (any session status) paying with the package. */
    public long countByPackage(UUID packageId) {
        return queryForTenant("packageId = :pid", null, Map.of("pid", packageId)).count();
    }

    /** Participants of one session. */'''),
])

edit('repository/CourseParticipantRepository.java', [
('''    /** Number of active enrollments of one course. */''', '''    /** Enrollments (active or not) paying with the package. */
    public List<CourseParticipantModel> listByPackage(UUID packageId) {
        return queryForTenant("packageId = :pid", null, Map.of("pid", packageId)).list();
    }

    /** Number of active enrollments of one course. */'''),
])

edit('repository/ClientRepository.java', [
('''    private static String statusClause(''', '''    /** Clears the appointment-snapshot package of every client of the studio pointing to it. */
    public long clearPreferredPackage(UUID packageId) {
        return update("preferredPackageId = null where studioId = :sid and preferredPackageId = :pid",
                Map.of("sid", tenant.currentStudioId(), "pid", packageId));
    }

    private static String statusClause('''),
])

edit('service/LessonPackageService.java', [
('''        LessonPackageModel lessonPackage = new LessonPackageModel();
        mapper.applyPurchaseDraft(lessonPackage, draft);''', '''        if (draft.kind() == PackageKind.TIME && draft.expiresOn() == null) {
            throw new BusinessRuleException(TIME_NEEDS_EXPIRY);
        }
        LessonPackageModel lessonPackage = new LessonPackageModel();
        mapper.applyPurchaseDraft(lessonPackage, draft);'''),
('''    private ClientModel requireClient(UUID id) {''', '''    /**
     * Edits a package (client, kind and service immutable). A LESSONS package
     * cannot drop below its used lessons (400); a TIME package needs an expiry
     * (400). The derived purchase/payment history follows the new price.
     */
    @Transactional
    public LessonPackageDto update(UUID id, PackageUpdateDraftDto draft) {
        LessonPackageModel lessonPackage = requirePackage(id);
        if (lessonPackage.kind == PackageKind.TIME && draft.expiresOn() == null) {
            throw new BusinessRuleException(TIME_NEEDS_EXPIRY);
        }
        if (draft.capacity() != null && lessonPackage.kind == PackageKind.LESSONS) {
            int used = packageService.usedCredits(List.of(lessonPackage.id), null).getOrDefault(lessonPackage.id, 0);
            if (draft.capacity() < used) {
                throw new BusinessRuleException(
                        "Il numero di lezioni non può essere inferiore a quelle già utilizzate.");
            }
        }
        if (draft.purchasedOn() != null) {
            lessonPackage.purchasedOn = draft.purchasedOn();
        }
        if (draft.capacity() != null) {
            lessonPackage.capacity = draft.capacity();
        }
        lessonPackage.priceCents = draft.priceCents();
        lessonPackage.expiresOn = draft.expiresOn();
        lessonPackage.notes = draft.notes() == null ? "" : draft.notes();
        lessonPackage.paymentMethod = draft.paymentMethod();
        lessonPackage.black = draft.black();
        return packageService.toDto(lessonPackage);
    }

    /**
     * Physically deletes a package (its derived purchase/payment entries
     * disappear with it). 409 when lessons were used or when an appointment or
     * an active course enrollment pays with it; inactive enrollments and the
     * clients' appointment snapshot lose the reference.
     */
    @Transactional
    public void delete(UUID id) {
        LessonPackageModel lessonPackage = requirePackage(id);
        int used = packageService.usedCredits(List.of(lessonPackage.id), null).getOrDefault(lessonPackage.id, 0);
        if (used > 0) {
            throw BusinessRuleException.conflict("Non eliminabile: ha lezioni già utilizzate.");
        }
        List<CourseParticipantModel> enrollments = courseParticipants.listByPackage(lessonPackage.id);
        if (sessionParticipants.countByPackage(lessonPackage.id) > 0
                || enrollments.stream().anyMatch(e -> e.active)) {
            throw BusinessRuleException.conflict("Il pacchetto è in uso in appuntamenti o corsi.");
        }
        enrollments.forEach(e -> e.packageId = null);
        clients.clearPreferredPackage(lessonPackage.id);
        packages.delete(lessonPackage);
    }

    private ClientModel requireClient(UUID id) {'''),
('''    @Inject
    PackageService packageService;''', '''    @Inject
    PackageService packageService;

    @Inject
    SessionParticipantRepository sessionParticipants;

    @Inject
    CourseParticipantRepository courseParticipants;

    static final String TIME_NEEDS_EXPIRY = "Un pacchetto a tempo richiede una data di scadenza.";'''),
('package com.pirris.service;\n', '''package com.pirris.service;

import com.pirris.dto.lessonpackage.PackageUpdateDraftDto;
import com.pirris.model.CourseParticipantModel;
import com.pirris.model.enums.PackageKind;
import com.pirris.repository.CourseParticipantRepository;
import com.pirris.repository.SessionParticipantRepository;
'''),
])

edit('resource/LessonPackageResource.java', [
('''    @POST
    Response purchase(@Valid PackagePurchaseDraftDto draft);''', '''    @POST
    Response purchase(@Valid PackagePurchaseDraftDto draft);

    /**
     * Edits a package: client, kind and service are immutable; LESSONS
     * capacity below the used lessons is 400; TIME needs {@code expiresOn} (400).
     */
    @PUT
    @Path("/{id}")
    LessonPackageDto update(@RestPath UUID id, @Valid PackageUpdateDraftDto draft);

    /**
     * Deletes a package; 409 when lessons were used or an appointment / active
     * course enrollment uses it. Responds 204.
     */
    @DELETE
    @Path("/{id}")
    Response delete(@RestPath UUID id);'''),
('import jakarta.ws.rs.GET;', 'import jakarta.ws.rs.DELETE;\nimport jakarta.ws.rs.GET;\nimport jakarta.ws.rs.PUT;'),
('import com.pirris.dto.lessonpackage.PackagePurchaseDraftDto;', 'import com.pirris.dto.lessonpackage.PackagePurchaseDraftDto;\nimport com.pirris.dto.lessonpackage.PackageUpdateDraftDto;'),
])

edit('resource/impl/LessonPackageResourceImpl.java', [
('''        LessonPackageDto created = packageService.purchase(draft);
        return Response.status(Response.Status.CREATED).entity(created).build();
    }''', '''        LessonPackageDto created = packageService.purchase(draft);
        return Response.status(Response.Status.CREATED).entity(created).build();
    }

    @Override
    public LessonPackageDto update(UUID id, PackageUpdateDraftDto draft) {
        return packageService.update(id, draft);
    }

    @Override
    public Response delete(UUID id) {
        packageService.delete(id);
        return Response.noContent().build();
    }'''),
('import com.pirris.dto.lessonpackage.PackagePurchaseDraftDto;', 'import com.pirris.dto.lessonpackage.PackagePurchaseDraftDto;\nimport com.pirris.dto.lessonpackage.PackageUpdateDraftDto;'),
])
print("packages ok")
