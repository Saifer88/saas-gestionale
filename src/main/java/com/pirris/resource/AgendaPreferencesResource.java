package com.pirris.resource;

import com.pirris.model.AccountModel;
import com.pirris.security.TenantContext;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

@Path("/agenda/preferences")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@RolesAllowed({ "admin", "user" })
public class AgendaPreferencesResource {
    public record AgendaPreferencesDto(@NotNull Boolean showWeekends) {}

    @Inject EntityManager entityManager;
    @Inject TenantContext tenant;

    private AccountModel account() {
        return entityManager.createQuery(
                "select a from AccountModel a where a.id = :id and a.studioId = :studio", AccountModel.class)
                .setParameter("id", tenant.accountId())
                .setParameter("studio", tenant.currentStudioId())
                .getResultStream().findFirst().orElseThrow(NotFoundException::new);
    }

    @GET
    public AgendaPreferencesDto get() {
        return new AgendaPreferencesDto(account().agendaShowWeekends);
    }

    @PUT
    @Transactional
    public AgendaPreferencesDto update(@Valid @NotNull AgendaPreferencesDto preferences) {
        AccountModel account = account();
        account.agendaShowWeekends = preferences.showWeekends();
        return new AgendaPreferencesDto(account.agendaShowWeekends);
    }
}
