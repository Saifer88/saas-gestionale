package com.pirris.service;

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
 * purchase of prepaid packages. All data access goes through tenant-aware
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
        if (service.archived) {
            throw new BusinessRuleException("Il servizio è archiviato.");
        }
        LessonPackageModel lessonPackage = new LessonPackageModel();
        mapper.applyPurchaseDraft(lessonPackage, draft);
        lessonPackage.clientId = client.id;
        lessonPackage.serviceId = service.id;
        lessonPackage.purchasedOn = draft.purchasedOn() != null ? draft.purchasedOn() : LocalDateTime.now();
        packages.persistForTenant(lessonPackage);
        return packageService.toDto(lessonPackage);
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
