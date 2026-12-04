package com.pirris.resource;

import java.time.LocalDate;

import org.jboss.resteasy.reactive.RestQuery;

import com.pirris.dto.report.ForfettarioDto;
import com.pirris.dto.report.ReportDto;
import com.pirris.dto.report.ReportGranularity;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

/**
 * Serves the Report screen: income by payment method, hours worked, time slots,
 * average hourly rate, income vs expenses and the forfettario estimate. Read-only,
 * implemented by {@code ReportResourceImpl}. Every figure is tenant-scoped
 * through the service layer and requires an authenticated account.
 */
@Path("/report")
@Produces(MediaType.APPLICATION_JSON)
@RolesAllowed({ "admin", "user" })
public interface ReportResource {

    /**
     * Report figures over {@code [from, to]} (inclusive days). 400 when
     * {@code from} is after {@code to}.
     *
     * @param from        optional ISO date; defaults to 1 January of the studio's current year
     * @param to          optional ISO date; defaults to 31 December of the studio's current year
     * @param granularity optional WEEK | MONTH bucket of the income-vs-expenses series; defaults to MONTH
     */
    @GET
    ReportDto report(@RestQuery("from") LocalDate from, @RestQuery("to") LocalDate to,
            @RestQuery("granularity") ReportGranularity granularity);

    /**
     * Forfettario estimate for one calendar year.
     *
     * @param year optional; defaults to the studio's current year
     */
    @GET
    @Path("/forfettario")
    ForfettarioDto forfettario(@RestQuery("year") Integer year);
}
