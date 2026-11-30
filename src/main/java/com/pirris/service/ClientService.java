package com.pirris.service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.pirris.dto.ClientDraftDto;
import com.pirris.dto.client.ClientDetailDto;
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

    /** Active (non-archived) clients of the current studio, ordered by name. */
    public List<ClientSummaryDto> listActive() {
        return toSummaries(clients.listActive());
    }

    /** Case-insensitive search over name, phone and email within the studio. */
    public List<ClientSummaryDto> search(String term) {
        if (term == null || term.isBlank()) {
            return listActive();
        }
        return toSummaries(clients.search(term));
    }

    /** Full profile of one client; 404 when it does not belong to the studio. */
    public ClientDetailDto detail(UUID id) {
        return toDetail(requireClient(id));
    }

    /** Creates a new client from the draft and returns its full profile. */
    @Transactional
    public ClientDetailDto create(ClientDraftDto draft) {
        ClientModel client = new ClientModel();
        mapper.applyDraft(client, draft);
        client.joinedOn = draft.joinedOn() != null ? draft.joinedOn() : LocalDateTime.now();
        clients.persistForTenant(client);
        return toDetail(client);
    }

    /**
     * Updates an existing client from the draft. Scheduling preferences are not
     * touched: they are a snapshot maintained by the session flow, not editable
     * from the client form (the mapper ignores them). 404 when not in the studio.
     */
    @Transactional
    public ClientDetailDto update(UUID id, ClientDraftDto draft) {
        ClientModel client = requireClient(id);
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

    private ClientModel requireClient(UUID id) {
        return clients.findByIdForTenant(id)
                .orElseThrow(() -> NotFoundException.of("Client", id));
    }
}
