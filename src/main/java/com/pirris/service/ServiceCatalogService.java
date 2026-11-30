package com.pirris.service;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import com.pirris.dto.service.ServiceRateDraftDto;
import com.pirris.dto.service.ServiceRateDto;
import com.pirris.dto.service.TrainingServiceDraftDto;
import com.pirris.dto.service.TrainingServiceDto;
import com.pirris.mapper.ServiceCatalogMapper;
import com.pirris.model.ServiceRateModel;
import com.pirris.model.TrainingServiceModel;
import com.pirris.repository.ServiceRateRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Business logic for the Servizi view: the catalogue of training services and
 * their rates. All data access goes through tenant-aware repositories.
 * Services and rates are archived, never physically deleted.
 */
@ApplicationScoped
public class ServiceCatalogService {

    @Inject
    TrainingServiceRepository services;

    @Inject
    ServiceRateRepository rates;

    @Inject
    ServiceCatalogMapper mapper;

    /** Services of the studio with their rates; archived ones only on request. */
    public List<TrainingServiceDto> list(boolean includeArchived) {
        List<TrainingServiceModel> all = services.list(includeArchived);
        List<UUID> ids = all.stream().map(s -> s.id).toList();
        Map<UUID, List<ServiceRateModel>> byService = rates.listByServices(ids, includeArchived)
                .stream()
                .collect(Collectors.groupingBy(r -> r.serviceId));
        return all.stream()
                .map(s -> mapper.toDto(s, mapper.toRateDtos(byService.getOrDefault(s.id, List.of()))))
                .toList();
    }

    /** One service with all its rates (archived included); 404 when not in the studio. */
    public TrainingServiceDto detail(UUID id) {
        TrainingServiceModel service = requireService(id);
        return mapper.toDto(service, mapper.toRateDtos(rates.listByServices(List.of(id), true)));
    }

    /** Creates a service from the draft. */
    @Transactional
    public TrainingServiceDto create(TrainingServiceDraftDto draft) {
        TrainingServiceModel service = new TrainingServiceModel();
        mapper.applyServiceDraft(service, draft);
        services.persistForTenant(service);
        return mapper.toDto(service, List.of());
    }
    /** Updates an existing service from the draft; returns it with all its rates. */
    @Transactional
    public TrainingServiceDto update(UUID id, TrainingServiceDraftDto draft) {
        TrainingServiceModel service = requireService(id);
        mapper.applyServiceDraft(service, draft);
        return mapper.toDto(service, mapper.toRateDtos(rates.listByServices(List.of(id), true)));
    }
    /** Archives a service (soft delete). */
    @Transactional
    public void archive(UUID id) {
        requireService(id).archived = true;
    }
    /** Restores an archived service. */
    @Transactional
    public void restore(UUID id) {
        requireService(id).archived = false;
    }
    /** Adds a rate to a service; 404 when the service is not in the studio. */
    @Transactional
    public ServiceRateDto addRate(UUID serviceId, ServiceRateDraftDto draft) {
        requireService(serviceId);
        ServiceRateModel rate = new ServiceRateModel();
        mapper.applyRateDraft(rate, draft);
        rate.serviceId = serviceId;
        rates.persistForTenant(rate);
        return mapper.toRateDto(rate);
    }
    /** Updates a rate of a service. */
    @Transactional
    public ServiceRateDto updateRate(UUID serviceId, UUID rateId, ServiceRateDraftDto draft) {
        ServiceRateModel rate = requireRate(serviceId, rateId);
        mapper.applyRateDraft(rate, draft);
        return mapper.toRateDto(rate);
    }
    /** Archives a rate (soft delete). */
    @Transactional
    public void archiveRate(UUID serviceId, UUID rateId) {
        requireRate(serviceId, rateId).archived = true;
    }
    /** Restores an archived rate. */
    @Transactional
    public void restoreRate(UUID serviceId, UUID rateId) {
        requireRate(serviceId, rateId).archived = false;
    }
    private TrainingServiceModel requireService(UUID id) {
        return services.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("TrainingService", id));
    }
    /** A rate of the studio that belongs to {@code serviceId}; 404 otherwise. */
    private ServiceRateModel requireRate(UUID serviceId, UUID rateId) {
        requireService(serviceId);
        return rates.findByIdForTenant(rateId)
                .filter(rate -> rate.serviceId.equals(serviceId))
                .orElseThrow(() -> NotFoundException.of("ServiceRate", rateId));
    }
}
