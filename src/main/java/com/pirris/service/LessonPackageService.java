package com.pirris.service;

import com.pirris.dto.lessonpackage.PackageUpdateDraftDto;
import com.pirris.model.CourseParticipantModel;
import com.pirris.model.enums.PackageKind;
import com.pirris.repository.CourseParticipantRepository;
import com.pirris.repository.SessionParticipantRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import com.pirris.dto.lessonpackage.LessonPackageDto;
import com.pirris.dto.lessonpackage.PackagePurchaseDraftDto;
import com.pirris.mapper.LessonPackageMapper;
import com.pirris.model.ClientModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Business logic for the Pacchetti view: list (per client), detail and
 * purchase and payment status of packages. All data access goes through tenant-aware
 * repositories; a referenced client is resolved in the current studio first.
 *
 * <p>Used and remaining credits are <b>derived</b> by {@link PackageService}
 * from completed sessions. Income is derived from the package itself (no
 * ledger).</p>
 */
@ApplicationScoped
public class LessonPackageService {

    @Inject
    LessonPackageRepository packages;

    @Inject
    ClientRepository clients;

    @Inject
    TrainingServiceRepository services;

    @Inject
    LessonPackageMapper mapper;

    @Inject
    PackageService packageService;

    @Inject
    SessionParticipantRepository sessionParticipants;

    @Inject
    CourseParticipantRepository courseParticipants;

    static final String TIME_NEEDS_EXPIRY = "Un pacchetto a tempo richiede una data di scadenza.";

    /**
     * Packages of one client (404 when the client is not in the studio), or of
     * the whole studio when {@code clientId} is null.
     */
    public List<LessonPackageDto> list(UUID clientId) {
        if (clientId == null) {
            return packageService.toDtos(packages.listAllSorted());
        }
        ClientModel client = requireClient(clientId);
        return packageService.toDtos(packages.listByClient(client.id));
    }

    /** One package; 404 when it does not belong to the studio. */
    public LessonPackageDto detail(UUID id) {
        return packageService.toDto(requirePackage(id));
    }

    /**
     * Purchases a package for a client of the studio (404 otherwise), tied to
     * a training service of the studio (404 otherwise) that is not archived
     * (400); {@code purchasedOn} defaults to now.
     */
    @Transactional
    public LessonPackageDto purchase(PackagePurchaseDraftDto draft) {
        ClientModel client = requireClient(draft.clientId());
        TrainingServiceModel service = services.findByIdForTenant(draft.serviceId())
                .orElseThrow(() -> NotFoundException.of("TrainingService", draft.serviceId()));
        ServiceCatalogService.requireOrdinaryService(service);
        if (service.archived) {
            throw new BusinessRuleException("Il servizio è archiviato.");
        }
        if (draft.kind() == PackageKind.TIME && draft.expiresOn() == null) {
            throw new BusinessRuleException(TIME_NEEDS_EXPIRY);
        }
        LessonPackageModel lessonPackage = new LessonPackageModel();
        mapper.applyPurchaseDraft(lessonPackage, draft);
        lessonPackage.clientId = client.id;
        lessonPackage.serviceId = service.id;
        lessonPackage.purchasedOn = draft.purchasedOn() != null ? draft.purchasedOn() : LocalDateTime.now();
        packages.persistForTenant(lessonPackage);
        if (draft.paymentMethod() != null) {
            client.preferredPaymentMethod = draft.paymentMethod();
        }
        return packageService.toDto(lessonPackage);
    }

    /**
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
        if (draft.paid() != null) {
            lessonPackage.paid = draft.paid();
        }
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

    private ClientModel requireClient(UUID id) {
        return clients.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Client", id));
    }

    private LessonPackageModel requirePackage(UUID id) {
        return packages.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("LessonPackage", id));
    }
}
