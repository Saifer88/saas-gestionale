package com.pirris.resource;

import java.time.LocalDate;

import org.jboss.resteasy.reactive.RestQuery;

import com.pirris.dto.export.ExportDto;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

/**
 * Data export of the current studio for hand-off to an AI assistant, as one JSON
 * document or as one CSV per section. Read-only, implemented by
 * {@code ExportResourceImpl}; tenant-scoped through the service layer. Health
 * data (anamnesis, physical analysis) is never exported.
 */
@Path("/export")
@Produces(MediaType.APPLICATION_JSON)
@RolesAllowed({ "admin", "user" })
public interface ExportResource {

    /**
     * Full JSON snapshot. 400 when {@code from} is after {@code to}.
     *
     * @param from                optional first day (inclusive) for lessons, packages and expenses
     * @param to                  optional last day (inclusive)
     * @param includePersonalData when true adds phone, email, tax code, address, birth date and notes of
     *                            clients; defaults to false
     */
    @GET
    ExportDto exportJson(@RestQuery("from") LocalDate from, @RestQuery("to") LocalDate to,
            @RestQuery("includePersonalData") boolean includePersonalData);

    /**
     * One section as a downloadable CSV file.
     *
     * @param entity clients | lessons | packages | expenses (400 otherwise)
     */
    @GET
    @Path("/{entity}.csv")
    @Produces("text/csv")
    Response exportCsv(@PathParam("entity") String entity, @RestQuery("from") LocalDate from,
            @RestQuery("to") LocalDate to, @RestQuery("includePersonalData") boolean includePersonalData);
}
