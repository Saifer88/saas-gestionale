package com.pirris.resource;

import java.time.LocalDate;

import org.jboss.resteasy.reactive.RestQuery;

import com.pirris.dto.overview.OverviewDto;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

/**
 * Serves the Panoramica (overview) screen. Implemented by
 * {@code OverviewResourceImpl}. Requires an authenticated account.
 */
@Path("/overview")
@Produces(MediaType.APPLICATION_JSON)
@RolesAllowed({ "admin", "user" })
public interface OverviewResource {

    /**
     * Full overview payload.
     *
     * @param reference optional "today" (ISO date); defaults to today in the studio
     *                  time zone when absent. Lets the client ask for its own local day.
     * @param anchor    optional date in the month shown (ISO date); week, month and year of
     *                  income, expenses, net profit, personal balance and best clients
     *                  contain it. Defaults to {@code reference}.
     */
    @GET
    OverviewDto overview(@RestQuery LocalDate reference, @RestQuery LocalDate anchor);
}
