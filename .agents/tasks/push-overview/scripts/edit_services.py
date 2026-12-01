from edit_util import edit, write

write('dto/service/ServiceRateDraftDto.java', '''package com.pirris.dto.service;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * Input for creating or updating a service rate. Price in cents; duration
 * 1–1440 minutes. {@code sortOrder} is the position among the service's rates
 * (the first is the default); absent = unchanged (0 on create).
 */
public record ServiceRateDraftDto(
        @NotBlank String name,
        @PositiveOrZero long priceCents,
        @Positive @Max(1440) Integer durationMinutes,
        Integer sortOrder) {
}
''')

write('dto/service/ServiceRateItemDto.java', '''package com.pirris.dto.service;

import java.util.UUID;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * One rate inside an atomic service save. {@code id} absent = new rate;
 * {@code sortOrder} absent = its position in the list.
 */
public record ServiceRateItemDto(
        UUID id,
        @NotBlank String name,
        @PositiveOrZero long priceCents,
        @Positive @Max(1440) Integer durationMinutes,
        Integer sortOrder) {
}
''')

write('dto/service/TrainingServiceDraftDto.java', '''package com.pirris.dto.service;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;

/**
 * Input for creating or updating a training service (duration 1–1440 minutes).
 *
 * <p>{@code rates} is optional. When present the service and its rates are
 * saved in one transaction: listed rates are created (no {@code id}) or updated
 * and restored, active rates not listed are archived; at least one rate with
 * distinct names is required. When absent the rates are left untouched (edited
 * through the rate endpoints).</p>
 */
public record TrainingServiceDraftDto(
        @NotBlank String name,
        String description,
        @Positive @Max(1440) Integer durationMinutes,
        String colorHex,
        List<@Valid ServiceRateItemDto> rates) {
}
''')

edit('dto/service/ServiceRateDto.java', [
('''        int durationMinutes,
        boolean archived) {''', '''        int durationMinutes,
        int sortOrder,
        boolean archived) {'''),
('/** One rate (price/duration) of a training service. Price in cents. */',
 '/** One rate (price/duration) of a training service. Price in cents; rates are listed by {@code sortOrder}, then price. */'),
])

edit('repository/ServiceRateRepository.java', [
('''     * Rates of the given services (one query), ordered by price; archived ones''',
 '''     * Rates of the given services (one query), ordered by {@code sortOrder}
     * then price (the first is the default rate); archived ones'''),
('Sort.by("priceCents")', 'Sort.by("sortOrder").and("priceCents")'),
])

edit('mapper/ServiceCatalogMapper.java', [
('''    @Mapping(target = "archived", ignore = true)
    void applyServiceDraft(''', '''    @Mapping(target = "archived", ignore = true)
    void applyServiceDraft('''),
])

edit('service/ServiceCatalogService.java', [
('''    /** Creates a service from the draft. */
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
    }''', '''    /** Creates a service from the draft, with its rates when the draft lists them (one transaction). */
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
        TrainingServiceModel service = requireService(id);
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
    }'''),
('''    /** Adds a rate to a service; 404 when the service is not in the studio. */
    @Transactional
    public ServiceRateDto addRate(UUID serviceId, ServiceRateDraftDto draft) {
        requireService(serviceId);''', '''    /** Adds a rate to a service; 404 when the service is not in the studio, 400 on a duplicate name. */
    @Transactional
    public ServiceRateDto addRate(UUID serviceId, ServiceRateDraftDto draft) {
        requireService(serviceId);
        checkDistinctName(serviceId, null, draft.name());'''),
('''        ServiceRateModel rate = requireRate(serviceId, rateId);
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
    }''', '''        ServiceRateModel rate = requireRate(serviceId, rateId);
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
        return decomposed.replaceAll("\\\\p{M}", "").toLowerCase(Locale.ROOT);
    }'''),
('''    @Inject
    ServiceCatalogMapper mapper;''', '''    @Inject
    ServiceCatalogMapper mapper;

    static final String DISTINCT_NAMES = "Inserire nomi di tariffa non vuoti e distinti.";
    static final String AT_LEAST_ONE_RATE = "Inserisci almeno una tariffa.";'''),
('package com.pirris.service;\n', '''package com.pirris.service;

import java.text.Normalizer;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

import com.pirris.dto.service.ServiceRateItemDto;
import com.pirris.resource.error.BusinessRuleException;
'''),
])
print("services ok")
