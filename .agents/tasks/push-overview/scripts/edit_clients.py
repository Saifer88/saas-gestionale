from edit_util import edit, write

edit('repository/ClientRepository.java', [
('''    /** Case-insensitive search within the current studio over name, phone, email. */
    public List<ClientModel> search(String term) {
        String like = "%" + term.trim().toLowerCase() + "%";
        return queryForTenant(
                "archived = false and ("''',
'''    /** Clients of the current studio filtered by archive state, ordered by name. */
    public List<ClientModel> listByStatus(ClientStatusFilter status) {
        return queryForTenant(statusClause(status),
                Sort.by("lastName").and("firstName"), null).list();
    }

    /** Case-insensitive search within the current studio over name, phone, email (active clients). */
    public List<ClientModel> search(String term) {
        return search(term, ClientStatusFilter.ACTIVE);
    }

    /** Case-insensitive search over name, phone, email, restricted by archive state. */
    public List<ClientModel> search(String term, ClientStatusFilter status) {
        String like = "%" + term.trim().toLowerCase() + "%";
        return queryForTenant(
                statusClause(status) + " and ("'''),
('''import com.pirris.model.ClientModel;''', '''import com.pirris.dto.client.ClientStatusFilter;
import com.pirris.model.ClientModel;'''),
('''                Map.of("like", like)).list();
    }''', '''                Map.of("like", like)).list();
    }

    private static String statusClause(ClientStatusFilter status) {
        return switch (status == null ? ClientStatusFilter.ACTIVE : status) {
            case ACTIVE -> "archived = false";
            case ARCHIVED -> "archived = true";
            case ALL -> "1 = 1";
        };
    }'''),
])

edit('service/ClientService.java', [
('''    /** Case-insensitive search over name, phone and email within the studio. */
    public List<ClientSummaryDto> search(String term) {
        if (term == null || term.isBlank()) {
            return listActive();
        }
        return toSummaries(clients.search(term));
    }''', '''    /** Case-insensitive search over name, phone and email within the studio (active clients). */
    public List<ClientSummaryDto> search(String term) {
        return search(term, ClientStatusFilter.ACTIVE);
    }

    /** Clients filtered by archive state, optionally searched by {@code term}. */
    public List<ClientSummaryDto> search(String term, ClientStatusFilter status) {
        if (term == null || term.isBlank()) {
            return toSummaries(clients.listByStatus(status));
        }
        return toSummaries(clients.search(term, status));
    }'''),
('''        ClientModel client = new ClientModel();
        mapper.applyDraft(client, draft);''', '''        checkPreferences(draft);
        ClientModel client = new ClientModel();
        mapper.applyDraft(client, draft);'''),
('''    /**
     * Updates an existing client from the draft. Scheduling preferences are not
     * touched: they are a snapshot maintained by the session flow, not editable
     * from the client form (the mapper ignores them). 404 when not in the studio.
     */
    @Transactional
    public ClientDetailDto update(UUID id, ClientDraftDto draft) {
        ClientModel client = requireClient(id);''', '''    /**
     * Updates an existing client from the draft, including the configured
     * service/rate preference ({@code null} clears it) and {@code birthDate}
     * ({@code null} clears it). The appointment snapshot (package, time,
     * duration, price) is maintained by the session flow and not touched.
     * 404 when not in the studio.
     */
    @Transactional
    public ClientDetailDto update(UUID id, ClientDraftDto draft) {
        ClientModel client = requireClient(id);
        checkPreferences(draft);'''),
('''    private ClientModel requireClient(UUID id) {''', '''    /** The preferred service/rate must belong to the studio, and the rate to the service. */
    private void checkPreferences(ClientDraftDto draft) {
        if (draft.preferredServiceId() != null
                && services.findByIdForTenant(draft.preferredServiceId()).isEmpty()) {
            throw new BusinessRuleException("Servizio preferito inesistente.");
        }
        if (draft.preferredRateId() != null) {
            ServiceRateModel rate = rates.findByIdForTenant(draft.preferredRateId())
                    .orElseThrow(() -> new BusinessRuleException("Tariffa preferita inesistente."));
            if (draft.preferredServiceId() == null || !rate.serviceId.equals(draft.preferredServiceId())) {
                throw new BusinessRuleException("La tariffa preferita non appartiene al servizio preferito.");
            }
        }
    }

    private ClientModel requireClient(UUID id) {'''),
('''    @Inject
    AccountService account;''', '''    @Inject
    AccountService account;

    @Inject
    TrainingServiceRepository services;

    @Inject
    ServiceRateRepository rates;'''),
('import com.pirris.dto.client.ClientDetailDto;', '''import com.pirris.dto.client.ClientDetailDto;
import com.pirris.dto.client.ClientStatusFilter;
import com.pirris.model.ServiceRateModel;
import com.pirris.repository.ServiceRateRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.resource.error.BusinessRuleException;'''),
])

edit('mapper/ClientMapper.java', [
('''    @Mapping(target = "preferredServiceId", ignore = true)
    @Mapping(target = "preferredRateId", ignore = true)
''', '''    @Mapping(target = "preferredServiceId", source = "preferredServiceId",
            nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.SET_TO_NULL)
    @Mapping(target = "preferredRateId", source = "preferredRateId",
            nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.SET_TO_NULL)
    @Mapping(target = "birthDate", source = "birthDate",
            nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.SET_TO_NULL)
'''),
('''     * Applies the editable fields of a draft onto an existing client. Scheduling
     * preferences, identity and audit columns, {@code joinedOn} and the archived
     * flag are left untouched (owned elsewhere). Null string fields on the draft
     * are ignored, preserving the entity's non-null defaults.''', '''     * Applies the editable fields of a draft onto an existing client, including
     * the configured service/rate preference and the birth date ({@code null}
     * clears these three). The appointment snapshot (package, time, duration,
     * price), identity and audit columns, {@code joinedOn} (set by the service)
     * and the archived flag are left untouched. Other null fields on the draft
     * are ignored, preserving the entity's non-null defaults.'''),
])

edit('dto/client/ClientDetailDto.java', [
('''        long balanceCents,
        List<HistoryEntry> history) {''', '''        long balanceCents,
        List<HistoryEntry> history,
        LocalDateTime createdAt,
        LocalDateTime updatedAt) {'''),
])

edit('resource/ClientResource.java', [
('''    /**
     * Active clients, or search results when {@code q} is present.
     *
     * @param q optional case-insensitive term matched over name, phone and email
     */
    @GET
    List<ClientSummaryDto> list(@RestQuery("q") String q);''', '''    /**
     * Clients filtered by archive state, or search results when {@code q} is present.
     *
     * @param q      optional case-insensitive term matched over name, phone and email
     * @param status {@code active} (default), {@code archived} or {@code all}; anything else is 400
     */
    @GET
    List<ClientSummaryDto> list(@RestQuery("q") String q, @RestQuery("status") String status);'''),
('''    @POST
    @Path("/{id}/restore")
    Response restore(@RestPath UUID id);''', '''    @POST
    @Path("/{id}/restore")
    @Consumes(MediaType.WILDCARD)
    Response restore(@RestPath UUID id);'''),
])

edit('resource/impl/ClientResourceImpl.java', [
('''    public List<ClientSummaryDto> list(String q) {
        return clientService.search(q);
    }''', '''    public List<ClientSummaryDto> list(String q, String status) {
        return clientService.search(q, ClientStatusFilter.parse(status));
    }'''),
('''import com.pirris.dto.client.ClientDetailDto;''', '''import com.pirris.dto.client.ClientDetailDto;
import com.pirris.dto.client.ClientStatusFilter;'''),
])

write('dto/client/ClientStatusFilter.java', '''package com.pirris.dto.client;

import com.pirris.resource.error.BusinessRuleException;

/** Archive filter of the Clienti list ({@code ?status=active|archived|all}). */
public enum ClientStatusFilter {
    ACTIVE,
    ARCHIVED,
    ALL;

    /** Absent/blank = {@link #ACTIVE}; unknown values are a 400. */
    public static ClientStatusFilter parse(String value) {
        if (value == null || value.isBlank()) {
            return ACTIVE;
        }
        for (ClientStatusFilter candidate : values()) {
            if (candidate.name().equalsIgnoreCase(value.trim())) {
                return candidate;
            }
        }
        throw new BusinessRuleException("Parametri non validi.");
    }
}
''')
print("clients ok")
