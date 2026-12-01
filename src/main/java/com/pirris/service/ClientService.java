package com.pirris.service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.pirris.dto.ClientDraftDto;
import com.pirris.dto.client.ClientDetailDto;
import com.pirris.dto.client.ClientStatusFilter;
import com.pirris.model.ServiceRateModel;
import com.pirris.repository.ServiceRateRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.dto.client.ClientSummaryDto;
import com.pirris.mapper.ClientMapper;
import com.pirris.model.ClientModel;
import com.pirris.repository.ClientRepository;
import com.pirris.resource.error.NotFoundException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;

/**
 * Business logic for the Clienti view: list, search, detail, save (create or
 * update) and archive. All data access goes through {@link ClientRepository},
 * so every operation is confined to the current studio. Entity/DTO conversion
 * is delegated to the compile-time {@link ClientMapper}.
 *
 * <p>The client's {@code balanceCents} and activity history are <b>derived</b>
 * from completed sessions and package purchases by {@link AccountService}; the
 * list and search load every balance with one aggregated query.</p>
 */
@ApplicationScoped
public class ClientService {

    @Inject
    ClientRepository clients;

    @Inject
    ClientMapper mapper;

    @Inject
    AccountService account;

    @Inject
    TrainingServiceRepository services;

    @Inject
    ServiceRateRepository rates;

    /** Active (non-archived) clients of the current studio, ordered by name. */
    public List<ClientSummaryDto> listActive() {
        return toSummaries(clients.listActive());
    }

    /** Case-insensitive search over name, phone and email within the studio (active clients). */
    public List<ClientSummaryDto> search(String term) {
        return search(term, ClientStatusFilter.ACTIVE);
    }

    /** Clients filtered by archive state, optionally searched by {@code term}. */
    public List<ClientSummaryDto> search(String term, ClientStatusFilter status) {
        if (term == null || term.isBlank()) {
            return toSummaries(clients.listByStatus(status));
        }
        return toSummaries(clients.search(term, status));
    }

    /** Full profile of one client; 404 when it does not belong to the studio. */
    public ClientDetailDto detail(UUID id) {
        return toDetail(requireClient(id));
    }

    /** Creates a new client from the draft and returns its full profile. */
    @Transactional
    public ClientDetailDto create(ClientDraftDto draft) {
        checkPreferences(draft);
        ClientModel client = new ClientModel();
        mapper.applyDraft(client, draft);
        client.joinedOn = draft.joinedOn() != null ? draft.joinedOn() : LocalDateTime.now();
        clients.persistForTenant(client);
        return toDetail(client);
    }

    /**
     * Updates an existing client from the draft, including the configured
     * service/rate preference ({@code null} clears it) and {@code birthDate}
     * ({@code null} clears it). The appointment snapshot (package, time,
     * duration, price) is maintained by the session flow and not touched.
     * 404 when not in the studio.
     */
    @Transactional
    public ClientDetailDto update(UUID id, ClientDraftDto draft) {
        ClientModel client = requireClient(id);
        checkPreferences(draft);
        mapper.applyDraft(client, draft);
        if (draft.joinedOn() != null) {
            client.joinedOn = draft.joinedOn();
        }
        return toDetail(client);
    }

    /** Archives a client (soft delete); 404 when not in the studio. */
    @Transactional
    public void archive(UUID id) {
        requireClient(id).archived = true;
    }

    /** Restores a previously archived client; 404 when not in the studio. */
    @Transactional
    public void unarchive(UUID id) {
        requireClient(id).archived = false;
    }

    private List<ClientSummaryDto> toSummaries(List<ClientModel> list) {
        Map<UUID, Long> balances = account.balances();
        return list.stream()
                .map(c -> mapper.toSummary(c, balances.getOrDefault(c.id, 0L)))
                .toList();
    }

    private ClientDetailDto toDetail(ClientModel client) {
        return mapper.toDetail(client, account.balance(client.id), account.history(client.id));
    }

    /** The preferred service/rate must belong to the studio, and the rate to the service. */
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

    private ClientModel requireClient(UUID id) {
        return clients.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Client", id));
    }
}
