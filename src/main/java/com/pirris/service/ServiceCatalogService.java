package com.pirris.service;

import java.text.Normalizer;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

import com.pirris.dto.service.ServiceRateItemDto;
import com.pirris.resource.error.BusinessRuleException;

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

    static final String DISTINCT_NAMES = "Inserire nomi di tariffa non vuoti e distinti.";
    static final String AT_LEAST_ONE_RATE = "Inserisci almeno una tariffa.";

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

    /** Creates a service from the draft, with its rates when the draft lists them (one transaction). */
    @Transactional
    public TrainingServiceDto create(TrainingServiceDraftDto draft) {
        if (draft.rates() != null) {
            checkRateItems(draft.rates());
        }
        TrainingServiceModel service = new TrainingServiceModel();
        mapper.applyServiceDraft(service, draft);
        services.persistForTenant(service);
        if (draft.rates() != null) {
            saveRates(service.id, List.of(), draft.rates());
        }
        return mapper.toDto(service, mapper.toRateDtos(rates.listByServices(List.of(service.id), true)));
    }

    /**
     * Updates an existing service from the draft; when the draft lists rates
     * they are saved in the same transaction (see {@link TrainingServiceDraftDto}).
     * Returns the service with all its rates.
     */
    @Transactional
    public TrainingServiceDto update(UUID id, TrainingServiceDraftDto draft) {
        TrainingServiceModel service = requireEditable(id);
        if (draft.rates() != null) {
            List<ServiceRateModel> current = rates.listByServices(List.of(id), true);
            checkRateItems(draft.rates());
            Set<UUID> own = current.stream().map(r -> r.id).collect(Collectors.toSet());
            for (ServiceRateItemDto item : draft.rates()) {
                if (item.id() != null && !own.contains(item.id())) {
                    throw NotFoundException.of("ServiceRate", item.id());
                }
            }
            mapper.applyServiceDraft(service, draft);
            saveRates(id, current, draft.rates());
        } else {
            mapper.applyServiceDraft(service, draft);
        }
        return mapper.toDto(service, mapper.toRateDtos(rates.listByServices(List.of(id), true)));
    }

    /** At least one rate, names non-blank and distinct (case/accent-insensitive), ids not repeated. */
    private static void checkRateItems(List<ServiceRateItemDto> items) {
        if (items.isEmpty()) {
            throw new BusinessRuleException(AT_LEAST_ONE_RATE);
        }
        Set<String> names = new HashSet<>();
        Set<UUID> ids = new HashSet<>();
        for (ServiceRateItemDto item : items) {
            if (item.name() == null || item.name().isBlank() || !names.add(nameKey(item.name()))) {
                throw new BusinessRuleException(DISTINCT_NAMES);
            }
            if (item.id() != null && !ids.add(item.id())) {
                throw new BusinessRuleException(DISTINCT_NAMES);
            }
        }
    }

    /** Upserts the listed rates (restoring archived ones) and archives the active ones not listed. */
    private void saveRates(UUID serviceId, List<ServiceRateModel> current, List<ServiceRateItemDto> items) {
        Map<UUID, ServiceRateModel> byId = current.stream()
                .collect(Collectors.toMap(r -> r.id, r -> r));
        Set<UUID> listed = new HashSet<>();
        for (int i = 0; i < items.size(); i++) {
            ServiceRateItemDto item = items.get(i);
            ServiceRateModel rate = item.id() == null ? null : byId.get(item.id());
            boolean created = rate == null;
            if (created) {
                rate = new ServiceRateModel();
                rate.serviceId = serviceId;
            } else {
                listed.add(rate.id);
            }
            rate.name = item.name().trim();
            rate.priceCents = item.priceCents();
            if (item.durationMinutes() != null) {
                rate.durationMinutes = item.durationMinutes();
            }
            rate.sortOrder = item.sortOrder() != null ? item.sortOrder() : i;
            rate.archived = false;
            if (created) {
                rates.persistForTenant(rate);
            }
        }
        for (ServiceRateModel rate : current) {
            if (!listed.contains(rate.id)) {
                rate.archived = true;
            }
        }
    }
    /** Archives a service (soft delete). */
    @Transactional
    public void archive(UUID id) {
        requireEditable(id).archived = true;
    }
    /** Restores an archived service. */
    @Transactional
    public void restore(UUID id) {
        requireEditable(id).archived = false;
    }
    /** Adds a rate to a service; 404 when the service is not in the studio, 400 on a duplicate name. */
    @Transactional
    public ServiceRateDto addRate(UUID serviceId, ServiceRateDraftDto draft) {
        requireEditable(serviceId);
        checkDistinctName(serviceId, null, draft.name());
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
        if (!rate.archived) {
            checkDistinctName(serviceId, rateId, draft.name());
        }
        mapper.applyRateDraft(rate, draft);
        return mapper.toRateDto(rate);
    }

    /** Archives a rate (soft delete); 409 when it is the last active rate of the service. */
    @Transactional
    public void archiveRate(UUID serviceId, UUID rateId) {
        ServiceRateModel rate = requireRate(serviceId, rateId);
        if (!rate.archived && rates.listByServices(List.of(serviceId), false).size() <= 1) {
            throw BusinessRuleException.conflict(AT_LEAST_ONE_RATE);
        }
        rate.archived = true;
    }

    /** Restores an archived rate; 400 when an active rate already has its name. */
    @Transactional
    public void restoreRate(UUID serviceId, UUID rateId) {
        ServiceRateModel rate = requireRate(serviceId, rateId);
        if (rate.archived) {
            checkDistinctName(serviceId, rateId, rate.name);
        }
        rate.archived = false;
    }

    /** Active rates of a service must have distinct names (case/accent-insensitive). */
    private void checkDistinctName(UUID serviceId, UUID excludeRateId, String name) {
        String key = nameKey(name);
        boolean clash = rates.listByServices(List.of(serviceId), false).stream()
                .anyMatch(r -> !r.id.equals(excludeRateId) && nameKey(r.name).equals(key));
        if (clash) {
            throw new BusinessRuleException(DISTINCT_NAMES);
        }
    }

    /** Comparison key of a rate name: trimmed, lower case, without accents. */
    static String nameKey(String name) {
        String decomposed = Normalizer.normalize(name == null ? "" : name.trim(), Normalizer.Form.NFD);
        return decomposed.replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }
    private TrainingServiceModel requireService(UUID id) {
        return services.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("TrainingService", id));
    }

    static void requireOrdinaryService(TrainingServiceModel service) {
        if (service.importedPackagesOnly) {
            throw new BusinessRuleException("Servizio di sistema riservato ai pacchetti importati.");
        }
    }

    private TrainingServiceModel requireEditable(UUID id) {
        TrainingServiceModel service = requireService(id);
        requireOrdinaryService(service);
        return service;
    }
    /** A rate of the studio that belongs to {@code serviceId}; 404 otherwise. */
    private ServiceRateModel requireRate(UUID serviceId, UUID rateId) {
        requireEditable(serviceId);
        return rates.findByIdForTenant(rateId)
                .filter(rate -> rate.serviceId.equals(serviceId))
                .orElseThrow(() -> NotFoundException.of("ServiceRate", rateId));
    }
}
