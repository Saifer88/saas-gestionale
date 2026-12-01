package com.pirris.repository;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.pirris.dto.client.ClientStatusFilter;
import com.pirris.model.ClientModel;

import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;

/**
 * Tenant-scoped data access for {@link ClientModel}. All reads are confined to
 * the current studio and all writes are stamped with it (see
 * {@link TenantRepository}).
 */
@ApplicationScoped
public class ClientRepository extends TenantRepository<ClientModel> {

    @Override
    protected void setStudioId(ClientModel entity, UUID studioId) {
        entity.studioId = studioId;
    }

    /** Active (non-archived) clients of the current studio, ordered by name. */
    public List<ClientModel> listActive() {
        return queryForTenant("archived = false",
                Sort.by("lastName").and("firstName"), null).list();
    }

    /** Clients of the current studio filtered by archive state, ordered by name. */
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
                statusClause(status) + " and ("
                        + "lower(firstName) like :like or lower(lastName) like :like "
                        + "or lower(phone) like :like or lower(email) like :like)",
                Sort.by("lastName").and("firstName"),
                Map.of("like", like)).list();
    }

    /** Clears the appointment-snapshot package of every client of the studio pointing to it. */
    public long clearPreferredPackage(UUID packageId) {
        return update("preferredPackageId = null where studioId = :sid and preferredPackageId = :pid",
                Map.of("sid", tenant.currentStudioId(), "pid", packageId));
    }

    private static String statusClause(ClientStatusFilter status) {
        return switch (status == null ? ClientStatusFilter.ACTIVE : status) {
            case ACTIVE -> "archived = false";
            case ARCHIVED -> "archived = true";
            case ALL -> "1 = 1";
        };
    }
}
